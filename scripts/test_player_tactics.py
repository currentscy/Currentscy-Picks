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

class TestPriorCoverageLineage(unittest.TestCase):
 def test_prior_scheme_requires_verified_lineage_same_team_and_coach(self):
    own=[];defense=[];chart={};ids={'q':('1','QB'),'r':('2','Receiver')}
    for g in range(4):
        for i in range(20):
            row=dict(game_id='o'+str(g),game_date='2025-10-01',season='2025',season_type='REG',play_id=str(i),play_type='pass',pass_attempt='1',qb_dropback='1',passer_player_id='q',receiver_player_id='r',complete_pass='1',passing_yards='4' if i<10 else '12',posteam='BAL',defteam='CLE',home_team='BAL',home_coach='Coach')
            own.append(row);chart[(row['game_id'],float(i))]={'defense_coverage_type':'COVER_1' if i<10 else 'COVER_3'}
            d=dict(row,game_id='d'+str(g),posteam='PIT',defteam='DEN');defense.append(d);chart[(d['game_id'],float(i))]={'defense_coverage_type':'COVER_1' if i<15 else 'COVER_3'}
    side={'team':'BAL','coach':'Coach'};opp={'coachLineage':{'staffVerified':True,'staff':{'defense':'DC'},'coveragePrior':{'season':2025,'priorTeam':'DEN','coach':'DC'}}}
    args=(own,defense,chart,ids,2026)
    signal=M.prior_scheme_signals(*args,side,opp,'2026-12-13T18:00Z')['1']
    self.assertFalse(signal['currentSeason'])
    self.assertEqual(signal['sourceSeason'],2025)
    self.assertEqual(signal['players']['1']['passYds']['baseline'],8)
    self.assertEqual(signal['players']['1']['passYds']['matchup'],6)
    self.assertEqual(M.prior_scheme_signals(*args,dict(side,coach='Other'),opp,'2026-12-13T18:00Z'),{})
    self.assertEqual(M.prior_scheme_signals(*args,side,{'coachLineage':dict(opp['coachLineage'],staffVerified=False)},'2026-12-13T18:00Z'),{})
    self.assertEqual(M.prior_scheme_signals(*args,side,opp,'2025-09-30T18:00Z'),{})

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


class TestDefenderWindows(unittest.TestCase):
 def test_season_fallback_and_recent_windows(self):
    players=[{'gsis_id':'g','espn_id':'123','pfr_id':'P1','display_name':'Corner'}]
    games=['2026_01_BAL_TB','2026_02_BAL_TB','2026_03_BAL_TB','2026_04_BAL_TB','2026_05_BAL_TB','2026_06_BAL_TB']
    rows=[dict(game_id=g,team='BAL',pfr_player_id='P1',def_targets='4',def_completions_allowed='2',def_yards_allowed='24') for g in games[:3]]
    rows.append(dict(rows[0],team='TB',def_yards_allowed='99'))
    out=M.defender_profiles(rows,players,games[1:6],'BAL',games)[0]
    self.assertEqual(out['profileWindow'],'season')
    self.assertEqual(out['yardsPerTarget'],6)
    self.assertEqual(out['windows']['last5']['targets'],8)
    self.assertEqual(out['windows']['last3']['targets'],0)
    self.assertIsNone(out['windows']['last3']['yardsPerTarget'])
    self.assertEqual(out['completionRate'],.5)
 def test_small_sample_and_conflicting_rows(self):
    players=[{'gsis_id':'g','espn_id':'123','pfr_id':'P1','display_name':'Corner'}]
    row=dict(game_id='2026_01_BAL_TB',team='BAL',pfr_player_id='P1',def_targets='2',def_completions_allowed='1',def_yards_allowed='8')
    out=M.defender_profiles([row,row],players,[row['game_id']],'BAL')[0]
    self.assertEqual(out['status'],'limited_sample')
    self.assertEqual(out['targets'],2)
    self.assertFalse(out['sampleAdequate'])
    self.assertEqual(M.defender_profiles([row,dict(row,def_yards_allowed='12')],players,[row['game_id']],'BAL'),[])


class TestQuarterbackSituations(unittest.TestCase):
 def test_release_time_and_target_preferences(self):
    ids={'q':('1','QB'),'a':('2','WR'),'b':('3','TE')}
    rows=[dict(game_id='g',play_id=str(i),pass_attempt='1',passer_player_id='q',receiver_player_id=rec,complete_pass='1',receiving_yards='8',air_yards='3',down='3',ydstogo='8',yardline_100='15',score_differential='-7') for i,rec in enumerate(('a','b','a','unknown'))]
    chart={('g',0.0):{'n_blitzers':'1','read_thrown':'0'},('g',1.0):{'n_blitzers':'0','read_thrown':'CHK'}}
    part={('g',0.0):{'time_to_throw':'2.2','was_pressure':'true','defense_man_zone_type':'MAN'},('g',1.0):{'time_to_throw':'3.1','was_pressure':'false','defense_man_zone_type':'ZONE'}}
    x=M.quarterback_situations(rows,chart,part,ids,2026)['1']['situations']
    self.assertEqual(x['all']['attempts'],4)
    self.assertEqual(x['all']['timingN'],2)
    self.assertAlmostEqual(x['all']['avgTimeToThrow'],2.65)
    self.assertEqual(x['all']['identifiedTargets'],3)
    self.assertEqual(x['all']['receivers'][0]['targetShare'],.5)
    self.assertEqual(x['pressuredBlitz']['receivers'][0]['id'],'2')
    self.assertEqual(x['read:CHK']['receivers'][0]['id'],'3')
    self.assertEqual(x['thirdLong']['attempts'],4)
    self.assertEqual(x['redZone']['attempts'],4)
    self.assertFalse(x['all']['sampleAdequate'])
    y=M.quarterback_situations(rows,chart,{},ids,2026)['1']['situations']
    self.assertIsNone(y['all']['avgTimeToThrow'])
    self.assertNotIn('cleanPocket',y)
    self.assertNotIn('pressured',y)
    self.assertEqual(y['blitz']['attempts'],1)


