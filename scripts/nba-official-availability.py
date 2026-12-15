#!/usr/bin/env python3
"""Public NBA league report, one bounded collection per run. No inferred player IDs."""
import datetime as dt
import json, re, subprocess, tempfile, urllib.request, urllib.error
from pathlib import Path
from zoneinfo import ZoneInfo
ET=ZoneInfo("America/New_York")
UTC=dt.timezone.utc
ROOT=Path(__file__).resolve().parents[1]/"research-ledger"
BASE="https://ak-static.cms.nba.com/referee/injury/"
STATUSES={"Out","Doubtful","Questionable","Probable","Available"}
def stamp(x):
    try:
        t=dt.datetime.fromisoformat(str(x).replace("Z","+00:00"))
        return t if t.tzinfo else None
    except (ValueError,TypeError): return None
def norm(x): return re.sub(r"[^a-z0-9]","",str(x).lower()).replace("losangelesclippers","laclippers")
def layout_from_bbox(xml):
    """Recover table cells from PDF coordinates rather than text spacing."""
    import xml.etree.ElementTree as ET
    root=ET.fromstring(xml);output=[];cut=None
    for page in root.findall(".//{*}page"):
        width=float(page.attrib["width"])
        words=[(float(w.attrib["xMin"]),float(w.attrib["yMin"]),float(w.attrib["yMax"]),w.text or "") for w in page.findall(".//{*}word")]
        clusters=[]
        for x,y,b,w in sorted(words,key=lambda v:((v[1]+v[2])/2,v[0])):
            middle=(y+b)/2
            if not clusters or abs(middle-clusters[-1][0])>3: clusters.append((middle,[]))
            clusters[-1][1].append((x,w))
        for _,row in clusters:
            row.sort();tokens=[w for _,w in row]
            if all(k in tokens for k in ("Matchup","Team","Player","Current","Reason")) and tokens.count("Game")==2:
                indices=[i for i,v in enumerate(tokens) if v=="Game"]+[tokens.index(v) for v in ("Matchup","Team","Player","Current","Reason")]
                starts=[row[i][0] for i in indices]
                if starts==sorted(starts) and len(set(starts))==7:cut=[max(0,x-0.008*width) for x in starts];break
        if cut is None:return ""
        widths=[15,15,12,32,36,22,80]
        for _,row in clusters:
            row.sort();line=" ".join(w for _,w in row)
            if "Injury Report:" in line or re.search(r"Page\s+\d+\s+of\s+\d+",line):output.append(line);continue
            cols=[[] for _ in range(7)]
            for x,w in row:
                index=max((i for i,c in enumerate(cut) if x>=c),default=0);cols[index].append(w)
            cells=[" ".join(c) for c in cols]
            if all(k in line for k in ("Game Date","Game Time","Matchup","Player Name","Current Status","Reason")):cells=["Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason"]
            if any(len(v)>widths[i]-2 for i,v in enumerate(cells[:6])):continue
            output.append("".join(v.ljust(w) for v,w in zip(cells,widths)))
    return "\n".join(output)
def parse(text,issued):
    head=re.search(r"Injury Report:\s*(\d{1,2}/\d{1,2}/\d{2})\s+(\d{1,2}:\d{2})\s*(AM|PM)",text)
    if not head or dt.datetime.strptime(" ".join(head.groups()),"%m/%d/%y %I:%M %p").replace(tzinfo=ET)!=issued: return []
    columns=["Game Date","Game Time","Matchup","Team","Player Name","Current Status","Reason"]
    positions=None; day=time=match=team=None; groups={}; bad=set()
    for line in text.splitlines():
        if all(x in line for x in columns):
            positions=[max(0,line.index(x)-2) for x in columns]
            if positions!=sorted(set(positions)): return []
            continue
        if not positions or re.search(r"Injury Report:|Page\s+\d+\s+of\s+\d+",line): continue
        cells=[line[a:b].strip() for a,b in zip(positions,positions[1:]+[None])]
        d,t,m,tm,p,status,reason=cells
        if d:
            if not re.fullmatch(r"\d{1,2}/\d{1,2}/\d{4}",d): continue
            day=d;time=match=team=None
        if t:
            if not re.fullmatch(r"\d{1,2}:\d{2}\s*\(ET\)",t): continue
            time=t;match=team=None
        if m:
            if not re.fullmatch(r"[A-Z]{2,3}@[A-Z]{2,3}",m): continue
            match=m;team=None
        if tm: team=tm
        if not all((day,time,match,team)): continue
        key=(day,time,match,team)
        if status in STATUSES and p:
            row=groups.setdefault(key,{"state":"reported_entries","players":{}})
            if row["state"]!="reported_entries": bad.add(key);continue
            old=row["players"].get(p)
            if old and old!=status: bad.add(key)
            row["players"][p]=status
        elif "NOT YET SUBMITTED" in reason.upper() or "NOT YET SUBMITTED" in p.upper():
            if key in groups and groups[key]["state"]!="not_submitted": bad.add(key)
            else: groups[key]={"state":"not_submitted","players":{}}
        elif "NONE"==p.upper() or "NO INJURIES TO REPORT" in reason.upper():
            if key in groups and groups[key]["state"]!="empty_report_not_clearance": bad.add(key)
            else: groups[key]={"state":"empty_report_not_clearance","players":{}}
        elif p or status: bad.add(key)
    return [{"date":k[0],"time":k[1],"matchup":k[2],"team":k[3],"state":v["state"],"players":[{"name":p,"status":s} for p,s in sorted(v["players"].items())]} for k,v in groups.items() if k not in bad]
