"""Recorded race context, isolated from counterfactual calculations.

All replay fields come from one F1Archive session clock. Spatial interpolation is
only a display aid across gaps <=2 seconds, never an input to the race model.
"""
from __future__ import annotations
import hashlib
import json
import math
import re
from functools import lru_cache
from pathlib import Path
from urllib.request import Request, urlopen

from app.race_data import DataUnavailable, fetch_json, is_stop, number, prepare_case, valid_selection
from app.pit_geometry import pit_route, pit_windows

ROOT = Path(__file__).resolve().parents[1]
NS = 1_000_000_000


def eligible_rivals(session, driver, pit_lap):
    names = {d['number']:d for d in session['drivers']}
    if type(driver) is not int or driver not in names:
        raise ValueError('Choose a driver in this race.')
    stops = sorted(r['lap'] for r in session['laps'] if r['driver']==driver and is_stop(r))
    if type(pit_lap) is not int or pit_lap not in stops:
        raise ValueError('Choose an observed pit stop for this driver.')
    eligible, blocked = [], []
    for rival, info in names.items():
        if rival==driver:continue
        case=prepare_case(session,driver,rival,pit_lap)
        caps=case['audit']['capabilities']
        supported=[tool for tool,report in caps.items() if report['supported']]
        h=case['horizon'];a=case['laps'][driver].get(h,{}).get('crossing');b=case['laps'][rival].get(h,{}).get('crossing')
        gap=a-b if number(a) is not None and number(b) is not None else None
        row={**info,'tools':supported,'checkpoint':h,'crossing_gap':gap,
             'reasons':list(dict.fromkeys(reason for cap in caps.values() for reason in cap['reasons']))}
        (eligible if supported else blocked).append(row)
    eligible.sort(key=lambda d:abs(d['crossing_gap']) if d['crossing_gap'] is not None else math.inf)
    return {'driver':driver,'pit_lap':pit_lap,'eligible':eligible,'blocked':blocked,
            'recommended':eligible[0]['number'] if eligible else None,
            'note':'Eligibility is for the local analysis window. Checkpoint gaps are common-lap crossing gaps, not current spatial separation.'}


@lru_cache(maxsize=8)
def archive_session(year, round_number):
    valid_selection(year,round_number)
    season=fetch_json(f'https://f1archive.org/api/v1/seasons/{year}')
    event=next((e for e in season['events'] if e.get('round')==round_number and not e.get('is_testing')),None)
    if not event or not re.fullmatch(r'[a-z0-9-]{1,80}',event.get('slug','')):
        raise DataUnavailable('No matching archived race replay.')
    base=f'https://f1archive.org/api/v1/sessions/{year}/{event["slug"]}/race'
    info=fetch_json(base)
    if info.get('event_round')!=round_number or info.get('year')!=year or info.get('status')!='archived':
        raise DataUnavailable('Recorded replay is not archived for this selection.')
    return base,info


def _seconds(value):
    value=number(value)
    return None if value is None else value/NS


def bounded_columnar(raw, start, end, *, positions=False):
    """Trim aligned source columns, retaining only PAST classification updates.

    Coordinates are sampled at most twice per second, with a 400-row cap per car.
    Classification retains the preceding update, preserving its real timestamp.
    """
    output={}
    fields=('x','y') if positions else ('position','gap_to_leader','gap_to_car_ahead')
    drivers=raw.get('drivers',{})
    if not isinstance(drivers,dict) or len(drivers)>26:raise DataUnavailable('Unexpected replay field size.')
    for driver, series in drivers.items():
        if not re.fullmatch(r'\d{1,3}',str(driver)):continue
        ts=series.get('ts_ns',[])
        if len(ts)>30000 or any(len(series.get(f,[]))!=len(ts) for f in fields):
            raise DataUnavailable('Replay columns are not aligned.')
        selected=[];previous=None;last=-math.inf
        for i,t in enumerate(ts):
            t=_seconds(t)
            if t is None:continue
            if t<last:raise DataUnavailable('Replay timestamps are not ordered.')
            last=t
            if t<start:previous=i;continue
            if t>end:break
            if positions and selected and t-_seconds(ts[selected[-1]])<.5:continue
            selected.append(i)
        if not positions and previous is not None:selected.insert(0,previous)
        if len(selected)>(400 if positions else 2000):raise DataUnavailable('Replay exceeds its bounded sample count.')
        rows=[]
        for i in selected:
            values=[series[f][i] for f in fields]
            if positions and any(number(v) is None for v in values):continue
            rows.append([round(_seconds(ts[i]),6),*values])
        if rows:output[str(driver)]=rows
    return output


