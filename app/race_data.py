"""Bounded historical ingestion and per-pair eligibility, independent of any LLM.

FastF1 is loaded lazily; reference mode and deterministic tests need no dependencies.
Only allowlisted public providers are queried, never a URL supplied by a model/user.
"""
from __future__ import annotations
import hashlib
import json
import math
import os
import statistics
import threading
import tempfile
import logging
from collections import OrderedDict
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from urllib.request import Request, urlopen

SCHEMA = 2
MAX_YEAR = datetime.now(timezone.utc).year
CACHE_DIR = Path(os.environ.get('WHAT_IF_DATA_CACHE', os.environ.get('BUTTERFLY_DATA_CACHE', '/tmp/what-if-data-v1')))
INGEST_LOCK = threading.Lock()
CASES = OrderedDict()
CASE_LOCK = threading.Lock()

class DataUnavailable(RuntimeError):
    pass


def valid_selection(year, round_number):
    if type(year) is not int or not 2018 <= year <= MAX_YEAR:
        raise ValueError(f'Season must be between 2018 and {MAX_YEAR}.')
    if type(round_number) is not int or not 1 <= round_number <= 30:
        raise ValueError('Race round must be an integer from 1 to 30.')


def fetch_json(url):
    if not url.startswith(('https://api.jolpi.ca/ergast/f1/', 'https://api.openf1.org/v1/', 'https://f1archive.org/api/v1/')):
        raise ValueError('Unsupported data provider.')
    try:
        with urlopen(Request(url,headers={'User-Agent':'WhatIf/2.0 non-commercial research'}),timeout=25) as response:
            raw=response.read(12_000_001)
        if len(raw)>12_000_000:raise DataUnavailable('Provider response exceeded the data limit.')
        return json.loads(raw)
    except Exception as exc:
        raise DataUnavailable('Historical provider could not be reached. Retry shortly or use the cached reference.') from exc


@lru_cache(maxsize=12)
def catalog(year):
    valid_selection(year,1)
    url=f'https://api.jolpi.ca/ergast/f1/{year}/races.json?limit=100'
    rows=fetch_json(url)['MRData']['RaceTable']['Races']
    today=datetime.now(timezone.utc).date().isoformat()
    return {'year':year,'source':url,'races':[{'round':int(r['round']),'name':r['raceName'],
        'circuit':r['Circuit']['circuitName'],'circuit_id':r['Circuit']['circuitId'],'date':r['date'],'completed':r['date']<today} for r in rows]}


def number(value):
    try:
        v=float(value)
        return v if math.isfinite(v) else None
    except (ValueError,TypeError):return None


def seconds(value):
    try:return number(value.total_seconds())
    except (AttributeError,ValueError,TypeError):return None


def normalize_fastf1(session, meta):
    """Normalize public Session/Laps fields; endpoints share one session clock."""
    drivers=[]
    for _,r in session.results.iterrows():
        n=number(r.get('DriverNumber'))
        if n is not None:drivers.append({'number':int(n),'name':str(r.get('FullName') or r.get('Abbreviation') or int(n)),
            'code':str(r.get('Abbreviation') or int(n)),'team':str(r.get('TeamName') or '')})
    laps=[]
    for _,r in session.laps.iterrows():
        n,lap=number(r.get('DriverNumber')),number(r.get('LapNumber'))
        if n is None or lap is None:continue
        laps.append({'driver':int(n),'lap':int(lap),'duration':seconds(r.get('LapTime')),
            'crossing':seconds(r.get('Time')),'start':seconds(r.get('LapStartTime')),
            'pit_in':seconds(r.get('PitInTime')),'pit_out':seconds(r.get('PitOutTime')),
            'stint':number(r.get('Stint')),'compound':str(r.get('Compound') or 'UNKNOWN'),
            'tyre_life':number(r.get('TyreLife')),'track_status':str(r.get('TrackStatus') or ''),
            'accurate':str(r.get('IsAccurate'))=='True','generated':str(r.get('FastF1Generated'))=='True',
            'deleted':str(r.get('Deleted'))=='True'})
    try:weather=[{'time':seconds(r['Time']),'rainfall':str(r.get('Rainfall'))=='True',
        'track_temp':number(r.get('TrackTemp')),'air_temp':number(r.get('AirTemp')),'wind_speed':number(r.get('WindSpeed'))}
        for _,r in session.weather_data.iterrows() if seconds(r.get('Time')) is not None]
    except Exception:weather=[]
    return {**meta,'schema':SCHEMA,'provider':'FastF1','drivers':drivers,'laps':laps,'weather':weather,
        'track_status_available':any(r['track_status'] for r in laps),
        'sources':[{'label':'FastF1 timing archive and field definitions','url':'https://docs.fastf1.dev/data_reference/index.html'},
                   {'label':'Race catalog and results','url':f'https://api.jolpi.ca/ergast/f1/{meta["year"]}/{meta["round"]}/results.json'}]}


