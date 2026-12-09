import unittest
from stage2_reconcile import reconcile

def fixture():
    return {"collectedAt": "2026-11-20T10:00:00Z", "events": [{
        "eventKey": "nba:101", "sport": "nba", "sourceEventId": "101",
        "scheduledStart": "2026-11-20T19:00:00Z", "observedAt": "2026-11-20T10:00:00Z",
        "sourceUrl": "https://site.api.espn.com/test", "teams": [
            {"sourceTeamId": "11", "name": "Home", "homeAway": "home"},
            {"sourceTeamId": "12", "name": "Away", "homeAway": "away"}]}]}
def obs(provider="espn", status="out"):
    return {"provider": provider, "gameKey": "nba:101", "sourceEventId": "101" if provider=="espn" else "xyz",
            "kind": "injury", "entityId": "athlete-1", "sourceUrl": "https://example.org/report",
            "observedAt": "2026-11-20T10:10:00Z", "effectiveAt": "2026-11-20T10:00:00Z",
            "status": status, "verified": True, "pregameVerified": True}
class ReconcileTests(unittest.TestCase):
    def test_missing_external_is_valid(self):
        r = reconcile(fixture())
        self.assertEqual(r["summary"]["games"], 1)
        self.assertEqual(r["summary"]["teams"], 2)
        self.assertEqual(r["summary"]["verifiedObservations"], 0)
    def test_verified_espn_observation(self):
        r = reconcile(fixture(), [obs()])
        self.assertEqual(r["summary"]["verifiedObservations"], 1)
        self.assertFalse(r["games"][0]["observations"][0]["modelEligible"])
    def test_external_requires_verified_crosswalk(self):
        r = reconcile(fixture(), [obs("other")])
        self.assertEqual(r["summary"]["verifiedObservations"], 0)
        self.assertEqual(r["summary"]["rejectedObservations"], 1)
    def test_crosswalk_with_evidence(self):
        o = obs("other")
        o["crosswalk"] = {"verified": True, "espnEventId": "101", "providerEventId": "xyz",
                          "method": "verified schedule/team IDs", "evidenceUrl": "https://example.org/match"}
        r = reconcile(fixture(), [o])
        self.assertEqual(r["summary"]["verifiedObservations"], 1)
    def test_invalid_time_rejected(self):
        o = obs()
        o["observedAt"] = "tomorrow"
        self.assertEqual(reconcile(fixture(), [o])["summary"]["rejectedObservations"], 1)
    def test_conflict_not_automatically_resolved(self):
        a = obs()
        b = obs("other", "questionable")
        b["entityProvider"] = "espn"
        b["crosswalk"] = {"verified": True, "espnEventId": "101", "providerEventId": "xyz",
                          "method": "manual ID verification", "evidenceUrl": "https://example.org/match"}
        r = reconcile(fixture(), [a, b])
        self.assertEqual(r["summary"]["conflicts"], 1)
        self.assertTrue(all(not x["modelEligible"] for x in r["games"][0]["observations"]))
    def test_future_effective_time_rejected(self):
        o=obs()
        o["effectiveAt"]="2026-11-20T11:00:00Z"
        self.assertEqual(reconcile(fixture(),[o])["summary"]["rejectedObservations"],1)
    def test_nonfinite_player_stat_rejected(self):
        o=obs()
        o.update(kind="player-stat",statName="yards",value=float("nan"))
        self.assertEqual(reconcile(fixture(),[o])["summary"]["rejectedObservations"],1)
    def historical(self):
        o=obs()
        o.update(kind="player-stat", statName="points", value=20, teamId="11",
                 historicalEventId="100", sourceSeason=2027,
                 sourceGameStart="2026-11-18T19:00:00Z", effectiveAt="2026-11-18T19:00:00Z")
        return o
    def test_historical_nba_provenance_and_dedup(self):
        a=self.historical()
        b=dict(a,historicalEventId="99")
        r=reconcile(fixture(),[a,a,b])
        rows=r["games"][0]["observations"]
        self.assertEqual(len(rows),2)
        self.assertEqual(rows[0]["historicalEventId"],"100")
        self.assertEqual(rows[0]["teamId"],"11")
        self.assertFalse(rows[0]["modelEligible"])
    def test_historical_nba_rejects_bad_evidence(self):
        for patch in ({"teamId":"999"},{"historicalEventId":"101"},
                      {"sourceSeason":2026},{"sourceSeason":True},
                      {"sourceGameStart":"2026-11-20T20:00:00Z"},
                      {"observedAt":"2026-11-20T19:00:00Z"},
                      {"effectiveAt":"2026-11-17T00:00:00Z"},
                      {"historicalEventId":""}):
            with self.subTest(patch=patch):
                self.assertEqual(reconcile(fixture(),[dict(self.historical(),**patch)])["summary"]["rejectedObservations"],1)
    def test_other_sport_evidence_unchanged(self):
        f=fixture()
        f["events"][0].update(sport="nfl",eventKey="nfl:101")
        a=obs()
        a["gameKey"]="nfl:101"
        self.assertEqual(reconcile(f,[a])["summary"]["verifiedObservations"],1)
if __name__ == "__main__":
    unittest.main()
