import sqlite3,unittest
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('ufc_career',Path(__file__).with_name('ufc-career.py'))
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
collect=module.collect
class CareerTests(unittest.TestCase):
 def test_cross_promotion_identity_and_prior_only(self):
    c=sqlite3.connect(':memory:')
    c.executescript("""CREATE TABLE fighter_aliases(fighter_id,source,source_id);
    CREATE TABLE fighters(fighter_id,name,dob,height_in,reach_in,stance,sex);
    CREATE TABLE events(event_id,date,promotion);
    CREATE TABLE fights(fight_id,event_id,method,bout_type,overturned);
    CREATE TABLE fight_participants(fight_id,fighter_id,corner,result);""")
    c.executemany("INSERT INTO fighters VALUES (?,?,?,?,?,?,?)",[(1,'Test Fighter','1998-01-01',70,72,'Orthodox','M'),(2,'Other Fighter',None,None,None,None,'M')])
    c.execute("INSERT INTO fighter_aliases VALUES (1,'ufcstats','abcd')")
    for i in range(1,8):
        day=f'2026-01-{i:02d}'
        c.execute("INSERT INTO events VALUES (?,?,?)",(i,day,'UFC' if i>=6 else 'Regional'))
        c.execute("INSERT INTO fights VALUES (?,?,?,?,?)",(i,i,'KO/TKO','pro',0))
        c.executemany("INSERT INTO fight_participants VALUES (?,?,?,?)",[(i,1,0,'W'),(i,2,1,'L')])
    profiles,replay=collect(c,['Test Fighter'],[{'FIRST':'Test','LAST':'Fighter','URL':'http://ufcstats.com/fighter-details/abcd'}],'2026-01-07')
    self.assertEqual(len(profiles),1);p=profiles[0]
    self.assertEqual(p['record']['wins'],6);self.assertEqual(p['ufcBouts'],1);self.assertEqual(p['methods']['koWins'],6)
    self.assertEqual(len(replay),1);self.assertEqual(replay[0]['fighters'][0]['sample'],5)
    self.assertEqual(replay[0]['fighters'][0]['ufcBouts'],0)
    self.assertEqual(collect(c,['Other Fighter'],[],'2026-01-07')[0],[])
if __name__=='__main__':unittest.main()
