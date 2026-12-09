import unittest
from stage2_quality_gate import evaluate

class Stage2QualityTests(unittest.TestCase):
    def test_empty_evidence_not_ready(self):
        result=evaluate({"games":[{"observations":[]}]})
        self.assertFalse(result["readyForStage3ModelTraining"])
        self.assertEqual(result["linkedObservations"],0)
    def test_self_asserted_verification_not_sufficient(self):
        result=evaluate({"games":[{"observations":[{"provider":"other","kind":"lineup","verified":True,"modelEligible":True}],"conflicts":[]}]})
        self.assertFalse(result["independentProviderAuthenticationVerified"])
        self.assertFalse(result["readyForStage3ModelTraining"])
    def test_conflicts_counted(self):
        result=evaluate({"games":[{"observations":[],"conflicts":[{"kind":"injury"}]}]})
        self.assertEqual(result["unresolvedConflicts"],1)
    def test_nba_historical_coverage_is_not_model_readiness(self):
        g={"sport":"nba","gameKey":"nba:1","teams":[{"teamKey":"nba:espn:11"},{"teamKey":"nba:espn:12"}],
           "observations":[{"provider":"espn","kind":"player-stat","verified":True,"historicalEventId":"8","teamId":"11"}]}
        r=evaluate({"games":[g]})
        self.assertEqual(r["nbaGamesWithBothOpponentsCovered"],0)
        self.assertEqual(r["nbaMissingTeamEvidence"][0]["missingTeamKeys"],["nba:espn:12"])
        g["observations"].append(dict(g["observations"][0],teamId="12"))
        r=evaluate({"games":[g]})
        self.assertEqual(r["nbaGamesWithBothOpponentsCovered"],1)
        self.assertFalse(r["readyForStage3ModelTraining"])
if __name__=="__main__":unittest.main()
