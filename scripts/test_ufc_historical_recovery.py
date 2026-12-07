import sqlite3,unittest
from ufc_historical_recovery import recover,replay
class UFCRecoveryTests(unittest.TestCase):
 def test_only_decisive_ufc_past_bouts_and_no_cross_source_ids(self):
    c=sqlite3.connect(':memory:')
    c.executescript("""CREATE TABLE events(event_id,date,promotion); CREATE TABLE fights(fight_id,event_id,bout_type,overturned); CREATE TABLE fight_participants(fight_id,fighter_id,corner,result);""")
    for i,(date,promo,overturned,ar,br) in enumerate([('2026-01-01','UFC',0,'W','L'),('2026-01-02','Regional',0,'W','L'),('2026-01-03','UFC',1,'W','L'),('2026-01-04','UFC',0,'NC','NC'),('2026-12-06','UFC',0,'W','L')],1):
        c.execute("INSERT INTO events VALUES (?,?,?)",(i,date,promo));c.execute("INSERT INTO fights VALUES (?,?,?,?)",(i,i,'pro',overturned));c.executemany("INSERT INTO fight_participants VALUES (?,?,?,?)",[(i,1,0,ar),(i,2,1,br)])
    r=recover(c,'2026-12-06');self.assertEqual(len(r['rows']),1);self.assertEqual(r['rows'][0]['ids'],['canon:1','canon:2']);self.assertFalse(replay(r['rows'])['active'])
if __name__=='__main__':unittest.main()