class TestCompactQuarterbackSignals(unittest.TestCase):
 def test_matchup_mix_is_compact_and_missing_timing_stays_unknown(self):
    ids={'q':('1','QB'),'a':('2','WR'),'b':('3','TE')}
    rows=[];chart={}
    for g in range(4):
        for i in range(20):
            high=i<10;rec='a' if (i<6 if high else i<12) else 'b'
            r=dict(game_id=str(g),play_id=str(i),pass_attempt='1',passer_player_id='q',receiver_player_id=rec,complete_pass='1',receiving_yards='8')
            rows.append(r);chart[(str(g),float(i))]={'n_blitzers':'1' if high else '0'}
    situations=M.quarterback_situations(rows,chart,{},ids,2026)
    # Opponent exposure can differ from the QB's historical exposure.
    out=M.compact_qb_signals(situations,{'blitz':{'rate':.75,'n':80,'games':4}})
    q=out['1'];self.assertEqual(q['condition'],'blitz')
    self.assertAlmostEqual(q['receivers']['2']['baselineShare'],.4)
    self.assertAlmostEqual(q['receivers']['2']['matchupShare'],.5)
    self.assertIsNone(q['highRelease']);self.assertIsNone(q['lowRelease'])
    self.assertNotIn('situations',q)
    self.assertEqual(M.defensive_exposure(rows,chart,{})['blitz']['rate'],.5)
    self.assertNotIn('pressure',M.defensive_exposure(rows,chart,{}))
    self.assertEqual(M.compact_qb_signals(situations,{}),{})


 def test_observed_zero_target_cell_is_not_missing_data(self):
    ids={'q':('1','QB'),'a':('2','WR'),'b':('3','TE')};rows=[];chart={}
    for g in range(4):
        for i in range(20):
            high=i<10
            rows.append(dict(game_id=str(g),play_id=str(i),pass_attempt='1',passer_player_id='q',receiver_player_id='a' if high else 'b',complete_pass='1',receiving_yards='8'))
            chart[(str(g),float(i))]={'n_blitzers':'1' if high else '0'}
    exposure={'blitz':{'rate':.75,'n':80,'games':4}}
    q=M.compact_qb_signals(M.quarterback_situations(rows,chart,{},ids,2026),exposure)['1']
    self.assertEqual(q['receivers']['2']['baselineShare'],.5)
    self.assertEqual(q['receivers']['2']['matchupShare'],.75)
    self.assertEqual(q['receivers']['3']['matchupShare'],.25)
    missing=[dict(rows[0],receiver_player_id='unknown')]+rows[1:]
    self.assertEqual(M.compact_qb_signals(M.quarterback_situations(missing,chart,{},ids,2026),exposure),{})
    invalid={k:{'n_blitzers':'12'} for k in chart}
    self.assertNotIn('blitz',M.defensive_exposure(rows,invalid,{}))
    self.assertNotIn('blitz',M.quarterback_situations(rows,invalid,{},ids,2026)['1']['situations'])

class TestPocketResearch(unittest.TestCase):
 def test_pressure_blitz_and_sack_denominators(self):
    ids={'q':('1','QB')};rows=[];chart={};part={}
    for g in range(4):
        for i in range(20):
            key=(str(g),float(i));high=i<10;sack=i==0
            rows.append(dict(game_id=str(g),play_id=str(i),play_type='pass',passer_player_id='q',pass_attempt='0' if sack else '1',sack='1' if sack else '0',complete_pass='0' if sack else '1',passing_yards='4' if high else '12'))
            chart[key]={'n_blitzers':'1' if high else '0','n_pass_rushers':'5' if high else '4'}
            part[key]={'was_pressure':'1' if high else '0','time_to_throw':'2.3' if high else '3.1'}
    own,stats=M.pocket_research(rows,chart,part,ids)
    self.assertEqual(len(own),80)
    self.assertAlmostEqual(stats(own)['sack'],.05)
    self.assertEqual(stats(own)['releaseN'],76)
    against=[dict(x,pressure=int(i%4!=0)) for i,x in enumerate(own)]
    q=M.compact_pocket_signals(own,against,stats)['1']
    self.assertEqual(q['condition'],'pressure')
    self.assertAlmostEqual(q['opponentRate'],.75)
    self.assertLess(q['metrics']['passYds']['matchupPerOpportunity'],q['metrics']['passYds']['baselinePerOpportunity'])
    self.assertAlmostEqual(q['highRelease'],2.3)
    missing,stats=M.pocket_research(rows,chart,{},ids)
    q=M.compact_pocket_signals(missing,missing,stats)['1']
    self.assertEqual(q['condition'],'blitz')
    self.assertIsNone(q['highRelease'])
    self.assertEqual(M.compact_pocket_signals(missing,missing[:10],stats),{})


class TestFrontProfiles(unittest.TestCase):
 def test_front_profiles_identity_samples_and_missing_stats(self):
    players=[{'gsis_id':'g','espn_id':'1','pfr_id':'P','display_name':'Linemen'}]
    d=dict(game_id='g1',team='BAL',pfr_player_id='P',def_pressures='3',def_sacks='1',def_times_hitqb='1')
    snap=dict(game_id='g1',team='BAL',pfr_player_id='P',offense_snaps='0',defense_snaps='40',offense_pct='0',defense_pct='.8')
    x=M.front_profiles([d,d,dict(d,team='TB')],[snap],players,{'g1'},{'g1'},'BAL')['1']
    self.assertEqual(x['pressures'],3)
    self.assertEqual(x['pressuresGames'],1)
    self.assertEqual(x['sacks'],1)
    self.assertIsNone(x['hurries'])
    self.assertEqual(x['recentDefenseShare'],.8)
    y=M.front_profiles([d,dict(d,def_pressures='4')],[snap],players,{'g1'},{'g1'},'BAL')['1']
    self.assertIsNone(y['pressures'])
    self.assertEqual(y['rushGames'],0)


class TestLinePresence(unittest.TestCase):
 def test_presence_requires_full_lineup_and_multiple_games(self):
    common=['00-'+str(i).zfill(7) for i in range(1,11)]
    a='00-0000011';b='00-0000012'
    rows=[];part={}
    for g in range(3):
        for i in range(20):
            on=i<10
            rows.append(dict(game_id=str(g),play_id=str(i),play_type='pass',pass_attempt='1',sack='0'))
            part[(str(g),float(i))]={'offense_players':';'.join(common+[a if on else b]),'was_pressure':'1' if on else '0'}
    x=M.line_presence(rows,part,{a:('1','A'),b:('2','B')},'offense')['1']
    self.assertEqual(x['onN'],30);self.assertEqual(x['offN'],30)
    self.assertEqual(x['onPressureRate'],1);self.assertEqual(x['offPressureRate'],0)
    self.assertEqual(M.line_presence(rows,{}, {a:('1','A')},'offense'),{})


