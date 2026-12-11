"""Small single-origin HTTP app; local stdlib runner and Cloud Run function adapter."""
from __future__ import annotations

import json
import logging
import math
import importlib.metadata
import mimetypes
import os
import threading
import time
from collections import OrderedDict, defaultdict, deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs

from app.agent import AgentUnavailable, interpret, run_analysis
from app.model import ROOT, VERSION, Objective, case_for, dataset, robustness, search, trajectory
from app.race_data import MAX_YEAR, DataUnavailable, cached_session, catalog, prepare_case, session_summary
from app.race_view import car_asset, eligible_rivals, fallback_track, replay

STATIC = ROOT / 'static'
LOCK = threading.Lock()
SLOTS = threading.BoundedSemaphore(3)
DATA_SLOTS = threading.BoundedSemaphore(1)
REPLAY_SLOTS = threading.BoundedSemaphore(1)
RATE = defaultdict(deque)
CACHE = OrderedDict()
GLOBAL_CALLS = deque()


class RateLimited(Exception):
    def __init__(self, scope, retry_after):
        self.scope = scope
        self.retry_after = max(1, math.ceil(retry_after))


def reserve(key, data=False):
    now = time.monotonic()
    with LOCK:
        # Evict expired users, never erase active allowances when cardinality grows.
        for old_key in list(RATE):
            if not RATE[old_key] or RATE[old_key][-1] <= now - 600:
                del RATE[old_key]
        q = RATE[key]
        while q and q[0] <= now - 600:
            q.popleft()
        while GLOBAL_CALLS and GLOBAL_CALLS[0] <= now - 3600:
            GLOBAL_CALLS.popleft()
        waits=[]
        if len(q) >= (60 if data else 12):waits.append(('user',q[0]+600-now))
        if not data and len(GLOBAL_CALLS) >= 100:waits.append(('service',GLOBAL_CALLS[0]+3600-now))
        if waits:
            scope,wait=max(waits,key=lambda item:item[1])
            logging.warning('request_rate_limited scope=%s kind=%s retry_after=%s',scope,'data' if data else 'ai',math.ceil(wait))
            raise RateLimited(scope,wait)
        q.append(now)
        if not data:GLOBAL_CALLS.append(now)


def allow(key, data=False):
    try:reserve(key,data);return True
    except RateLimited:return False


def cache_get(key):
    with LOCK:
        hit = CACHE.get(key)
        if hit and hit[0] > time.monotonic() - 3600:
            CACHE.move_to_end(key)
            return hit[1]


def cache_put(key, answer):
    with LOCK:
        CACHE[key] = (time.monotonic(), answer)
        while len(CACHE) > 128:CACHE.popitem(last=False)
    return answer


def cached(key, calculate):
    hit=cache_get(key)
    return hit if hit is not None else cache_put(key,calculate())


def encoded(data):
    return json.dumps(data, allow_nan=False).encode()


