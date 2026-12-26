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


SPORT='football_nfl'
def board():
    def market(label,side1,side2,point1,point2):
        def item(name,point):
            return dict(name=name,price=-110,point=point,last_seen_at=iso(NOW-10),
                        last_change_at=iso(NOW-1200),book_updated_at=iso(NOW-15),line_type='main')
        return dict(key=label,last_update=iso(NOW-10),outcomes=[item(side1,point1),item(side2,point2)])
    row=sample(SPORT)['games'][0]
    row.update(id=42,sport_key=SPORT,bookmakers=[
        dict(key=book,markets=[market('h2h','Away Team','Home Team',None,None),
                               market('spreads','Away Team','Home Team',3.5,-3.5),
                               market('totals','Over','Under',44.5,44.5)])
        for book in (*M.PRICE_BOOKS,'caesars','dk_predictions','kalshi')])
    return [row]

def reports():
    players=[dict(team=name,player_name='Private Name',status_since=iso(NOW-1800),
                  status_code='out',source_updated_at=iso(NOW-1805)) for name in ('Away Team','Home Team')]
    teams=[dict(team=p['team'],home=i==1,players=[dict(status='confirmed',since=iso(NOW-45),role='starter')])
           for i,p in enumerate(players)]
    return dict(sport=SPORT,players=players,count=2),dict(sport=SPORT,count=1,games=[dict(event_id=42,teams=teams)])

