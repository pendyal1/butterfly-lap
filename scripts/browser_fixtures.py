"""Clearly synthetic offline browser fixtures, never packaged or used in production."""
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1]));sys.path.insert(0,str(Path(__file__).resolve().parents[1]/'tests'))
from test_race_pipeline import fixture
from test_modeling import nonlinear_fixture
p=Path('artifacts/test-data');p.mkdir(parents=True,exist_ok=True)
(p/'2018-2.json').write_text(json.dumps(fixture()))
f=fixture(2021,4,20,33,77)
next(r for r in f['laps'] if r['lap']==21)['track_status']='4'
(p/'2021-4.json').write_text(json.dumps(f))
(p/'2022-3.json').write_text(json.dumps(nonlinear_fixture()))

from test_race_view import replay_fixture
from app.pit_geometry import pit_route
from test_pit_geometry import route_fixture
r=replay_fixture();track,rows=route_fixture();r['track']={'points':track};r['positions']['5']=rows;r['pit_entry']=115;r['pit_exit']=140;r['pit_route']=pit_route(track,rows,115,140,'abu-dhabi');r['pit_windows']={'5':[[115,140]]}
(p/'replay-fixture.json').write_text(json.dumps(r))