def load_openf1(meta):
    """Recent-session fallback when the underlying FastF1 archive is unavailable."""
    import time
    sessions=fetch_json(f'https://api.openf1.org/v1/sessions?year={meta["year"]}&session_name=Race')
    matches=[s for s in sessions if str(s.get('date_start',''))[:10]==meta['date']]
    if len(matches)!=1:raise DataUnavailable('No unambiguous OpenF1 race session matches this calendar date.')
    key=matches[0]['session_key'];base=f'https://api.openf1.org/v1/'
    def get(endpoint):
        time.sleep(2.1)  # Historical provider limit: no burst of session requests.
        return fetch_json(f'{base}{endpoint}?session_key={key}')
    drivers=get('drivers');raw_laps=get('laps');stints=get('stints');pits=get('pit');controls=get('race_control');weather=get('weather')
    def ts(v):
        try:return datetime.fromisoformat(v.replace('Z','+00:00')).timestamp()
        except (TypeError,ValueError,AttributeError):return None
    origin=ts(matches[0]['date_start'])
    # Conservatively carry SC/VSC/red-flag state across laps; a deployment message
    # is not merely a flag on its first lap. Unlocated neutralization blocks status coverage.
    restricted=set();active=None;unlocated=False
    max_lap=max((r['lap_number'] for r in raw_laps),default=1)
    for control in sorted(controls,key=lambda c:c.get('date','')):
        text=str(control.get('message','')).upper();flag=control.get('flag');n=control.get('lap_number')
        neutral_start=flag=='RED' or ('SAFETY CAR' in text and 'DEPLOYED' in text)
        neutral_end=flag=='GREEN' or ('SAFETY CAR' in text and ('IN THIS LAP' in text or 'ENDING' in text))
        if neutral_start:
            if type(n) is not int:unlocated=True
            else:active=n if active is None else min(active,n)
        if neutral_end and active is not None:
            if type(n) is not int:unlocated=True
            else:restricted.update(range(active,n+2));active=None
        if flag in ('YELLOW','DOUBLE YELLOW','RED'):
            if type(n) is int:restricted.add(n)
            else:unlocated=True
    if active is not None:restricted.update(range(active,max_lap+1))
    laps=[]
    for r in raw_laps:
        d,n=r['driver_number'],r['lap_number'];start=ts(r.get('date_start'));duration=number(r.get('lap_duration'))
        stint=next((s for s in stints if s['driver_number']==d and s['lap_start']<=n<=s['lap_end']),{})
        stop=next((p for p in pits if p['driver_number']==d and p.get('lap_number')==n),{})
        # OpenF1 does not provide the same accuracy flags as FastF1.
        # Leave that provenance difference visible; don't fabricate an accuracy flag.
        neutral=n in restricted
        laps.append({'driver':d,'lap':n,'duration':duration,'crossing':None if start is None or duration is None else start+duration-origin,
          'start':None if start is None else start-origin,'pit_in':None,'pit_out':None,
          'pit_marker':bool(stop),'pit_lane_seconds':number(stop.get('lane_duration',stop.get('pit_duration'))),
          'stint':stint.get('stint_number'),'compound':stint.get('compound','UNKNOWN'),
          'tyre_life':None if not stint else n-stint['lap_start']+(number(stint.get('tyre_age_at_start',0)) or 0)+1,
          'track_status':'4' if neutral else '1' if controls else '', 'accurate':None,'generated':False})
    return {**meta,'schema':SCHEMA,'provider':'OpenF1','session_key':key,
        'drivers':[{'number':d['driver_number'],'name':d.get('full_name',str(d['driver_number'])), 'code':d.get('name_acronym',str(d['driver_number'])),'team':d.get('team_name','')} for d in drivers],
        'laps':laps,'weather':[{'time':ts(w['date'])-origin,'rainfall':bool(w.get('rainfall')),
            'track_temp':number(w.get('track_temperature')),'air_temp':number(w.get('air_temperature')),'wind_speed':number(w.get('wind_speed'))}
            for w in weather if ts(w.get('date')) is not None],
        'track_status_available':bool(controls) and not unlocated,'sources':[{'label':e.replace('_',' ').title()+' · OpenF1','url':f'{base}{e}?session_key={key}'} for e in ('laps','pit','stints','race_control','weather')]}