def match_fixtures(rows,events,issued,observed):
    out={}
    for e in events:
        kick=stamp(e.get("scheduledStart")); gid=str(e.get("sourceEventId",""))
        if e.get("sport")!="nba" or e.get("completed") is not False or not gid.isdigit() or not kick or not issued<=observed<kick or kick>observed+dt.timedelta(days=2): continue
        local=kick.astimezone(ET); day=local.strftime("%m/%d/%Y"); time=local.strftime("%I:%M")
        teams={t.get("homeAway"):t for t in e.get("teams",[])}
        if set(teams)!={"away","home"}:continue
        selected={}
        for side,t in teams.items():
            candidates=[r for r in rows if r["date"]==day and r["time"].split()[0].lstrip("0")==time.lstrip("0") and norm(r["team"])==norm(t.get("name"))]
            if len(candidates)==1 and str(t.get("sourceTeamId","")).isdigit(): selected[side]={**candidates[0],"teamId":str(t["sourceTeamId"])}
        if len(selected)!=2 or selected["away"]["matchup"]!=selected["home"]["matchup"]: continue
        out[gid]={"gameId":gid,"kickoff":e["scheduledStart"],"sides":selected}
    return out
class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None
def main():
    now=dt.datetime.now(UTC); local=now.astimezone(ET)-dt.timedelta(minutes=5)
    slot=local.replace(minute=(local.minute//15)*15,second=0,microsecond=0)
    opener=urllib.request.build_opener(NoRedirect()); health=[]; games={}; source=None; issued=None
    events=json.loads((ROOT/"unified-events.json").read_text()).get("events",[])
    for i in range(3):
        t=slot-dt.timedelta(minutes=15*i)
        url=BASE+"Injury-Report_"+t.strftime("%Y-%m-%d_%I_%M%p")+".pdf"
        try:
            with opener.open(urllib.request.Request(url,headers={"User-Agent":"Currentscy-Picks/1.0","Accept":"application/pdf"}),timeout=15) as r: raw=r.read(5_000_001)
            if len(raw)>5_000_000 or not raw.startswith(b"%PDF"): raise ValueError("not a bounded PDF")
            with tempfile.TemporaryDirectory() as tmp:
                p=Path(tmp)/"report.pdf";p.write_bytes(raw)
                text=subprocess.check_output(["pdftotext","-layout",str(p),"-"],timeout=15).decode("utf-8")
                bbox=subprocess.check_output(["pdftotext","-bbox-layout",str(p),"-"],timeout=15).decode("utf-8")
            direct=parse(text,t); spatial=parse(layout_from_bbox(bbox),t); rows=spatial if len(spatial)>len(direct) else direct; observed=dt.datetime.now(UTC)
            if not rows: health.append({"status":"unrecognized_layout","url":url});continue
            games=match_fixtures(rows,events,t,observed);source=url;issued=t.isoformat();health.append({"status":"parsed","rows":len(rows),"textRows":len(direct),"coordinateRows":len(spatial),"matched":len(games),"reportDates":sorted(set(r["date"] for r in rows)),"reportMatchups":sorted(set(r["matchup"] for r in rows))});break
        except (OSError,ValueError,subprocess.SubprocessError) as e:health.append({"status":type(e).__name__,"http":getattr(e,"code",None)})
    output={"version":"nba-official-availability-v1","generatedAt":dt.datetime.now(UTC).isoformat(),"issuedAt":issued,"source":source,"games":games,"health":health,"productionChanged":False,"limitations":["Named league statuses, not confirmed starting lineups or ESPN player identity."] }
    dest=ROOT/"tactical-intelligence/nba-official-availability.json";dest.parent.mkdir(parents=True,exist_ok=True);tmp=dest.with_suffix(".tmp");tmp.write_text(json.dumps(output,separators=(",",":"),allow_nan=False)+"\n");tmp.replace(dest)
    print(json.dumps({"matched":len(games),"health":health}))
if __name__=="__main__":main()
