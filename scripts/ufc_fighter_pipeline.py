#!/usr/bin/env python3
"""UFC Stage 1/2: collect public UFCStats fighter records with explicit provenance.
No fabricated missing values. Network failures are reported, not silently zeroed.
Run from repository root: python scripts/ufc_fighter_pipeline.py
"""
import csv
import io
from collections import defaultdict
import datetime as dt
import html
import json
import math
import os
import unicodedata
import re
import urllib.request
import urllib.parse
import urllib.error
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "research-ledger" / "ufc"
BASE = "https://ufcstats.com"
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
    for letter in sorted({n.split()[-1][0].lower() for n in names}):
        url=BASE+"/statistics/fighters?ftype=all&char="+letter+"&page=all"
        try: candidates=fighter_links(fetcher(url))
        except Exception as e:
            failures.append({"url":url,"error":str(e)});continue
        for ident in candidates.values():
            key=normalized_name(ident["name"])
            if key not in names: continue
            matched.add(key)
            try:
                profile=parse_profile(fetcher(ident["url"]),ident,now)
                if profile["metrics"]: rows.append(profile)
                else: failures.append({"fighter":ident["name"],"error":"Profile page had no parseable metrics"})
            except Exception as e: failures.append({"fighter":ident["name"],"url":ident["url"],"error":str(e)})
    missing=[original for key,original in names.items() if key not in matched]
    return {"collectedAt":now,"source":"ufcstats","fighters":rows,"unmatchedNames":missing,
            "failures":failures,"quality":{"fighterCount":len(rows),"verifiedCrossProvider":0}}

MIRROR="https://raw.githubusercontent.com/Greco1899/scrape_ufc_stats/main/"
def mirror_csv(filename):
    if filename not in {"ufc_fight_stats.csv","ufc_fight_results.csv","ufc_event_details.csv","ufc_fighter_details.csv"}:
        raise ValueError("Unknown historical dataset")
    req=urllib.request.Request(MIRROR+filename,headers={"User-Agent":"CurrentscyResearch/1.0"})
    with urllib.request.urlopen(req,timeout=60) as response:
        return list(csv.DictReader(io.StringIO(response.read().decode("utf-8-sig"))))