class TestRunDefenseResearch(unittest.TestCase):
 def test_box_mix_excludes_scrambles_and_conflicting_box_counts(self):
    ids={'r':('1','Runner'),'d':('2','Defender')};rows=[];chart={};part={}
    for g in range(4):
        for i in range(20):
            key=(str(g),float(i));heavy=i<10
            rows.append(dict(game_id=str(g),play_id=str(i),play_type='run',rush_attempt='1',rusher_player_id='r',rushing_yards='2' if heavy else '6',run_location='left' if heavy else 'right',run_gap='guard' if heavy else 'end',solo_tackle_1_player_id='d',epa='-.3' if heavy else '.2'))
            chart[key]={'n_defense_box':'8' if heavy else '6'}
            part[key]={'defenders_in_box':'8' if heavy else '6','defense_personnel':'4 DL, 3 LB, 4 DB'}
    rows.append(dict(rows[0],play_id='100',qb_scramble='1'))
    samples=M.run_research(rows,chart,part,ids)
    self.assertEqual(len(samples),80)
    defense=[dict(x,box='heavy' if i%4!=0 else 'light') for i,x in enumerate(samples)]
    q=M.compact_run_signals(samples,defense)['1']
    self.assertEqual(q['condition'],'box')
    self.assertEqual(q['baselineYpc'],4)
    self.assertEqual(q['matchupYpc'],3)
    self.assertEqual(q['defenseHeavyRate'],.75)
    self.assertEqual(q['fronts'][0]['personnel'],'4DL-3LB-4DB')
    self.assertEqual(M.run_tackle_events(samples,ids)['2']['runTacklePlays'],80)
    part[('0',0.0)]['defenders_in_box']='6'
    self.assertIsNone(M.run_research(rows,chart,part,ids)[0]['box'])
    self.assertEqual(M.compact_run_signals(samples,defense[:10]),{})
 def test_direction_fallback_without_box_or_personnel(self):
    ids={'r':('1','Runner')};rows=[]
    for g in range(4):
        for i in range(20):
            rows.append(dict(game_id=str(g),play_id=str(i),play_type='run',rush_attempt='1',rusher_player_id='r',rushing_yards='3',run_location='left' if i<10 else 'right'))
    own=M.run_research(rows,{}, {},ids)
    defense=[dict(x,location='left' if i%4 else 'right',yards=2 if i%4 else 6) for i,x in enumerate(own)]
    q=M.compact_run_signals(own,defense)['1']
    self.assertEqual(q['condition'],'direction')
    self.assertEqual(q['baselineYpc'],3)
    self.assertEqual(q['matchupYpc'],4)
    self.assertEqual(q['fronts'],[])
    self.assertNotIn('runnerHeavyRate',q)


class TestExpandedRunSources(unittest.TestCase):
 def test_contact_stats_weighted_and_weekly_only(self):
    players=[{'gsis_id':'g','espn_id':'1','pfr_id':'P','display_name':'Player'}]
    games={f'2026_{i:02}_BAL_TB' for i in range(1,4)}
    rush=[];defense=[];ngs=[]
    for i in range(1,4):
        g=f'2026_{i:02}_BAL_TB';c=10*i
        rush.append(dict(game_id=g,team='BAL',pfr_player_id='P',carries=str(c),rushing_yards_before_contact=str(c),rushing_yards_after_contact=str(2*c),rushing_broken_tackles=str(i)))
        defense.append(dict(game_id=g,team='BAL',pfr_player_id='P',def_tackles_combined=str(4*i),def_missed_tackles=str(i)))
        ngs.append(dict(season='2026',season_type='REG',week=str(i),team_abbr='BAL',player_gsis_id='g',rush_attempts=str(c),rush_yards=str(4*c),expected_rush_yards=str(3*c),rush_yards_over_expected=str(c),percent_attempts_gte_eight_defenders='25',avg_time_to_los='2.5'))
    ngs.append(dict(ngs[0],week='0',rush_attempts='10000'))
    rush.append(dict(rush[0],team='TB'))
    x=M.contact_profiles(rush,defense,ngs,players,games,'BAL',2026)['1']
    self.assertEqual(x['beforeContactPerCarry']['value'],1)
    self.assertEqual(x['afterContactPerCarry']['value'],2)
    self.assertAlmostEqual(x['brokenTacklesPerCarry']['value'],.1)
    self.assertAlmostEqual(x['missedTackleRate']['value'],.2)
    self.assertEqual(x['rushYardsOverExpectedPerCarry']['value'],1)
    self.assertEqual(x['ngsHeavyBoxRate']['value'],.25)
    self.assertEqual(x['timeToLineOfScrimmage']['carries'],60)
    self.assertEqual(M.contact_profiles([],[],[],players,games,'BAL',2026),{})
 def test_scheme_snapshot_requires_permission_freshness_and_identity(self):
    r={'provider':'NFL Next Gen Trends','team':'BAL','season':2026,'seasonType':'REG','source':'https://www.nfl.com/stats/ngs/trends/teams/baltimore-ravens','observedAt':'2026-12-09T12:00:00Z','dataThrough':'2026-12-07T12:00:00Z','metrics':{'insideZone':.2,'outsideZone':.3,'gap':.25,'man':.2}}
    feed={'schemaVersion':1,'publicationAllowed':True,'rows':[r]}
    args=('BAL',2026,'2026-12-13T18:00:00Z','2026-12-10T12:00:00Z')
    self.assertEqual(M.verified_scheme_context(feed,*args)['NFL Next Gen Trends']['metrics']['gap'],.25)
    self.assertEqual(M.verified_scheme_context(dict(feed,publicationAllowed=False),*args),{})
    self.assertEqual(M.verified_scheme_context(dict(feed,rows=[dict(r,season=2025)]),*args),{})
    self.assertEqual(M.verified_scheme_context(dict(feed,rows=[dict(r,observedAt='2026-12-14T00:00:00Z')]),*args),{})


class TestNGSArchiveFallback(unittest.TestCase):
 def test_normalize_week_validates_team_player_and_week(self):
    import runpy
    m=runpy.run_path(str(pathlib.Path(__file__).with_name('nfl-tactical-data.py')))
    teams=[{'season':2026,'teamId':'100','abbr':'BAL'}]
    raw={'season':2026,'seasonType':'REG','week':13,'stats':[{'teamId':'100','player':{'gsisId':'00-0000001','season':2026,'seasonType':'REG','week':13,'currentTeamId':'100'},'rushAttempts':12,'rushYards':60,'expectedRushYards':48,'rushYardsOverExpected':12,'percentAttemptsGteEightDefenders':25,'avgTimeToLos':2.7}]}
    rows=m['normalize_ngs_week'](raw,teams,2026,13)
    self.assertEqual(len(rows),1)
    self.assertEqual(rows[0]['team_abbr'],'BAL')
    self.assertEqual(rows[0]['rush_yards_over_expected'],12)
    self.assertEqual(rows[0]['avg_time_to_los'],2.7)
    self.assertIn('SportsDataverse',rows[0]['ngs_source'])
    self.assertEqual(m['normalize_ngs_week'](raw,teams,2026,12),[])
    self.assertEqual(m['normalize_ngs_week'](raw,teams+[dict(teams[0],abbr='TB')],2026,13),[])
    self.assertEqual(m['normalize_ngs_week'](raw,[],2026,13),[])


