"""V3.7.6 race-safe ledger reconciliation tests (no network or GitHub keys)."""
import importlib.util
import json
from pathlib import Path
import unittest

modpath=Path(__file__).with_name("publish-research-ledger.py")
spec=importlib.util.spec_from_file_location("publish_research_ledger",modpath)
publisher=importlib.util.module_from_spec(spec)
spec.loader.exec_module(publisher)

def raw(value):return (json.dumps(value)+"\n").encode()
def merged(file,ours,theirs):
 data,why=publisher.reconcile(file,raw(ours),raw(theirs) if theirs is not None else None)
 return json.loads(data),why

class PublisherTests(unittest.TestCase):
 def test_league_editions_freeze_and_grades_reconcile(self):
  initial={"id":"nba-opening","picks":["a"]}
  final={"id":"nba-pregame","picks":["b"]}
  editions,_=merged("matchup-decisions/league-predictions/nba/20261220.json",[{**initial,"picks":["c"]},final],[initial])
  self.assertEqual(editions,[initial,final])
  row={"id":"nba-opening|timestamp|1","sport":"nba","gameId":"1","source":"summary","observedAt":"2026-12-20T23:00:00Z"}
  hit={"key":"old","observedAt":row["observedAt"],"status":"hit","actual":11,"marketSettlement":False}
  new={**hit,"key":"new"}
  old={**row,"legs":[hit,{"key":"new","status":"unverified"}]}
  results,_=merged("matchup-decisions/league-results/nba/20261220.json",[{**row,"legs":[{**hit,"status":"miss"},new]}],[old])
  self.assertEqual(results[0]["legs"],[hit,new])

 def test_never_replace_existing_pregame_prediction(self):
  remote=[{"predictionId":"p1","baselineProbability":.6}]
  job=[{"predictionId":"p1","baselineProbability":.9},{"predictionId":"p2","baselineProbability":.4}]
  result,reason=merged("stage3/pregame-predictions.json",job,remote)
  self.assertEqual(result,[remote[0],job[1]])
  self.assertEqual(reason,"merged-immutable")
 def test_union_of_completed_outcomes_without_rewriting_history(self):
  r=[{"predictionId":"p1","result":1}]
  j=[{"predictionId":"p2","result":0},{"predictionId":"p1","result":0}]
  value,_=merged("stage3/verified-outcomes.json",j,r)
  self.assertEqual(value,[r[0],j[0]])
 def test_immutable_halftime_forecast_never_rewritten_by_later_reassessment(self):
  remote=[{"forecastId":"nfl:1:halftime","revisedFinal":{"away":21,"home":17}}]
  job=[{"forecastId":"nfl:1:halftime","revisedFinal":{"away":42,"home":0}},
       {"forecastId":"nfl:1:q3","revisedFinal":{"away":27,"home":21}}]
  value,reason=merged("live/nfl-forecasts.json",job,remote)
  self.assertEqual(reason,"merged-immutable")
  self.assertEqual(value[0],remote[0])
  self.assertEqual(len(value),2)
 def test_competing_game_state_archives_are_unioned_not_replaced(self):
  remote=[{"snapshotId":"s1","status":"STATUS_HALFTIME"}]
  job=[{"snapshotId":"s1","status":"tampered"},{"snapshotId":"s2","status":"STATUS_FINAL"}]
  value,_=merged("live/nfl-snapshots.json",job,remote)
  self.assertEqual(value[0],remote[0])
  self.assertEqual(value[1]["status"],"STATUS_FINAL")
 def test_soccer_replay_forecast_cannot_be_replaced_by_later_model(self):
  previous=[{"forecastId":"soccer-spain:12:abc","predictedAt":"2026-12-04T19:00Z","outcomeModel":{"home":0.5}}]
  latest=[{"forecastId":"soccer-spain:12:abc","predictedAt":"2026-12-04T20:00Z","outcomeModel":{"home":0.9}},
   {"forecastId":"soccer-spain:12:def","predictedAt":"2026-12-04T20:10Z","outcomeModel":{"home":0.7}}]
  merged_data,reason=merged("live/soccer-forecasts.json",latest,previous)
  self.assertEqual(reason,"merged-immutable")
  self.assertEqual(merged_data[0],previous[0])
  self.assertEqual(len(merged_data),2)
 def test_soccer_settled_outcomes_cannot_be_changed_after_final(self):
  first=[{"forecastId":"soccer-spain:12:abc","actualResult":"draw"}]
  second=[{"forecastId":"soccer-spain:12:abc","actualResult":"away"},
          {"forecastId":"soccer-spain:12:def","actualResult":"home"}]
  data,why=merged("live/soccer-outcomes.json",second,first)
  self.assertEqual(why,"merged-immutable")
  self.assertEqual(data,[first[0],second[1]])
 def test_soccer_distinct_card_states_union_across_competing_writes(self):
  previous=[{"snapshotId":"abc","state":{"events":[]}}]
  latest=[{"snapshotId":"abc","state":{"events":["tampered"]}},
   {"snapshotId":"def","state":{"events":[{"kind":"red-card"}]}}]
  data,_=merged("live/soccer-snapshots.json",latest,previous)
  self.assertEqual(data[0],previous[0])
  self.assertEqual(data[1],latest[1])
 def test_prefer_newer_remote_report(self):
  ours={"generatedAt":"2026-12-04T16:00:00Z","summary":{"games":100}}
  remote={"generatedAt":"2026-12-04T17:00:00Z","summary":{"games":112}}
  value,reason=merged("stage2/latest.json",ours,remote)
  self.assertEqual(value,remote)
  self.assertEqual(reason,"kept-newer-remote")
 def test_replace_stale_remote_report(self):
  job={"generatedAt":"2026-12-04T18:00:00Z","summary":{"games":115}}
  remote={"generatedAt":"2026-12-04T17:00:00Z","summary":{"games":112}}
  value,reason=merged("stage3/evaluation.json",job,remote)
  self.assertEqual(value,job)
  self.assertEqual(reason,"current-run")
 def test_never_overwrite_same_hash_archive(self):
  job={"score":"new"};remote={"score":"original"}
  value,reason=merged("stage5/snapshots/abc.json",job,remote)
  self.assertEqual(value,remote)
  self.assertEqual(reason,"existing-immutable-snapshot")
 def test_empty_latest_unparseable_falls_back_safely(self):
  result,why=publisher.reconcile("audit.json",b'{"ok":true}',b'not-json')
  self.assertEqual(result,b'{"ok":true}')
  self.assertEqual(why,"replace-unparsed")
 def test_daily_empty_board_can_be_replaced_and_nonempty_board_cannot(self):
  empty={"day":"20261205","observedAt":"2026-12-05T08:00:00Z","entries":[]}
  filled={"day":"20261205","observedAt":"2026-12-05T08:10:00Z","entries":[{"id":"one"}]}
  changed={"day":"20261205","observedAt":"2026-12-05T10:00:00Z","entries":[{"id":"two"}]}
  file="daily/nba/20261205.json"
  self.assertEqual(merged(file,filled,empty)[0],filled)
  self.assertEqual(merged(file,changed,filled)[0],filled)
  self.assertEqual(merged(file,empty,filled)[0],filled)
 def test_missing_file_gets_written(self):
  value,why=merged("stage1/latest.json",{"collectedAt":"2026-12-04T19:00:00Z"},None)
  self.assertEqual(why,"new")
  self.assertIn("collectedAt",value)