def historical_profiles(names, reader=mirror_csv, now=None, replay=None):
    """Calculate exposure-weighted career metrics from paired completed UFC rounds.
    Only count bouts with complete paired round records, verified dates and standard round lengths.
    The public CSV is a secondary UFCStats mirror, not independent corroboration.
    """
    now=now or dt.datetime.now(dt.timezone.utc)
    wanted={normalized_name(n):n for n in names}
    key=lambda r:(r["EVENT"].strip(),r["BOUT"].strip())
    dates={}
    event_rows=reader("ufc_event_details.csv")
    for row in event_rows:
        try:
            event_date=dt.datetime.strptime(row["DATE"].strip(),"%B %d, %Y").date()
            if event_date<now.date(): dates[row["EVENT"].strip()]=event_date
        except (ValueError,KeyError): continue
    identities=defaultdict(set)
    identity_rows=reader("ufc_fighter_details.csv")
    for row in identity_rows:
        name=normalized_name((row["FIRST"]+" "+row["LAST"]).strip())
        if re.fullmatch(r"https?://(?:www\.)?ufcstats\.com/fighter-details/[a-f0-9]+",row["URL"]):
            identities[name].add(row["URL"].split("/")[-1])
    bouts={}
    outcomes={}
    histories=defaultdict(list)
    conflicting=set()
    result_rows=reader("ufc_fight_results.csv")
    for row in result_rows:
        k=key(row)
        if k[0] not in dates: continue
        try:
            n=int(row["ROUND"]); mm,ss=map(int,row["TIME"].split(":"))
            fmt=row["TIME FORMAT"].strip()
            scheduled={"3 Rnd (5-5-5)":3,"5 Rnd (5-5-5-5-5)":5}.get(fmt)
            if not (scheduled and 1<=n<=scheduled and 0<=ss<60 and 0<mm*60+ss<=300): continue
            timing=(n,mm*60+ss,scheduled)
            if k in bouts and bouts[k]!=timing: conflicting.add(k)
            bouts[k]=timing
            pair_names=[normalized_name(x) for x in re.split(r"\s+vs\.?\s+",row["BOUT"],flags=re.I)]
            outcome=row.get("OUTCOME","").strip().upper()
            method=row.get("METHOD","").strip().lower()
            category="ko" if method.startswith("ko") else "submission" if method.startswith("submission") else "decision" if method.startswith("decision") else None
            if len(pair_names)==2 and len(set(pair_names))==2 and outcome in {"W/L","L/W"}:
                if category=="decision" and (n!=scheduled or timing[1]!=300):
                    conflicting.add(k); continue
                result={"names":pair_names,"winner":pair_names[0 if outcome=="W/L" else 1],"method":category}
                if k in outcomes and outcomes[k]!=result: conflicting.add(k)
                outcomes[k]=result
        except (ValueError,KeyError): continue
    for k in conflicting:
        bouts.pop(k,None);outcomes.pop(k,None)
    grouped=defaultdict(list)
    stats_rows=reader("ufc_fight_stats.csv")
    for row in stats_rows:
        k=key(row)
        if k not in bouts: continue
        # Column spelling varies between UFCStats exports (SIG.STR. / SIG. STR., SUB.ATT. / SUB.ATT).
        normalized={re.sub(r"[^A-Z0-9]","",str(col).upper()):value for col,value in row.items() if "%" not in str(col)}
        grouped[k].append(normalized)
    def pair(value):
        m=re.fullmatch(r"\s*(\d+)\s*(?:of|/)\s*(\d+)\s*",str(value),re.I)
        if not m: raise ValueError("Missing count: "+repr(value))
        a,b=map(int,m.groups())
        if a>b: raise ValueError("Invalid count")
        return a,b
    def count(value):
        # Pandas CSV exports whole-valued counts as 0.0, 1.0, etc.
        raw=str(value).strip()
        if not re.fullmatch(r"\d+(?:\.0+)?",raw):
            raise ValueError("Invalid whole count: "+repr(value))
        return int(raw.split(".")[0])
    totals=defaultdict(lambda:defaultdict(float))
    diagnostics=defaultdict(int)
    for k,rows in grouped.items():
        n,last,scheduled=bouts[k]
        rounds=defaultdict(dict)
        bad=False
        for row in rows:
            try: rnd=int(row["ROUND"].split()[-1]); name=normalized_name(row["FIGHTER"])
            except (ValueError,KeyError): bad=True;break
            if name in rounds[rnd]: bad=True;break
            rounds[rnd][name]=row
        if bad or set(rounds)!=set(range(1,n+1)) or any(len(v)!=2 for v in rounds.values()):
            diagnostics["incomplete_or_duplicate_rounds"]+=1
            continue
        if len({tuple(sorted(v)) for v in rounds.values()})!=1: continue
        names_in_bout=set(rounds[1])
        if replay is None and not names_in_bout.intersection(wanted): continue
        diagnostics["matched_bouts"]+=1
        values=[]
        try:
            for rnd,rs in rounds.items():
                for name,row in rs.items():
                    other=next(v for k2,v in rs.items() if k2!=name)
                    sl,sa=pair(row["SIGSTR"]); al,aa=pair(other["SIGSTR"])
                    tl,ta=pair(row["TD"]); ol,oa=pair(other["TD"])
                    sub=count(row["SUBATT"])
                    if sub<0: raise ValueError("Invalid submission count")
                    values.append((name,{"seconds":last if rnd==n else 300,"earlySeconds":(last if rnd==n else 300) if rnd==1 else 0,"earlySl":sl if rnd==1 else 0,"earlyAl":al if rnd==1 else 0,"lateSeconds":(last if rnd==n else 300) if rnd>=3 else 0,"lateSl":sl if rnd>=3 else 0,"lateAl":al if rnd>=3 else 0,"sl":sl,"sa":sa,"al":al,"aa":aa,"tl":tl,"ta":ta,"ol":ol,"oa":oa,"sub":sub,"head":pair(row["HEAD"])[0],"body":pair(row["BODY"])[0],"leg":pair(row["LEG"])[0]}))
        except (ValueError,KeyError,TypeError) as exc:
            diagnostics["invalid_stat_fields"]+=1
            if diagnostics["invalid_stat_fields"]<=5: print("Rejected round sample: "+repr(exc)+"; keys="+repr(sorted(row)),flush=True)
            continue
        per_bout=defaultdict(lambda:defaultdict(float))
        for name,record in values:
            for field,value in record.items(): per_bout[name][field]+=value
            if name not in wanted: continue
            t=totals[name]
            for field,value in record.items(): t[field]+=value
            t["lastDate"]=max(t["lastDate"],dates[k[0]].toordinal())
        for name in names_in_bout.intersection(wanted): totals[name]["bouts"]+=1
        outcome=outcomes.get(k)
        if outcome and set(outcome["names"])==names_in_bout and all(len(identities[x])==1 for x in names_in_bout):
            for name in names_in_bout:
                other=next(x for x in names_in_bout if x!=name)
                histories[name].append({"date":dates[k[0]].isoformat(),"opponent":other,"won":name==outcome["winner"],"method":outcome["method"],"scheduledRounds":scheduled,"stats":dict(per_bout[name]),"boutKey":"|".join(k)})
    # Opponent rating is calculated from prior dated results only; same-day results are not visible.
    ratings=defaultdict(lambda:1500.0)
    prior=defaultdict(int)
    by_day=defaultdict(list)
    for k,o in outcomes.items():
        if all(len(identities[x])==1 for x in o["names"]): by_day[dates[k[0]].isoformat()].append((k,o))
    history_lookup={(name,r["boutKey"]):r for name,rs in histories.items() for r in rs}
    replay_rows=[]
    for day,items in sorted(by_day.items()):
        deltas=defaultdict(float)
        increments=defaultdict(int)
        for k,o in items:
            a,b=o["names"]; ra,rb=ratings[a],ratings[b]
            expected=1/(1+10**((rb-ra)/400))
            delta=24*((1 if o["winner"]==a else 0)-expected)
            deltas[a]+=delta;deltas[b]-=delta;increments[a]+=1;increments[b]+=1
            fs=[]
            for name,other in [(a,b),(b,a)]:
                rec=history_lookup.get((name,"|".join(k)))
                if rec:
                    rec.update({"ownElo":ratings[name],"opponentElo":ratings[other],"opponentPrior":prior[other]})
                    fs.append({**rec,"id":"ufcstats:"+next(iter(identities[name]))})
            if len(fs)==2: replay_rows.append({"date":day,"fighters":fs})
        for name,d in deltas.items():ratings[name]+=d
        for name,n in increments.items():prior[name]+=n
    if replay is not None: replay.extend(replay_rows)
    profiles=[]
    for name,t in totals.items():
        if len(identities[name])!=1 or t["seconds"]<=0: continue
        fid=next(iter(identities[name])); minutes=t["seconds"]/60
        m={"strikesLandedPerMinute":t["sl"]/minutes,"strikesAbsorbedPerMinute":t["al"]/minutes,"takedownsPer15":15*t["tl"]/minutes,"submissionsPer15":15*t["sub"]/minutes,"headStrikesPerMinute":t["head"]/minutes,"bodyStrikesPerMinute":t["body"]/minutes,"legStrikesPerMinute":t["leg"]/minutes}
        for field,num,den,defense in [("strikingAccuracy","sl","sa",False),("strikingDefense","al","aa",True),("takedownAccuracy","tl","ta",False),("takedownDefense","ol","oa",True)]:
            if t[den]>0: m[field]=1-t[num]/t[den] if defense else t[num]/t[den]
        profiles.append({"fighterId":"ufcstats:"+fid,"name":wanted[name],"source":"ufcstats-historical-mirror","sourceUrl":"https://github.com/Greco1899/scrape_ufc_stats","observedAt":now.isoformat(),"lastFightDate":dt.date.fromordinal(int(t["lastDate"])).isoformat(),"sampleBouts":int(t["bouts"]),"sampleMinutes":minutes,"history":sorted(histories[name],key=lambda x:x["date"]),"metrics":m,"verification":"single-source-unconfirmed"})
    print(json.dumps({"mirrorDiagnostics":{"eventsRead":len(event_rows),"datedEvents":len(dates),"identitiesRead":len(identity_rows),"matchedIdentities":len(identities),"resultsRead":len(result_rows),"eligibleResults":len(bouts),"statsRead":len(stats_rows),"joinedBouts":len(grouped),"fightersWithTotals":len(totals),"profiles":len(profiles),**diagnostics}}),flush=True)
    return profiles

