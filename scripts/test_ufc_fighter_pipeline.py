#!/usr/bin/env python3
"""Offline UFC source-contract tests; no external network required."""
import unittest
from ufc_fighter_pipeline import collect, fighter_links, parse_profile

ID="0123456789abcdef0123456789abcdef"
URL="http://ufcstats.com/fighter-details/"+ID
ROSTER='<a href="'+URL+'">Test Fighter</a>'
PROFILE='<i>SLpM:</i> 4.50 <i>Str. Acc.:</i> 45% <i>TD Def.:</i> 77%'

class UFCPipelineTests(unittest.TestCase):
    def test_split_roster_name_and_accent_matching(self):
        roster = '<a href="'+URL+'">Jiří</a><a href="'+URL+'">Procházka</a>'
        self.assertEqual(fighter_links(roster)[ID]["name"],"Jiří Procházka")
        from ufc_fighter_pipeline import normalized_name
        self.assertEqual(normalized_name("Jiří Procházka"), normalized_name("Jiri Prochazka"))
    def test_colon_inside_metric_label(self):
        page = '<i>SLpM:</i> 5.25 <i>TD Def.:</i> 80%'
        metrics = parse_profile(page,{"id":ID,"name":"Test Fighter","url":URL},"2026-01-01T00:00:00+00:00")["metrics"]
        self.assertEqual(metrics["strikesLandedPerMinute"],5.25)
        self.assertEqual(metrics["takedownDefense"],0.8)
    def test_fighter_id(self):
        found=fighter_links(ROSTER)
        self.assertEqual(found[ID]["name"],"Test Fighter")
    def test_profile_metrics_are_numeric(self):
        result=parse_profile(PROFILE,{"id":ID,"name":"Test Fighter","url":URL},"2026-01-01T00:00:00+00:00")
        self.assertEqual(result["metrics"]["strikesLandedPerMinute"],4.5)
        self.assertEqual(result["metrics"]["strikingAccuracy"],0.45)
        self.assertEqual(result["metrics"]["takedownDefense"],0.77)
        self.assertEqual(result["verification"],"single-source-unconfirmed")
    def test_missing_names_are_explicit(self):
        result=collect(["Unknown Fighter"],fetcher=lambda url:"")
        self.assertEqual(result["unmatchedNames"],["Unknown Fighter"])
        self.assertEqual(result["fighters"],[])
    def test_provider_error_is_not_silenced(self):
        def fail(url): raise RuntimeError("Provider offline")
        result=collect(["Test Fighter"],fetcher=fail)
        self.assertTrue(result["failures"])
        self.assertEqual(result["quality"]["fighterCount"],0)
    def test_historical_mirror_count_columns_and_rates(self):
        import datetime as dt
        from ufc_fighter_pipeline import historical_profiles
        event="UFC Test Event"
        bout="Test Fighter vs. Other Fighter"
        common={"EVENT":event,"BOUT":bout,"ROUND":"Round 1"}
        stats=[
            dict(common,FIGHTER="Test Fighter",**{"SIG. STR.":"10 of 20","SIG. STR. %":"50%","TD":"1 of 2","TD %":"50%","SUB.ATT.":"0.0","HEAD":"5 of 10","BODY":"3 of 6","LEG":"2 of 4"}),
            dict(common,FIGHTER="Other Fighter",**{"SIG. STR.":"5 of 10","SIG. STR. %":"50%","TD":"0 of 2","TD %":"0%","SUB.ATT.":"1.0","HEAD":"3 of 6","BODY":"1 of 2","LEG":"1 of 2"})
        ]
        files={
            "ufc_event_details.csv":[{"EVENT":event,"DATE":"January 01, 2026"}],
            "ufc_fighter_details.csv":[{"FIRST":"Test","LAST":"Fighter","URL":URL},{"FIRST":"Other","LAST":"Fighter","URL":"http://ufcstats.com/fighter-details/abcdef1234567890"}],
            "ufc_fight_results.csv":[{"EVENT":event,"BOUT":bout,"ROUND":"1","TIME":"5:00","TIME FORMAT":"3 Rnd (5-5-5)","OUTCOME":"W/L","METHOD":"KO/TKO"}],
            "ufc_fight_stats.csv":stats
        }
        result=historical_profiles(["Test Fighter"],reader=files.__getitem__,now=dt.datetime(2026,2,1,tzinfo=dt.timezone.utc))
        self.assertEqual(len(result),1)
        metrics=result[0]["metrics"]
        self.assertAlmostEqual(metrics["strikesLandedPerMinute"],2)
        self.assertAlmostEqual(metrics["strikesAbsorbedPerMinute"],1)
        self.assertAlmostEqual(metrics["takedownsPer15"],3)
        self.assertAlmostEqual(metrics["takedownDefense"],1)
        self.assertAlmostEqual(metrics["strikingAccuracy"],0.5)
        self.assertAlmostEqual(metrics["submissionsPer15"],0)
        self.assertEqual(result[0]["history"][0]["won"],True)
        self.assertEqual(result[0]["history"][0]["scheduledRounds"],3)
        self.assertEqual(result[0]["history"][0]["opponentPrior"],0)
        self.assertEqual(result[0]["history"][0]["stats"]["earlySeconds"],300)
        wrong=[dict(files["ufc_fight_results.csv"][0],METHOD="Decision - Unanimous")]
        self.assertEqual(historical_profiles(["Test Fighter"],reader=lambda name:wrong if name=="ufc_fight_results.csv" else files[name],now=dt.datetime(2026,2,1,tzinfo=dt.timezone.utc)),[])
        bad=[dict(stats[0],**{"SUB.ATT.":"0.5"}),stats[1]]
        self.assertEqual(historical_profiles(["Test Fighter"],reader=lambda name:bad if name=="ufc_fight_stats.csv" else files[name],now=dt.datetime(2026,2,1,tzinfo=dt.timezone.utc)),[])
if __name__=="__main__":unittest.main()
