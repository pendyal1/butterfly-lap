"""Deterministic multi-race engine, plus the frozen Monza regression benchmark."""
from __future__ import annotations
import math
import random
import statistics
from dataclasses import asdict, dataclass
from app import reference_model as reference
from app.reference_model import (ROOT, RAW, VERSION, TOLERANCE, WIN_MARGIN, LAPS, MEDIUM, HARD, LOSS,
    load, timestamp, crossing, observed_gap, line_fit, clean_pace, succeeds, percentile)
from app.race_data import get_case

ASSUMPTIONS = reference.ASSUMPTIONS

@dataclass(frozen=True)
class Objective(reference.Objective):
    pace_model: str = 'stint_linear'
    feature_profile: str = 'context'

    def __post_init__(self):
        if type(self.pace_model) is not str or self.pace_model not in ('stint_linear','ridge_linear','ridge_quadratic'):
            raise ValueError('Unsupported pace model.')
        if type(self.feature_profile) is not str or self.feature_profile not in ('core','context'):
            raise ValueError('Unsupported feature profile.')
        if self.race==VERSION:
            if self.pace_model!='stint_linear':raise ValueError('The frozen benchmark uses its original pace model.')
            reference.Objective.__post_init__(self);return
        case=get_case(self.race)
        if self.tool not in ('search_pit_duration','search_pit_timing'):raise ValueError('Unsupported analytical tool.')
        if type(self.driver) is not int or type(self.rival) is not int or self.driver!=case['driver_info']['number'] or self.rival!=case['rival_info']['number']:
            raise ValueError('Objective driver pair does not match the inspected data.')
        capability=case['audit']['capabilities'][self.tool]
        if not capability['supported']:raise ValueError('Data does not support this analysis: '+' '.join(capability['reasons']))
        if type(self.horizon) is not int or self.horizon not in case['audit']['available_checkpoints']:raise ValueError('Checkpoint outside the inspected continuous window.')
        if type(self.min_pit_lap) is not int or type(self.max_pit_lap) is not int or not case['min_pit_lap']<=self.min_pit_lap<=case['pit']<=self.max_pit_lap<=case['max_pit_lap']:
            raise ValueError('Pit window must contain the observed stop and stay inside inspected bounds.')
        for name,low,high in [('margin',.01,10),('degradation',0,2),('max_reduction',0,2)]:
            value=getattr(self,name)
            if isinstance(value,bool) or not isinstance(value,(int,float)) or not math.isfinite(value) or not low<=value<=high:raise ValueError(f'{name} outside supported bounds.')
        if self.pace_model!='stint_linear':
            if self.tool!='search_pit_timing':raise ValueError('Duration uses direct timestamp subtraction, not a pace prediction.')
            from app.modeling import select_pace_model
            select_pace_model(self.race,self.feature_profile,self.pace_model)


def case_for(obj):return None if obj.race==VERSION else get_case(obj.race)


def assumptions_for(obj):
    case=case_for(obj)
    if case is None:return ASSUMPTIONS
    return [f'{case["session"]["year"]} {case["session"]["name"]}: {case["driver_info"]["name"]} relative to {case["rival_info"]["name"]}; end-of-lap checkpoint {obj.horizon}.',
      'Positive gap means the selected driver crosses later. Earlier crossing is not an overtaking prediction.',
      'The other driver keeps their recorded strategy. Recorded traffic effects stay unchanged; reactions, overtaking and changes in DRS access aren’t simulated.',
      'Pit duration reduces total pit-lane time. A separate stationary stop time isn’t available.',
      'Only the inspected dry green-flag window is supported. Both candidate and observed stops must complete by the checkpoint.',
      ('Linear pace is fitted separately to the adjacent stints; fuel, traffic and tyre effects remain confounded.' if obj.pace_model=='stint_linear' else
       f'{obj.pace_model} uses whole-field race-specific regression, actual tyre age, compound, race progression and driver effects, plus available context. Fuel and tyre effects are not causally identified.'),
      'Separate test laps measure the error in clean-lap pace estimates. They don’t verify an alternative race outcome.',
      'The scenario ranges are illustrative. The percentage of scenarios meeting the target isn’t a real-world probability.']