def upcoming_targets():
    now=dt.datetime.now(dt.timezone.utc)
    end=now+dt.timedelta(days=365)
    dates=now.strftime("%Y%m%d")+"-"+end.strftime("%Y%m%d")
    url="https://site.api.espn.com/apis/site/v2/sports/mma/ufc/scoreboard?dates="+dates+"&limit=500"
    req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0","Accept":"application/json"})
    with urllib.request.urlopen(req,timeout=30) as response:
        payload=json.load(response)
    targets=defaultdict(list)
    for event in payload["events"]:
        bouts=list(event.get("competitions") or [])
        for group in event.get("groupings") or []:
            bouts.extend(group.get("competitions") or [])
        for bout in bouts:
            if (bout.get("status") or {}).get("type",{}).get("completed"): continue
            date=bout.get("date") or bout.get("startDate") or event.get("date")
            if not date or dt.datetime.fromisoformat(date.replace("Z","+00:00"))<now: continue
            contestants=[]
            for c in bout.get("competitors") or []:
                athlete=c.get("athlete") or {}
                name=athlete.get("displayName") or athlete.get("fullName")
                athlete_id=str(athlete.get("id") or c.get("id") or "")
                if name:
                    targets[name] # Preserve primary-source discovery even without a valid ID.
                    contestants.append((name,athlete_id))
            if len(contestants)!=2 or contestants[0][1]==contestants[1][1]: continue
            for i,(name,athlete_id) in enumerate(contestants):
                if not athlete_id.isdigit():continue
                targets[name].append({"espnAthleteId":athlete_id,"opponent":contestants[1-i][0],"date":date[:10]})
    return dict(targets)

