import importlib.util, pathlib, unittest
spec=importlib.util.spec_from_file_location("tactical",pathlib.Path(__file__).with_name("nfl-tactical-data.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
class Tests(unittest.TestCase):
 def test_missing_not_zero(self):
    self.assertIsNone(m.bit(""))
    self.assertEqual(m.bit("0"),0)
    self.assertIsNone(m.number("NA"))
 def test_play_metrics(self):
    rows=[dict(game_id="g",play_id=str(i),play_type="pass",qb_dropback="1",epa=".2",qb_hit="0",down="1",wp=".5",yards_gained="20",qtr="3") for i in range(10)]
    v=m.capture_metrics(rows,{})
    self.assertAlmostEqual(v["epaPlay"]["value"],.2)
    self.assertEqual(v["qbHitRate"]["value"],0)
    self.assertNotIn("blitzRate",v)
    self.assertEqual(v["neutralPassRate"]["value"],1)
 def test_final_score_gate(self):
    fixture={"id":"next","away":"MIA","home":"DEN","history":{"away":[{"id":"x","day":"2026-11-01","away":"MIA","home":"DEN","awayScore":10,"homeScore":20}],"home":[]}}
    row={"game_id":"g","game_date":"2026-11-01","away_team":"MIA","home_team":"DEN","total_home_score":"21","total_away_score":"10"}
    self.assertEqual(m.resolve([fixture],[row],[],[])["next"]["away"],{})
if __name__=="__main__":unittest.main()
