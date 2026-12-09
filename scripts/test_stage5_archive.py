import unittest
from stage5_archive import snapshot
E={"events":[{"eventKey":"nba:1","sport":"nba","scheduledStart":"2026-11-21T01:00:00Z",
 "observedAt":"2026-11-20T22:00:00Z","sourceUrl":"https://example.org/score",
 "teams":[{"sourceTeamId":"1","homeAway":"home","score":None},{"sourceTeamId":"2","homeAway":"away","score":None}],"completed":False}]}
class ArchiveTests(unittest.TestCase):
 def test_pregame_archive(self):
  import datetime as dt
  m,r=snapshot(E,now=dt.datetime(2026,11,20,23,tzinfo=dt.timezone.utc))
  self.assertEqual(len(r),1)
  self.assertEqual(r[0][1]["phase"],"pregame")
  self.assertIsNone(r[0][1]["teams"][0]["score"])
 def test_dedup(self):
  import datetime as dt
  now=dt.datetime(2026,11,20,23,tzinfo=dt.timezone.utc)
  m,r=snapshot(E,now=now)
  m2,r2=snapshot(E,m,now)
  self.assertEqual(len(r2),0)
 def test_postgame_requires_final(self):
  import datetime as dt
  e={"events":[dict(E["events"][0],observedAt="2026-11-21T05:00:00Z",completed=True)]}
  m,r=snapshot(e,now=dt.datetime(2026,11,21,6,tzinfo=dt.timezone.utc))
  self.assertEqual(len(r),0)
 def test_postgame_final(self):
  import datetime as dt
  e={"events":[dict(E["events"][0],observedAt="2026-11-21T05:00:00Z",completed=True,teams=[
   {"sourceTeamId":"1","homeAway":"home","score":"100"},{"sourceTeamId":"2","homeAway":"away","score":"95"}])]}
  m,r=snapshot(e,now=dt.datetime(2026,11,21,6,tzinfo=dt.timezone.utc))
  self.assertEqual(r[0][1]["phase"],"postgame")
 def test_future_observation_excluded(self):
  import datetime as dt
  m,r=snapshot(E,now=dt.datetime(2026,11,20,20,tzinfo=dt.timezone.utc))
  self.assertEqual(len(r),0)
 def test_nfl_repeated_poll_and_reordered_teams(self):
  import datetime as dt
  now=dt.datetime(2026,11,20,23,tzinfo=dt.timezone.utc)
  e=dict(E["events"][0],eventKey="nfl:1",sport="nfl")
  m,r=snapshot({"events":[e]},now=now)
  later=dict(e,observedAt="2026-11-20T22:30:00Z",teams=list(reversed(e["teams"])))
  m2,r2=snapshot({"events":[later]},m,now)
  self.assertEqual(r2,[])
  self.assertEqual(m2,m)
  self.assertEqual(r[0][1]["sourceObservedAt"],e["observedAt"])
 def test_nfl_legacy_snapshot_dedup(self):
  import datetime as dt
  now=dt.datetime(2026,11,20,23,tzinfo=dt.timezone.utc)
  e=dict(E["events"][0],eventKey="nfl:1",sport="nfl")
  m,r=snapshot({"events":[e]},now=now)
  m["entries"][0].pop("stateDigest")
  later=dict(e,observedAt="2026-11-20T22:30:00Z")
  m2,r2=snapshot({"events":[later]},m,now,legacy_loader=lambda entry:r[0][1])
  self.assertEqual(r2,[])
  self.assertEqual(m2,m)
 def test_nfl_final_changes_and_pregame_preserved(self):
  import datetime as dt
  now=dt.datetime(2026,11,21,6,tzinfo=dt.timezone.utc)
  e=dict(E["events"][0],eventKey="nfl:1",sport="nfl")
  m,_=snapshot({"events":[e]},now=now)
  final=dict(e,observedAt="2026-11-21T05:00:00Z",completed=True,teams=[dict(e["teams"][0],score="21"),dict(e["teams"][1],score="17")])
  m2,r2=snapshot({"events":[final]},m,now)
  self.assertEqual(len(r2),1)
  unchanged=dict(final,observedAt="2026-11-21T05:15:00Z")
  corrected=dict(unchanged,teams=[dict(final["teams"][0],score="24"),final["teams"][1]])
  m3,r3=snapshot({"events":[unchanged,corrected]},m2,now)
  self.assertEqual(len(r3),1)
  self.assertEqual(len(m3["entries"]),3)
 def test_all_sport_retention_deduplicates(self):
  import datetime as dt
  now=dt.datetime(2026,11,20,23,tzinfo=dt.timezone.utc)
  for sport in ("nba","nhl","ncaa-football","ncaa-basketball","soccer-england","tennis","ufc","mlb"):
   with self.subTest(sport=sport):
    e=dict(E["events"][0],eventKey=sport+":1",sport=sport)
    m,r=snapshot({"events":[e]},now=now)
    later=dict(e,observedAt="2026-11-20T22:30:00Z")
    m2,r2=snapshot({"events":[later]},m,now)
    self.assertEqual(r2,[])
    self.assertEqual(m2,m)
    self.assertIn("stateDigest",m2["entries"][-1])
    legacy={"schemaVersion":5,"entries":[{k:v for k,v in m["entries"][0].items() if k!="stateDigest"}]}
    m3,r3=snapshot({"events":[later]},legacy,now,legacy_loader=lambda entry:r[0][1])
    self.assertEqual(r3,[])
    self.assertEqual(m3,legacy)
 def test_distinct_sources_and_reschedule_preserved(self):
  import datetime as dt
  now=dt.datetime(2026,11,20,23,tzinfo=dt.timezone.utc)
  m,_=snapshot(E,now=now)
  e=dict(E["events"][0],observedAt="2026-11-20T22:30:00Z")
  m2,r2=snapshot({"events":[dict(e,sourceUrl="https://example.org/other"),dict(e,scheduledStart="2026-11-21T02:00:00Z")]},m,now)
  self.assertEqual(len(r2),2)
  self.assertEqual(len(m2["entries"]),3)
if __name__=="__main__":unittest.main()
