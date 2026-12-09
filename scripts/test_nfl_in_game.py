import datetime as dt
import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location("nfl_in_game",Path(__file__).with_name("nfl-in-game.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
UTC=dt.timezone.utc
def complete(i,date="2026-11-29T18:00:00Z",aq=(7,3,7,10),hq=(0,10,3,7)):
 return {"gameKey":f"nfl:{i}","gameId":str(i),"scheduledStart":date,
 "observedAt":"2026-12-04T20:00:00Z","status":"STATUS_FINAL","complete":True,
 "teams":{"away":{"teamId":"1","name":"Away team","score":sum(aq),"periods":list(aq)},
          "home":{"teamId":"2","name":"Home team","score":sum(hq),"periods":list(hq)}},
 "source":m.SOURCE,"sourceUrl":"https://site.api.espn.com/a"}
def half(i="601",date="2026-12-04T18:00:00Z"):
 return {"gameKey":f"nfl:{i}","gameId":str(i),"scheduledStart":date,
 "observedAt":"2026-12-04T20:00:00Z","status":"STATUS_HALFTIME","period":2,"clock":"0:00",
 "complete":False,
 "teams":{"away":{"teamId":"1","name":"Away team","score":14,"periods":[7,7]},
          "home":{"teamId":"2","name":"Home team","score":10,"periods":[3,7]}},
 "source":m.SOURCE,"sourceUrl":"https://site.api.espn.com/a"}
def history():
 days=["2026-09-13T18:00:00Z","2026-09-20T18:00:00Z","2026-09-27T18:00:00Z",
       "2026-10-04T18:00:00Z","2026-10-11T18:00:00Z","2026-10-18T18:00:00Z"]
 return [complete(str(i),date) for i,date in enumerate(days)]
def raw(event):
 cs=[]
 for side in ("away","home"):
  t=event["teams"][side]
  cs.append({"homeAway":side,"team":{"id":t["teamId"],"displayName":t["name"]},
   "score":str(t["score"]),
   "linescores":[{"value":x} for x in t["periods"]]})
 return {"id":event["gameId"],"date":event["scheduledStart"],
  "status":{"period":event.get("period",4 if event["complete"] else 2),
  "displayClock":event.get("clock","0:00"),
  "type":{"name":event["status"],"completed":event["complete"]}},
  "competitions":[{"competitors":cs}]}
class NFLLearningTests(unittest.TestCase):
 def test_overtime_loss_counts_as_actual_lost_lead_without_corrupting_q4_margin(self):
  # Ravens-style scenario: lead at half / end Q3, ties in regulation,
  # loses in OT. Q4 performance must exclude overtime points.
  g=complete("ot-601",aq=(10,7,3,0,0),hq=(3,0,7,10,3))
  self.assertTrue(m.valid_final(g))
  row=m.game_metrics(g)[0]
  self.assertEqual(row["halftimeMargin"],14)
  self.assertEqual(row["endQ3Margin"],10)
  self.assertEqual(row["regulationMargin"],0)
  self.assertEqual(row["finalMargin"],-3)
  self.assertTrue(row["overtimeGame"])
  self.assertTrue(row["lostInOvertime"])
  self.assertTrue(row["leadAtHalfLost"])
  self.assertTrue(row["leadAfterQ3Lost"])
  self.assertEqual(row["q4Differential"],-10)
  self.assertEqual(row["half2Differential"],-14)
  self.assertEqual(row["overtimeDifferential"],-3)
  p=m.profiles([g])["1"]
  self.assertEqual(p["overtimeGames"],1)
  self.assertEqual(p["overtimeLosses"],1)
  self.assertEqual(p["regulationHalftimeLeadsLost"],0)
 def test_true_overtime_boxscore_is_normalized_and_accepted_as_a_final(self):
  g=complete("overtime",aq=(7,0,3,3,3),hq=(0,7,0,6,0))
  rawGame=raw(g)
  actual=m.normalize(rawGame,"2026-12-04T20:00:00Z")
  self.assertIsNotNone(actual)
  self.assertTrue(m.valid_final(actual))
  self.assertEqual(actual["teams"]["away"]["score"],16)
  self.assertEqual(len(actual["teams"]["away"]["periods"]),5)
  self.assertIsNone(m.checkpoint_forecast(actual,m.history() if hasattr(m,"history") else [],
   "2026-12-04T21:00:00Z"))
 def test_late_comebacks_and_collapses_are_actual_observed_game_outcomes(self):
  g=complete("101",aq=(14,10,0,0),hq=(0,3,7,21))
  stats=m.game_metrics(g)
  self.assertTrue(stats[0]["leadAtHalfLost"])
  self.assertTrue(stats[0]["leadAfterQ3Lost"])
  self.assertTrue(stats[1]["comebackFromHalf"])
  self.assertTrue(stats[1]["comebackFromQ3"])
  self.assertEqual(stats[0]["q4Differential"],-21)
  self.assertEqual(stats[1]["half2Differential"],28)
 def test_profiles_report_valid_denominator_not_fake_percentages(self):
  bad=complete("collapse",aq=(10,14,0,0),hq=(0,3,7,21))
  good=complete("retained",date="2026-11-22T18:00:00Z",
   aq=(10,14,7,10),hq=(0,0,7,0))
  p=m.profiles([bad,good])["1"]
  self.assertEqual(p["halftimeLeadGames"],2)
  self.assertEqual(p["halftimeLeadsLost"],1)
  self.assertEqual(p["q3LeadGames"],2)
  self.assertEqual(p["q3LeadsLost"],1)
 def test_halftime_reforecast_uses_actual_score_plus_pregame_only_historical_second_halves(self):
  h=half();past=history()
  f=m.checkpoint_forecast(h,past,"2026-12-04T20:00:00Z")
  self.assertEqual(f["checkpoint"],"halftime")
  self.assertEqual(f["atCheckpoint"],{"away":14,"home":10})
  self.assertEqual(f["remainingProjection"],{"away":17,"home":10})
  self.assertEqual(f["revisedFinal"],{"away":31,"home":20})
  self.assertFalse(f["calibrated"])
  self.assertEqual(f["forecastId"],"nfl:601:halftime")
 def test_conditioning_on_an_actual_halftime_lead_penalizes_documented_collapses(self):
  games=[]
  for i in range(6):
   date=(dt.datetime(2026,10,1,tzinfo=UTC)+dt.timedelta(days=i*7)).isoformat().replace("+00:00","Z")
   if i<3:
    games.append(complete(str(i),date,aq=(10,10,0,0),hq=(0,0,15,15)))
   else:
    games.append(complete(str(i),date,aq=(0,0,15,15),hq=(10,10,0,0)))
  baseline=m.future_segments(games,"1","2","2026-12-04T18:00:00Z","halftime")
  ahead=m.future_segments(games,"1","2","2026-12-04T18:00:00Z",
   "halftime",{"away":20,"home":10})
  self.assertLess(sum(ahead[0]),sum(baseline[0]))
  self.assertGreater(sum(ahead[1]),sum(baseline[1]))
  self.assertEqual(len(ahead[0]),2)
 def test_late_game_and_final_events_cannot_generate_backfilled_halftime_picks(self):
  f=half();f["status"]="STATUS_IN_PROGRESS";f["period"]=3
  self.assertIsNone(m.checkpoint_forecast(f,history(),"2026-12-04T21:00:00Z"))
  f["status"]="STATUS_FINAL";f["complete"]=True
  self.assertIsNone(m.checkpoint_forecast(f,history(),"2026-12-04T23:00:00Z"))
 def test_after_kickoff_games_never_leak_into_future_segment_model(self):
  baseline=m.future_segments(history(),"1","2","2026-12-04T18:00:00Z","halftime")
  future=complete("leak","2026-12-05T18:00:00Z",aq=(0,0,60,60),hq=(0,0,0,0))
  value=m.future_segments(history()+[future],"1","2","2026-12-04T18:00:00Z","halftime")
  self.assertEqual(value,baseline)
 def test_snapshot_deduplicates_unchanged_observations_and_retains_game_state_changes(self):
  g=half()
  x=m.snapshot(g,"2026-12-04T20:00:00Z")
  y=m.snapshot(g,"2026-12-04T20:15:00Z")
  self.assertEqual(x["snapshotId"],y["snapshotId"])
  future={**g,"clock":"11:48","period":3,"status":"STATUS_IN_PROGRESS"}
  z=m.snapshot(future,"2026-12-04T20:15:00Z")
  saved=m.merge([], [x,y,z],"snapshotId")
  self.assertEqual(len(saved),2)
 def test_final_scores_settle_original_halftime_projection_without_editing_forecast(self):
  g=complete("601",date="2026-12-04T18:00:00Z")
  f=m.checkpoint_forecast(half(),history(),"2026-12-04T20:00:00Z")
  saved=json.dumps(f,sort_keys=True)
  outcomes=m.settle([f],[g])
  self.assertEqual(len(outcomes),1)
  self.assertEqual(outcomes[0]["actualFinal"]["away"],27)
  self.assertEqual(saved,json.dumps(f,sort_keys=True))
 def test_normalized_ESPN_source_must_supply_both_known_teams_and_numeric_scores(self):
  e=raw(half())
  g=m.normalize(e,"2026-12-04T20:00:00Z")
  self.assertEqual(g["teams"]["away"]["score"],14)
  e["competitions"][0]["competitors"][1]["score"]="not a score"
  self.assertIsNone(m.normalize(e,"2026-12-04T20:00:00Z"))
 def test_real_run_creates_ledger_files_and_immutable_forecast_with_mocked_source(self):
  with tempfile.TemporaryDirectory() as temp:
   with patch.object(m,"ROOT",Path(temp)):
    m.write("nfl-games.json",history())
    a=raw(half())
    stamp=dt.datetime(2026,12,4,20,tzinfo=UTC)
    m.run(stamp,fetcher=lambda endpoint:{"events":[a]})
    before=m.read("nfl-forecasts.json",[])
    self.assertEqual(len(before),1)
    self.assertTrue(m.read("nfl-snapshot-summary.json",{})["games"]["601"]["recordings"]>=1)
    m.run(stamp+dt.timedelta(minutes=15),fetcher=lambda endpoint:{"events":[a]})
    self.assertEqual(len(m.read("nfl-forecasts.json",[])),1)
    self.assertEqual(len(m.read("nfl-snapshots.json",[])),1)
    self.assertEqual(m.read("nfl-forecasts.json",[])[0],before[0])
 def test_live_q3_and_q4_updates_use_real_score_and_remaining_clock(self):
  g=half()
  g["status"]="STATUS_IN_PROGRESS";g["period"]=3;g["clock"]="09:00"
  g["teams"]["away"].update(score=17,periods=[7,7,3])
  g["teams"]["home"].update(score=13,periods=[3,7,3])
  f=m.checkpoint_forecast(g,history(),"2026-12-04T20:45:00Z")
  self.assertEqual(f["checkpoint"],"live-q3")
  self.assertTrue(f["forecastId"].startswith("nfl:601:live-q3:"))
  self.assertEqual(f["atCheckpoint"],{"away":17,"home":13})
  self.assertGreater(f["revisedFinal"]["away"],17)
  newer={**g,"clock":"03:00"}
  f2=m.checkpoint_forecast(newer,history(),"2026-12-04T21:00:00Z")
  self.assertNotEqual(f["forecastId"],f2["forecastId"])
  self.assertLessEqual(f2["remainingProjection"]["away"],f["remainingProjection"]["away"])
  q4=half();q4.update(status="STATUS_IN_PROGRESS",period=4,clock="08:00")
  q4["teams"]["away"].update(score=24,periods=[7,7,7,3])
  q4["teams"]["home"].update(score=20,periods=[3,7,7,3])
  after=m.checkpoint_forecast(q4,history(),"2026-12-04T22:00:00Z")
  self.assertEqual(after["checkpoint"],"live-q4")
  self.assertGreaterEqual(after["revisedFinal"]["home"],20)
 def test_unreadable_game_clock_prevents_invented_live_updates(self):
  g=half();g.update(status="STATUS_IN_PROGRESS",period=3,clock="Unknown")
  g["teams"]["away"].update(score=17,periods=[7,7,3])
  g["teams"]["home"].update(score=13,periods=[3,7,3])
  self.assertIsNone(m.checkpoint_forecast(g,history(),"2026-12-04T20:45:00Z"))
 def test_five_minute_game_window_polls_three_dates_and_hourly_reconciles_more(self):
  with tempfile.TemporaryDirectory() as temp:
   with patch.object(m,"ROOT",Path(temp)):
    m.write("nfl-games.json",history())
    m.write("nfl-overtime-backfill.json",{"completed":True})
    sample=raw(half())
    calls=[]
    def fetcher(endpoint):
     calls.append(endpoint)
     return {"events":[sample]}
    with patch.dict("os.environ",{"CURRENTSCY_LIVE_POLL":"1"}):
     m.run(dt.datetime(2026,12,4,20,tzinfo=UTC),fetcher=fetcher)
    self.assertEqual(len(calls),3)
    calls.clear()
    with patch.dict("os.environ",{"CURRENTSCY_LIVE_POLL":"0"}):
     m.run(dt.datetime(2026,12,4,20,15,tzinfo=UTC),fetcher=fetcher)
    self.assertEqual(len(calls),11)
 def test_historical_final_scores_are_not_misrepresented_as_past_live_reforecasts(self):
  self.assertIsNone(m.checkpoint_forecast(complete("601"),history(),"2026-12-04T21:00:00Z"))
  self.assertTrue(m.valid_final(complete("601")))
  self.assertFalse(m.valid_final(half()))
 def test_live_forecast_cannot_precede_kickoff(self):
  self.assertIsNone(m.checkpoint_forecast(half(),history(),"2026-12-04T17:59:00Z"))
  self.assertIsNone(m.checkpoint_forecast(half(),history(),"not a timestamp"))
 def test_only_forecast_bearing_states_and_finals_are_newly_archived(self):
  with tempfile.TemporaryDirectory() as temp:
   with patch.object(m,"ROOT",Path(temp)):
    m.write("nfl-games.json",history())
    m.write("nfl-overtime-backfill.json",{"completed":True})
    g=half();first={**g,"status":"STATUS_IN_PROGRESS","period":1,"clock":"10:00"}
    old=m.snapshot(first,"2026-12-04T18:10:00Z")
    m.write("nfl-snapshots.json",[old])
    irrelevant={**first,"clock":"09:00"}
    final=complete("602",date="2026-12-03T18:00:00Z")
    events=[raw(irrelevant),raw(g),raw(final)]
    stamp=dt.datetime(2026,12,4,20,tzinfo=UTC)
    m.run(stamp,fetcher=lambda endpoint:{"events":events})
    snaps=m.read("nfl-snapshots.json",[])
    self.assertEqual(len(snaps),3)
    self.assertEqual(snaps[0],old)
    self.assertEqual(len(m.read("nfl-forecasts.json",[])),1)
    self.assertFalse(any(x["clock"]=="09:00" for x in snaps))
    m.run(stamp+dt.timedelta(minutes=15),fetcher=lambda endpoint:{"events":events})
    self.assertEqual(m.read("nfl-snapshots.json",[]),snaps)
    self.assertEqual(len(m.read("nfl-forecasts.json",[])),1)
 def test_incremental_final_refresh_updates_counts_without_rewriting_backfill_provenance(self):
  with tempfile.TemporaryDirectory() as temp:
   with patch.object(m,"ROOT",Path(temp)):
    m.write("nfl-games.json",history())
    audit={"completed":True,"attemptedAt":"2026-12-04T01:00:00Z","failedDateRequests":0,"queriedDates":95,"actualNFLFinals":6,"overtimeFinalsIncluded":0}
    m.write("nfl-overtime-backfill.json",audit)
    final=complete("new-ot",date="2026-12-04T18:00:00Z",aq=(7,0,3,3,3),hq=(0,7,0,6,0))
    m.run(dt.datetime(2026,12,5,1,tzinfo=UTC),fetcher=lambda endpoint:{"events":[raw(final)]})
    saved=m.read("nfl-overtime-backfill.json",{})
    self.assertEqual(saved,{**audit,"actualNFLFinals":7,"overtimeFinalsIncluded":1})
    self.assertEqual(len(m.read("nfl-games.json",[])),7)
if __name__=="__main__":unittest.main()
