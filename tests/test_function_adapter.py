import unittest
from unittest.mock import patch
try:
    from flask import Flask, request
except ImportError:Flask=None

@unittest.skipIf(Flask is None,'Flask is optional for the offline model suite')
class FunctionAdapterTests(unittest.TestCase):
    def test_cloud_run_preserves_season_query_parameter(self):
        from main import butterfly_lap
        app=Flask(__name__)
        with app.test_request_context('/api/catalog?year=2018'),patch('app.server.dispatch',return_value=(200,'application/json',b'{}')) as dispatch:
            response=butterfly_lap(request)
            self.assertEqual(response.status_code,200)
            self.assertEqual(dispatch.call_args.args[1],'/api/catalog?year=2018')

    def test_packaged_adapter_also_preserves_query(self):
        from pathlib import Path
        source=Path('scripts/package_function.py').read_text()
        self.assertIn('dispatch(request.method, request.full_path,',source)
