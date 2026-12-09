import datetime as dt
import unittest
import io
import json
import os
import tempfile
from unittest.mock import patch
from stage1_collect import collect, normalize_event, SPORTS, request_json

class StageOneTests(unittest.TestCase):
    def test_normalization_preserves_provenance_and_missingness(self):
        event = {"id": "123", "date": "2026-11-20T20:00Z", "status": {"type": {"name": "STATUS_SCHEDULED", "completed": False}}, "competitions": [{"competitors": [{"team": {"id": "1", "displayName": "Away"}, "homeAway": "away"}, {"team": {"id": "2", "displayName": "Home"}, "homeAway": "home"}]}]}
        row = normalize_event(event, "nba", "2026-11-20T10:00:00+00:00", "https://example.test")
        self.assertEqual(row["eventKey"], "nba:123")
        self.assertIsNone(row["verifiedInjuries"])
        self.assertFalse(row["quality"]["injuriesVerified"])
        self.assertEqual(row["teams"][0]["name"], "Away")

    def test_collect_deduplicates_events_and_reports_failures(self):
        def fake(url):
            if "eng.1" in url:
                raise ValueError("unavailable")
            return {"events": [{"id": "42", "date": "2026-11-20T20:00Z", "competitions": [], "status": {"type": {"completed": False}}}]}
        result = collect(dt.datetime(2026, 11, 20, tzinfo=dt.timezone.utc), fake, 0, 1)
        self.assertEqual(result["summary"]["eventCount"], len(SPORTS) - 1)
        self.assertEqual(result["summary"]["failedRequests"], 2)
        self.assertEqual(result["summary"]["injuryRecordsVerified"], 0)

class SharedScoreboardTests(unittest.TestCase):
    URL = 'https://site.api.espn.com/apis/site/v2/sports/football/nfl/scoreboard?dates=20261208&limit=300'

    @staticmethod
    def response(events):
        response = io.BytesIO(json.dumps({'events': events}).encode())
        response.status = 200
        return response

    def test_success_reused_then_expired(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {'CURRENTS_SCOREBOARD_CACHE': directory}), patch('stage1_collect.time.time', side_effect=[1000, 1001, 1121, 1122]), patch('stage1_collect.urllib.request.urlopen', side_effect=[self.response([{'id':'a'}]), self.response([{'id':'b'}])]) as fetch:
            self.assertEqual(request_json(self.URL), {'events':[{'id':'a'}]})
            self.assertEqual(request_json(self.URL, timeout=18), {'events':[{'id':'a'}]})
            self.assertEqual(request_json(self.URL), {'events':[{'id':'b'}]})
            self.assertEqual(fetch.call_count, 2)

    def test_empty_failure_and_disabled_cache(self):
        with tempfile.TemporaryDirectory() as directory, patch.dict(os.environ, {'CURRENTS_SCOREBOARD_CACHE': directory}), patch('stage1_collect.urllib.request.urlopen', side_effect=[OSError('offline'),self.response([]),self.response([{'id':'a'}])]) as fetch:
            with self.assertRaises(OSError): request_json(self.URL)
            self.assertEqual(request_json(self.URL), {'events':[]})
            self.assertEqual(request_json(self.URL), {'events':[{'id':'a'}]})
            self.assertEqual(fetch.call_count, 3)
        with patch.dict(os.environ, {'CURRENTS_SCOREBOARD_CACHE': ''}), patch('stage1_collect.urllib.request.urlopen', side_effect=[self.response([{'id':'a'}]),self.response([{'id':'b'}])]) as fetch:
            request_json(self.URL); request_json(self.URL)
            self.assertEqual(fetch.call_count, 2)

if __name__ == "__main__":
    unittest.main()