class MatchupGradeRecoveryTests(unittest.TestCase):
 def test_recover_missing_legs_preserve_verified_and_merge_concurrent_attempts(self):
  at="2026-12-09T22:00:00Z"
  base={"id":"board","sport":"nfl","gameId":"game","source":"official","observedAt":at}
  def hit(key,actual):return {"key":key,"status":"hit","actual":actual,"observedAt":at,"marketSettlement":False}
  old={**base,"legs":[hit("a",4),{"key":"b","status":"unverified"}]}
  next={**base,"observedAt":"2026-12-10T00:00:00Z","legs":[hit("a",0),hit("b",0),hit("c",5)]}
  for path in ("matchup-decisions/results/nfl/game.json","matchup-decisions/research-results/nfl/game.json"):
   rows,reason=merged(path,[next],[old])
   self.assertEqual(reason,"merged-independent-grades")
   self.assertEqual([x["actual"] for x in rows[0]["legs"]],[4,0,5])
   self.assertEqual(merged(path,[old],rows)[0],rows)
   self.assertEqual(merged(path,[{**next,"source":"wrong"}],[old])[0],[old])
  self.assertEqual(merged("matchup-decisions/predictions/nfl/game.json",[next],[old])[0],[old])

class HigherThresholdMergeTests(unittest.TestCase):
 def test_higher_thresholds_merge_separately(self):
  r={'id':'x','sport':'nfl','gameId':'g','source':'espn','observedAt':'2026-12-19T18:00:00Z','legs':[],'higherThresholds':[{'key':'p','status':'unverified'}]}
  resolved={'key':'p','status':'hit','actual':101,'marketSettlement':False,'observedAt':'2026-12-19T19:00:00Z'}
  job={**r,'observedAt':'2026-12-19T19:00:00Z','higherThresholds':[resolved]}
  value,_=merged('matchup-decisions/results/nfl/g.json',[job],[r])
  self.assertEqual(value[0]['higherThresholds'],[resolved])
  self.assertEqual(value[0]['legs'],[])
  value,_=merged('matchup-decisions/results/nfl/g.json',[r],value)
  self.assertEqual(value[0]['higherThresholds'],[resolved])