def trajectory(obj,change=0,degradation=None,pace_shift=0.,pit_loss_shift=0.):
    case=case_for(obj)
    if case is None:return reference.trajectory(obj,change,degradation,pace_shift,pit_loss_shift)
    d=obj.degradation if degradation is None else degradation
    if not isinstance(d,(int,float)) or not math.isfinite(d) or not 0<=d<=2:raise ValueError('Invalid degradation multiplier.')
    p=case['pit'];candidate=p
    if obj.tool=='search_pit_duration':
        if isinstance(change,bool) or not isinstance(change,(int,float)) or not math.isfinite(change) or not 0<=change<=obj.max_reduction:raise ValueError('Saving outside bounds.')
    else:
        if type(change) is not int or not obj.min_pit_lap<=change<=min(obj.max_pit_lap,obj.horizon-1):raise ValueError('Pit candidate outside inspected window.')
        candidate=change
    def pace(n,stop):
        if obj.pace_model!='stint_linear':
            from app.modeling import predict_lap_pace
            return predict_lap_pace(obj.race,obj.pace_model,obj.feature_profile,n,stop,d,pace_shift)
        f=case['pre'] if n<=stop else case['post']
        age=n-case['pre']['origin'] if n<=stop else n-stop-1
        return f['intercept']+f['slope']*d*age+(pace_shift if n>stop else 0)
    losses={}
    if obj.tool=='search_pit_timing':
        # Excess is defined at the fitted baseline; uncertainty perturbs both schedules equally.
        for offset in (0,1):
            n=p+offset;f=case['pre'] if offset==0 else case['post'];age=n-f['origin']
            if obj.pace_model=='stint_linear':base_pace=f['intercept']+f['slope']*age
            else:
                from app.modeling import predict_lap_pace
                base_pace=predict_lap_pace(obj.race,obj.pace_model,obj.feature_profile,n,p)
            losses[offset]=case['laps'][obj.driver][n]['duration']-base_pace
    rows=[];delta=0
    # Start before the earliest candidate so no pace difference is silently dropped.
    for n in range(case['start'],obj.horizon+1):
        if obj.tool=='search_pit_duration':delta=-change if n>=p+1 else 0
        else:
            moved,base=pace(n,candidate),pace(n,p)
            for offset,loss in losses.items():
                moved+=(loss+pit_loss_shift/2) if n==candidate+offset else 0
                base+=(loss+pit_loss_shift/2) if n==p+offset else 0
            delta+=moved-base
        a=case['laps'][obj.driver][n]['crossing'];b=case['laps'][obj.rival][n]['crossing']
        rows.append({'lap':n,'observed_gap':round(a-b,6),'modeled_gap':round(a-b+delta,6),
            'observed_driver':round(a,6),'modeled_driver':round(a+delta,6),'observed_rival':round(b,6),'time_change':round(delta,6)})
    return rows


def search(obj):
    if case_for(obj) is None:return reference.search(obj)
    case=case_for(obj);baseline=trajectory(obj,0 if obj.tool=='search_pit_duration' else case['pit'])[-1]['observed_gap'];trace=[]
    def test(v):
        gap=trajectory(obj,v)[-1]['modeled_gap'];row={'change':v,'gap':gap,'achieves':succeeds(gap,obj.margin)};trace.append(row);return row['achieves']
    if obj.tool=='search_pit_duration':
        if test(0.):answer=0.
        elif not test(obj.max_reduction):answer=None
        else:
            lo,hi=0.,obj.max_reduction
            while hi-lo>TOLERANCE:
                mid=(hi+lo)/2
                if test(mid):hi=mid
                else:lo=mid
            answer=hi
        curve=[{'change':i*obj.max_reduction/100,'gap':round(baseline-i*obj.max_reduction/100,6)} for i in range(101)]
        neutral=0;exact=max(0,baseline+obj.margin)
    else:
        answer=None
        for candidate in sorted(range(obj.min_pit_lap,min(obj.max_pit_lap,obj.horizon-1)+1),key=lambda x:(abs(x-case['pit']),x)):
            if test(candidate) and answer is None:answer=candidate
        curve=sorted(trace,key=lambda x:x['change']);neutral=case['pit'];exact=None
    selected=neutral if answer is None else answer
    return {'status':'feasible' if answer is not None else 'impossible_within_bounds','baseline_gap':baseline,
      'minimum_change':answer,'selected_change':selected,'exact_duration_threshold':exact,'tie_saving':max(0,baseline),
      'objective':asdict(obj),'trace':trace,'curve':curve,'tolerance_seconds':TOLERANCE,
      'trajectory':trajectory(obj,selected),'checks':{'identity':True,'bounded_search':True},'data_audit':case['audit']}


