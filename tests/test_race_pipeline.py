"""Independent generated observation fixtures, not fitted model outputs."""
import copy
import hashlib
import json
import unittest
from dataclasses import replace
from unittest.mock import patch
from app.model import Objective, dataset, inspect_available_data, trajectory, search, robustness
from app.race_data import SCHEMA, CASES, DataUnavailable, prepare_case, session_summary, valid_selection, load_f1archive
from app.server import dispatch, RATE, GLOBAL_CALLS


def fixture(year=2018,round_number=2,pit=17,driver=5,rival=44):
    # Both clocks share an origin. A known piecewise pace series yields an independently
    # calculable pit-time threshold. Alternating tiny noise gives a non-zero holdout error.
    rows=[]
    for d in (driver,rival):
        elapsed=0.
        for n in range(1,43):
            age=n-1 if n<=pit else n-pit-1
            duration=(90+.04*age if n<=pit else 88+.03*age)+(.01 if n%2 else -.01)
            if n in (pit,pit+1):duration+=12
            if d==rival:duration-=.025
            elapsed+=duration
            rows.append({'driver':d,'lap':n,'duration':duration,'crossing':elapsed,'start':elapsed-duration,
              'pit_in':elapsed-8 if n==pit else None,'pit_out':elapsed-duration+16 if n==pit+1 else None,
              'stint':1 if n<=pit else 2,'compound':'SOFT' if n<=pit else 'MEDIUM','tyre_life':age+1,
              'track_status':'1','accurate':True,'generated':False})
    value={'schema':SCHEMA,'year':year,'round':round_number,'name':'Fixture GP','circuit':'Fixture circuit','date':f'{year}-04-01','provider':'FastF1',
      'drivers':[{'number':driver,'name':'Driver A','code':'AAA'},{'number':rival,'name':'Driver B','code':'BBB'}],
      'laps':rows,'weather':[{'time':0,'rainfall':False}],'track_status_available':True,'sources':[]}
    value['sha256']=hashlib.sha256(json.dumps(value,sort_keys=True).encode()).hexdigest()
    return value