class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.game=M.splits(sample(SPORT),SPORT,NOW)[0]
    def prices(self,rows):
        return M.price_check(rows,SPORT,self.game,42,NOW)
    def test_cross_book_labels_preserve_event_time_sides_and_id_veto(self):
        for sport,away,home,full_a,full_h in [
            ('basketball_nba','GS Warriors','LA Lakers','Golden State Warriors','Los Angeles Lakers'),
            ('basketball_nba','PHI 76ers','DEN Nuggets','Philadelphia 76ers','Denver Nuggets'),
            ('hockey_nhl','St. Louis','Tampa Bay','St. Louis Blues','Tampa Bay Lightning'),
            ('hockey_nhl','NY Islanders','Montréal','New York Islanders','Montreal Canadiens')]:
            rows=board()
            r=rows[0]
            r.update(sport_key=sport,away_team=full_a,home_team=full_h,away_team_id=None,home_team_id=None)
            for book in r['bookmakers']:
                for m in book['markets'][:2]:
                    m['outcomes'][0]['name']=away
                    m['outcomes'][1]['name']=home
            g=dict(self.game,names=dict(away=away,home=home),ids=dict(away=None,home=None))
            check=lambda:M.price_check(rows,sport,g,42,NOW)
            self.assertEqual(set(check()),{'moneyline','spread','total'})
            r["commence_time"]=iso(NOW+4200)
            self.assertIn("spread",check())
            r["commence_time"]=iso(NOW+4501)
            self.assertEqual(check(),{})
            r["commence_time"]=iso(NOW+3600)
            for a,h in [(full_h,full_a),('New York',full_h),(full_a,'LA Clippers'),(full_a,full_a)]:
                r.update(away_team=a,home_team=h)
                self.assertEqual(check(),{})
            r.update(away_team=full_a,home_team=full_h,away_team_id='espn.nba:1')
            g['ids']['away']='espn.nba:2'
            self.assertEqual(check(),{})
        self.assertNotEqual(M.club('football_nfl','GS Warriors'),M.club('football_nfl','Golden State Warriors'))

    def test_only_independent_current_main_lines_and_requested_games(self):
        rows=board()
        offers=self.prices(rows)
        self.assertEqual(set(offers),{'spread','moneyline','total'})
        for prices in offers.values():self.assertEqual(set(prices),set(M.PRICE_BOOKS))
        self.assertAlmostEqual(offers['spread']['pinnacle']['weights']['away'],110/210)
        self.assertEqual(offers['spread']['betmgm']['point'],3.5)
        self.assertNotIn('event_id',json.dumps(offers))
        self.assertEqual(self.prices(rows*2),{})
        for change in [dict(id=43),dict(live=True),dict(home_team_id='espn.nfl:40'),
                       dict(commence_time=iso(NOW+3601)),dict(sport_key='basketball_nba')]:
            self.assertEqual(self.prices([{**rows[0],**change}]),{})
        rows[0]['bookmakers'][1]['same_prices_as']='draftkings'
        rows[0]['bookmakers'].append(rows[0]['bookmakers'][2])
        self.assertEqual(set(self.prices(rows)['spread']),{'draftkings','betmgm'})
    def test_withdrawn_stale_partial_or_ambiguous_quotes(self):
        for bad in [dict(last_seen_at=iso(NOW-11)),dict(book_updated_at=None),
                    dict(book_updated_at=iso(NOW-901)),dict(last_change_at=iso(NOW+1)),
                    dict(price=None),dict(point=4.5),dict(name='Other Team'),
                    dict(line_type='alternate'),dict(suspended=True)]:
            rows=board()
            rows[0]['bookmakers'][1]['markets'][1]['outcomes'][0].update(bad)
            self.assertNotIn('pinnacle',self.prices(rows)['spread'])
        for bad in [dict(last_update=iso(NOW-950)),dict(last_update=iso(NOW+1)),
                    dict(period='q1'),dict(line_type='alternate'),dict(suspended_at=iso(NOW-1))]:
            rows=board()
            rows[0]['bookmakers'][1]['markets'][1].update(bad)
            self.assertNotIn('pinnacle',self.prices(rows)['spread'])
        rows=board()
        choices=rows[0]['bookmakers'][1]['markets'][1]['outcomes']
        choices.append({**choices[0],'point':8,'line_type':'alternate'})
        self.assertIn('pinnacle',self.prices(rows)['spread'])
        choices[-1]['line_type']='main'
        self.assertNotIn('pinnacle',self.prices(rows)['spread'])
    def test_status_change_not_refresh_time_and_no_player_data_retained(self):
        doc,_=reports()
        doc['players'][0]['source_updated_at']=iso(NOW-1)
        self.assertEqual(M.injury_check(doc,SPORT,self.game,NOW),dict(at=NOW-1800,complete=True))
        doc['players'][1]['team']='Different Team'
        self.assertFalse(M.injury_check(doc,SPORT,self.game,NOW)['complete'])
        doc['players'][0]['status_since']=iso(NOW-60)
        self.assertEqual(M.injury_check(doc,SPORT,self.game,NOW)['at'],NOW-60)
        doc['players'][0]['status_since']=iso(NOW+1)
        self.assertIsNone(M.injury_check(doc,SPORT,self.game,NOW))
        self.assertIsNone(M.injury_check({**reports()[0],'truncated':True},SPORT,self.game,NOW))
    def test_only_confirmed_matched_lineups_have_coverage(self):
        _,doc=reports()
        check=lambda:M.lineup_check(doc,SPORT,self.game,42,NOW)
        self.assertEqual(check(),dict(at=NOW-45,complete=True))
        self.assertIsNone(M.lineup_check(doc,SPORT,self.game,43,NOW))
        teams=doc['games'][0]['teams']
        teams[0]['players'][0]['status']='expected'
        self.assertFalse(check()['complete'])
        teams[1]['players'][0]['status']='expected'
        self.assertIsNone(check())
        teams[0]['players'][0]['status']='confirmed'
        teams[0]['home']=True
        self.assertIsNone(check())
    def test_optional_requests_bounded_and_fail_closed(self):
        class Client:
            stopped=False
            def __init__(self,n):
                self.remaining=n
                self.calls=[]
            def get(self,sport,action):
                self.calls.append((sport,action))
                if action=='prices':return board()
                return reports()[int(action=='lineups')]
        # Full names on the event match abbreviated split labels by exact team IDs.
        self.game['names']['away']='A. Team'
        doc=dict(generatedAt=NOW,leagues={'nfl':dict(type='splits',games=[self.game])})
        key={('nfl',M.fixture_key(self.game)):42}
        for n in [None,100]:
            f=Client(n)
            M.enrich(f,doc,key,lambda:NOW)
            self.assertEqual(f.calls,[])
        f=Client(940)
        M.enrich(f,doc,key,lambda:NOW)
        self.assertEqual(f.calls,[(SPORT,k) for k in ('prices','injuries','lineups')])
        self.assertNotIn('Private Name',json.dumps(doc))
        self.assertEqual(self.game['names']['away'],'A. Team')
        self.assertEqual(self.game['lineups']['at'],NOW-45)
        self.assertEqual(self.game['injuries']['at'],NOW-1800)
        self.assertEqual(set(self.game['prices']['spread']),set(M.PRICE_BOOKS))
        f=Client(940)
        f.get=lambda *_: (_ for _ in ()).throw(M.urllib.error.HTTPError('',429,'',None,None))
        M.enrich(f,doc,key,lambda:NOW)
        self.assertTrue(f.stopped)
        f=Client(940)
        with patch.object(M,'MAX_EXTRA',1):M.enrich(f,doc,key,lambda:NOW)
        self.assertEqual(len(f.calls),1)

if __name__=='__main__':unittest.main()