if __name__=="__main__":unittest.main()

class CoverageReconciliation451(unittest.TestCase):
 def test_calendar_merge_preserves_disjoint_dates_and_newest_check(self):
  a={'checkedAt':'2026-12-05T18:00:00Z','status':'ok','count':3}
  b={'checkedAt':'2026-12-06T18:00:00Z','status':'inconclusive','count':0}
  ours={'generatedAt':b['checkedAt'],'checks':{'a':b,'c':a}}
  remote={'generatedAt':a['checkedAt'],'checks':{'a':a,'b':a}}
  result,reason=merged('stabilization/coverage.json',ours,remote)
  self.assertEqual(result['checks'],{'a':b,'b':a,'c':a})
  self.assertEqual(reason,'merged-calendar-coverage')

class NFLScoreCaptureReconciliation(unittest.TestCase):
 def test_pregame_comparison_immutable(self):
  remote=[{'id':'v|available|p','candidate':21}]
  job=[{'id':'v|available|p','candidate':99},{'id':'v|complete|p','candidate':22}]
  result,reason=merged('live-intelligence/score-captures/20261213.json',job,remote)
  self.assertEqual(reason,'merged-immutable')
  self.assertEqual(result,[remote[0],job[1]])

class UnifiedCompetitionReconciliation(unittest.TestCase):
 def test_concurrent_challenger_archives_are_immutable_and_unioned(self):
  remote=[{'id':'old','baseline':'a','candidates':[{'pick':'b'}]},{'id':'remote-only','baseline':'b'}]
  incoming=[{'id':'old','baseline':'b'},{'id':'incoming-only','baseline':'a'}]
  value,why=merged('unified-competition/captures.json',incoming,remote)
  self.assertEqual(why,'merged-immutable')
  self.assertEqual(value,remote+[incoming[1]])

class ParlayCheckpointReconciliation(unittest.TestCase):
 def test_research_checkpoints_merge_without_overwriting(self):
  for kind in ('research-predictions','research-results','factor-predictions','factor-results'):
   remote=[{'id':'early','value':1}]
   incoming=[{'id':'early','value':2},{'id':'late','value':3}]
   value,why=merged('matchup-decisions/'+kind+'/nba/123.json',incoming,remote)
   self.assertEqual(why,'merged-independent-grades' if kind in ('research-results','factor-results') else 'merged-immutable')
   self.assertEqual(value,remote+[incoming[1]])

class NFLCompactSnapshotReconciliation(unittest.TestCase):
 def test_old_writers_cannot_restore_unused_early_states(self):
  def row(i,status,period,complete=False):
   return {"snapshotId":str(i),"gameKey":"nfl:1","status":status,"period":period,"complete":complete}
  early=[row(1,"STATUS_SCHEDULED",0),row(2,"STATUS_IN_PROGRESS",1),row(3,"STATUS_IN_PROGRESS",2)]
  retained=[row(4,"STATUS_HALFTIME",2),row(5,"STATUS_IN_PROGRESS",3),row(6,"STATUS_FINAL",4,True),row(7,"UNKNOWN",1)]
  old=early+retained
  value,why=merged("live/nfl-snapshots.json",old,retained)
  self.assertEqual(value,retained)
  self.assertEqual(why,"merged-immutable")
  self.assertEqual(merged("live/nfl-snapshots.json",retained,old)[0],retained)
  self.assertEqual(merged("live/nfl-snapshots.json",old,None)[0],retained)
  self.assertEqual(merged("live/soccer-snapshots.json",old,[])[0],old)
 def test_malformed_nfl_snapshot_archive_does_not_erase_previous(self):
  old=[{"snapshotId":"a","status":"STATUS_HALFTIME"}]
  self.assertEqual(merged("live/nfl-snapshots.json",{"bad":True},old)[0],old)

