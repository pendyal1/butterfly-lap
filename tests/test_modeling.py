"""Independent analytical fixtures and leakage checks for bounded regression tools."""
import copy
import hashlib
import json
import math
import unittest
from dataclasses import replace
from unittest.mock import patch
from app.modeling import (feature_rows, ridge_fit, predict, solve, fit_pace_regressions,
    backtest_pace_models, select_pace_model, _bundle)
from app.race_data import prepare_case, SCHEMA
from app.model import Objective, dataset, trajectory, search, robustness
from app.agent import run_analysis


def nonlinear_fixture():
    rows=[];weather=[]
    # Field shares a deliberately nonlinear tyre law and varying temperature.
    for n in range(1,81):
        weather.append({'time':(n-1)*100.,'rainfall':False,'track_temp':30+5*math.sin(n*.7),
            'air_temp':23+math.cos(n*.31),'wind_speed':2+math.sin(n*.13)})
    for d in range(1,7):
        t=0.
        for n in range(1,81):
            age=n if n<=30 else n-30
            w=next((w for w in reversed(weather) if w['time']<=t),weather[0])
            duration=90+d*.15-.025*n+.05*age+.002*age*age+.15*(w['track_temp']-30)-(1. if n>30 else 0.)
            if n in (30,31):duration+=12
            rows.append({'driver':d,'lap':n,'duration':duration,'crossing':t+duration,'start':t,
                'pit_in':t+duration-8 if n==30 else None,'pit_out':t+10 if n==31 else None,
                'stint':1 if n<=30 else 2,'compound':'SOFT' if n<=30 else 'MEDIUM',
                'tyre_life':age,'track_status':'1','accurate':True,'generated':False})
            t+=duration
    f={'schema':SCHEMA,'year':2022,'round':3,'name':'Synthetic nonlinear fixture','date':'2022-04-01',
        'circuit':'Fixture','provider':'FastF1','drivers':[{'number':d,'name':f'Driver {d}','code':str(d)} for d in range(1,7)],
        'laps':rows,'weather':weather,'track_status_available':True,'sources':[]}
    f['sha256']=hashlib.sha256(json.dumps(f,sort_keys=True).encode()).hexdigest()
    return f


