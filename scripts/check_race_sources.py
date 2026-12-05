"""Network acceptance: real source ingestion across eras, separate from fixture tests.

Writes normalized observations and a report as CI artifacts, never masks an outage.
Run deliberately: python scripts/check_race_sources.py
"""
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]))
from app.race_data import cached_session, prepare_case
from app.model import dataset, Objective, search, trajectory
from app.modeling import backtest_pace_models, select_pace_model

out=Path('artifacts/source-validation');out.mkdir(parents=True,exist_ok=True)
report=[]
for year,round_number,driver,rival in [(2018,14,44,5),(2021,4,33,44),(2024,16,16,55)]:
    entry={'year':year,'round':round_number,'driver':driver,'rival':rival}
    try:
        session=cached_session(year,round_number)
        (out/f'{year}-{round_number}.json').write_text(json.dumps(session,allow_nan=False))
        case=prepare_case(session,driver,rival);view=dataset(case['id']);entry.update({'provider':session['provider'],'sha256':session['sha256'],'audit':view['audit'],'validation':view['validation']})
        if view['eligible']:
            obj=Objective.parse(view['default_objective']);result=search(obj)
            entry['search']={k:result[k] for k in ('status','minimum_change','baseline_gap','exact_duration_threshold')}
            entry['identity_max_error']=max(abs(r['modeled_gap']-r['observed_gap']) for r in trajectory(obj,0))
            assert entry['identity_max_error']<=.001
            for tool in ('search_pit_duration','search_pit_timing'):
                if view['audit']['capabilities'][tool]['supported']:
                    candidate=Objective.parse({**view['default_objective'],'tool':tool});got=search(candidate)
                    assert max(abs(r['modeled_gap']-r['observed_gap']) for r in trajectory(candidate,0 if tool=='search_pit_duration' else case['pit']))<=.001
                    if got['minimum_change'] is not None:assert got['trajectory'][-1]['modeled_gap']<=-candidate.margin+1e-6
            if view['audit']['capabilities']['search_pit_timing']['supported']:
                comparison=backtest_pace_models(case['id'])
                entry['modeling']=select_pace_model(case['id'],'context',comparison['recommended'])
                rich=Objective.parse({**view['default_objective'],'tool':'search_pit_timing','pace_model':comparison['recommended']})
                assert all(r['time_change']==0 for r in trajectory(rich,case['pit']))
                outcome=search(rich)
                entry['modeling']['search_status']=outcome['status']
                entry['modeling']['minimum_change']=outcome['minimum_change']
        entry['status']='loaded'
    except Exception as exc:entry.update({'status':'unavailable','error':str(exc),'cause_type':type(exc.__cause__).__name__ if exc.__cause__ else None,'cause':str(exc.__cause__) if exc.__cause__ else None})
    report.append(entry);print(json.dumps(entry),flush=True)
(out/'report.json').write_text(json.dumps(report,indent=2,allow_nan=False))
if not any(r['status']=='loaded' for r in report):raise SystemExit('No real historical session could be ingested.')

# Independently exercise recorded positions/classification, with one clock per source.
from app.race_view import replay
replays=[]
for year,round_number,driver,pit in [(2018,14,44,28),(2021,4,44,28),(2024,16,16,15),(2024,24,4,26)]:
    entry={'year':year,'round':round_number,'driver':driver,'pit_lap':pit}
    try:
        result=replay(year,round_number,driver,pit)
        assert result['pit_exit']>result['pit_entry']
        assert result['end']-result['start']<=180
        assert len(result['positions'])>=15 and len(result['classification'])>=15
        assert all(result['start']<=p[0]<=result['end'] for rows in result['positions'].values() for p in rows)
        (out/f'replay-{year}-{round_number}.json').write_text(json.dumps(result,allow_nan=False))
        if (year,round_number)==(2024,24):assert result['pit_route']['underpass'] and min(result['pit_route']['heights']) < -2
        entry['pit_route']={k:result['pit_route'].get(k) for k in ('status','lane_start','lane_end','merge_resolved','underpass')}
        entry.update({'status':'recorded','cars':len(result['positions']),'classification_cars':len(result['classification']),'pit_entry':result['pit_entry'],'pit_exit':result['pit_exit'],'sha256':result['sha256']})
    except Exception as exc:entry.update({'status':'unavailable','error':str(exc)})
    replays.append(entry);print('REPLAY '+json.dumps(entry),flush=True)
(out/'replay-report.json').write_text(json.dumps(replays,indent=2))
if sum(r['status']=='recorded' for r in replays)<2:raise SystemExit('Recorded replay needs acceptance on at least two real races.')

assert any(r['year']==2024 and r['round']==24 and r['status']=='recorded' and r['pit_route']['underpass'] for r in replays), 'Abu Dhabi tunnel must pass live-source acceptance.'
