"""Tests real-source-shape NFL season backfill, immutable completed scores."""
import importlib.util
import pathlib
import sys
import unittest
SCRIPTS=pathlib.Path(__file__).parent
sys.path.insert(0,str(SCRIPTS))
spec=importlib.util.spec_from_file_location("nflseason",SCRIPTS/"nfl-season-backfill.py")
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
import datetime as dt

def mock_event(eid="401222333",year=2026,season=2,complete=True):
 return {"id":eid,"date":"2026-11-29T18:00:00Z","season":{"year":year,"type":season},
  "status":{"type":{"name":"STATUS_FINAL","completed":complete}},
  "competitions":[{"competitors":[
   {"homeAway":"away","team":{"id":"1","displayName":"Visitor"},"score":"21","winner":False},
   {"homeAway":"home","team":{"id":"2","displayName":"Home"},"score":"24","winner":True}
  ]}]}

class NFLBackfillTests(unittest.TestCase):
 def test_only_completed_regular_season_scores_are_captured(self):
  data={"events":[mock_event(),mock_event("preseason",season=1),mock_event("pending",complete=False),mock_event("wrong-year",year=2027)]}
  rows=mod.fetch_day(dt.date(2026,11,29),fetch=lambda url:data)
  self.assertEqual(len(rows),1)
  self.assertEqual(rows[0]["eventKey"],"nfl:401222333")
  self.assertEqual(rows[0]["source"],"ESPN unofficial site scoreboard")
  self.assertFalse(rows[0]["quality"]["injuriesVerified"])
 def test_append_missing_final_without_changing_prior_scores(self):
  row=mod.fetch_day(dt.date(2026,11,29),fetch=lambda _:{"events":[mock_event()]})[0]
  events,added,conflicts=mod.join([], [row])
  self.assertEqual(added,1)
  self.assertEqual(conflicts,0)
  self.assertEqual(events[0]["teams"][1]["score"],"24")
  events2,added,conflicts=mod.join(events,[{**row,"teams":[
   {**row["teams"][0],"score":"3"},row["teams"][1]]}])
  self.assertEqual(added,0)
  self.assertEqual(conflicts,1)
  self.assertEqual(events2[0]["teams"][0]["score"],"21")
 def test_incomplete_scores_cannot_pollute_archive(self):
  row=mod.fetch_day(dt.date(2026,11,29),fetch=lambda _:{"events":[mock_event()]})[0]
  self.assertFalse(mod.valid({**row,"teams":[{**row["teams"][0],"score":None},row["teams"][1]]}))
  self.assertFalse(mod.valid({**row,"completed":False}))
 def test_existing_completed_record_is_not_modified(self):
  row=mod.fetch_day(dt.date(2026,11,29),fetch=lambda _:{"events":[mock_event()]})[0]
  original={**row,"firstObservedAt":"2026-11-29T21:00:00Z","observationCount":3}
  events,added,conflicts=mod.join([original],[row])
  self.assertEqual(events[0],original)
  self.assertEqual((added,conflicts),(0,0))
 def test_year_rollover_rechecks_final_date_once_and_never_requests_2027(self):
  prior={"year":2026,"complete":True,"throughDate":"2026-12-31","collectedAt":"2026-12-31T23:45:00+00:00"}
  now=dt.datetime(2027,1,1,0,5,tzinfo=mod.UTC)
  today,days=mod.planned_days(now,prior)
  self.assertEqual(today,dt.date(2026,12,31))
  self.assertEqual(days,[today])
  final={**prior,"collectedAt":now.isoformat()}
  self.assertEqual(mod.planned_days(now+dt.timedelta(hours=1),final),(today,[]))
  self.assertEqual(mod.planned_days(dt.datetime(2028,3,1,tzinfo=mod.UTC),final),(today,[]))
 def test_normal_daily_refresh_is_incremental_but_incomplete_receipt_is_not_trusted(self):
  prior={"year":2026,"complete":True,"throughDate":"2026-12-30","collectedAt":"2026-12-30T20:00:00+00:00"}
  now=dt.datetime(2026,12,31,12,tzinfo=mod.UTC)
  self.assertEqual(mod.planned_days(now,prior)[1],[dt.date(2026,12,30),dt.date(2026,12,31)])
  self.assertEqual(mod.planned_days(now,{**prior,"complete":False})[1][0],mod.START)
if __name__=="__main__":unittest.main()
