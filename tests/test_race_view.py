import copy
import json
import unittest
from unittest.mock import patch
from app.race_data import DataUnavailable
from app.race_view import bounded_columnar, eligible_rivals, replay, archive_session, archive_laps, car_asset, fallback_track
from app.server import dispatch, GLOBAL_CALLS, RATE
from test_race_pipeline import fixture


def replay_fixture(driver=5,rival=44,pit=17):
    return {'kind':'recorded','provider':'SYNTHETIC TEST FIXTURE','year':2018,'round':2,'driver':driver,'pit_lap':pit,
      'start':100,'end':160,'pit_entry':120,'pit_exit':140,
      'drivers':[{'number':driver,'name':'Driver A','code':'AAA','team':'Red test team','color':'#EF2345'},
                 {'number':rival,'name':'Driver B','code':'BBB','team':'Blue test team','color':'#249BFF'}],
      'track':{'points':[[50*__import__('math').cos(i/40*2*__import__('math').pi),30*__import__('math').sin(i/40*2*__import__('math').pi)] for i in range(41)]},
      'positions':{str(d):[[100+i,50*__import__('math').cos((i+offset)/60*2*__import__('math').pi),30*__import__('math').sin((i+offset)/60*2*__import__('math').pi)] for i in range(61)] for d,offset in [(driver,0),(rival,5)]},
      'classification':{str(driver):[[99,2,'+1.2','+1.2'],[135,1,'LAP 17','']],str(rival):[[99,1,'LAP 17',''],[135,2,'+0.5','+0.5']]},
      'sources':[],'notes':['Clearly synthetic browser fixture; never packaged as historical data.']}


class RaceViewTests(unittest.TestCase):
    def setUp(self):
        replay.cache_clear();archive_session.cache_clear();archive_laps.cache_clear();RATE.clear();GLOBAL_CALLS.clear()

    def test_rivals_only_supported_pairs_and_nearest_recommendation(self):
        data=fixture();result=eligible_rivals(data,5,17)
        self.assertEqual(result['recommended'],44)
        self.assertEqual(result['eligible'][0]['tools'],['search_pit_duration','search_pit_timing'])
        self.assertAlmostEqual(result['eligible'][0]['crossing_gap'],.525)
        broken=copy.deepcopy(data);broken['laps']=[r for r in broken['laps'] if not(r['driver']==44 and r['lap']==20)]
        result=eligible_rivals(broken,5,17)
        self.assertFalse(result['eligible']);self.assertTrue(result['blocked'][0]['reasons'])

    def test_rival_driver_and_stop_validation(self):
        for d,p in [(True,17),(16,17),(5,True),(5,40)]:
            with self.assertRaises(ValueError):eligible_rivals(fixture(),d,p)

    def test_classification_retains_past_update_and_excludes_future(self):
        raw={'drivers':{'5':{'ts_ns':[90e9,120e9,160e9], 'position':[2,1,3],
            'gap_to_leader':['+1.2','LAP 1','+3.2'],'gap_to_car_ahead':['+1.2','','+1.4']}}}
        rows=bounded_columnar(raw,100,150)['5']
        self.assertEqual(rows,[[90,2,'+1.2','+1.2'],[120,1,'LAP 1','']])
        self.assertNotIn(160,[r[0] for r in rows])

    def test_position_columns_reject_misalignment_and_nonfinite(self):
        with self.assertRaises(DataUnavailable):bounded_columnar({'drivers':{'5':{'ts_ns':[100e9],'x':[],'y':[1]}}},100,110,positions=True)
        self.assertFalse(bounded_columnar({'drivers':{'5':{'ts_ns':[100e9],'x':[float('nan')],'y':[1]}}},100,110,positions=True))
        with self.assertRaises(DataUnavailable):bounded_columnar({'drivers':{'5':{'ts_ns':[101e9,100e9],'x':[1,2],'y':[1,2]}}},100,110,positions=True)

    def test_position_downsampling_and_time_bounds(self):
        ts=[(95+i*.1)*1e9 for i in range(201)]
        result=bounded_columnar({'drivers':{'5':{'ts_ns':ts,'x':list(range(201)),'y':list(range(201))}}},100,110,positions=True)['5']
        self.assertEqual(len(result),21);self.assertEqual(result[0][0],100);self.assertEqual(result[-1][0],110)

    def test_recorded_replay_shared_clock_and_pit_window(self):
        def get(url):
            if '/seasons/' in url:return {'events':[{'round':2,'slug':'bahrain'}]}
            if url.endswith('/race'):return {'year':2018,'event_round':2,'status':'archived','drivers':[{'number':'5','abbreviation':'VET','team_colour':'DC0000'}]}
            if url.endswith('/laps'):return [{'driver':'5','lap':17,'pit_in_ns':120e9},{'driver':'5','lap':18,'pit_out_ns':145e9}]
            if url.endswith('/track'):return {'x':list(range(21)),'y':list(range(21))}
            if '/positions?' in url:return {'drivers':{'5':{'ts_ns':[120e9,145e9],'x':[1,2],'y':[3,4]}}}
            if url.endswith('/intervals'):return {'drivers':{'5':{'ts_ns':[80e9,130e9,190e9],'position':[2,1,3],'gap_to_leader':['+1','','+3'],'gap_to_car_ahead':['+1','','+3']}}}
            raise AssertionError(url)
        with patch('app.race_view.fetch_json',side_effect=get):
            result=replay(2018,2,5,17)
        self.assertEqual((result['start'],result['end']),(90,180))
        self.assertEqual(result['pit_entry'],120);self.assertEqual(result['pit_exit'],145)
        self.assertEqual(result['positions']['5'][0],[120,1,3]);self.assertEqual(result['drivers'][0]['color'],'#DC0000')
        self.assertEqual(result['classification']['5'][-1][0],130)
        self.assertEqual(result['pit_windows']['5'],[[120,145]])
        self.assertEqual(result['pit_route']['status'],'unavailable')

    def test_replay_missing_source_does_not_create_car_locations(self):
        with patch('app.server.replay',side_effect=DataUnavailable('Missing coordinates')),patch('app.server.cached_session',return_value=fixture()):
            status,_,body=dispatch('POST','/api/replay',json.dumps({'year':2018,'round':2,'driver':5,'pit_lap':17}).encode())
        result=json.loads(body);self.assertEqual(status,200);self.assertEqual(result['kind'],'unavailable');self.assertNotIn('positions',result)

    def test_geographical_outline_download_and_car_digest(self):
        track=fallback_track({'circuit_id':'monza'});self.assertGreater(len(track['points']),20)
        self.assertEqual(track['license'],'MIT');self.assertGreater(len(car_asset()),4_000_000)

    def test_interactive_calls_do_not_consume_ai_budget(self):
        with patch('app.server.cached_session',return_value=fixture()):
            for _ in range(15):self.assertEqual(dispatch('POST','/api/rivals',json.dumps({'year':2018,'round':2,'driver':5,'pit_lap':17}).encode())[0],200)
        self.assertEqual(len(GLOBAL_CALLS),0)