def dispatch(method, path, body=b'', identity='local'):
    parsed = urlparse(path)
    query = parse_qs(parsed.query)
    path = parsed.path
    if method == 'GET':
        if path == '/assets/car.glb.gz':
            try:return 200,'application/octet-stream',car_asset()
            except DataUnavailable as exc:return 503,'application/json',encoded({'error':str(exc)})
        if path == '/health':
            from app.agent import MODEL
            try:
                sdk_version = importlib.metadata.version('google-genai')
            except importlib.metadata.PackageNotFoundError:
                sdk_version = None
            return 200, 'application/json', encoded({'status':'ok','service':'what-if','dataset':'2018-onward-v2','modeling':'pace-v1','replay':'recorded-v1','min_year':2018,'max_year':MAX_YEAR,'agent_model':MODEL,'google_genai_sdk':sdk_version})
        if path == '/api/catalog':
            try:
                year=int(query.get('year',['2023'])[0])
                return 200,'application/json',encoded(catalog(year))
            except (ValueError,TypeError):return 422,'application/json',encoded({'error':'Choose a supported season from 2018 onward.'})
            except DataUnavailable as exc:return 503,'application/json',encoded({'error':str(exc)})
        if path == '/api/dataset':
            return 200, 'application/json', encoded(dataset())
        if path == '/api/reference':
            return 200, 'application/json', encoded(cached(('reference',),lambda:list(run_analysis({},reference=True))[-1]['result']))
        relative = 'index.html' if path == '/' else path.lstrip('/')
        file = (STATIC / relative).resolve()
        if not file.is_relative_to(STATIC.resolve()) or not file.is_file():
            return 404, 'application/json', encoded({'error':'Not found'})
        return 200, mimetypes.guess_type(file)[0] or 'application/octet-stream', file.read_bytes()
    if method != 'POST' or path not in ('/api/interpret','/api/analyze','/api/explore','/api/session','/api/case','/api/rivals','/api/replay'):
        return 404, 'application/json', encoded({'error':'Not found'})
    if len(body) > 4096:
        return 413, 'application/json', encoded({'error':'Request too large'})
    try:
        data = json.loads(body)
        if not isinstance(data,dict):
            raise ValueError('Request must be a JSON object.')
        if path == '/api/replay':
            if not REPLAY_SLOTS.acquire(blocking=False):return 429,'application/json',encoded({'error':'Another replay is loading. This stop will load when it finishes.','code':'replay_busy','retry_after':1})
            try:
                if not allow(identity+':data',data=True):return 429,'application/json',encoded({'error':'You’ve reached the replay loading limit. Please try again later.','code':'replay_rate_limited'})
                try:return 200,'application/json',encoded(replay(data.get('year'),data.get('round'),data.get('driver'),data.get('pit_lap')))
                except DataUnavailable as exc:
                    session=cached_session(data.get('year'),data.get('round'))
                    return 200,'application/json',encoded({'kind':'unavailable','error':str(exc),'track':fallback_track(session),'drivers':session_summary(session)['drivers'],
                        'notes':['Recorded car positions and running-order data are unavailable for this replay.']})
            finally:REPLAY_SLOTS.release()
        if path in ('/api/session','/api/case','/api/rivals'):
            if not DATA_SLOTS.acquire(blocking=False):return 429,'application/json',encoded({'error':'Another race is loading. This selection will load when it finishes.','code':'race_busy'})
            try:
                if not allow(identity+':data',data=True):return 429,'application/json',encoded({'error':'You’ve reached the race-data loading limit. Please try again later.'})
                session=cached_session(data.get('year'),data.get('round'))
                if path=='/api/session':return 200,'application/json',encoded(session_summary(session))
                if path=='/api/rivals':return 200,'application/json',encoded(eligible_rivals(session,data.get('driver'),data.get('pit_lap')))
                case=prepare_case(session,data.get('driver'),data.get('rival'),data.get('pit_lap'))
                view=dataset(case['id'])
                result=list(run_analysis(view['default_objective'],reference=True))[-1]['result'] if view['eligible'] else None
                return 200,'application/json',encoded({'dataset':view,'result':result})
            finally:DATA_SLOTS.release()
        if path == '/api/explore':
            obj = Objective.parse(data.get('objective',{}))
            case=case_for(obj)
            change = data.get('change',0 if obj.tool=='search_pit_duration' else case['pit'] if case else 20)
            # Validate even when a request would hit a previous cache entry.
            points = trajectory(obj,change)
            answer = cached(('explore',obj,change),lambda:{'trajectory':points,'sensitivity':robustness(obj,change)})
            return 200,'application/json',encoded(answer)
        if path == '/api/interpret':
            prompt = data.get('prompt')
            if not isinstance(prompt,str) or not 8 <= len(prompt.strip()) <= 800:
                raise ValueError('Write a question between 8 and 800 characters.')
            case_id=data.get('race',VERSION)
            if not isinstance(case_id,str) or len(case_id)>100:raise ValueError('Invalid race context.')
            dataset(case_id)  # Validate before charging quota, including on cache hits.
            key=('plan',case_id,prompt)
            hit=cache_get(key)
            if hit is not None:return 200,'application/json',encoded(hit)
            if not SLOTS.acquire(blocking=False):
                return 429,'application/json',encoded({'error':'Other analyses are running. Please try again shortly.','code':'analysis_busy','retry_after':2})
            try:
                reserve(identity)
                answer = cache_put(key,interpret(prompt,case_id))
                return 200,'application/json',encoded(answer)
            finally:
                SLOTS.release()
        obj = Objective.parse(data.get('objective',{}))
        # A full analysis of the same validated objective can reuse its AI review.
        reference=data.get('reference') is True
        key=('analysis',obj,reference)
        hit=cache_get(key)
        if hit is not None:
            return 200,'text/event-stream',iter(hit)
        if not SLOTS.acquire(blocking=False):
            return 429,'application/json',encoded({'error':'Other analyses are running. Please try again shortly.','code':'analysis_busy','retry_after':2})
        try:
            if not reference:reserve(identity)
        except Exception:
            SLOTS.release()
            raise
        # Streaming keeps actual analytical tool progress visible.
        def events():
            frames=[]
            try:
                for event in run_analysis(obj.__dict__,reference=reference):
                    frame=b'data: ' + encoded(event) + b'\n\n'
                    frames.append(frame)
                    if event['stage']=='complete' and (reference or not event['result']['critic'].get('unavailable')):
                        cache_put(key,frames)
                    yield frame
            except Exception:
                yield b'data: ' + encoded({'stage':'error','message':'Couldn’t finish the analysis. Check the range you’re testing and try again.'}) + b'\n\n'
            finally:
                SLOTS.release()
        return 200,'text/event-stream',events()
    except RateLimited as exc:
        seconds=exc.retry_after
        message=(f'You’ve reached your AI request limit. Try again in {seconds} seconds.' if exc.scope=='user'
                 else f'The app’s AI allowance is temporarily full. Try again in {seconds} seconds.')
        return 429,'application/json',encoded({'error':message+' Preset analyses and sliders are still available.',
            'code':'analysis_rate_limited','scope':exc.scope,'retry_after':seconds})
    except DataUnavailable as exc:
        return 503,'application/json',encoded({'error':str(exc),'data_available':False})
    except AgentUnavailable as exc:
        return 503,'application/json',encoded({'error':str(exc),'agent_available':False})
    except (ValueError,TypeError,KeyError) as exc:
        return 422,'application/json',encoded({'error':str(exc)[:400]})
    except Exception:
        return 503,'application/json',encoded({'error':'AI planning is unavailable right now. You can still run a preset analysis with Pit duration or Pit timing.','agent_available':False})


