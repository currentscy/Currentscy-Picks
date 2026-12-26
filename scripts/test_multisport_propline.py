import unittest, datetime as dt, json, tempfile
from pathlib import Path
from unittest.mock import patch
import multisport_propline as M
from nfl_propline import Invalid

NOW=1797950000
def iso(t):return dt.datetime.fromtimestamp(t,dt.timezone.utc).isoformat()
def sample(league, three=False):
    def r(side,m,t,point,price):
        return dict(side=side,team_id={'away':'espn.nfl:1','home':'espn.nfl:2'}.get(side),handle_pct=m,bets_pct=t,point=point,price=price,last_change_at=iso(NOW-60))
    ml=[r('away',30,40,None,150),r('home',70,60,None,-150)]
    if three:ml=[r('away',30,30,None,150),r('home',40,50,None,-110),r('draw',30,20,None,230)]
    return {'sport':league,'source':'draftkings','count':1,'source_updated_at':iso(NOW-5),'games':[{'event_id':42,'dk_event_id':'private','home_team':'Home Team','away_team':'Away Team','home_team_id':'espn.nfl:2','away_team_id':'espn.nfl:1','commence_time':iso(NOW+3600),'markets':{'spread':[r('away',45,60,3.5,-105),r('home',55,40,-3.5,-115)],'moneyline':ml,'total':[r('over',60,48,44.5,-110),r('under',40,52,44.5,-110)]}}]}

class FlowTests(unittest.TestCase):
    def test_real_schema_and_scope(self):
        for league in ('football_nfl','basketball_nba','hockey_nhl','baseball_mlb','football_ncaaf','basketball_ncaab','mma_ufc'):
            out=M.splits(sample(league),league,NOW)
            self.assertEqual(len(out),1)
            self.assertEqual(out[0]['offers']['spread']['favorite'],'home')
            self.assertEqual(out[0]['offers']['moneyline']['favorite'],'home')
            self.assertEqual(out[0]['offers']['total']['sides'][0]['money'],60)
            for key in ('dk_event_id','event_id','price','handle_pct','bets_pct'):
                self.assertNotIn(key,json.dumps(out))
    def test_three_way_and_reject_missing_draw(self):
        league='soccer_epl';doc=sample(league,True)
        self.assertEqual(len(M.splits(doc,league,NOW)[0]['offers']['moneyline']['sides']),3)
        doc['games'][0]['markets']['moneyline'].pop()
        self.assertNotIn('moneyline',M.splits(doc,league,NOW)[0]['offers'])
    def test_reject_mismatch_stale_postgame_and_bad_sums(self):
        league='football_nfl';doc=sample(league)
        with self.assertRaises(Invalid):M.splits(doc,league,NOW+7300)
        with self.assertRaises(Invalid):M.splits(doc,'basketball_nba',NOW)
        row=doc['games'][0]; row['markets']['spread'][1]['handle_pct']=16
        self.assertNotIn('spread',M.splits(doc,league,NOW)[0]['offers'])
        row['markets']['moneyline'][1]['team_id']='espn.nfl:88'
        self.assertNotIn('moneyline',M.splits(doc,league,NOW)[0]['offers'])
        row['commence_time']=iso(NOW-5)
        self.assertEqual(M.splits(doc,league,NOW),[])
    def test_live_cancelled_or_ambiguous_events_cannot_be_archived_as_pregame(self):
        for bad in (dict(live=True), dict(is_live=True), dict(started=True), dict(status='final'),
                    dict(status='cancelled'), dict(status='postponed'), dict(home_team_id='espn.nfl:1')):
            doc=sample('football_nfl')
            doc['games'][0].update(bad)
            self.assertEqual(M.splits(doc,'football_nfl',NOW),[])
    def test_current_side_change_and_capture_have_distinct_clocks(self):
        doc=sample('football_nfl')
        side=doc['games'][0]['markets']['spread'][0]
        side['last_change_at']=iso(NOW-1)
        game=M.splits(doc,'football_nfl',NOW)[0]
        self.assertEqual((game['asOf'],game['capturedAt']),(NOW-1,NOW))
        self.assertAlmostEqual(game['offers']['spread']['weights']['away'],105/205)
        side['last_change_at']=iso(NOW+1)
        self.assertNotIn('spread',M.splits(doc,'football_nfl',NOW)[0]['offers'])
    def test_duplicate_games_excluded(self):
        doc=sample('football_nfl');doc['games']*=2;doc['count']=2
        self.assertEqual(M.splits(doc,'football_nfl',NOW),[])
    def test_tennis_odds_only(self):
        row=dict(sport_key='tennis',home_team='A Player',away_team='B Player',commence_time=iso(NOW+3600),bookmakers=[dict(key='draftkings',last_update=iso(NOW-60),markets=[dict(key='h2h',outcomes=[dict(name='A Player',price=-145),dict(name='B Player',price=130)])])])
        r=M.odds([row],'tennis',NOW)[0]['offers']['moneyline']
        self.assertEqual(r['favorite'],'home')
        self.assertTrue(all(x['money'] is None and x['tickets'] is None for x in r['sides']))
        self.assertEqual(M.odds([row],'soccer_epl',NOW),[])
    def test_no_key_no_data(self):
        out, legacy=M.generate(None,NOW)
        self.assertEqual(len(out['leagues']),17)
        self.assertTrue(all(row['status']=='inactive' and not row['games'] for row in out['leagues'].values()))
        self.assertEqual(legacy['status'],'inactive')
    def test_legacy_and_shared_use_one_request_per_scope(self):
        class Fake:
            stopped=False
            calls=[]
            def get(self,league,action):
                self.calls.append((league,action))
                return sample(league,league.startswith('soccer_')) if action=='splits' else []
        f=Fake()
        out,_=M.generate(f,NOW)
        self.assertEqual(len(f.calls),len(set(f.calls)))
        self.assertEqual(len(f.calls),17)
        self.assertEqual(out['leagues']['nfl']['status'],'connected')

if __name__=='__main__':unittest.main()
