"""Refresh only the bounded historical snapshot; never runs during app requests."""
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

ROOT=Path(__file__).resolve().parents[1]
queries={**{f'{endpoint}{driver}':f'{endpoint}?session_key=9157&driver_number={driver}'
            for endpoint in ('laps','pit','stints') for driver in (16,55)},
         'race_control':'race_control?session_key=9157', 'weather':'weather?session_key=9157',
         'drivers55':'drivers?session_key=9157&driver_number=55'}
records=[]
for filename,query in queries.items():
    url='https://api.openf1.org/v1/'+query
    with urlopen(Request(url,headers={'User-Agent':'ButterflyLap/1.0 non-commercial research'}),timeout=30) as response:
        rows=json.load(response)
    if not isinstance(rows,list) or not rows:raise ValueError('Missing dataset: '+filename)
    data=json.dumps(rows,separators=(',',':')).encode()+b'\n'
    (ROOT/'data'/'raw'/(filename+'.json')).write_bytes(data)
    records.append({'file':'raw/'+filename+'.json','url':url,'records':len(rows),'sha256':hashlib.sha256(data).hexdigest()})
    time.sleep(2.1)  # Stay below OpenF1's 30 requests/minute historical limit.
(ROOT/'data'/'manifest.json').write_text(json.dumps({'session_key':9157,'fetched_at':datetime.now(timezone.utc).isoformat(),'records':records},indent=2)+'\n')
print('Refreshed snapshot. Review changes, regenerate validation, and rerun all tests before release.')