class TestCoverageSchemeResearch(unittest.TestCase):
 def test_charted_mix_includes_target_allocation_and_excludes_unknown(self):
    ids={'q':('1','QB'),'r':('2','Receiver'),'s':('3','Slot')}
    rows=[];part={}
    for g in range(4):
        for i in range(20):
            high=i<10;rec='r' if (i<8 if high else i<12) else 's'
            rows.append(dict(game_id=str(g),play_id=str(i),play_type='pass',pass_attempt='1',qb_dropback='1',passer_player_id='q',receiver_player_id=rec,complete_pass='1',passing_yards='4' if high else '12'))
            part[(str(g),float(i))]={'defense_coverage_type':'COVER_1' if high else 'COVER_3','defense_man_zone_type':'MAN' if high else 'ZONE','defense_personnel':'4 DL, 2 LB, 5 DB','route':'SLANT'}
    own=M.scheme_plays(rows,part,ids)
    defense=[dict(x,shell='COVER_1' if i%4!=0 else 'COVER_3') for i,x in enumerate(own)]
    q=M.scheme_signals(own,defense)['1']
    self.assertEqual(q['condition'],'shell')
    self.assertEqual(q['players']['1']['passYds']['baseline'],8)
    self.assertEqual(q['players']['1']['passYds']['matchup'],6)
    self.assertAlmostEqual(q['players']['2']['receptions']['baseline'],.5)
    self.assertAlmostEqual(q['players']['2']['receptions']['matchup'],.65)
    self.assertEqual(M.scheme_summary(own)['primaryRoute']['counts'],{'SLANT':80})
    self.assertEqual(M.scheme_summary(own)['personnel']['counts'],{'nickel':80})
    self.assertEqual(M.scheme_signals(M.scheme_plays(rows,{},ids),defense),{})
    self.assertEqual(M.scheme_signals(own,defense[:8]),{})
 def test_primary_route_does_not_imply_target_route(self):
    row={'game_id':'g','play_id':'1','play_type':'pass','pass_attempt':'1','receiver_player_id':'r','passer_player_id':'q','complete_pass':'0'}
    x=M.scheme_plays([row],{('g',1.0):{'route':'GO','defense_coverage_type':'COVER_1'}},{'q':('1','QB'),'r':('2','Receiver')})[0]
    self.assertEqual(x['primaryRoute'],'GO')
    self.assertIsNone(x['manZone'])
    self.assertIsNone(x['personnel'])


class TestPriorSchemeContext(unittest.TestCase):
 def test_prior_context_keeps_identity_and_explicit_season(self):
    rows=[dict(game=str(g),qb='q',shell='COVER_1',manZone='man',yards=5,complete=1) for g in range(4) for i in range(12)]
    out=M.historical_scheme_context(rows,{'q'},2025)
    self.assertEqual(out['q']['season'],2025)
    self.assertFalse(out['q']['currentSeason'])
    self.assertEqual(out['q']['splits']['shell']['COVER_1']['yardsPerPassOpportunity'],5)
    self.assertEqual(M.historical_scheme_context(rows,{'other'},2025),{})


class TestExpandedCoverageSources(unittest.TestCase):
 def test_receiving_archive_and_weighted_profile(self):
    import runpy
    m=runpy.run_path(str(pathlib.Path(__file__).with_name('nfl-tactical-data.py')))
    teams=[{'season':2026,'teamId':'100','abbr':'BAL'}]
    players=[{'gsis_id':'g','espn_id':'1','display_name':'Receiver'}]
    rows=[]
    for i in range(1,4):
        payload={'season':2026,'seasonType':'REG','week':i,'stats':[{'teamId':'100','player':{'gsisId':'g','season':2026,'seasonType':'REG','week':i,'currentTeamId':'100'},'targets':10*i,'receptions':5*i,'yards':50*i,'avgCushion':2*i,'avgSeparation':i,'avgIntendedAirYards':8,'avgYAC':3,'avgExpectedYAC':2,'avgYACAboveExpectation':1}]}
        rows+=m['normalize_ngs_week'](payload,teams,2026,i,'receiving')
    self.assertEqual(len(rows),3)
    games={f'2026_{i:02}_BAL_TB' for i in range(1,4)}
    p=M.receiving_tracking_profiles(rows,players,games,'BAL',2026)['1']['metrics']
    self.assertAlmostEqual(p['separation']['value'],140/60)
    self.assertEqual(p['separation']['n'],60)
    self.assertEqual(p['yacAboveExpected']['n'],30)
    self.assertEqual(p['yacAboveExpected']['value'],1)
    self.assertEqual(M.receiving_tracking_profiles(rows,players,games,'TB',2026),{})
    self.assertEqual(M.receiving_tracking_profiles(rows,players,{'2026_01_BAL_TB'},'BAL',2026),{})
 def test_coverage_trends_requires_date_permission_and_correct_team(self):
    row={'provider':'NFL Next Gen Trends','team':'BAL','season':2026,'seasonType':'REG','source':'https://www.nfl.com/stats/ngs/trends/teams/baltimore-ravens','observedAt':'2026-12-09T12:00:00Z','dataThrough':'2026-12-07T12:00:00Z','metrics':{'manRate':.3,'zoneRate':.7,'pressRate':.5,'singleHighRate':.45,'splitSafetyRate':.5,'coverZeroRate':.05,'baseRate':.3,'nickelRate':.6,'dimeRate':.1}}
    f={'schemaVersion':1,'publicationAllowed':True,'rows':[row]}
    args=('BAL',2026,'2026-12-13T18:00:00Z','2026-12-10T12:00:00Z')
    self.assertEqual(M.verified_coverage_trends(f,*args)['metrics']['pressRate'],.5)
    self.assertIsNone(M.verified_coverage_trends(dict(f,publicationAllowed=False),*args))
    self.assertIsNone(M.verified_coverage_trends(dict(f,rows=[dict(row,dataThrough=None)]),*args))
    self.assertIsNone(M.verified_coverage_trends(dict(f,rows=[dict(row,team='TB')]),*args))