def load_f1archive(meta):
    """Public, read-only archive fallback; nanosecond fields share one session clock."""
    import re
    season=fetch_json(f'https://f1archive.org/api/v1/seasons/{meta["year"]}')
    event=next((e for e in season['events'] if e.get('round')==meta['round'] and not e.get('is_testing')),None)
    if not event or not re.fullmatch(r'[a-z0-9-]{1,80}',event.get('slug','')):
        raise DataUnavailable('No matching event in the public F1Archive calendar.')
    base=f'https://f1archive.org/api/v1/sessions/{meta["year"]}/{event["slug"]}/race'
    info=fetch_json(base)
    if info.get('event_round')!=meta['round'] or info.get('status')!='archived':
        raise DataUnavailable('F1Archive session is missing or not yet archived.')
    raw=fetch_json(base+'/laps');weather=fetch_json(base+'/weather')
    if not isinstance(raw,list) or len(raw)>5000:raise DataUnavailable('Unexpected archive lap response.')
    def ns(v):
        value=number(v);return None if value is None else value/1_000_000_000
    pit_laps={}
    for r in raw:
        d=int(r['driver'])
        if r.get('pit_in_ns') is not None:pit_laps.setdefault(d,[]).append(r['lap'])
    laps=[]
    for r in raw:
        d=int(r['driver']);n=int(r['lap'])
        laps.append({'driver':d,'lap':n,'duration':ns(r.get('lap_time_ns')),'crossing':ns(r.get('end_ns')),
          'start':ns(r.get('start_ns')),'pit_in':ns(r.get('pit_in_ns')),'pit_out':ns(r.get('pit_out_ns')),
          'stint':1+sum(p<n for p in pit_laps.get(d,[])), 'compound':r.get('compound') or 'UNKNOWN',
          'tyre_life':number(r.get('tyre_age')),'track_status':r.get('track_status') or '',
          'accurate':r.get('is_accurate'),'generated':bool(r.get('generated',False)),'deleted':bool(r.get('deleted',False))})
    return {**meta,'schema':SCHEMA,'provider':'F1Archive',
      'provider_note':'FastF1 archive unavailable. Loaded publicly archived timing; source fields and nanosecond clock preserved.',
      'drivers':[{'number':int(d['number']),'name':d.get('full_name',d['number']),'code':d.get('abbreviation',d['number']),'team':d.get('team_name','')} for d in info['drivers']],
      'laps':laps,'weather':[{'time':ns(w['ts_ns']),'rainfall':bool(w.get('rainfall')),
          'track_temp':number(w.get('track_temp_c')),'air_temp':number(w.get('air_temp_c')),'wind_speed':number(w.get('wind_speed_ms'))}
          for w in weather if ns(w.get('ts_ns')) is not None],
      'track_status_available':any(r['track_status'] for r in laps),
      'sources':[{'label':label+' · F1Archive','url':url} for label,url in [('Session and driver metadata',base),('Lap timing and tyres',base+'/laps'),('Weather',base+'/weather'),('Source conventions','https://f1archive.org/docs')]]}