SECURITY = {'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin',
            'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'"}


class Handler(BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'

    def do_GET(self):
        self.handle_request()

    def do_POST(self):
        self.handle_request()

    def handle_request(self):
        try:
            length = int(self.headers.get('Content-Length','0'))
        except ValueError:
            length = 4097
        payload = self.rfile.read(length) if 0 < length <= 4096 else b' ' * 4097 if length else b''
        from app.identity import request_identity, IdentityError
        try:
            identity=request_identity(self.headers,self.client_address[0]) if self.command=='POST' else 'read-only'
            status,content_type,content = dispatch(self.command,self.path,payload,identity)
        except IdentityError as exc:
            status,content_type,content=exc.status,'application/json',encoded({'error':str(exc),'code':'identity_unavailable'})
        self.send_response(status)
        self.send_header('Content-Type',content_type + ('; charset=utf-8' if content_type.startswith('text/') else ''))
        for key,value in SECURITY.items():
            self.send_header(key,value)
        if status==429 and isinstance(content,bytes):
            retry=json.loads(content).get('retry_after')
            if retry:self.send_header('Retry-After',str(retry))
        self.send_header('Cache-Control','public, max-age=300' if self.command=='GET' and self.path not in ('/health',) else 'no-store')
        if isinstance(content,bytes):
            self.send_header('Content-Length',str(len(content)))
        else:
            self.send_header('Connection','close')
            self.close_connection = True
        self.end_headers()
        try:
            if isinstance(content,bytes):
                self.wfile.write(content)
            else:
                for item in content:
                    self.wfile.write(item)
                    self.wfile.flush()
        except (BrokenPipeError,ConnectionResetError):
            if not isinstance(content,bytes):
                content.close()

    def log_message(self,fmt,*args):
        # Never log submitted objective text.
        return


if __name__ == '__main__':
    port = int(os.environ.get('PORT','8080'))
    print(f'What if? serving on http://127.0.0.1:{port}',flush=True)
    ThreadingHTTPServer(('0.0.0.0',port),Handler).serve_forever()
