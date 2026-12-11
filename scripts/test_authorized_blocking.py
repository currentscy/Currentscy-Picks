import unittest, importlib.util
from pathlib import Path
from datetime import datetime
spec=importlib.util.spec_from_file_location('player_tactics',Path(__file__).with_name('player-tactics.py'))
M=importlib.util.module_from_spec(spec);spec.loader.exec_module(M)

class LicensedBlockingTests(unittest.TestCase):
    def test_strict_export_and_matched_aggregate(self):
        now=datetime.fromisoformat('2026-12-11T18:00:00+00:00').timestamp()
        observed='2026-12-10T00:00:00Z'
        rows=[];plays=[]
        for day in range(1,6):
            for p in range(10):
                game='g'+str(day)
                rows.append({'game_id':game,'game_date':'2026-12-0'+str(day),'play_id':p,'play_type':'pass','qb_dropback':1,'posteam':'BAL','defteam':'CLE'})
                plays.append({'gameId':game,'playId':p,'observedAt':observed,'complete':True,'kind':'pass','offenseTeam':'BAL','defenseTeam':'CLE','assignmentCount':1,'assignments':[{'blockerId':'00-0000001','defenderId':'00-0000002','outcome':'win' if day>=4 else 'loss'}]})
        export={'schemaVersion':1,'season':2026,'provider':'Synthetic test','generatedAt':observed,'rights':{'automatedAnalysis':True,'predictionLearning':True,'publishAggregates':True},'blockingPlays':plays}
        idx=M.authorized_block_index(export,2026,now)
        self.assertEqual(len(idx),50)
        ids={'00-0000001':('1','Blocker'),'00-0000002':('2','Defender')}
        q=M.authorized_block_evidence(rows,[],idx,ids,'2026-12-13T18:00:00Z')
        self.assertEqual(q['own']['pass']['n'],50)
        self.assertEqual(q['blockers']['1']['pass']['recentRate'],1)
        self.assertEqual(q['blockers']['1']['pass']['priorRate'],0)
        self.assertEqual(M.authorized_block_index(dict(export,rights={}),2026,now),{})
        self.assertEqual(M.authorized_block_index(dict(export,blockingPlays=[plays[0],plays[0]]),2026,now),{})
        self.assertEqual(M.authorized_block_evidence(rows,[],idx,ids,'2026-12-09T18:00:00Z'),{})
        self.assertEqual(M.authorized_block_evidence(rows,[],idx,{'00-0000001':ids['00-0000001']},'2026-12-13T18:00:00Z'),{})
        self.assertEqual(M.authorized_block_evidence(rows,[],dict(list(idx.items())[:30]),ids,'2026-12-13T18:00:00Z'),{})
if __name__=='__main__':unittest.main()