def cached_session(year, round_number):
    valid_selection(year,round_number)
    return _session(year,round_number)


@lru_cache(maxsize=4)
def _session(year, round_number):
    with INGEST_LOCK:
        CACHE_DIR.mkdir(parents=True,exist_ok=True)
        target=CACHE_DIR/f'{year}-{round_number}.json'
        if target.is_file():
            try:
                data=json.loads(target.read_text())
                if data.get('schema')==SCHEMA and data.get('year')==year and data.get('round')==round_number:return data
            except (ValueError,OSError):pass
        race=next((r for r in catalog(year)['races'] if r['round']==round_number),None)
        if not race or not race['completed']:raise DataUnavailable('Only completed races with published observations can be loaded.')
        meta={**race,'year':year,'retrieved_at':datetime.now(timezone.utc).isoformat()}
        try:
            import fastf1
            # Raw provider cache lives only for this ingestion; normalized sessions are bounded below.
            with tempfile.TemporaryDirectory(prefix='what-if-fastf1-') as raw_cache:
                fastf1.Cache.enable_cache(raw_cache)
                session=fastf1.get_session(year,round_number,'R')
                session.load(laps=True,telemetry=False,weather=True,messages=True)
                data=normalize_fastf1(session,meta)
            if len(data['laps'])<20:raise DataUnavailable('FastF1 returned no usable timing series.')
        except Exception as exc:
            logging.warning('race_provider_failed year=%s round=%s exception_type=%s',year,round_number,type(exc).__name__)
            try:
                if year>=2023:
                    try:
                        data=load_openf1(meta)
                        data['provider_note']='FastF1 archive unavailable; OpenF1 fallback. Lap accuracy flags unavailable.'
                    except Exception:
                        data=load_f1archive(meta)
                else:data=load_f1archive(meta)
            except Exception as fallback_exc:
                raise DataUnavailable('Historical timing providers could not load this session. No observation was invented; retry or choose another race.') from fallback_exc
        if len(data['laps'])>5000:raise DataUnavailable('Session exceeds the bounded ingestion size.')
        semantic={k:data[k] for k in ('year','round','provider','drivers','laps','weather','track_status_available')}
        data['sha256']=hashlib.sha256(json.dumps(semantic,sort_keys=True,allow_nan=False).encode()).hexdigest()
        target.write_text(json.dumps(data,allow_nan=False))
        for p in sorted(CACHE_DIR.glob('*.json'),key=lambda p:p.stat().st_mtime)[:-12]:p.unlink()
        return data


def session_summary(data):
    summary={k:data.get(k) for k in ('year','round','name','date','circuit','circuit_id','provider','provider_note','sha256','retrieved_at')}
    summary['drivers']=[{**d,'stops':sorted(r['lap'] for r in data['laps'] if r['driver']==d['number'] and is_stop(r))} for d in data['drivers']]
    return summary


def fit_stint(rows,origin):
    # Fixed chronological holdout split; no model selection on held-out errors.
    rows=sorted(rows,key=lambda r:r['lap'])
    if len(rows)<6:return None
    held=rows[::4];training=[r for r in rows if r not in held]
    if len(training)<4 or len(held)<2:return None
    xs=[r['lap']-origin for r in training];ys=[r['duration'] for r in training]
    mx,my=statistics.mean(xs),statistics.mean(ys);den=sum((x-mx)**2 for x in xs)
    if den==0:return None
    slope=sum((x-mx)*(y-my) for x,y in zip(xs,ys))/den
    intercept=my-slope*mx
    errors=[{'lap':r['lap'],'observed':r['duration'],'predicted':intercept+slope*(r['lap']-origin),
        'error':intercept+slope*(r['lap']-origin)-r['duration']} for r in held]
    return {'intercept':intercept,'slope':slope,'origin':origin,'training_laps':[r['lap'] for r in training],'heldout':errors}


