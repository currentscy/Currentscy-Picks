"""V4.0.9 real soccer-state parsing, injury-label integrity, red-rate denominators,
time leakage protection and immutable replay tests; all fixtures are synthetic."""
import datetime as dt,importlib.util,json,tempfile,unittest
from pathlib import Path
from unittest.mock import patch
spec=importlib.util.spec_from_file_location("soccer_live",Path(__file__).with_name("soccer-in-game.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def match(i="123", minute="60'", state="in", completed=False, league="eng.1"):
 return {"id":i,"date":"2026-12-06T18:00:00Z",
 "status":{"displayClock":minute,"type":{"state":state,"completed":completed,
  "name":"STATUS_IN_PROGRESS" if state=="in" else "STATUS_FINAL"}},
 "competitions":[{"competitors":[
 {"homeAway":"away","team":{"id":"11","displayName":"Away"},"score":"1"},
 {"homeAway":"home","team":{"id":"22","displayName":"Home"},"score":"0"}]}]}
def red(minute="60'"):
 return {"id":"R1","type":{"text":"Red Card"},"clock":{"displayValue":minute},
  "team":{"id":"11"},"participants":[{"athlete":{"id":"9","displayName":"Jude Example"}}]}
def sub(text="Tactical substitution at 60'",who="Jude Example",minute="60'"):
 return {"id":"S1","type":{"text":"Substitution"},"clock":{"displayValue":minute},
  "text":text,"team":{"id":"11"},"participants":[
   {"type":"off","athlete":{"id":"9","displayName":who}},
   {"type":"on","athlete":{"id":"3","displayName":"Replacement"}}]}
def full(i,at,away=1,home=2,red_events=False):
 e=match(str(i),state="post",completed=True);e["date"]=at
 e["competitions"][0]["competitors"][0]["score"]=str(away)
 e["competitions"][0]["competitors"][1]["score"]=str(home)
 summary={"keyEvents":[red()]} if red_events else {"keyEvents":[]}
 return m.normalize_match(e,"eng.1",summary,"2026-12-06T21:00:00Z")
def history():
 return [full(i,(dt.datetime(2026,9,2,tzinfo=dt.timezone.utc)+dt.timedelta(days=i*6)).isoformat(),
  away=i%4,home=(i+1)%3) for i in range(12)]
class SoccerStateTests(unittest.TestCase):
 def test_red_card_second_yellow_not_yellow_and_correct_team(self):
  teams={"away":{"id":"11"},"home":{"id":"22"}}
  self.assertEqual(m.normalize_event(red(),teams)["kind"],"red-card")
  second={**red(),"type":{"text":"Second Yellow Card"}}
  self.assertEqual(m.normalize_event(second,teams)["kind"],"red-card")
  yellow={**red(),"type":{"text":"Yellow Card"}}
  self.assertIsNone(m.normalize_event(yellow,teams))
  wrong={**red(),"team":{"id":"99"}}
  self.assertIsNone(m.normalize_event(wrong,teams))
 def test_substitution_is_not_injury_until_source_explicitly_says_injured(self):
  teams={"away":{"id":"11"},"home":{"id":"22"}}
  tactical=m.normalize_event(sub(),teams)
  self.assertEqual(tactical["reason"],"unspecified")
  self.assertEqual(tactical["player"],"Jude Example")
  hurt=m.normalize_event(sub("Jude Example substituted after injury"),teams)
  self.assertEqual(hurt["reason"],"injury-explicit-in-source")
  ambiguous=sub();ambiguous["participants"]=[{"athlete":{"displayName":"Jude Example"}}]
  self.assertIsNone(m.normalize_event(ambiguous,teams)["player"])
  spoken={**ambiguous,"text":"Substitution, Real Madrid. Player On replaces Jude Bellingham."}
  self.assertEqual(m.normalize_event(spoken,teams)["player"],"Jude Bellingham")
 def test_match_discards_later_summary_cards_when_scoreboard_is_earlier(self):
  row=m.normalize_match(match(minute="47'"),"eng.1",{"keyEvents":[red("70'"),sub(minute="48'")]})
  self.assertEqual(row["events"],[])
  self.assertEqual(row["eventCoverage"],"reported")
 def test_soccer_score_predictions_react_to_real_time_and_score(self):
  g=m.normalize_match(match(),"eng.1",{"keyEvents":[red(),sub()]})
  hist=history()
  forecast=m.reforecast(g,hist,"2026-12-06T19:00:00Z")
  self.assertEqual(forecast["observedScore"],{"away":1,"home":0})
  self.assertFalse(forecast["redCardAdjustment"]["available"])
  self.assertFalse(forecast["playerContributionVerified"])
  self.assertFalse(forecast["injuryRiskEstimated"])
  self.assertTrue(0<forecast["outcomeModel"]["away"]<1)
  self.assertAlmostEqual(sum(forecast["outcomeModel"][k] for k in ("away","draw","home")),1,places=3)
  self.assertEqual(forecast["model"],"v409-conditional-score-time-poisson")
  later={**g,"minute":75}
  later["events"]=[{**x,"minute":60} for x in g["events"]]
  future=m.reforecast(later,hist,"2026-12-06T19:15:00Z")
  self.assertLess(future["remainingExpectedGoals"]["away"],forecast["remainingExpectedGoals"]["away"])
 def test_injuries_not_assumed_and_red_rate_requires_real_denominator(self):
  h=history()
  chance=m.empirical_red_rate(h,"eng.1","2026-12-06T18:00:00Z")
  self.assertFalse(chance["available"])
  self.assertEqual(chance["completedSample"],12)
  self.assertIn("40",chance["reason"])
  self.assertNotIn("injuryProbability",chance)
 def test_enough_completed_card_games_publish_empirical_interval_not_individual_red_chance(self):
  rows=[full(str(i),"2026-10-01T18:00:00Z",red_events=i%5==0) for i in range(50)]
  rate=m.empirical_red_rate(rows,"eng.1","2026-12-06T18:00:00Z")
  self.assertTrue(rate["available"])
  self.assertEqual(rate["redGames"],10)
  self.assertAlmostEqual(rate["fraction"],.2)
  self.assertLess(rate["interval95"][0],rate["fraction"])
  self.assertGreater(rate["interval95"][1],rate["fraction"])
 def test_missing_event_feed_or_unreadable_clock_must_not_invent_event_conditional_probabilities(self):
  good=m.normalize_match(match(),"eng.1",None)
  self.assertEqual(good["eventCoverage"],"unavailable")
  self.assertIsNone(m.reforecast(good,history(),"2026-12-06T19:00:00Z"))
  no_clock=m.normalize_match(match(minute="unknown"),"eng.1",{"keyEvents":[red()]})
  self.assertIsNone(m.reforecast(no_clock,history(),"2026-12-06T19:00:00Z"))
 def test_same_state_is_idempotent_and_changed_state_has_distinct_id(self):
  g=m.normalize_match(match(),"eng.1",{"keyEvents":[red()]},observed="2026-12-06T19:00:00Z")
  a=m.snapshot(g);g2={**g,"observedAt":"2026-12-06T19:01:00Z"}
  b=m.snapshot(g2)
  self.assertEqual(a["snapshotId"],b["snapshotId"])
  n={**g,"minute":65,"observedAt":"2026-12-06T19:05:00Z"}
  c=m.snapshot(n)
  self.assertNotEqual(a["snapshotId"],c["snapshotId"])
  self.assertEqual(len(m.append_unique([a],[b,c],"snapshotId")),2)
 def test_future_results_never_enter_live_model_training(self):
  g=m.normalize_match(match(),"eng.1",{"keyEvents":[red()]})
  hist=history()
  before=m.reforecast(g,hist,"2026-12-06T19:00:00Z")
  future=full("999999","2026-12-07T18:00:00Z",away=32,home=0)
  after=m.reforecast(g,hist+[future],"2026-12-06T19:00:00Z")
  self.assertEqual(before["remainingExpectedGoals"],after["remainingExpectedGoals"])
 def test_repository_legacy_results_can_supply_baselines_but_not_fake_red_events(self):
  rows=[{"sport":"soccer-england","completed":True,"eventKey":"soccer-england:87",
   "scheduledStart":"2026-11-11T10:00Z","teams":[{"homeAway":"away","sourceTeamId":"11","score":"2"},
   {"homeAway":"home","sourceTeamId":"22","score":"1"}]}]
  conv=m.from_legacy(rows)
  self.assertEqual(len(conv),1)
  self.assertEqual(conv[0]["eventCoverage"],"unavailable")
  self.assertEqual(conv[0]["events"],[])
 def test_true_pre_final_live_forecast_is_scored_against_later_result(self):
  current=m.normalize_match(match(),"eng.1",{"keyEvents":[red()]})
  f=m.reforecast(current,history(),"2026-12-06T19:05:00Z")
  final=full("123","2026-12-06T18:00:00Z",away=2,home=1)
  final["observedAt"]="2026-12-06T22:00:00Z"
  saved=json.dumps(f,sort_keys=True)
  grades=m.settle_forecasts([f],[final])
  self.assertEqual(len(grades),1)
  self.assertEqual(grades[0]["actualResult"],"away")
  self.assertTrue(grades[0]["brier3"]>=0)
  self.assertFalse(grades[0]["independentlyVerified"])
  self.assertEqual(saved,json.dumps(f,sort_keys=True))
  report=m.evaluation(grades)
  self.assertEqual(report["n"],1)
  self.assertFalse(report["automaticModelPromotion"])
 def test_postgame_or_backfilled_estimate_cannot_earn_false_accuracy_credit(self):
  current=m.normalize_match(match(),"eng.1",{"keyEvents":[red()]})
  f=m.reforecast(current,history(),"2026-12-06T19:05:00Z")
  final=full("123","2026-12-06T18:00:00Z")
  final["observedAt"]="2026-12-06T22:00:00Z"
  self.assertEqual(m.settle_forecasts([{**f,"predictedAt":"2026-12-07T11:00:00Z"}],[final]),[])
  self.assertEqual(m.settle_forecasts([f],[]),[])
  self.assertEqual(m.evaluation([])["n"],0)
 def test_historical_source_final_can_be_retrieved_for_card_learning_without_fake_live_forecast(self):
  original={"gameKey":"soccer-england:654321","scheduledStart":"2026-10-10T19:00Z",
   "complete":True,"teams":{"away":{"id":"11","score":2,"name":"A"},
   "home":{"id":"22","score":1,"name":"H"}}}
  converted=m.archived_as_scoreboard(original)
  self.assertEqual(converted["id"],"654321")
  self.assertEqual(converted["status"]["type"]["state"],"post")
  self.assertTrue(converted["status"]["type"]["completed"])
  self.assertEqual(converted["competitions"][0]["competitors"][0]["score"],"2")
  row=m.normalize_match(converted,"eng.1",{"keyEvents":[red()]})
  self.assertTrue(row["complete"])
  self.assertIsNone(m.reforecast(row,history(),"2026-10-10T22:00:00Z"))
 def test_duplicate_completed_results_cannot_double_count_team_baselines(self):
  g=m.normalize_match(match(),"eng.1",{"keyEvents":[red()]})
  h=history()
  before=m.baseline(h,g)
  copy={**h[0],"eventCoverage":"unavailable"}
  after=m.baseline(h+[copy],g)
  self.assertEqual(before,after)
 def test_clock_parsing_stoppage_time_and_unknown(self):
  self.assertEqual(m.minute("45+4'"),49)
  self.assertEqual(m.minute("76'"),76)
  self.assertIsNone(m.minute("HALF"))
 def test_run_creates_real_sourced_empty_live_archive_without_future_predictions(self):
  with tempfile.TemporaryDirectory() as d,patch.object(m,"ROOT",Path(d)):
   row=match(state="post",completed=True)
   def fake(url):
    if "/scoreboard?" in url:return {"events":[row]} if "eng.1" in url else {"events":[]}
    if "/summary?" in url:return {"keyEvents":[red()]}
    raise AssertionError(url)
   m.run(dt.datetime(2026,12,6,22,tzinfo=dt.timezone.utc),provider=fake)
   report=m.read("live/soccer-live-status.json",{})
   self.assertTrue(report["completedSummariesStored"]>=1)
   self.assertEqual(report["realSavedReforecasts"],0)
   self.assertFalse(report["outcomeProbabilitiesCalibrated"])
if __name__=="__main__":unittest.main()