def robustness(obj,change,seed=4570,samples=400):
    case=case_for(obj)
    if case is None:return reference.robustness(obj,change,seed,samples)
    if type(seed) is not int or not 0<=seed<=2147483647 or type(samples) is not int or not 50<=samples<=1000:raise ValueError('Invalid sample bounds.')
    rng=random.Random(seed);paths=[]
    for _ in range(samples):
        d=rng.uniform(max(0,obj.degradation-.5),min(2,obj.degradation+.5));pace=rng.uniform(-.5,.5);error=rng.gauss(0,.25)
        rows=trajectory(obj,change,d,pace,rng.uniform(-1,1));span=max(1,obj.horizon-case['pit'])
        paths.append([r['modeled_gap']+error*max(0,(r['lap']-case['pit'])/span) for r in rows])
    end=[p[-1] for p in paths]
    grid=[]
    for d in (.5,1.,1.5):
        for pace in (-.5,0,.5):
            gap=trajectory(obj,change,d,pace)[-1]['modeled_gap'];grid.append({'degradation':d,'compound_offset':pace,'gap':gap,'achieves':succeeds(gap,obj.margin)})
    return {'seed':seed,'samples':samples,'scenario_success_fraction':sum(succeeds(g,obj.margin) for g in end)/samples,
      'gap_p05':percentile(end,.05),'gap_p95':percentile(end,.95),
      'envelope':[{'lap':n,'low':percentile([p[i] for p in paths],.05),'high':percentile([p[i] for p in paths],.95)} for i,n in enumerate(range(case['start'],obj.horizon+1))],
      'scenarios':grid,'interpretation':'Fraction of illustrative assumed scenarios, not a real-world probability.',
      'sampling_assumptions':{'slope':'selected ±0.5, clipped [0,2]','post_stop_compound_offset_seconds':'uniform [-0.5,0.5]',
         'pit_loss_shift_seconds':'uniform [-1,1], cancels after both stops complete','checkpoint_error_seconds':'normal (0,0.25)'}}


def validation_report(obj=None):
    return reference.validation_report() if obj is None or obj.race==VERSION else get_case(obj.race)['validation']


def inspect_available_data(case_id=VERSION):
    if case_id==VERSION:
        return {'provider':'OpenF1 frozen benchmark','pit_lap':20,'window':[14,24],'candidate_window':[18,22],
          'available_checkpoints':[21,22,23,24],'capabilities':{t:{'supported':True,'reasons':[]} for t in ('search_pit_duration','search_pit_timing')},
          'validation':reference.validation_report(),'warnings':['The Monza 2023 example uses a fixed pace model. The other driver keeps their recorded strategy.']}
    case=get_case(case_id);return {**case['audit'],'validation':case['validation']}


def dataset(case_id=VERSION):
    if case_id==VERSION:
        data=reference.dataset();data['audit']=inspect_available_data();data['stop_options']=[20];data['driver_code']='LEC';data['rival_code']='SAI';return data
    case=get_case(case_id);a,b=case['driver_info'],case['rival_info'];session=case['session']
    tool='search_pit_duration' if case['audit']['capabilities']['search_pit_duration']['supported'] else 'search_pit_timing'
    values={'tool':tool,'horizon':case['horizon'],'race':case_id,'driver':a['number'],'rival':b['number'],
      'margin':.01,'degradation':1.,'max_reduction':2.,'min_pit_lap':case['min_pit_lap'],'max_pit_lap':case['max_pit_lap']}
    # Even unsupported pairs get an audit; no Objective or search is created for them.
    eligible=any(c['supported'] for c in case['audit']['capabilities'].values())
    obj=Objective(**values) if eligible else None
    return {'id':case_id,'race':session['name'],'circuit':session['circuit'],'year':session['year'],'round':session['round'],'date':session['date'],
      'driver':a['name'],'rival':b['name'],'driver_code':a['code'],'rival_code':b['code'],'observed_pit_lap':case['pit'],
      'pit_lane_seconds':case['lane'],'stationary_service_seconds':None,'compounds':[case['laps'][a['number']][case['pit']]['compound'],case['laps'][a['number']].get(case['pit']+1,{}).get('compound','UNKNOWN')],
      'default_objective':values,'assumptions':assumptions_for(obj) if obj else case['audit']['warnings'],
      'validation':case['validation'],'audit':inspect_available_data(case_id),'eligible':eligible,
      'stop_options':sorted(n for n,r in case['laps'][a['number']].items() if r.get('pit_in') is not None or r.get('pit_marker')),
      'baseline':trajectory(obj,0 if tool=='search_pit_duration' else case['pit']) if obj else [],
      'observations':[{'lap':n,'leclerc':case['laps'][a['number']][n]['duration'],'sainz':case['laps'][b['number']][n]['duration'],'gap':case['laps'][a['number']][n]['crossing']-case['laps'][b['number']][n]['crossing']} for n in range(case['start'],case['horizon']+1)] if obj else [],
      'sources':session['sources'],'attribution':f'Historical observations via {session["provider"]}; race catalog via Jolpica. Independent non-commercial research.'}