class TestTargetAreaAlternative(unittest.TestCase):
 def test_depth_mix_and_contested_evidence_not_press(self):
    ids={'q':('1','QB'),'r':('2','Receiver')};rows=[];chart={}
    for g in range(4):
        for i in range(20):
            short=i<15
            rows.append(dict(game_id=str(g),play_id=str(i),play_type='pass',pass_attempt='1',passer_player_id='q',receiver_player_id='r',complete_pass='1',receiving_yards='5' if short else '15',air_yards='5' if short else '25',pass_location='middle'))
            chart[(str(g),float(i))]={'is_contested_ball':'1' if i%4==0 else '0'}
    own=M.target_area_research(rows,chart,ids)
    defense=[dict(x,depth='short' if i%2==0 else 'deep',area='short:middle' if i%2==0 else 'deep:middle',yards=4 if i%2==0 else 16) for i,x in enumerate(own)]
    q=M.target_area_signals(own,defense)['1']['2']
    self.assertEqual(q['condition'],'area')
    self.assertEqual(q['metrics']['recYds']['baseline'],10)
    self.assertEqual(q['metrics']['recYds']['matchup'],7)
    self.assertEqual(q['receiver']['contestedRate'],.25)
    self.assertNotIn('pressRate',q)
    self.assertIsNone(M.target_area_signals(M.target_area_research(rows,{},ids),defense)['1']['2']['receiver']['contestedRate'])
    self.assertEqual(M.target_area_signals(own,defense[:10]),{})


class TestDefensivePersonnelWorkload(unittest.TestCase):
 def test_workload_and_low_share_contrast_no_missing_as_zero(self):
    players=[{'gsis_id':'g','espn_id':'1','pfr_id':'P','display_name':'Defender'}]
    games={};snaps=[]
    for i in range(1,8):
        gid='g'+str(i);day=f'2026-11-{i*3:02}'
        games[gid]=[dict(game_id=gid,game_date=day,defteam='BAL',play_type='pass',pass_attempt='1',complete_pass='1',passing_yards='5' if i<=3 else '10',receiver_player_id='r') for _ in range(20)]
        if i<7:snaps.append(dict(game_id=gid,team='BAL',pfr_player_id='P',defense_snaps='50' if i<=3 else '10',defense_pct='.8' if i<=3 else '.2'))
    p=M.defensive_workload(snaps,players,games,set(games),'BAL','2026-11-23T18:00Z')['1']
    self.assertEqual(p['seasonGamesObserved'],6)
    self.assertEqual(p['recentGamesEligible'],7)
    self.assertIsNone(p['snapsLast14Days'])
    self.assertAlmostEqual(p['last2Share'],.2)
    self.assertEqual(p['daysSinceTeamGame'],2)
    self.assertEqual(p['daysSinceLastObservedDefensiveSnap'],5)
    c=p['teamOutcomeContrast']['metrics']['recYds']
    self.assertEqual(c['lowN'],60);self.assertEqual(c['highN'],60)
    self.assertEqual(c['baseline'],7.5);self.assertEqual(c['lowShare'],10)
    self.assertNotIn('teamOutcomeContrast',M.defensive_workload(snaps[:4],players,games,set(games),'BAL','2026-11-23T18:00Z')['1'])
    self.assertEqual(M.defensive_workload([],players,games,set(games),'BAL','2026-11-23T18:00Z'),{})


class TestMatchedPressureDenominator(unittest.TestCase):
 def test_pressure_rate_uses_matched_player_games_only(self):
    players=[{'gsis_id':'g','espn_id':'1','pfr_id':'P','display_name':'Defender'}]
    ds=[];snaps=[];games={'a','b','c','d'}
    for gid in ('a','b','c'):
        ds.append(dict(game_id=gid,team='BAL',pfr_player_id='P',def_pressures='2'))
        snaps.append(dict(game_id=gid,team='BAL',pfr_player_id='P',defense_snaps='50',defense_pct='.8'))
    snaps.append(dict(game_id='d',team='BAL',pfr_player_id='P',defense_snaps='60',defense_pct='.9'))
    row=M.front_profiles(ds,snaps,players,games,games,'BAL')['1']
    self.assertEqual(row['pressuresPer100DefenseSnaps']['value'],4)
    self.assertEqual(row['pressuresPer100DefenseSnaps']['snaps'],150)
    self.assertEqual(row['pressuresPer100DefenseSnaps']['games'],3)
    self.assertNotIn('pressuresPer100DefenseSnaps',M.front_profiles(ds[:2],snaps,players,games,games,'BAL')['1'])


class TestSituationalDefense(unittest.TestCase):
 def test_down_clock_field_and_score_boundaries(self):
    ids={'q':('1','QB'),'r':('2','Receiver')}
    rows=[];chart={}
    for g in range(4):
        for i in range(20):
            early=i<15
            rows.append(dict(game_id=str(g),play_id=str(i),play_type='pass',qtr='4',down='1' if early else '3',ydstogo='10' if early else '7',yardline_100='50' if early else '5',half_seconds_remaining='300' if early else '120',score_differential='0',pass_attempt='1',passer_player_id='q',receiver_player_id='r',complete_pass='1',passing_yards='5',first_down='0' if early else '1',pass_touchdown='0'))
            chart[(str(g),float(i))]={'n_defense_box':'8','n_blitzers':'1'}
    own=M.situation_plays(rows,chart,ids)
    self.assertEqual(len(own),80)
    v=M.situation_summary(own)
    self.assertEqual(v['thirdLong']['plays'],20)
    self.assertEqual(v['thirdDown']['firstDown']['value'],1)
    self.assertEqual(v['goalLine']['box']['value'],8)
    self.assertEqual(v['redZone']['plays'],20)
    self.assertEqual(v['closeFinalTwoMinutes']['plays'],20)
    self.assertEqual(v['finalFiveMinutes']['plays'],80)
    defense=[dict(x,categories={**x['categories'],'down':'earlyDown' if i%2==0 else 'thirdLong'},recYds=4 if i%2==0 else 12) for i,x in enumerate(own)]
    q=M.situation_signals(own,defense)['2']['recYds']
    self.assertEqual(q['condition'],'down')
    self.assertEqual(q['baseline'],8);self.assertEqual(q['matchup'],6)
    self.assertEqual(M.situation_signals(own,defense[:10]),{})
    self.assertEqual(M.situation_plays([dict(rows[0],qtr='5')],chart,ids),[])
    self.assertEqual(M.situation_plays([dict(rows[0],qb_spike='1')],chart,ids),[])
    unknown=M.situation_plays([dict(rows[0],score_differential='',half_seconds_remaining='')],{},ids)[0]
    self.assertNotIn('score',unknown['categories']);self.assertNotIn('clock',unknown['categories'])
    self.assertIsNone(unknown['blitz'])


