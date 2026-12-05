"""Real SDK schema construction, mocked transport; never a live model claim."""
import unittest
from unittest.mock import patch
from types import SimpleNamespace
try:
    from google.genai import types
except ImportError:types=None
from app.agent import interpret, modeling_specialist, TOOL_PROPERTIES
from app.model import dataset

@unittest.skipIf(types is None,'Google SDK is optional for offline deterministic tests')
class PlannerInspectionTests(unittest.TestCase):
    def response(self,name,args):
        content=types.Content(role='model',parts=[types.Part(function_call=types.FunctionCall(name=name,args=args))])
        return types.GenerateContentResponse(candidates=[types.Candidate(content=content,finish_reason='STOP')])

    def test_planner_executes_inspection_before_search_selection(self):
        values=dataset()['default_objective'];args={k:v for k,v in values.items() if k in TOOL_PROPERTIES}
        with patch('app.agent.client') as client:
            call=client.return_value.models.generate_content
            call.side_effect=[self.response('inspect_available_data',{}),self.response('search_pit_duration',args)]
            plan=interpret('Find the smallest pit-lane time saving for Leclerc.')
            self.assertTrue(plan['supported']);self.assertEqual(call.call_count,2)
            self.assertEqual(plan['inspection']['tool'],'inspect_available_data')
            parts=call.call_args.kwargs['contents'][-1].parts
            self.assertEqual(parts[0].function_response.response['pit_lap'],20)

    def test_skipping_inspection_is_rejected(self):
        with patch('app.agent.client') as client:
            client.return_value.models.generate_content.return_value=self.response('search_pit_duration',{})
            with self.assertRaises(ValueError):interpret('Find the minimum pit-lane time saving.')

    def test_rejection_still_carries_actual_inspection(self):
        with patch('app.agent.client') as client:
            client.return_value.models.generate_content.side_effect=[self.response('inspect_available_data',{}),self.response('unsupported_objective',{'reason':'Weather changes unsupported.'})]
            plan=interpret('Change the weather to make the driver win.')
            self.assertFalse(plan['supported']);self.assertEqual(plan['data_audit']['pit_lap'],20)

    def test_specialist_fits_backtests_then_selects_using_actual_reports(self):
        from test_modeling import nonlinear_fixture
        from app.race_data import prepare_case
        from app.model import Objective
        from app.modeling import backtest_pace_models
        case=prepare_case(nonlinear_fixture(),1,2)
        obj=Objective.parse({**dataset(case['id'])['default_objective'],'tool':'search_pit_timing'})
        selected=backtest_pace_models(case['id'])['recommended']
        with patch('app.agent.client') as client:
            call=client.return_value.models.generate_content
            call.side_effect=[self.response('fit_pace_regressions',{'feature_profile':'context'}),
                self.response('backtest_pace_models',{}),self.response('select_pace_model',{'model':selected})]
            result=list(modeling_specialist(obj))[-1]['modeling']
        self.assertEqual(call.call_count,3);self.assertEqual(result['provider'],'Vertex AI specialist')
        self.assertEqual([t['name'] for t in result['tool_calls']],['fit_pace_regressions','backtest_pace_models','select_pace_model'])
        self.assertEqual(result['selected'],selected)
        response=call.call_args.kwargs['contents'][-1].parts[0].function_response
        self.assertEqual(response.name,'backtest_pace_models');self.assertIn('eligible_models',response.response)

    def test_specialist_cannot_skip_tools_or_promote_arbitrary_code(self):
        from test_modeling import nonlinear_fixture
        from app.race_data import prepare_case
        from app.model import Objective
        case=prepare_case(nonlinear_fixture(),1,2)
        obj=Objective.parse({**dataset(case['id'])['default_objective'],'tool':'search_pit_timing'})
        with patch('app.agent.client') as client:
            client.return_value.models.generate_content.return_value=self.response('select_pace_model',{'model':'run_python'})
            result=list(modeling_specialist(obj))[-1]['modeling']
        self.assertEqual(result['selected'],'stint_linear');self.assertTrue(result['unavailable'])
