import json
import unittest
from unittest.mock import patch
from types import SimpleNamespace

from app.agent import AgentUnavailable, parse_critique, run_analysis
from app.server import CACHE, GLOBAL_CALLS, RATE, dispatch


class ApiValidation(unittest.TestCase):
    def setUp(self):
        RATE.clear();GLOBAL_CALLS.clear();CACHE.clear()

    def post(self,path,data):
        status,kind,payload=dispatch('POST',path,json.dumps(data).encode())
        if kind=='text/event-stream':payload=b''.join(payload)
        return status,kind,payload

    def test_health(self):
        status,_,payload=dispatch('GET','/health')
        self.assertEqual(status,200)
        self.assertEqual(json.loads(payload)['status'],'ok')

    def test_static_and_not_found(self):
        self.assertEqual(dispatch('GET','/')[0],200)
        self.assertEqual(dispatch('GET','/app.js')[0],200)
        self.assertEqual(dispatch('GET','/../../app/model.py')[0],404)
        self.assertEqual(dispatch('GET','/missing')[0],404)

    def test_bad_json(self):
        self.assertEqual(dispatch('POST','/api/explore',b'{')[0],422)
        self.assertEqual(dispatch('POST','/api/explore',b'null')[0],422)

    def test_request_size_limit(self):
        self.assertEqual(dispatch('POST','/api/interpret',b'x'*4097)[0],413)

    def test_invalid_plan_rejected_before_execution(self):
        self.assertEqual(self.post('/api/analyze',{'objective':{'tool':'execute_python'}})[0],422)

    def test_reference_end_to_end_stream(self):
        status,kind,payload=self.post('/api/analyze',{'reference':True,'objective':{}})
        self.assertEqual(status,200)
        self.assertEqual(kind,'text/event-stream')
        events=[json.loads(s[6:]) for s in payload.decode().strip().split('\n\n')]
        self.assertEqual([e['stage'] for e in events],['constraints','modeling_complete','search','sensitivity','critic','complete'])
        self.assertEqual(events[-1]['result']['agent_mode'],'reference')
        self.assertEqual(events[-1]['result']['critic']['provider'],'deterministic checklist')

    def test_slider_explore(self):
        status,_,payload=self.post('/api/explore',{'objective':{},'change':1})
        self.assertEqual(status,200)
        self.assertAlmostEqual(json.loads(payload)['trajectory'][-1]['modeled_gap'],-.282)

    def test_rate_limit(self):
        with patch('app.server.interpret',return_value={'supported':False,'reason':'test'}):
            codes=[self.post('/api/interpret',{'prompt':'Test supported objective'})[0] for _ in range(13)]
        self.assertEqual(codes[-1],429)

    def test_plan_cache(self):
        with patch('app.server.interpret',return_value={'supported':False}) as fn:
            for _ in range(2):self.post('/api/interpret',{'prompt':'Test supported objective'})
            self.assertEqual(fn.call_count,1)

    def test_unavailable_agent_honest(self):
        with patch('app.server.interpret',side_effect=AgentUnavailable('Vertex AI unavailable')):
            status,_,payload=self.post('/api/interpret',{'prompt':'Find a timing threshold'})
        self.assertEqual(status,503)
        self.assertFalse(json.loads(payload)['agent_available'])

    def test_generator_tool_execution_and_critic(self):
        # Orchestration test; the transport is mocked, not a live Vertex acceptance claim.
        with patch('app.agent.challenge',return_value={'provider':'Vertex AI','model':'test','assessment':'fragile','caveats':['traffic']}) as critic:
            events=list(run_analysis({'tool':'search_pit_timing'}))
        critic.assert_called_once()
        self.assertEqual(next(e for e in events if e['stage']=='search')['tool'],'search_pit_timing')
        self.assertEqual(events[-1]['result']['minimum_change'],19)
        self.assertEqual(events[-1]['result']['critic']['provider'],'Vertex AI')

    def test_critic_failure_labeled(self):
        with patch('app.agent.challenge',side_effect=RuntimeError('test outage')):
            result=list(run_analysis({}))[-1]['result']
        self.assertTrue(result['critic']['unavailable'])
        self.assertEqual(result['critic']['provider'],'deterministic checklist')

    def test_truncated_critic_rejected(self):
        response=SimpleNamespace(candidates=[SimpleNamespace(finish_reason='MAX_TOKENS')],
            parsed={'assessment':'fragile','threats':['traffic']},text='')
        with self.assertRaises(ValueError):parse_critique(response)

    def test_unknown_critic_claim_rejected(self):
        response=SimpleNamespace(parsed=None,text='{"assessment":"conditional","threats":["mechanical_failure"]}')
        with self.assertRaises(ValueError):parse_critique(response)

    def test_structured_critic_response(self):
        data={'assessment':'fragile','threats':['traffic']}
        response=SimpleNamespace(candidates=[SimpleNamespace(finish_reason='STOP')],parsed=data,text=None)
        self.assertEqual(parse_critique(response),data)


if __name__=='__main__':unittest.main()