class TestRedZoneDrives(unittest.TestCase):
 def test_distinct_drives_and_unknown_conflicts(self):
    rows=[]
    for g in range(4):
        for d,res in [(1,'Touchdown'),(2,'Field goal'),(3,'Turnover')]:
            for i in range(3):
                rows.append(dict(game_id=str(g),posteam='BAL',fixed_drive=str(d),fixed_drive_result=res,qtr='4',play_type='run',yardline_100='10'))
    out=M.red_zone_drive_summary(rows)
    self.assertEqual(out['drives'],12);self.assertEqual(out['touchdowns'],4);self.assertEqual(out['fieldGoals'],4)
    self.assertAlmostEqual(out['touchdownRate'],1/3);self.assertAlmostEqual(out['scoringRate'],2/3)
    rows.append(dict(rows[0],fixed_drive_result='Punt'))
    self.assertEqual(M.red_zone_drive_summary(rows)['drives'],11)
    self.assertIsNone(M.red_zone_drive_summary(rows[:6]))


class TestCoachingAdjustments(unittest.TestCase):
 def test_paired_response_and_temporal_guard(self):
    rows=[];chart={};part={}
    for g in range(4):
        for q in range(1,5):
            for i in range(12):
                r=dict(game_id=str(g),game_date='2026-11-01',play_id=str(q*100+i),play_type='pass',defteam='BAL',posteam='PIT',home_team='BAL',home_coach='Coach',qtr=str(q),down='1',ydstogo='10',score_differential='0',qb_dropback='1',pass_attempt='1',complete_pass='1',passing_yards='10' if q==1 else '4',receiver_player_id='r',epa='.3' if q==1 else '-.1')
                rows.append(r);chart[(str(g),float(r['play_id']))]={'n_blitzers':'1' if q>1 else '0'}
    rows.append(dict(rows[0],game_id='future',game_date='2026-12-20'))
    x=M.coaching_adjustments(rows,chart,part,'BAL','PIT','Coach',{},'2026-12-10')
    self.assertEqual(x['games'],4)
    self.assertEqual(x['earlyFailureResponse']['passYds']['before'],10)
    self.assertEqual(x['earlyFailureResponse']['passYds']['after'],4)
    self.assertEqual(x['earlyFailureResponse']['blitz']['after'],1)
    self.assertEqual(x['directOpponent']['games'],4)
    self.assertEqual(x['opponentStyles']['passHeavy']['games'],4)
    self.assertEqual(M.coaching_adjustments(rows,{}, {},'BAL','PIT','Other',{},'2026-12-10')['games'],0)
    self.assertEqual(M.coaching_adjustments(rows[:48],{}, {},'BAL','PIT','Coach',{},'2026-12-10')['halftime'],{})

class TestOffensiveParticipation(unittest.TestCase):
 def test_measured_te_snap_share_and_play_presence(self):
    gsis='00-0000001'
    players=[{'gsis_id':gsis,'espn_id':'123','pfr_id':'T1'}]
    snaps=[];own=[];part={}
    for g in range(5):
        gid='g'+str(g);share=.8 if g>=3 else .4
        snaps.append(dict(game_id=gid,team='BAL',position='TE',pfr_player_id='T1',offense_snaps=str(int(60*share)),offense_pct=str(share)))
        for i in range(20):
            own.append(dict(game_id=gid,game_date='2026-11-0'+str(g+1),play_id=str(i),play_type='pass' if i<10 else 'run',qb_dropback='1' if i<10 else '0'))
            names=[gsis]+['00-%07d'%j for j in range(2,12)]
            part[(gid,float(i))]={'offense_players':';'.join(names)}
    gids={r['game_id'] for r in own}
    q=M.offensive_participation(snaps,players,own,part,gids,'BAL')['123']
    self.assertAlmostEqual(q['recentShare'],.8);self.assertAlmostEqual(q['priorShare'],.4)
    self.assertEqual(q['dropbackPresence']['chartedPlays'],50)
    self.assertEqual(q['designedRunPresence']['rate'],1)
    self.assertNotIn('routes',q);self.assertNotIn('blocks',q)
    self.assertEqual(M.offensive_participation(snaps[:-1],players,own,part,gids,'BAL'),{})
    self.assertNotIn('dropbackPresence',M.offensive_participation(snaps,players,own,{},gids,'BAL')['123'])
    self.assertEqual(M.offensive_participation(snaps+[dict(snaps[0],offense_pct='.5')],players,own,part,gids,'BAL'),{})

 def test_all_skill_positions_preserve_te_only_legacy_path(self):
    players=[dict(gsis_id='00-%07d'%i,espn_id=str(i),pfr_id='P'+str(i)) for i in range(1,7)]
    positions=('QB','RB','FB','WR','TE','OT')
    snaps=[];own=[]
    for g in range(5):
        gid='g'+str(g)
        own.append(dict(game_id=gid,game_date='2026-11-0'+str(g+1),play_id='1',play_type='pass',qb_dropback='1'))
        for i,pos in enumerate(positions,1):
            snaps.append(dict(game_id=gid,team='BAL',position=pos,pfr_player_id='P'+str(i),offense_snaps='30',offense_pct='.5'))
    gids={r['game_id'] for r in own}
    legacy=M.offensive_participation(snaps,players,own,{},gids,'BAL')
    allskill=M.offensive_participation(snaps,players,own,{},gids,'BAL',positions[:5])
    self.assertEqual(set(legacy),{'5'})
    self.assertEqual(set(allskill),{'1','2','3','4','5'})
    self.assertEqual(allskill['5'],legacy['5'])
    self.assertNotIn('dropbackPresence',allskill['1'])
    conflict=dict(snaps[0],offense_pct='.6')
    self.assertNotIn('1',M.offensive_participation(snaps+[conflict],players,own,{},gids,'BAL',positions[:5]))