class ReplayLoadingTests(unittest.TestCase):
    def setUp(self):
        RATE.clear();GLOBAL_CALLS.clear()
        self.body=json.dumps({'year':2018,'round':2,'driver':5,'pit_lap':17}).encode()

    def test_overlapping_load_is_retryable_and_does_not_spend_loading_quota(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Event
        started,release=Event(),Event()
        def load(*args):
            started.set()
            if not release.wait(3):raise RuntimeError('Test did not release the replay request')
            return replay_fixture()
        with patch('app.server.replay',side_effect=load),ThreadPoolExecutor(max_workers=1) as pool:
            first=pool.submit(dispatch,'POST','/api/replay',self.body,'replay-test')
            try:
                self.assertTrue(started.wait(2))
                status,_,body=dispatch('POST','/api/replay',self.body,'replay-test')
                self.assertEqual(status,429)
                self.assertEqual(json.loads(body)['code'],'replay_busy')
                self.assertEqual(json.loads(body)['retry_after'],1)
                self.assertEqual(len(RATE['replay-test:data']),1)
                self.assertEqual(len(GLOBAL_CALLS),0)
            finally:release.set()
            self.assertEqual(first.result(timeout=2)[0],200)
            self.assertEqual(dispatch('POST','/api/replay',self.body,'replay-test')[0],200)

    def test_loading_limit_is_distinct_and_releases_the_slot(self):
        from collections import deque
        import time
        RATE['limited:data']=deque([time.monotonic()]*60)
        with patch('app.server.replay',return_value=replay_fixture()) as load:
            status,_,body=dispatch('POST','/api/replay',self.body,'limited')
            self.assertEqual(status,429)
            self.assertEqual(json.loads(body)['code'],'replay_rate_limited')
            load.assert_not_called()
            RATE.clear()
            self.assertEqual(dispatch('POST','/api/replay',self.body,'limited')[0],200)
            load.assert_called_once()

    def test_invalid_replay_releases_the_slot_for_the_next_selection(self):
        with patch('app.server.replay',side_effect=[ValueError('Invalid replay driver or pit lap.'),replay_fixture()]):
            self.assertEqual(dispatch('POST','/api/replay',self.body,'invalid')[0],422)
            self.assertEqual(dispatch('POST','/api/replay',self.body,'valid')[0],200)

    def test_overlapping_race_lookup_is_retryable_without_spending_quota(self):
        from concurrent.futures import ThreadPoolExecutor
        from threading import Event
        started,release=Event(),Event()
        def load(*args):
            started.set()
            if not release.wait(3):raise RuntimeError('Test did not release the race lookup')
            return fixture()
        with patch('app.server.cached_session',side_effect=load),ThreadPoolExecutor(max_workers=1) as pool:
            first=pool.submit(dispatch,'POST','/api/session',self.body,'race-test')
            try:
                self.assertTrue(started.wait(2))
                status,_,body=dispatch('POST','/api/session',self.body,'race-test')
                self.assertEqual(status,429);self.assertEqual(json.loads(body)['code'],'race_busy')
                self.assertEqual(len(RATE['race-test:data']),1)
            finally:release.set()
            self.assertEqual(first.result(timeout=2)[0],200)
            self.assertEqual(dispatch('POST','/api/session',self.body,'race-test')[0],200)
