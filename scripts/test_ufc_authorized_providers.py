import datetime as dt
import os
import unittest
from unittest.mock import patch

from ufc_fighter_pipeline import ufcalendar_profile, fighterapi_profile, authorized_fallbacks

NOW=dt.datetime(2026,12,29,tzinfo=dt.timezone.utc)
TARGET={"espnAthleteId":"12345","opponent":"Other Athlete","date":"2027-01-10"}
PANEL={"basis":{"bouts":5,"orgs":["pfl","oktagon"],"scope":"pro-mma"},"values":{"slpm":2,"sapm":1.4,"td_avg":0,"td_def":0.4,"sub_avg":0,"str_acc":None,"str_def":0.6}}
def ufc_profile():
    return {"id":70,"name":"Example Fighter","next_fight":{"org_slug":"ufc","sport":"mma","opponent_name":"Other Athlete","date":"2027-01-10"},"last_fight":{"sport":"mma","date":"2026-11-02","result":"win"},"stats":PANEL}

class AuthorizedProviders(unittest.TestCase):
    def test_cross_promotion_matches_and_real_zero(self):
        data=ufc_profile()
        p=ufcalendar_profile(data,"Example Fighter",TARGET,70,NOW)
        self.assertEqual(p["metrics"]["takedownsPer15"],0)
        self.assertNotIn("strikingAccuracy",p["metrics"])
        self.assertEqual(p["measurementScope"],"cross-promotion-mma")
        self.assertEqual(p["sampleBouts"],5)
        self.assertEqual(p["espnAthleteId"],"12345")
        data["next_fight"]["opponent_name"]="Wrong Athlete"
        self.assertIsNone(ufcalendar_profile(data,"Example Fighter",TARGET,70,NOW))

    def test_fighterapi_identity_exposure_and_market_exclusion(self):
        search={"fighter_id":"12345","ufc_bouts":6,"last_bout":"2026-12-01"}
        data={"fighter":{"fighter_id":"12345","name":"Example Fighter"},"career_rates":{"minutes_fought":64,"sig_landed_per_15":60,"sig_absorbed_per_15":45,"td_per_15":0,"td_defense":0.65,"sub_attempts_per_15":None},"rating":{"current":3200},"recent_fights":[]}
        p=fighterapi_profile(data,"Example Fighter",TARGET,search,NOW)
        self.assertEqual(p["metrics"]["strikesLandedPerMinute"],4)
        self.assertEqual(p["metrics"]["takedownsPer15"],0)
        self.assertNotIn("submissionsPer15",p["metrics"])
        self.assertNotIn("rating",p)
        self.assertEqual(p["sampleMinutes"],64)
        search["fighter_id"]="455"
        self.assertIsNone(fighterapi_profile(data,"Example Fighter",TARGET,search,NOW))

    @patch.dict(os.environ,{"UFCALENDAR_API_KEY":"test-only","FIGHTERAPI_KEY":"test-only"},clear=True)
    def test_quota_and_attempt_cache(self):
        urls=[]
        def request(url,key,source,body=None):
            urls.append(url)
            if url.endswith("/usage"):return {"data":{"tier":"free"}},10
            return {"data":{"fighters":[]}},99
        profiles,status=authorized_fallbacks({"Example Fighter":[TARGET]},["Example Fighter"],{},NOW,request)
        self.assertEqual(profiles,[])
        self.assertEqual(len(urls),2)
        self.assertNotIn("/get_fighter"," ".join(urls))
        authorized_fallbacks({"Example Fighter":[TARGET]},["Example Fighter"],status,NOW,request)
        self.assertEqual(len(urls),2)

    @patch.dict(os.environ,{"UFCALENDAR_API_KEY":"test-only"},clear=True)
    def test_fallback_is_used_once(self):
        urls=[]
        def request(url,key,source,body=None):
            urls.append(url)
            if url.endswith("/usage"):return {"data":{"tier":"free"}},50
            if "/fighters?" in url:return {"data":[{"id":70,"name":"Example Fighter"}],"meta":{}},49
            return {"data":ufc_profile()},48
        profiles,status=authorized_fallbacks({"Example Fighter":[TARGET]},["Example Fighter"],{},NOW,request)
        self.assertEqual(len(profiles),1)
        self.assertEqual(status["providers"]["ufcalendar"]["profiles"],1)
        self.assertEqual(len(urls),3)