def upcoming_names():
    return sorted(upcoming_targets())

# Both APIs are supplemental, never independent duplicates of UFCStats.
# Persist only derived fields and provenance. Never publish provider prices,
# ratings, predictions, raw response bodies, or authenticated URLs.
class NoProviderRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,req,fp,code,msg,headers,newurl):
        return None

def provider_json(url,key,provider,body=None):
    headers={"Accept":"application/json"}
    if provider=="ufcalendar":headers["Authorization"]="Bearer "+key
    else:headers.update({"x-api-key":key,"Content-Type":"application/json"})
    req=urllib.request.Request(url,headers=headers,data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.build_opener(NoProviderRedirect()).open(req,timeout=15) as response:
            raw=response.read(2_000_001)
            if len(raw)>2_000_000:raise RuntimeError(provider+" response exceeded safety limit")
            payload=json.loads(raw)
            if not isinstance(payload,dict) or "data" not in payload:raise RuntimeError(provider+" invalid response schema")
            quota=response.headers.get("X-RateLimit-Remaining" if provider=="ufcalendar" else "x-credits-remaining")
            return payload,int(quota) if quota and quota.isdigit() else None
    except urllib.error.HTTPError as exc:
        if exc.code in (402,429):return None,0
        if exc.code==404:return None,None
        raise RuntimeError(provider+" HTTP "+str(exc.code)) from None
    except (urllib.error.URLError,TimeoutError,ValueError) as exc:
        raise RuntimeError(provider+" "+type(exc).__name__) from None

def _number(x,high):
    return x if type(x) in (int,float) and math.isfinite(x) and 0<=x<=high else None

def _day(value):
    try:return dt.date.fromisoformat(str(value)[:10])
    except ValueError:return None

def _profile(name,target,identity,source,now,metrics,bouts,last,scope,bio,minutes=None,recent=None):
    if not metrics or type(bouts) is not int or bouts<1 or not last or last>=now.date():return None
    result={"fighterId":source+":"+str(identity),"espnAthleteId":target["espnAthleteId"],"name":name,
            "source":source,"observedAt":now.isoformat(),"lastFightDate":last.isoformat(),"sampleBouts":bouts,
            "measurementScope":scope,"metrics":metrics,"bio":bio,
            "verification":"fixture-identity-matched-provider-summary"}
    if minutes is not None and minutes>0:result["sampleMinutes"]=minutes
    if recent and recent["n"]>0:result["recent"]=recent
    return result

def ufcalendar_profile(data,name,target,identity,now):
    if not isinstance(data,dict) or str(data.get("id"))!=str(identity) or normalized_name(str(data.get("name") or ""))!=normalized_name(name):return None
    next_fight=data.get("next_fight") or {}
    scheduled,expected=_day(next_fight.get("date")),_day(target["date"])
    if next_fight.get("org_slug")!="ufc" or next_fight.get("sport")!="mma" or not scheduled or not expected or abs((scheduled-expected).days)>1 or normalized_name(str(next_fight.get("opponent_name") or ""))!=normalized_name(target["opponent"]):return None
    panel=data.get("stats") or {};basis=panel.get("basis") or {};values=panel.get("values") or {}
    if basis.get("scope") not in ("pro-mma","ufc-only") or not basis.get("orgs"):return None
    keys={"slpm":"strikesLandedPerMinute","sapm":"strikesAbsorbedPerMinute","str_acc":"strikingAccuracy","str_def":"strikingDefense","td_avg":"takedownsPer15","td_acc":"takedownAccuracy","td_def":"takedownDefense","sub_avg":"submissionsPer15"}
    metrics={k:a for field,k in keys.items() if (a:=_number(values.get(field),1 if field in ("str_acc","str_def","td_acc","td_def") else 100)) is not None}
    scope="ufc-only" if basis.get("orgs")==["ufc"] and basis.get("scope")=="ufc-only" else "cross-promotion-mma"
    bio={k:a for field,k in (("height_inches","heightIn"),("reach_inches","reachIn")) if (a:=_number(data.get(field),100)) is not None and a>0}
    last=data.get("last_fight") or {}
    if last.get("sport")!="mma" or last.get("result") not in ("win","loss","draw","nc"):return None
    return _profile(name,target,identity,"ufcalendar",now,metrics,basis.get("bouts"),_day(last.get("date")),scope,bio)

def fighterapi_profile(data,name,target,search,now):
    if not isinstance(data,dict):return None
    f=data.get("fighter") or {};identity=target["espnAthleteId"]
    if str(f.get("fighter_id"))!=identity or normalized_name(str(f.get("name") or ""))!=normalized_name(name):return None
    if str(search.get("fighter_id"))!=identity:return None
    rates=data.get("career_rates") or {};minutes=_number(rates.get("minutes_fought"),1_000_000)
    if not minutes:return None
    keys={"sig_landed_per_15":("strikesLandedPerMinute",15,1500),"sig_absorbed_per_15":("strikesAbsorbedPerMinute",15,1500),"sig_accuracy":("strikingAccuracy",1,1),"sig_defense":("strikingDefense",1,1),"td_per_15":("takedownsPer15",1,100),"td_accuracy":("takedownAccuracy",1,1),"td_defense":("takedownDefense",1,1),"sub_attempts_per_15":("submissionsPer15",1,100)}
    metrics={k:a/m for field,(k,m,high) in keys.items() if (a:=_number(rates.get(field),high)) is not None}
    valid={}
    for bout in data.get("recent_fights") or []:
        date=_day(bout.get("event_date"));sides={str(bout.get("fighter_a")),str(bout.get("fighter_b"))};winner=str(bout.get("winner"))
        if bout.get("status")=="final" and date and date<now.date() and identity in sides and len(sides)==2 and winner in sides and bout.get("bout_id"):
            valid[str(bout["bout_id"])]=(date,winner==identity)
    recent=sorted(valid.values(),reverse=True)[:5]
    bio={k:a for field,k in (("height_in","heightIn"),("reach_in","reachIn")) if (a:=_number(f.get(field),100)) is not None and a>0}
    return _profile(name,target,identity,"fighterapi",now,metrics,search.get("ufc_bouts"),_day(search.get("last_bout")),"ufc-career-summary",bio,minutes,{"n":len(recent),"w":sum(w for _,w in recent)})

def authorized_fallbacks(targets,missing,prior,now,request=provider_json):
    profiles=[];report={"ufcalendar":{"requests":0,"profiles":0},"fighterapi":{"requests":0,"profiles":0}}
    attempts=dict(prior.get("attempts") or {})
    # One missing fighter per provider per daily cycle. Respect provider quota
    # headers, reserve a buffer for other authorized consumers, and don't
    # repeatedly query unmatched names within a week.
    queue=[]
    for name in missing:
        rows=targets.get(name) or []
        if len({r["espnAthleteId"] for r in rows})!=1:continue
        target=min(rows,key=lambda r:r["date"]);when=_day(attempts.get(target["espnAthleteId"]))
        if when and (now.date()-when).days<7:continue
        queue.append((name,target))
    usage=None
    remaining_names=list(queue)
    key=os.environ.get("UFCALENDAR_API_KEY","")
    if key and queue:
        rec=report["ufcalendar"];usage,left=request("https://api.ufcalendar.com/v1/usage",key,"ufcalendar");rec["requests"]+=1
        # The usage endpoint is plan-aware; if quota metadata is absent, do not spend further.
        if usage and left is not None and left>10:
            name,target=queue[0];attempts[target["espnAthleteId"]]=now.date().isoformat()
            payload,left=request("https://api.ufcalendar.com/v1/fighters?"+urllib.parse.urlencode({"q":name,"limit":20}),key,"ufcalendar");rec["requests"]+=1
            rows=(payload or {}).get("data") or [];pagination=((payload or {}).get("meta") or {}).get("pagination") or {}
            matched=[r for r in rows if isinstance(r,dict) and normalized_name(str(r.get("name") or ""))==normalized_name(name)] if isinstance(rows,list) else []
            if len(matched)==1 and not pagination.get("next_cursor") and str(matched[0].get("id","")).isdigit() and left is not None and left>10:
                ident=matched[0]["id"];payload,left=request("https://api.ufcalendar.com/v1/fighters/"+str(ident),key,"ufcalendar");rec["requests"]+=1
                profile=ufcalendar_profile((payload or {}).get("data"),name,target,ident,now)
                if profile:profiles.append(profile);rec["profiles"]+=1;remaining_names=remaining_names[1:]
        rec["state"]="utilized" if rec["profiles"] else "limited-or-no-matched-coverage"
    else:report["ufcalendar"]["state"]="not-needed" if key else "unconfigured"
    key=os.environ.get("FIGHTERAPI_KEY","")
    if key and remaining_names:
        name,target=remaining_names[0];rec=report["fighterapi"];attempts[target["espnAthleteId"]]=now.date().isoformat()
        payload,left=request("https://mcp.fighterapi.com/v1/search_fighters",key,"fighterapi",{"query":name,"limit":20});rec["requests"]+=1
        rows=((payload or {}).get("data") or {}).get("fighters") or []
        found=[r for r in rows if str(r.get("fighter_id"))==target["espnAthleteId"] and normalized_name(str(r.get("name") or ""))==normalized_name(name)]
        if len(found)==1 and left is not None and left>100:
            payload,left=request("https://mcp.fighterapi.com/v1/get_fighter",key,"fighterapi",{"fighter_id":target["espnAthleteId"]});rec["requests"]+=1
            profile=fighterapi_profile((payload or {}).get("data"),name,target,found[0],now)
            if profile:profiles.append(profile);rec["profiles"]+=1
        rec["state"]="utilized" if rec["profiles"] else "limited-or-no-matched-coverage"
    else:report["fighterapi"]["state"]="not-needed" if key else "unconfigured"
    return profiles,{"observedAt":now.isoformat(),"providers":report,"attempts":{k:v for k,v in attempts.items() if _day(v) and (now.date()-_day(v)).days<30}}

def main():
    import sys
    targets={} if sys.argv[1:] else upcoming_targets()
    names=sys.argv[1:] or sorted(targets)
    if not names: raise SystemExit("No upcoming fighters returned; existing snapshot preserved")
    names=[n for n in names if normalized_name(n) not in {"tba","opponent tba","tbd","unknown"}]
    result={"collectedAt":dt.datetime.now(dt.timezone.utc).isoformat(),"fighters":[],"failures":[],"unmatchedNames":names,"quality":{"fighterCount":0,"verifiedCrossProvider":0}}
    replay=[]
    try:
        result["fighters"]=historical_profiles(names,replay=replay)
    except Exception as exc:
        result["failures"].append({"source":"historical-mirror","error":str(exc)})
        print("Historical mirror error: "+str(exc),flush=True)
    have={normalized_name(f["name"]) for f in result["fighters"] if f.get("metrics")}
    missing=[name for name in names if normalized_name(name) not in have]
    if missing:
        try:
            direct=collect(missing)
            result["fighters"].extend(direct["fighters"])
            result["failures"].extend(direct["failures"])
            print(json.dumps({"directCollection":{"fighters":len(direct["fighters"]),"failures":direct["failures"]}},ensure_ascii=False),flush=True)
        except Exception as exc:
            result["failures"].append({"source":"ufcstats-direct","error":str(exc)})
            print("Direct fallback error: "+str(exc),flush=True)
    have={normalized_name(f["name"]) for f in result["fighters"] if f.get("metrics")}
    now=dt.datetime.now(dt.timezone.utc)
    # Keep prior verified snapshots during a transient upstream gap; never
    # consume quota again for a recent, already matched fallback.
    target=OUT/"latest.json"
    previous=json.loads(target.read_text()) if target.exists() else {}
    for row in previous.get("fighters",[]):
        observed=_day(row.get("observedAt"))
        if row.get("metrics") and observed and 0<=(now.date()-observed).days<7:
            have.add(normalized_name(row["name"]))
    fallback,provider_status=authorized_fallbacks(targets,[n for n in names if normalized_name(n) not in have],previous.get("providerFallbacks") or {},now)
    result["fighters"].extend(fallback);result["providerFallbacks"]=provider_status
    have.update(normalized_name(f["name"]) for f in fallback)
    result["unmatchedNames"]=[name for name in names if normalized_name(name) not in have]
    result["source"]="UFCStats, historical mirror, authorized MMA provider fallback"
    # Preserve previously sourced profiles during transient or partial failures.
    OUT.mkdir(parents=True,exist_ok=True)
    if replay:
        # Temporary replay input is consumed by the Node model, never published as a bulky ledger.
        (OUT/".replay-input.tmp").write_text(json.dumps(replay))
    merged={f["fighterId"]:f for f in previous.get("fighters",[]) if f.get("metrics")}
    for fighter in result["fighters"]:
        if not fighter.get("metrics"): continue
        # If the primary source returns the same athlete, retain the primary
        # history and remove only the redundant supplemental summary.
        if fighter["fighterId"].startswith("ufcstats:"):
            for old_id,old in list(merged.items()):
                if old.get("source") in ("fighterapi","ufcalendar") and normalized_name(old["name"])==normalized_name(fighter["name"]):del merged[old_id]
        elif any(old.get("metrics") and old_id.startswith("ufcstats:") and normalized_name(old["name"])==normalized_name(fighter["name"]) for old_id,old in merged.items()):
            continue
        old=merged.get(fighter["fighterId"])
        # Do not let a career-rate-only roster response replace dated, bout-level evidence.
        if old and old.get("history") and not fighter.get("history"): continue
        if old and old.get("lastFightDate") and fighter.get("lastFightDate") and old["lastFightDate"]>fighter["lastFightDate"]: continue
        merged[fighter["fighterId"]]=fighter
    if not merged:
        (OUT/"health.json").write_text(json.dumps({**result,"status":"unavailable"},indent=2)+"\n")
        raise SystemExit("No fighter metrics retrieved; existing snapshot preserved")
    result["fighters"]=list(merged.values())
    result["quality"]["fighterCount"]=len(merged)
    tmp=target.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,indent=2)+"\n")
    tmp.replace(target)
    (OUT/"health.json").write_text(json.dumps({"collectedAt":result["collectedAt"],"quality":result["quality"],"unmatchedNames":result["unmatchedNames"],"failures":result["failures"],"providerFallbacks":provider_status,"status":"ready"},indent=2)+"\n")
    print(json.dumps(result["quality"]))
    if result["unmatchedNames"]: print("Partial coverage: "+json.dumps(result["unmatchedNames"]))
if __name__=="__main__":main()

