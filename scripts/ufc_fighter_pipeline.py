#!/usr/bin/env python3
"""UFC Stage 1/2: collect public UFCStats fighter records with explicit provenance.
No fabricated missing values. Network failures are reported, not silently zeroed.
Run from repository root: python scripts/ufc_fighter_pipeline.py
"""
import datetime as dt
import html
import json
import unicodedata
import re
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "research-ledger" / "ufc"
BASE = "http://ufcstats.com"
FIELDS = {"SLpM": "strikesLandedPerMinute", "SApM": "strikesAbsorbedPerMinute",
          "Str. Acc.": "strikingAccuracy", "Str. Def": "strikingDefense",
          "TD Avg.": "takedownsPer15", "TD Acc.": "takedownAccuracy",
          "TD Def.": "takedownDefense", "Sub. Avg.": "submissionsPer15"}
class Links(HTMLParser):
    def __init__(self):
        super().__init__(); self.links=[]; self.href=None; self.text=[]
    def handle_starttag(self, tag, attrs):
        if tag == "a":
            self.href=dict(attrs).get("href"); self.text=[]
    def handle_data(self, data):
        if self.href is not None: self.text.append(data)
    def handle_endtag(self, tag):
        if tag == "a" and self.href is not None:
            self.links.append((self.href, " ".join("".join(self.text).split())))
            self.href=None

def fetch(url):
    if not re.fullmatch(r"https?://(?:www\.)?ufcstats\.com/(?:statistics/fighters[^ ]*|fighter-details/[a-f0-9]+)", url): raise ValueError("Unapproved URL")
    req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0 (compatible; CurrentscyResearch/1.0)"})
    with urllib.request.urlopen(req,timeout=15) as response:
        if response.status != 200: raise ValueError("HTTP status not 200")
        return response.read().decode("utf-8",errors="replace")

def plain(s):
    return " ".join(html.unescape(re.sub(r"<[^>]*>"," ",s)).split())

def normalized_name(name):
    value = unicodedata.normalize("NFKD", name)
    return " ".join("".join(ch for ch in value if not unicodedata.combining(ch)).casefold().split())

def fighter_links(page):
    p=Links();p.feed(page)
    result={}
    for url,name in p.links:
        if re.fullmatch(r"https?://(?:www\.)?ufcstats\.com/fighter-details/[a-f0-9]+",url):
            fid = url.split("/")[-1]
            if fid not in result:
                result[fid] = {"id":fid,"name":name,"url":url}
            elif name and name not in result[fid]["name"].split():
                result[fid]["name"] += " " + name
    return result

def parse_profile(page,identity,observed):
    # The labels are in the fighter-page statistics panel, not in the fight log.
    metrics={}
    for label,key in FIELDS.items():
        match=re.search(r"(?is)<i[^>]*>\s*"+re.escape(label)+r"\s*:?\s*</i>\s*([^<]+)",page)
        if not match: continue
        raw=plain(match.group(1)).strip().rstrip("%")
        try: val=float(raw)
        except ValueError: continue
        if key in ("strikingAccuracy","strikingDefense","takedownAccuracy","takedownDefense"):
            if not 0<=val<=100: continue
            val/=100
        elif not 0<=val<1000: continue
        metrics[key]=val
    return {"fighterId":"ufcstats:"+identity["id"],"name":identity["name"],
            "source":"ufcstats","sourceUrl":identity["url"],"observedAt":observed,
            "metrics":metrics,"verification":"single-source-unconfirmed"}

def collect(names,fetcher=fetch):
    now=dt.datetime.now(dt.timezone.utc).isoformat()
    names={normalized_name(n):n for n in names if isinstance(n,str) and n.strip()}
    rows=[];failures=[];matched=set()
    # UFCStats roster pages are alphabetic; no guessing IDs from display names.
    for letter in sorted({n[0].upper() for n in names}):
        url=BASE+"/statistics/fighters?ftype=all&char="+letter+"&page=all"
        try: candidates=fighter_links(fetcher(url))
        except Exception as e:
            failures.append({"url":url,"error":str(e)});continue
        for ident in candidates.values():
            key=normalized_name(ident["name"])
            if key not in names: continue
            matched.add(key)
            try: rows.append(parse_profile(fetcher(ident["url"]),ident,now))
            except Exception as e: failures.append({"fighter":ident["name"],"url":ident["url"],"error":str(e)})
    missing=[original for key,original in names.items() if key not in matched]
    return {"collectedAt":now,"source":"ufcstats","fighters":rows,"unmatchedNames":missing,
            "failures":failures,"quality":{"fighterCount":len(rows),"verifiedCrossProvider":0}}

def upcoming_names():
    now=dt.datetime.now(dt.timezone.utc)
    end=now+dt.timedelta(days=365)
    dates=now.strftime("%Y%m%d")+"-"+end.strftime("%Y%m%d")
    url="https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?dates="+dates+"&limit=500"
    req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0","Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=30) as response:
        payload=json.load(response)
    names=set()
    for event in payload["events"]:
        bouts=list(event.get("competitions") or [])
        for group in event.get("groupings") or []:
            bouts.extend(group.get("competitions") or [])
        for bout in bouts:
            if (bout.get("status") or {}).get("type",{}).get("completed"): continue
            date=bout.get("date") or bout.get("startDate") or event.get("date")
            if not date or dt.datetime.fromisoformat(date.replace("Z","+00:00"))<now: continue
            for c in bout.get("competitors") or []:
                athlete=c.get("athlete") or {}
                name=athlete.get("displayName") or athlete.get("fullName")
                if name: names.add(name)
    return sorted(names)

def main():
    import sys
    names=sys.argv[1:] or upcoming_names()
    if not names: raise SystemExit("No upcoming fighters returned; existing snapshot preserved")
    result=collect(names)
    # Preserve previously sourced profiles during transient or partial failures.
    OUT.mkdir(parents=True,exist_ok=True)
    target=OUT/"latest.json"
    previous=json.loads(target.read_text()) if target.exists() else {}
    merged={f["fighterId"]:f for f in previous.get("fighters",[]) if f.get("metrics")}
    for fighter in result["fighters"]:
        if fighter.get("metrics"): merged[fighter["fighterId"]]=fighter
    if not merged: raise SystemExit("No fighter metrics retrieved; existing snapshot preserved")
    result["fighters"]=list(merged.values())
    result["quality"]["fighterCount"]=len(merged)
    target.write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps(result["quality"]))
    if result["failures"] or result["unmatchedNames"]: raise SystemExit(2)
if __name__=="__main__":main()