class TestHybridTightEnd(unittest.TestCase):
 def test_prior_role_and_current_context(self):
    gsis='00-0000001';ids={gsis:('123','TE')}
    rows=[];part={};prior_chart={}
    for g in range(5):
        gid='g'+str(g)
        for i in range(40):
            drop=i<20
            r=dict(game_id=gid,game_date='2025-11-0'+str(g+1),season='2025',season_type='REG',play_id=str(i),play_type='pass' if drop else 'run',qb_dropback='1' if drop else '0',posteam='BAL',home_team='BAL',away_team='CLE',home_coach='Old')
            rows.append(r)
            names=['00-%07d'%j for j in range(2,13)]
            if (drop and i<16) or (not drop and i<28):names[0]=gsis
            part[(gid,float(i))]={'offense_players':';'.join(names)}
            prior_chart[(gid,float(i))]={'is_motion':'1' if i<20 else '0'}
    prior=M.historical_te_roles(rows,part,ids,2026)
    self.assertAlmostEqual(prior['123']['dropbackPresence'],.8)
    self.assertAlmostEqual(prior['123']['runPresence'],.4)
    self.assertAlmostEqual(prior['123']['overallPresence'],.6)
    now={'123':{'recentShare':.6}}
    q=M.hybrid_te_context(prior,now,'BAL','New',{}, {'dropbackRate':{'value':.6,'n':100},'motionRate':{'value':.7,'n':100}},rows,prior_chart,2026)['123']
    self.assertEqual(q['coachingContinuity'],'changed')
    self.assertAlmostEqual(q['schemeDrift']['dropbackRate'],.1)
    self.assertAlmostEqual(q['schemeDrift']['motionRate'],.2)
    self.assertFalse(q['teamChanged'])
    self.assertTrue(M.hybrid_te_context(prior,now,'CHI','New',{}, {},rows,prior_chart,2026)['123']['teamChanged'])
    self.assertEqual(M.hybrid_te_context(prior,{'123':{'recentShare':.6,'dropbackPresence':{'rate':.8}}},'BAL','New',{}, {},rows,prior_chart,2026),{})
    self.assertEqual(M.historical_te_roles(rows,{},ids,2026),{})

class TestOffensiveLine(unittest.TestCase):
 def test_snap_overlap_input_and_team_outcomes(self):
    players=[{'gsis_id':'00-0000001','espn_id':'123','pfr_id':'L1'}]
    snaps=[];own=[];chart={}
    for g in range(5):
        gid='g'+str(g)
        snaps.append(dict(game_id=gid,team='BAL',position='T',pfr_player_id='L1',offense_snaps='40',offense_pct='.8'))
        for i in range(40):
            drop=i<20
            r=dict(game_id=gid,game_date='2026-11-0'+str(g+1),play_id=str(i),play_type='pass' if drop else 'run',qb_dropback='1' if drop else '0',pass_attempt='1' if drop and i!=0 else '0',sack='1' if i==0 else '0',rush_attempt='0' if drop else '1',rushing_yards='4')
            own.append(r);chart[(gid,float(i))]={'n_pass_rushers':'4','n_blitzers':'1'}
    gids={r['game_id'] for r in own}
    q=M.offensive_line_evidence(snaps,players,own,chart,gids,'BAL')
    self.assertEqual(len(q['games']),5);r=q['games'][0]
    self.assertEqual(r['shares'],{'123':.8});self.assertEqual(r['passN'],20);self.assertEqual(r['nonSackN'],19);self.assertEqual(r['runN'],20);self.assertEqual(r['runYards'],80);self.assertEqual(r['blitzRate']['value'],1)
    bad=M.offensive_line_evidence(snaps+[dict(snaps[-1],offense_pct='.7')],players,own,chart,gids,'BAL')
    self.assertEqual(bad['games'][0]['shares'],{})
    self.assertEqual(M.offensive_line_evidence([],players,own,{},gids,'BAL')['games'][0]['shares'],{})

class TestOffensiveScheme(unittest.TestCase):
 def test_scheme_mix_and_known_flags(self):
    rows=[];chart={};ids={'00-0000001':('1','QB'),'00-0000002':('2','WR')}
    for g in range(5):
        for i in range(20):
            gid='g'+str(g);motion=i<(16 if g>=3 else 6)
            rows.append(dict(game_id=gid,game_date='2026-11-0'+str(g+1),play_id=str(i),play_type='pass',qb_dropback='1',pass_attempt='1',sack='0',complete_pass='1',passing_yards='10' if motion else '6',receiving_yards='10' if motion else '6',passer_player_id='00-0000001',receiver_player_id='00-0000002',shotgun='1'))
            chart[(gid,float(i))]={'is_motion':'1' if motion else '0'}
    result=M.offensive_scheme_evidence(rows,chart,{},ids)
    q=result['1']['passYds']['motion']
    self.assertEqual(q['knownN'],100);self.assertEqual(q['onN'],50);self.assertEqual(q['recentRate'],.8)
    self.assertAlmostEqual(q['baseline'],8);self.assertAlmostEqual(q['projected'],9.2)
    self.assertEqual(result['2']['recYds']['motion']['knownN'],100)
    self.assertNotIn('shotgun',result['1']['passYds'])
    self.assertNotIn('multipleTE',result['1']['passYds'])
    self.assertEqual(M.offensive_scheme_evidence(rows,{}, {},ids),{})
    self.assertEqual(M.offensive_scheme_evidence(rows[:80],chart,{},ids),{})

