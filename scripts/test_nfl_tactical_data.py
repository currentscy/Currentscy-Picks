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
 def test_ngs_recovery_only_missing_weeks(self):
    def row(w,p='a',volume=10,season=2026):
        return dict(week=w,season=season,season_type='REG',team_abbr='KC',player_gsis_id=p,rush_attempts=volume)
    calls=[]
    def archive(season,weeks,stat):
        calls.append((season,weeks,stat))
        return [row(2),row(2),row(1,'unexpected'),row(3,season=2025)], [3]
    rows,report=m.recover_ngs_weeks([row(1),row(1),row(4)],2026,{1,2,3},archive=archive)
    self.assertEqual(calls,[(2026,{2,3},'rushing')])
    self.assertEqual(rows,[row(1),row(2)])
    self.assertEqual(report['primaryWeeks'],[1])
    self.assertEqual(report['recoveredWeeks'],[2])
    self.assertEqual(report['missingWeeks'],[3])
 def test_ngs_recovery_rejects_conflicting_identity_and_unavailable_archive(self):
    r=dict(week=1,season=2026,season_type='REG',team_abbr='KC',player_gsis_id='a',rush_attempts=10)
    def unavailable(*args,**kwargs):raise OSError('unavailable')
    rows,report=m.recover_ngs_weeks([r,{**r,'rush_attempts':11}],2026,{1},archive=unavailable)
    self.assertEqual(rows,[])
    self.assertEqual(report['missingWeeks'],[1])
if __name__=="__main__":unittest.main()
