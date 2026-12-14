import unittest,datetime as dt,importlib.util,pathlib
spec=importlib.util.spec_from_file_location("official",pathlib.Path(__file__).with_name("ncaa-official-stats.py"));M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
class TestOfficial(unittest.TestCase):
 def test_identity_and_roster(self):
  now=dt.datetime(2026,12,10,tzinfo=M.UTC)
  common=dict(contest_id="100",espn_game_id="200",season=2026)
  s=[dict(common,team_id="a",opponent_id="b",team_name="Alpha",date="2026-12-01",outcome="W",team_score=20,opponent_score=10),dict(common,team_id="b",opponent_id="a",team_name="Beta",date="2026-12-01",outcome="L",team_score=10,opponent_score=20)]
  l=[dict(common,home_away="away",team="Alpha",final=20),dict(common,home_away="home",team="Beta",final=10)]
  t=[dict(common,stat="3rd Down Conversions",period="Total",away_team="Alpha",home_team="Beta",away_value="5-10",home_value="3-10")]
  p=[dict(common,team_id="a",name="A Runner",number="5",position="RB",category="rushing",rush_attempts="10",yds_rush="80")]
  r=[dict(season=2026,team_id="a",player_id="99",player_name="A Runner",jersey="5",position="RB")]
  g,c=M.compile_stats(s,l,t,p,r,2026,now)
  self.assertEqual(c["qualifiedGames"],1)
  self.assertEqual(g["200"]["sides"]["away"]["stats"]["third"],[5,10])
  self.assertEqual(g["200"]["sides"]["away"]["runners"][0]["position"],"RB")
  self.assertFalse(M.compile_stats(s,[dict(l[0],final=21),l[1]],t,p,r,2026,now)[0])
  self.assertEqual(M.compile_stats(s,l,t,p,[dict(r[0],jersey="6")],2026,now)[1]["verifiedRushingRoles"],0)
  old=[dict(x,date="2026-09-01") for x in s]
  self.assertIn("200",M.compile_stats(old,l,t,p,r,2026,now)[0])
if __name__=="__main__":unittest.main()

class TestScheduleProof(unittest.TestCase):
 def test_reciprocal(self):
  now=dt.datetime(2026,12,14,tzinfo=M.UTC)
  a=dict(contest_id="100",espn_game_id="200",season=2026,team_id="a",opponent_id="b",date="09/01/2026",outcome="W",team_score=20,opponent_score=10)
  b=dict(a,team_id="b",opponent_id="a",outcome="L",team_score=10,opponent_score=20)
  self.assertEqual(M.reciprocal_schedule_finals([a,b],[],2026,now)["200"]["unorderedScores"],[10,20])
  self.assertFalse(M.reciprocal_schedule_finals([a],[],2026,now))
  self.assertFalse(M.reciprocal_schedule_finals([a,b],[dict(contest_id="100",espn_game_id="200",season=2026,final=21)],2026,now))

class TestUnmapped(unittest.TestCase):
 def test_optional_espn_schedule_id(self):
  now=dt.datetime(2026,12,10,tzinfo=M.UTC)
  s=[dict(contest_id="100",espn_game_id=None,season=2026,team_id="a",opponent_id=None,team_name="Alpha",date="12/01/2026",outcome="Win",team_score=20,opponent_score=10)]
  l=[dict(contest_id="100",espn_game_id="200",season=2026,home_away="away",team="Alpha",final=20),dict(contest_id="100",espn_game_id="200",season=2026,home_away="home",team="Beta",final=10)]
  g,c=M.compile_stats(s,l,[],[],[],2026,now)
  self.assertEqual(g["200"]["sides"]["away"]["ncaaTeamId"],"a")
  self.assertIsNone(g["200"]["sides"]["home"]["ncaaTeamId"])
  g,c=M.compile_stats(s,[dict(x,espn_game_id=None) for x in l],[],[],[],2026,now)
  self.assertIn("ncaa:100",g)


class TestReciprocalIdentity(unittest.TestCase):
 def test_mapped_reciprocal_score_join_with_different_display_labels(self):
  now=dt.datetime(2026,12,10,tzinfo=M.UTC)
  common=dict(contest_id="100",espn_game_id="200",season=2026)
  s=[dict(common,team_id="a",opponent_id="b",team_name="Alpha College",date="12/01/2026",outcome="W",team_score=20,opponent_score=10),dict(common,team_id="b",opponent_id="a",team_name="Beta College",date="12/01/2026",outcome="L",team_score=10,opponent_score=20)]
  l=[dict(common,home_away="away",team="Alpha",final=20),dict(common,home_away="home",team="Beta",final=10)]
  g,c=M.compile_stats(s,l,[],[],[],2026,now)
  self.assertEqual(g["200"]["sides"]["away"]["ncaaTeamId"],"a")
  self.assertEqual(g["200"]["sides"]["home"]["ncaaTeamId"],"b")
  self.assertEqual(c["identityDiagnostics"]["reciprocalScoreIdentity"],1)
  self.assertFalse(M.compile_stats([s[0],dict(s[1],opponent_id="wrong")],l,[],[],[],2026,now)[0])
  self.assertFalse(M.compile_stats(s,[dict(l[0],final=21),l[1]],[],[],[],2026,now)[0])
  self.assertFalse(M.compile_stats(s[:1],l,[],[],[],2026,now)[0])