class TestHybridRouteFamilies(unittest.TestCase):
 def test_historical_route_tags_and_current_context(self):
    ids={'00-0000001':('1','QB'),'00-0000002':('2','WR')};old=[];current=[];part={}
    for g in range(5):
        for i in range(20):
            gid='old'+str(g);deep=i<10
            base=dict(game_id=gid,game_date='2025-11-0'+str(g+1),season='2025',season_type='REG',play_id=str(i),play_type='pass',pass_attempt='1',sack='0',complete_pass='1',air_yards='22' if deep else '5',pass_location='right',passing_yards='10' if deep else '6',receiving_yards='10' if deep else '6',passer_player_id='00-0000001',receiver_player_id='00-0000002',posteam='BAL',home_team='BAL',home_coach='Coach')
            old.append(base);part[(gid,float(i))]={'route':'GO' if deep else 'HITCH/CURL'}
            deep=i<(16 if g>=3 else 6)
            current.append(dict(base,game_id='new'+str(g),game_date='2026-11-0'+str(g+1),season='2026',air_yards='22' if deep else '5'))
    lib=M.historical_route_library(old,{},part,ids,2026)
    q=M.hybrid_route_context(current,{}, {},ids,lib,2026,'BAL','Coach',{})['1']['passYds']
    self.assertAlmostEqual(q['recent']['mix']['vertical'],.8);self.assertAlmostEqual(q['prior']['mix']['vertical'],.3)
    self.assertAlmostEqual(q['baseline'],8);self.assertAlmostEqual(q['projected'],9.2);self.assertEqual(q['recent']['direct'],0)
    self.assertEqual(q['coachingContinuity'],'unknown')
    self.assertEqual(M.hybrid_route_context(current,{}, {},ids,lib,2026,'BAL','New',{})['1']['passYds']['coachingContinuity'],'changed')
    self.assertEqual(M.hybrid_route_context([dict(r,posteam='CHI') for r in current],{}, {},ids,lib,2026,'CHI','Coach',{}),{})
    self.assertEqual(M.hybrid_route_context(current,{}, {},ids,M.historical_route_library(old,{}, {},ids,2026),2026,'BAL','Coach',{}),{})
    self.assertNotIn('exactConcept',q)
    self.assertEqual(M.hybrid_route_context(current[:80],{}, {},ids,lib,2026,'BAL','Coach',{}),{})

 def test_route_recovery_uses_supported_coarse_cell_but_never_overrides_direct_tag(self):
    flags=(None,None,None,None);example={'ctx':('short','outside',flags),'family':None}
    mix={('short','outside',flags):{'n':50,'games':5,'probabilities':{'screen':.9,'settle':.1}},('short','outside'):{'n':100,'games':8,'probabilities':{'settle':.9,'screen':.1}}}
    supported={'settle':{}}
    self.assertEqual(M.route_mix_evidence(example,mix,supported),({'settle':.9,'screen':.1},'coarse'))
    self.assertEqual(M.route_mix_evidence(example,mix)[1],'fine')
    self.assertEqual(M.route_mix_evidence(dict(example,family='screen'),mix,supported),({},'unsupported'))
    self.assertEqual(M.route_mix_evidence(dict(example,family='settle'),mix,supported),({'settle':1},'direct'))
    self.assertEqual(M.route_mix_evidence(example,{('short','outside'):{'n':20,'games':5,'probabilities':{'settle':1}}},supported),({},'unsupported'))

 def test_route_readiness_counts_target_context_not_routes_run(self):
    ids={'00-0000001':('1','QB'),'00-0000002':('2','WR')}
    row=dict(game_id='g',game_date='2026-11-01',play_id='1',play_type='pass',pass_attempt='1',sack='0',complete_pass='1',air_yards='5',pass_location='right',passing_yards='6',receiving_yards='6',passer_player_id='00-0000001',receiver_player_id='00-0000002',posteam='BAL')
    mix={('short','outside'):{'n':60,'games':6,'probabilities':{'settle':1}}}
    out=M.route_recovery_readiness([row],{}, {},ids,(mix,{}))
    self.assertEqual(out['2']['coarse'],1)
    self.assertEqual(out['1']['direct'],0)
    self.assertEqual(out['2']['eligible'],1)
    self.assertNotIn('routesRun',out['2'])
    self.assertEqual(M.route_recovery_readiness([row,row],{}, {},ids,(mix,{})),{})

class TestAuthorizedFullRoutes(unittest.TestCase):
 def test_complete_licensed_route_export_and_concept_join(self):
    from datetime import datetime,timezone
    now=datetime(2026,12,5,tzinfo=timezone.utc).timestamp()
    export={'schemaVersion':1,'season':2026,'provider':'Synthetic test provider','generatedAt':'2026-12-04T00:00:00Z','rights':{'automatedAnalysis':True,'predictionLearning':True,'publishAggregates':True},'plays':[]}
    ids={'00-0000001':('1','QB'),'00-0000002':('2','WR')};rows=[]
    for g in range(5):
        for i in range(20):
            gid='game'+str(g);mesh=i<(16 if g>=3 else 6)
            rows.append(dict(game_id=gid,game_date='2026-11-0'+str(g+1),play_id=str(i),play_type='pass',pass_attempt='1',sack='0',complete_pass='1',passing_yards='10' if mesh else '6',receiving_yards='10' if mesh else '6',passer_player_id='00-0000001',receiver_player_id='00-0000002',posteam='BAL'))
            export['plays'].append({'gameId':gid,'playId':i,'team':'BAL','observedAt':'2026-11-20T00:00:00Z','complete':True,'eligibleCount':5,'concept':'Mesh' if mesh else 'Other','eligible':[{'gsisId':'00-0000002','disposition':'route','route':'CROSS'},{'gsisId':'00-0000003','disposition':'route','route':'FLAT'},{'gsisId':'00-0000004','disposition':'block'},{'gsisId':'00-0000005','disposition':'route','route':'GO'},{'gsisId':'00-0000006','disposition':'route','route':'CURL'}]})
    index=M.authorized_route_index(export,2026,now);self.assertEqual(len(index),100)
    self.assertEqual(M.authorized_route_index(dict(export,rights={}),2026,now),{})
    self.assertEqual(M.authorized_route_index(dict(export,generatedAt='2026-12-06T00:00:00Z'),2026,now),{})
    bad=dict(export['plays'][0],eligibleCount=4)
    self.assertEqual(M.authorized_route_index(dict(export,plays=[bad]),2026,now),{})
    self.assertEqual(M.authorized_route_index(dict(export,plays=[export['plays'][0]]*2),2026,now),{})
    q=M.authorized_concept_evidence(rows,index,ids,'2026-12-06T18:00:00Z')['1']['passYds']
    self.assertAlmostEqual(q['baseline'],8);self.assertAlmostEqual(q['projected'],9.2)
    self.assertNotIn('members',q);self.assertEqual(q['knownN'],100)
    self.assertEqual(M.authorized_concept_evidence(rows,index,ids,'2026-11-19T18:00:00Z'),{})
    self.assertEqual(M.authorized_concept_evidence(rows,{k:v for k,v in list(index.items())[:20]},ids,'2026-12-06T18:00:00Z'),{})


class TestScoreStateVolume(unittest.TestCase):
 def test_score_states_are_exclusive_and_only_known_plays_count(self):
    rows=[]
    for game in range(4):
      for i in range(45):
        state=i//15
        passing=i%15 < (5,8,12)[state]
        rows.append(dict(game_id=str(game),play_id=str(i),play_type='pass' if passing else 'run',score_differential=str((10,0,-10)[state]),qb_dropback=str(int(passing)),pass_attempt=str(int(passing)),rush_attempt=str(int(not passing)),qb_scramble='0',sack='0'))
    rows.append(dict(rows[0],play_id='999',score_differential='NA'))
    rows.append(dict(rows[0],play_id='998',pass_attempt='NA'))
    out=M.game_script_profile(rows)
    self.assertEqual(out['plays'],180)
    self.assertEqual(out['games'],4)
    self.assertEqual(out['states']['leading']['attempts'],20)
    self.assertEqual(out['states']['neutral']['attempts'],32)
    self.assertEqual(out['states']['trailing']['attempts'],48)
    self.assertEqual(out['states']['leading']['designedCarries'],40)
    self.assertIsNone(M.game_script_profile(rows[:45]))
