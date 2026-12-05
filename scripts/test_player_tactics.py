import importlib.util,pathlib,unittest
spec=importlib.util.spec_from_file_location('tactics',pathlib.Path(__file__).with_name('player-tactics.py'));M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)
class TestTactics(unittest.TestCase):
 def test_id_collision(self):
    self.assertEqual(M.identities([{'gsis_id':'x','espn_id':'1'},{'gsis_id':'y','espn_id':'1'}]),{})
 def test_current_coverage_requires_chart(self):
    rows=[dict(game_id='g'+str(i//10),play_id=str(i),qb_dropback='1') for i in range(30)]
    chart={(r['game_id'],float(r['play_id'])):{'defense_coverage_type':'COVER_3'} for r in rows}
    self.assertIsNone(M.coverage(rows,{},2026,2026))
    self.assertFalse(M.coverage(rows,chart,2026,2025)['currentSeason'])
    self.assertEqual(M.coverage(rows,chart,2026,2026)['shells'],{'COVER_3':30})
 def test_play_types_and_no_zero_fill(self):
    rows=[dict(game_id='g'+str(i//5),play_id=str(i),pass_attempt='1',receiver_player_id='r',passer_player_id='q',air_yards='15',complete_pass='1',receiving_yards='12',epa='.2',qb_dropback='1',down='1',score_differential='10') for i in range(15)]
    out=M.splits(rows,{}, {'r':('1','Receiver'),'q':('2','QB')})
    self.assertEqual(out['1']['target:intermediate']['yardsPerOpportunity'],12)
    self.assertNotIn('target:blitz',out['1'])
    self.assertEqual(M.profile(rows,{})['leadingEarlyPass']['value'],1)
 def test_defender_events_are_not_assignments(self):
    row=dict(defteam='DET',pass_attempt='1',receiver_player_id='r',pass_defense_1_player_id='d',pass_defense_2_player_id='d')
    self.assertEqual(M.defensive_events([row],{'r':('1','Receiver'),'d':('2','Defender')},'DET')['1'][0]['events'],1)
if __name__=='__main__':unittest.main()

class TestCoachLineage(unittest.TestCase):
 def test_prior_team_follows_verified_coordinator_not_franchise(self):
    rows=[];chart={}
    for team in ('BAL','MIA','TEN','LAC'):
      for i in range(36):
        g=team+str(i//12);r=dict(game_id=g,play_id=str(i),play_type='pass',qb_dropback='1',defteam=team,posteam='OTHER',home_team=team,away_team='OTHER',home_coach='Other',away_coach='Other');rows.append(r);chart[(g,float(i))]={'defense_coverage_type':'COVER_3' if team=='BAL' else 'COVER_1'}
    bal=M.portable_staff('BAL','Jesse Minter',2026,rows,chart);nyg=M.portable_staff('NYG','John Harbaugh',2026,rows,chart)
    self.assertEqual(bal['coveragePrior']['priorTeam'],'MIA')
    self.assertEqual(bal['headCoachDefensivePrior']['priorTeam'],'LAC')
    self.assertEqual(nyg['coveragePrior']['priorTeam'],'TEN')
    self.assertIsNone(M.portable_staff('BAL','Unknown',2026,rows,chart)['coveragePrior'])