@lru_cache(maxsize=8)
def archive_intervals(base):
    return fetch_json(base+'/intervals')


@lru_cache(maxsize=8)
def archive_laps(base):
    rows=fetch_json(base+'/laps')
    if not isinstance(rows,list) or len(rows)>4000:
        raise DataUnavailable('Unexpected field lap series.')
    return rows


@lru_cache(maxsize=16)
def replay(year, round_number, driver, pit_lap):
    valid_selection(year,round_number)
    if type(driver) is not int or not 1<=driver<=999 or type(pit_lap) is not int or not 1<=pit_lap<=150:
        raise ValueError('Invalid replay driver or pit lap.')
    base,info=archive_session(year,round_number)
    if str(driver) not in {str(d['number']) for d in info.get('drivers',[])}:
        raise ValueError('Replay driver is not in this race.')
    field_laps=archive_laps(base)
    raw_laps=[r for r in field_laps if str(r.get('driver'))==str(driver)]
    before=next((r for r in raw_laps if r.get('lap')==pit_lap and r.get('pit_in_ns') is not None),None)
    after=next((r for r in raw_laps if r.get('lap')==pit_lap+1 and r.get('pit_out_ns') is not None),None)
    if before is None or after is None:
        raise DataUnavailable('Exact pit entry and exit timestamps are missing in the replay source.')
    entry,exit=_seconds(before['pit_in_ns']),_seconds(after['pit_out_ns'])
    if entry is None or exit is None or not 0<exit-entry<=110:
        raise DataUnavailable('Pit entry/exit window is outside replay limits.')
    start=max(0,entry-30);end=exit+35
    if end-start>180:raise DataUnavailable('Replay window exceeds 180 seconds.')
    track=fetch_json(base+'/track')
    xs,ys=track.get('x',[]),track.get('y',[])
    if len(xs)!=len(ys) or not 20<=len(xs)<=20000 or any(number(v) is None for v in xs+ys):
        raise DataUnavailable('Recorded track geometry is unavailable.')
    pos_url=base+f'/positions?from_ns={int(start*NS)}&to_ns={int(end*NS)}'
    positions=bounded_columnar(fetch_json(pos_url),start,end,positions=True)
    intervals=bounded_columnar(archive_intervals(base),start,end)
    if not positions:raise DataUnavailable('No recorded car coordinates exist in this window.')
    points=list(map(list,zip(xs,ys)))
    route=pit_route(points,positions.get(str(driver),[]),entry,exit,base.split('/')[-2])
    drivers=[{'number':int(d['number']),'name':d.get('full_name',d['number']),
              'code':d.get('abbreviation',d['number']),'team':d.get('team_name',''),
              'color':color(d.get('team_colour'))} for d in info.get('drivers',[])[:26]]
    answer={'provider':'F1Archive','kind':'recorded','year':year,'round':round_number,'driver':driver,'pit_lap':pit_lap,
            'start':start,'end':end,'pit_entry':entry,'pit_exit':exit,'stream_start_utc':info.get('stream_start_utc'),
            'drivers':drivers,'track':{'points':points,'corners':track.get('corners',[]),'source':track.get('source')},
            'pit_route':route,'pit_windows':pit_windows(field_laps,start,end),
            'positions':positions,'classification':intervals,
            'columns':{'positions':['session_seconds','x','y'],'classification':['session_seconds','position','gap_to_leader','gap_to_car_ahead']},
            'notes':['Recorded car positions are approximate. Movement is interpolated only between samples no more than 2 seconds apart.',
                     'Running order uses the latest recorded update at that point in the replay. The Age column shows how old each update is.',
                     'The pit route uses recorded positions. Road widths and Yas Marina’s tunnel depth are illustrative rather than surveyed measurements.',
                     'Every driver uses the same 2026 display car. The selected cars are enlarged for visibility. Chassis and sponsors aren’t specific to the historical race.',
                     'The replay shows the recorded race. What-if results change the timing calculation, rather than the cars’ paths or the other driver’s strategy.'],
            'sources':[{'label':'Recorded session', 'url':base},{'label':'Car coordinates','url':pos_url},
                       {'label':'Running order and gaps','url':base+'/intervals'},{'label':'Field pit timestamps','url':base+'/laps'},
                       {'label':'Track geometry','url':base+'/track'}]}
    if route.get('underpass'):
        answer['sources'].append({'label':'Yas Marina tunnel reference','url':route['underpass']['reference']})
    answer['sha256']=hashlib.sha256(json.dumps(answer,sort_keys=True,allow_nan=False).encode()).hexdigest()
    return answer