class ModelingTests(unittest.TestCase):
    def setUp(self):_bundle.cache_clear()
    def context(self):
        case=prepare_case(nonlinear_fixture(),1,2)
        return case,Objective.parse({**dataset(case['id'])['default_objective'],'tool':'search_pit_timing'})

    def test_pivoted_solver_independent_fixture(self):
        # 2x+y=5; x+3y=5 -> x=2,y=1.
        got=solve([[2,1],[1,3]],[5,5]);self.assertAlmostEqual(got[0],2);self.assertAlmostEqual(got[1],1)

    def test_ridge_matches_independent_one_feature_formula(self):
        # Constant compound/driver/age leave one varying race-lap feature.
        rows=[{'driver':1,'compound':'SOFT','age':1.,'lap':i,'duration':10+2*i} for i in range(1,41)]
        f=ridge_fit(rows,'ridge_linear','core')
        expected=51+2*40/50*(41-20.5)  # n/(n+alpha) shrinkage with standardized x
        self.assertAlmostEqual(predict(f,{**rows[-1],'lap':41}),expected,places=8)

    def test_backward_weather_join_does_not_use_future_sample(self):
        f=nonlinear_fixture();f['weather']=[{'time':0,'track_temp':20},{'time':50,'track_temp':99}]
        rows=feature_rows(f);self.assertEqual(rows[0]['track_temp'],20)
        self.assertIsNone(next(r for r in rows if r['driver']==1 and r['lap']==10)['track_temp'])

    def test_regression_uses_actual_tyre_age_and_optional_context(self):
        case,_=self.context();report=fit_pace_regressions(case['id'])
        self.assertGreater(report['clean_field_laps'],300)
        self.assertIn('track_temp',report['fits'][0]['features'])
        self.assertIn('age:SOFT',report['fits'][0]['features'])

    def test_all_backtest_folds_have_training_before_test_and_disjoint_roles(self):
        case,_=self.context();r=backtest_pace_models(case['id'])
        for candidate in r['candidates']:
            for fold in candidate['folds']:
                self.assertLess(fold['train_max_lap'],fold['test_min_lap']-1)
                self.assertLess(fold['train_max_crossing'],fold['test_min_start'])
            a={x['lap'] for x in candidate['selection_predictions']};b={x['lap'] for x in candidate['test_predictions']}
            self.assertFalse(a&b)
            if a and b:self.assertLess(max(a),min(b))

    def test_contextual_model_can_beat_simple_model_on_unseen_laps(self):
        case,_=self.context();report=backtest_pace_models(case['id'])
        self.assertNotEqual(report['recommended'],'stint_linear')
        winner=next(c for c in report['candidates'] if c['model']==report['recommended'])
        self.assertLess(winner['test']['mae'],report['candidates'][0]['test']['mae'])

    def test_future_target_change_cannot_change_earlier_fold_predictions(self):
        original=nonlinear_fixture();a=prepare_case(original,1,2)
        report=backtest_pace_models(a['id']);earliest=min(r['lap'] for r in report['candidates'][1]['selection_predictions'])
        modified=copy.deepcopy(original)
        for r in modified['laps']:
            if r['lap']>=earliest:r['duration']+=.1
        modified['sha256']='a'*64;b=prepare_case(modified,1,2)
        other=backtest_pace_models(b['id'])
        old=next(r for r in report['candidates'][1]['selection_predictions'] if r['lap']==earliest)
        new=next(r for r in other['candidates'][1]['selection_predictions'] if r['lap']==earliest)
        self.assertAlmostEqual(old['predicted'],new['predicted'])

    def test_selected_model_preserves_zero_change_and_seed_reproducibility(self):
        case,obj=self.context();r=backtest_pace_models(case['id']);obj=replace(obj,pace_model=r['recommended'])
        for d in (0.,1.,2.):self.assertTrue(all(x['time_change']==0 for x in trajectory(obj,30,d)))
        got=search(obj)
        if got['minimum_change'] is not None:self.assertLessEqual(got['trajectory'][-1]['modeled_gap'],-obj.margin+1e-6)
        self.assertEqual(robustness(obj,29,samples=50),robustness(obj,29,samples=50))

    def test_residual_band_reports_separate_test_coverage(self):
        case,_=self.context();r=backtest_pace_models(case['id']);chosen=select_pace_model(case['id'],'context',r['recommended'])
        band=chosen['interval'];self.assertGreater(band['calibration_laps'],0);self.assertGreater(band['test_laps'],0)
        self.assertGreaterEqual(band['test_coverage'],0);self.assertLessEqual(band['test_coverage'],1)

    def test_invalid_code_models_profiles_and_noneligible_promotion_rejected(self):
        case,obj=self.context()
        with self.assertRaises(ValueError):fit_pace_regressions(case['id'],'eval(anything)')
        with self.assertRaises(ValueError):select_pace_model(case['id'],'context','custom_python')
        with self.assertRaises(ValueError):replace(obj,pace_model='random_forest_from_prompt')
        with self.assertRaises(ValueError):replace(obj,tool='search_pit_duration',pace_model='ridge_linear')

    def test_missing_tyre_age_falls_back_instead_of_fabricating_observations(self):
        f=nonlinear_fixture()
        for row in f['laps']:row['tyre_life']=None
        f['sha256']='b'*64;case=prepare_case(f,1,2)
        report=backtest_pace_models(case['id']);self.assertEqual(report['recommended'],'stint_linear');self.assertEqual(report['clean_field_laps'],0)
        with self.assertRaises(ValueError):select_pace_model(case['id'],'context','ridge_linear')

    def test_reference_workflow_reports_deterministic_not_ai_specialist(self):
        _,obj=self.context();events=list(run_analysis(obj.__dict__,reference=True))
        tools=[e.get('tool') for e in events]
        self.assertIn('fit_pace_regressions',tools);self.assertIn('backtest_pace_models',tools)
        self.assertEqual(events[-1]['result']['modeling']['provider'],'deterministic model comparison')

    def test_specialist_outage_keeps_simple_model(self):
        _,obj=self.context()
        with patch('app.agent.client',side_effect=RuntimeError('offline')):
            events=list(run_analysis(obj.__dict__))
        r=events[-1]['result'];self.assertEqual(r['objective']['pace_model'],'stint_linear')
        self.assertTrue(r['modeling']['unavailable'])


if __name__=='__main__':unittest.main()