class RacePipelineTests(unittest.TestCase):
    def setUp(self):RATE.clear();GLOBAL_CALLS.clear()
    def context(self,source=None):
        c=prepare_case(source or fixture(),5,44)
        return c,Objective.parse(dataset(c['id'])['default_objective'])

    def test_supported_year_and_round_validation(self):
        for y,r in [(2017,1),(2018,0),(True,2),(2018,31),(2018,2.)]:
            with self.assertRaises(ValueError):valid_selection(y,r)
        valid_selection(2018,2)

    def test_arbitrary_race_pair_and_stop_not_monza(self):
        c,obj=self.context();self.assertEqual(c['pit'],17)
        self.assertTrue(c['audit']['capabilities']['search_pit_timing']['supported'])
        self.assertEqual(obj.driver,5);self.assertEqual(obj.horizon,21)
        self.assertEqual(dataset(c['id'])['driver'],'Driver A')

    def test_general_identity_and_duration_fixture(self):
        c,obj=self.context()
        self.assertTrue(all(r['time_change']==0 for r in trajectory(obj,0)))
        # Rival is .025s faster every lap: 21*.025=.525; requested lead .01 => .535.
        self.assertAlmostEqual(search(obj)['exact_duration_threshold'],.535,places=6)
        result=search(obj);self.assertGreaterEqual(result['minimum_change'],.535)
        self.assertLess(result['minimum_change'],.536)

    def test_generic_timing_identity_all_slopes(self):
        c,obj=self.context();obj=replace(obj,tool='search_pit_timing')
        for d in (0,.5,1,2):self.assertTrue(all(r['time_change']==0 for r in trajectory(obj,17,d)))
        self.assertEqual(search(obj)['minimum_change'],16)

    def test_generic_duration_monotonic_and_impossible(self):
        _,obj=self.context();self.assertGreater(trajectory(obj,.5)[-1]['modeled_gap'],trajectory(obj,1.)[-1]['modeled_gap'])
        self.assertEqual(search(replace(obj,margin=5))['status'],'impossible_within_bounds')

    def test_general_seeded_sensitivity(self):
        _,obj=self.context();obj=replace(obj,tool='search_pit_timing')
        a=robustness(obj,16,samples=50);self.assertEqual(a,robustness(obj,16,samples=50))
        self.assertGreater(len(set(r['gap'] for r in a['scenarios'])),1)

    def test_fitting_and_holdout_disjoint(self):
        c,_=self.context();v=c['validation'];train=set(v['training']['before']['training_laps']+v['training']['after']['training_laps'])
        self.assertFalse(train&{r['lap'] for r in v['heldout']});self.assertGreater(v['heldout_mae_seconds'],0)

    def test_missing_lap_blocks_execution(self):
        f=fixture();f['laps']=[r for r in f['laps'] if not(r['driver']==44 and r['lap']==19)]
        c=prepare_case(f,5,44);view=dataset(c['id'])
        self.assertFalse(view['eligible'])
        with self.assertRaises(ValueError):Objective.parse(view['default_objective'])

    def test_neutralized_window_blocks_both_models(self):
        f=fixture();next(r for r in f['laps'] if r['lap']==18)['track_status']='14'
        c=prepare_case(f,5,44);self.assertFalse(dataset(c['id'])['eligible'])

    def test_too_short_stints_allow_duration_only(self):
        f=fixture(pit=5);c=prepare_case(f,5,44)
        self.assertTrue(c['audit']['capabilities']['search_pit_duration']['supported'])
        self.assertFalse(c['audit']['capabilities']['search_pit_timing']['supported'])
        values=dataset(c['id'])['default_objective'];values['tool']='search_pit_timing'
        with self.assertRaises(ValueError):Objective.parse(values)

    def test_rain_and_unknown_status_rejected(self):
        for change in ('rain','status'):
            f=fixture()
            if change=='rain':f['weather']=[{'time':1500,'rainfall':True}]
            else:f['track_status_available']=False
            self.assertFalse(dataset(prepare_case(f,5,44)['id'])['eligible'])

    def test_pair_and_injection_bounds(self):
        c,obj=self.context()
        with self.assertRaises(ValueError):prepare_case(fixture(),5,5)
        with self.assertRaises(ValueError):replace(obj,driver=16)
        with self.assertRaises(ValueError):replace(obj,horizon=40)
        with self.assertRaises(ValueError):Objective.parse({'race':'https://example.com/evil'})
        with self.assertRaises(ValueError):replace(obj,min_pit_lap=1)

    def test_second_race_different_driver_numbers(self):
        f=fixture(2021,4,20,33,77);c=prepare_case(f,33,77);view=dataset(c['id']);obj=Objective.parse(view['default_objective'])
        self.assertEqual(obj.driver,33);self.assertEqual(obj.horizon,24)
        self.assertAlmostEqual(search(obj)['exact_duration_threshold'],.61,places=6)

    def test_session_and_case_api_real_pipeline(self):
        with patch('app.server.cached_session',return_value=fixture()):
            status,_,payload=dispatch('POST','/api/session',json.dumps({'year':2018,'round':2}).encode())
            self.assertEqual(status,200);self.assertEqual(json.loads(payload)['drivers'][0]['stops'],[17])
            status,_,payload=dispatch('POST','/api/case',json.dumps({'year':2018,'round':2,'driver':5,'rival':44}).encode())
            data=json.loads(payload);self.assertEqual(status,200);self.assertEqual(data['result']['agent_mode'],'reference')
            self.assertAlmostEqual(data['result']['exact_duration_threshold'],.535,places=6)

    def test_provider_outage_labeled_as_data_outage(self):
        with patch('app.server.cached_session',side_effect=DataUnavailable('Timing archive unavailable')):
            status,_,payload=dispatch('POST','/api/session',b'{"year":2018,"round":2}')
            self.assertEqual(status,503);self.assertFalse(json.loads(payload)['data_available'])

    def test_generated_crossing_blocks_execution(self):
        f=fixture();next(r for r in f['laps'] if r['driver']==5 and r['lap']==17)['generated']=True
        self.assertFalse(dataset(prepare_case(f,5,44)['id'])['eligible'])

    def test_pit_laps_not_clean_pace_can_have_valid_crossings(self):
        f=fixture()
        for r in f['laps']:
            if r['pit_in'] is not None or r['pit_out'] is not None:r['accurate']=False
        c=prepare_case(f,5,44)
        self.assertTrue(dataset(c['id'])['eligible'])
        self.assertTrue(c['audit']['capabilities']['search_pit_timing']['supported'])

    def test_context_recovers_after_case_cache_eviction(self):
        f=fixture();case=prepare_case(f,5,44);case_id=case['id'];CASES.clear()
        with patch('app.race_data.cached_session',return_value=f):
            self.assertEqual(dataset(case_id)['observed_pit_lap'],17)

    def test_archive_nanoseconds_and_source_identification(self):
        meta={'year':2018,'round':14,'name':'Italian GP','circuit':'Monza','date':'2018-09-02'}
        raw=[{'driver':'44','lap':10,'lap_time_ns':85000000000,'start_ns':1000000000000,'end_ns':1085000000000,'pit_in_ns':None,'pit_out_ns':None,'compound':'SOFT','track_status':'1','is_accurate':True}]
        with patch('app.race_data.fetch_json',side_effect=[{'events':[{'round':14,'slug':'italian','is_testing':False}]},{'event_round':14,'status':'archived','drivers':[{'number':'44','full_name':'Lewis Hamilton','abbreviation':'HAM'}]},raw,[{'ts_ns':1000000000000,'rainfall':False}]]):
            data=load_f1archive(meta)
        self.assertEqual(data['provider'],'F1Archive');self.assertEqual(data['laps'][0]['duration'],85.)
        self.assertEqual(data['laps'][0]['crossing'],1085.);self.assertEqual(data['weather'][0]['time'],1000.)

    def test_archive_rejects_mismatched_round(self):
        with patch('app.race_data.fetch_json',side_effect=[{'events':[{'round':14,'slug':'italian'}]},{'event_round':15,'status':'archived'}]):
            with self.assertRaises(DataUnavailable):load_f1archive({'year':2018,'round':14})

    def test_inspection_returns_actual_capabilities(self):
        c,_=self.context();report=inspect_available_data(c['id'])
        self.assertEqual(report['pit_lap'],17);self.assertGreater(report['counts']['heldout_laps'],0)

if __name__=='__main__':unittest.main()