def color(value):
    value=str(value or '').lstrip('#')
    return '#'+value.upper() if re.fullmatch(r'[a-fA-F0-9]{6}',value) else '#97A9B5'


@lru_cache(maxsize=1)
def tracks():
    return json.loads((ROOT/'data/tracks.json').read_text())


def fallback_track(session):
    """A geographic outline is never used to place cars from a different frame."""
    aliases={'albert_park':'au-1953','bahrain':'bh-2002','shanghai':'cn-2004','catalunya':'es-1991','monaco':'mc-1929',
      'villeneuve':'ca-1978','ricard':'fr-1969','red_bull_ring':'at-1969','silverstone':'gb-1948','hockenheimring':'de-1932',
      'hungaroring':'hu-1986','spa':'be-1925','monza':'it-1922','marina_bay':'sg-2008','sochi':'ru-2014','suzuka':'jp-1962',
      'americas':'us-2012','rodriguez':'mx-1962','interlagos':'br-1940','yas_marina':'ae-2009','imola':'it-1953',
      'nurburgring':'de-1927','portimao':'pt-2008','mugello':'it-1914','istanbul':'tr-2005','zandvoort':'nl-1948',
      'jeddah':'sa-2021','miami':'us-2022','losail':'qa-2004','baku':'az-2016','vegas':'us-2023','madring':'es-2026'}
    data=tracks();key=aliases.get(session.get('circuit_id'))
    track=next((t for t in data['tracks'] if t['id']==key),None)
    if not track:
        circuit=session.get('circuit','').lower()
        track=next((t for t in data['tracks'] if t['location'].lower() in circuit or t['name'].lower() in circuit),None)
    if not track:return None
    coordinates=track['coordinates']
    # Longitude scaled by latitude, keeping aspect ratio at the circuit.
    latitude=sum(p[1] for p in coordinates)/len(coordinates)
    return {'points':[[p[0]*math.cos(math.radians(latitude)),p[1]] for p in coordinates],
            'name':track['name'],'source':data['source'],'license':data['license'],
            'note':data['note'],'kind':'geographical_outline'}


@lru_cache(maxsize=1)
def car_asset():
    manifest=json.loads((ROOT/'data/car_asset.json').read_text())
    local=ROOT/'static/assets/car.glb.gz'
    if local.is_file():raw=local.read_bytes()
    else:
        # Immutable public asset, pinned by commit AND content digest. No user URL.
        url=manifest['url']
        if not re.fullmatch(r'https://raw\.githubusercontent\.com/pendyal1/butterfly-lap/[a-f0-9]{40}/static/assets/car\.glb\.gz',url):
            raise DataUnavailable('Invalid car asset manifest.')
        try:
            with urlopen(Request(url,headers={'User-Agent':'ButterflyLap/3.0'}),timeout=20) as response:
                raw=response.read(8_000_001)
        except Exception as exc:raise DataUnavailable('Display car unavailable; simplified cars remain usable.') from exc
    if len(raw)>8_000_000 or hashlib.sha256(raw).hexdigest()!=manifest['sha256']:
        raise DataUnavailable('Display car checksum mismatch.')
    return raw