class CompactPredictionLedgerTests(unittest.TestCase):
 def test_game_index_unions_concurrent_writers(self):
  remote={"schemaVersion":1,"futureMetadata":"retain","games":[{"gameKey":"nba:1","start":"original"},{"gameKey":"nfl:2","start":"remote"}]}
  local={"schemaVersion":1,"games":[{"gameKey":"nba:1","start":"changed"},{"gameKey":"nba:3","start":"local"}]}
  result,why=merged("stage3/game-index.json",local,remote)
  self.assertEqual(why,"merged-game-index")
  self.assertEqual(result["games"],[remote["games"][0],local["games"][1],remote["games"][1]])
  self.assertEqual(result["futureMetadata"],"retain")
 def test_game_index_invalid_incoming_cannot_erase_remote(self):
  remote={"schemaVersion":1,"games":[{"gameKey":"nba:1"}]}
  self.assertEqual(merged("stage3/game-index.json",{"games":[]},remote)[0],remote)
 def test_compact_existing_and_new_prediction_arrays(self):
  source=b'[ { "predictionId": "p1", "note": "a b", "value": 1.2300 } ]\n'
  for remote in (None,source):
   data,_=publisher.reconcile("stage3/pregame-predictions.json",source,remote)
   self.assertEqual(data,b'[{"predictionId":"p1","note":"a b","value":1.2300}]\n')
   self.assertEqual(json.loads(data),json.loads(source))
 def test_nfl_archive_merge_retains_all_existing_evidence(self):
  a={"forecastId":"a","trace":{"factor":0.75}}
  b={"forecastId":"b","trace":{"factor":0.2}}
  result,_=merged("live/nfl-forecasts.json",[dict(a,trace={}),b],[a])
  self.assertEqual(result,[a,b])

 def test_soccer_compact_archives_preserve_records_and_original_identity(self):
  for name,key in (("snapshots","snapshotId"),("forecasts","forecastId"),("games","gameKey"),("outcomes","forecastId")):
   with self.subTest(archive=name):
    file="live/soccer-"+name+".json"
    first={key:"original","evidence":{"note":"keep spaces","value":0.75}}
    new={key:"new","evidence":{"events":["red card"]}}
    old=(json.dumps([first],indent=2)+"\n").encode()
    for remote in (None,old):
     compact,_=publisher.reconcile(file,old,remote)
     self.assertEqual(json.loads(compact),[first])
     self.assertLess(len(compact),len(old))
    incoming=raw([{**first,"evidence":{}},new])
    compact,reason=publisher.reconcile(file,incoming,old)
    self.assertEqual(reason,"merged-immutable")
    self.assertEqual(json.loads(compact),[first,new])
    self.assertEqual(compact,(json.dumps([first,new],separators=(",",":"),ensure_ascii=False)+"\n").encode())

class NHLPlayerArchiveReconciliation(unittest.TestCase):
 def test_nhl_board_is_immutable_and_results_merge_without_regrading(self):
  board={"day":"20261215","capturedAt":"2026-12-15T15:00Z","picks":[{"key":"a"}]}
  incoming={**board,"picks":[{"key":"b"}]}
  self.assertEqual(merged("daily-player-picks/nhl/predictions/20261215.json",incoming,board)[0],board)
  a={"key":"a","actual":3,"status":"hit","marketSettlement":False,"observedAt":"2026-12-16T04:00Z"}
  b={**a,"key":"b","actual":1,"status":"miss"}
  old={"day":board["day"],"capturedAt":board["capturedAt"],"legs":[a]}
  job={**old,"legs":[{**a,"actual":0,"status":"miss"},b]}
  self.assertEqual(merged("daily-player-picks/nhl/results/20261215.json",job,old)[0]["legs"],[a,b])
  self.assertEqual(merged("daily-player-picks/nhl/results/20261215.json",{**job,"capturedAt":"different"},old)[0],old)

class GameCapture533Tests(unittest.TestCase):
 def test_merge_distinct_fixtures_and_preserve_observed_final(self):
  old={"id":"a","kickoff":"2026-12-21T00:00:00Z","firstObserved":"2026-12-20T12:00:00Z","observedAt":"2026-12-21T03:00:00Z","state":"final-observed","reason":"pregame-record-created","scores":{"home":2,"away":1}}
  incoming={**old,"firstObserved":"2026-12-20T14:00:00Z","observedAt":"2026-12-21T04:00:00Z","state":"awaiting-final","scores":None,"reason":None}
  base={"schemaVersion":1,"scope":"nhl","day":"20261220"}
  result,why=merged("game-capture/nhl/20261220.json",{**base,"observedAt":incoming['observedAt'],"fixtures":[incoming,{**incoming,"id":"b"}]},{**base,"observedAt":old['observedAt'],"fixtures":[old]})
  self.assertEqual(why,"merged-fixture-observations")
  self.assertEqual(result['fixtures'][0],old)
  self.assertEqual(len(result['fixtures']),2)