def is_stop(row):return row.get('pit_in') is not None or row.get('pit_marker') is True


def prepare_case(data,driver,rival,pit_lap=None):
    if type(driver) is not int or type(rival) is not int or driver==rival:raise ValueError('Choose two different drivers.')
    names={d['number']:d for d in data['drivers']}
    if driver not in names or rival not in names:raise ValueError('Driver is not in the selected race.')
    laps={d:{r['lap']:r for r in data['laps'] if r['driver']==d} for d in (driver,rival)}
    stops=sorted(n for n,r in laps[driver].items() if is_stop(r))
    if not stops:raise DataUnavailable('No observed pit stop is available for this driver.')
    if pit_lap is None:pit_lap=stops[0]
    if type(pit_lap) is not int or pit_lap not in stops:raise ValueError('Choose one of the driver’s observed pit laps.')
    p=pit_lap;before=laps[driver].get(p);after=laps[driver].get(p+1)
    previous=max([0]+[s for s in stops if s<p]);following=min([max(laps[driver])+1]+[s for s in stops if s>p])
    low=max(previous+3,p-2,3);high=min(following-2,p+2)
    common=[n for n in range(p+1,min(following-1,p+7)+1) if all(n in laps[d] and number(laps[d][n].get('crossing')) is not None and number(laps[d][n].get('duration')) is not None for d in laps)]
    # Require a contiguous before/after trace, not interpolated missing crossings.
    start=max(previous+1,p-6,1)
    horizon=next((n for n in (p+4,p+3,p+2,p+1) if n in common),None)
    end=horizon or p+1
    complete=all(n in laps[d] and number(laps[d][n].get('crossing')) is not None and number(laps[d][n].get('duration')) is not None and laps[d][n]['duration']>0 and not laps[d][n].get('generated') and (laps[d][n].get('accurate') is not False or is_stop(laps[d][n]) or laps[d][n].get('pit_out') is not None) for d in laps for n in range(start,end+1))
    window=[r for rows in laps.values() for n,r in rows.items() if min(low,p)<=n<=max(high+1,end)]
    track_known=data.get('track_status_available') and all(r.get('track_status') for r in window)
    neutral=any(any(c not in '1' for c in r['track_status']) for r in window if r.get('track_status'))
    rain=any(w['rainfall'] and before and after and before.get('start') is not None and before['start']-300<=w['time']<=max(r['crossing'] or 0 for r in window)+120 for w in data.get('weather',[]))
    dry=before and after and before['compound'] in ('SOFT','MEDIUM','HARD','SUPERSOFT','ULTRASOFT','HYPERSOFT') and after['compound'] in ('SOFT','MEDIUM','HARD','SUPERSOFT','ULTRASOFT','HYPERSOFT')
    def clean(r):return r['duration'] is not None and r['duration']>0 and r.get('accurate') is not False and not r.get('generated') and r['track_status']=='1' and not is_stop(r) and r.get('pit_out') is None and r['lap'] not in (p+1,previous+1,1)
    pre_rows=[r for n,r in laps[driver].items() if previous+1<=n<p and before and r.get('stint')==before.get('stint') and clean(r)]
    post_rows=[r for n,r in laps[driver].items() if p+1<n<following and after and r.get('stint')==after.get('stint') and clean(r)]
    pre=fit_stint(pre_rows,previous+1);post=fit_stint(post_rows,p+1)
    reasons=[]
    if not complete or not horizon:reasons.append('Lap timings are missing or have gaps around this stop.')
    if not track_known:reasons.append('Track-status data is missing around this stop.')
    if neutral:reasons.append('A yellow flag, safety car, VSC or red flag occurred in the laps being analyzed.')
    if rain or not dry:reasons.append('The model needs dry running. Rain was recorded, or a tyre compound is wet or unknown.')
    duration_ok=not reasons
    timing_reasons=list(reasons)
    if not pre or not post:timing_reasons.append('Pit timing needs at least six clean laps in each stint next to the stop, including separate training and test laps.')
    if low>p or high<p or high-low<1:timing_reasons.append('There aren’t enough laps between the surrounding stops to test a different pit lap.')
    if pre and post and any(abs(f['slope'])>.75 for f in (pre,post)):timing_reasons.append('Lap pace changes too sharply for this model: more than 0.75 s per lap.')
    held=(pre['heldout']+post['heldout']) if pre and post else []
    mae=statistics.mean(abs(r['error']) for r in held) if held else None
    if mae is not None and mae>1.5:timing_reasons.append('Mean lap-time error on test laps exceeds the 1.5 s limit.')
    lane=before.get('pit_lane_seconds') if before else None
    if lane is None and before and after and before.get('pit_in') is not None and after.get('pit_out') is not None:
        lane=after['pit_out']-before['pit_in']
    report={'provider':data['provider'],'source_sha256':data.get('sha256'),'driver':names[driver]['name'],'rival':names[rival]['name'],
      'pit_lap':p,'window':[start,end],'candidate_window':[low,min(high,end-1)],'available_checkpoints':[n for n in common if n<=end],
      'capabilities':{'search_pit_duration':{'supported':duration_ok,'reasons':reasons},'search_pit_timing':{'supported':not timing_reasons,'reasons':timing_reasons}},
      'counts':{'driver_laps':len(laps[driver]),'rival_laps':len(laps[rival]),'pre_clean_laps':len(pre_rows),'post_clean_laps':len(post_rows),'heldout_laps':len(held)},
      'warnings':['The other driver’s strategy and recorded traffic effects stay unchanged.','Pit duration changes total pit-lane time. A separate stationary stop time isn’t available.']+(['Weather data is missing. Dry tyres alone don’t establish that conditions were dry.'] if not data.get('weather') else [])+(['OpenF1 doesn’t include FastF1’s lap-accuracy flag.'] if data['provider']=='OpenF1' else [])}
    case_id=f'f1-{data["year"]}-{data["round"]}-{driver}-{rival}-p{p}-'+data.get('sha256','fixture')[:12]
    case={'id':case_id,'session':data,'laps':laps,'driver_info':names[driver],'rival_info':names[rival], 'pit':p,'start':start,'horizon':end,
        'min_pit_lap':min(low,p),'max_pit_lap':max(p,min(high,end-1)), 'pre':pre,'post':post,'lane':lane,'audit':report,
        'validation':{'training':{'before':pre,'after':post},'heldout':held,'heldout_mae_seconds':mae,
          'heldout_rmse_seconds':math.sqrt(statistics.mean(r['error']**2 for r in held)) if held else None,
          'heldout_max_absolute_error_seconds':max((abs(r['error']) for r in held),default=None),
          'baseline_max_error_seconds':0.0,'baseline_tolerance_seconds':.001,
          'warning':'Identity replay is exact by construction. Held-out pace error is not counterfactual validation.'}}
    with CASE_LOCK:
        CASES[case_id]=case;CASES.move_to_end(case_id)
        while len(CASES)>32:CASES.popitem(last=False)
    return case


def get_case(case_id):
    with CASE_LOCK:
        case=CASES.get(case_id)
        if case:CASES.move_to_end(case_id);return case
    # Recover immutable case identity after a different Cloud Run instance/cold start.
    import re
    match=re.fullmatch(r'f1-(\d{4})-(\d{1,2})-(\d{1,3})-(\d{1,3})-p(\d{1,3})-([a-f0-9]{12})',case_id) if isinstance(case_id,str) else None
    if not match:raise ValueError('Unknown race context. Load the selected pair again.')
    y,r,d,v,p=map(int,match.groups()[:5]);data=cached_session(y,r)
    # Provider retrieval timestamp is not part of semantic identity; compare data content below.
    case=prepare_case(data,d,v,p)
    if case['id']!=case_id:raise ValueError('Race snapshot changed. Reload and review the data before analysis.')
    return case
