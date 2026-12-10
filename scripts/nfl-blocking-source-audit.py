"""Read-only audit of publicly displayed scheme and win-rate pages.
No bypasses, no raw archive, no invented data-through date, no publication.
"""
import urllib.request,re,json
from html.parser import HTMLParser
class Visible(HTMLParser):
    def __init__(self):
        super().__init__();self.parts=[];self.skip=0
    def handle_starttag(self,tag,attrs):
        if tag in ('script','style'):self.skip+=1
    def handle_endtag(self,tag):
        if tag in ('script','style'):self.skip=max(0,self.skip-1)
    def handle_data(self,data):
        if not self.skip and data.strip():self.parts.append(data.strip())
def fetch(url):
    req=urllib.request.Request(url,headers={'User-Agent':'Currentscy-Picks source availability audit'})
    with urllib.request.urlopen(req,timeout=20) as r:
        data=r.read(10_000_001)
        if len(data)>10_000_000:raise ValueError('response too large')
    p=Visible();p.feed(data.decode('utf-8','replace'));return ' '.join(p.parts)
def scheme_metrics(text):
    result={}
    # Match only the exact offensive scheme descriptions; defensive man coverage
    # and league averages must not be mistaken for offensive usage.
    for key,pattern in [('insideZone',r'INSIDE ZONE\s+(\d{1,3})%\s+How the .*? compare to the rest of the league on inside zone'),('outsideZone',r'OUTSIDE ZONE\s+(\d{1,3})%\s+How the .*? compare to the rest of the league on outside zone'),('gap',r'GAP\s+(\d{1,3})%\s+How the .*? compare to the rest of the league on gap blocking'),('man',r'MAN\s+(\d{1,3})%\s+How the .*? compare to the rest of the league on man blocking')]:
        v={int(x) for x in re.findall(pattern,text,re.I)}
        if len(v)!=1 or not 0<=next(iter(v))<=100:return {}
        result[key]=next(iter(v))/100
    return result if sum(result.values())<=1.04 else {}
def main():
    import datetime
    season=datetime.datetime.now(datetime.timezone.utc).year
    for slug in ['baltimore-ravens','philadelphia-eagles','buffalo-bills']:
        url='https://www.nfl.com/stats/ngs/trends/teams/'+slug
        try:
            t=fetch(url);v=scheme_metrics(t);current=bool(re.search(r'SEASON RECORD\s*'+str(season),t,re.I))
            print(json.dumps({'source':url,'status':'visible_metrics' if v and current else 'unverified','metricsFound':list(v),'seasonVerified':current,'publicationAuthorized':False,'dataThroughVerified':False}))
        except Exception as e:print(json.dumps({'source':url,'status':'unavailable','reason':str(e)[:150]}))
    url='https://www.espn.com/nfl/story/_/id/49742016/2026-win-rates-team-player-rankings-pass-rush-run-stop-blocking'
    try:
        t=fetch(url)
        print(json.dumps({'source':url,'status':'visible_labels' if re.search(r'run.block win rate',t,re.I) and re.search(r'run.stop win rate',t,re.I) else 'unverified','publicationAuthorized':False}))
    except Exception as e:print(json.dumps({'source':url,'status':'unavailable','reason':str(e)[:150]}))
if __name__=='__main__':main()
