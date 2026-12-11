"""Historical research only. StatsBomb Open Data attribution: https://github.com/hudl/open-data.
Do not distribute data, trained models or analysis from this script without confirming applicable
rights and satisfying StatsBomb attribution/logo terms. No live identity join or production activation.
"""
import json
import pathlib
import sys

def main():
    import pandas as pd
    from socceraction.data.statsbomb import StatsBombLoader
    import socceraction.spadl as spadl
    from socceraction.xthreat import ExpectedThreat
    root=pathlib.Path(sys.argv[1])
    loader=StatsBombLoader(root=str(root),getter="local")
    games=loader.games(competition_id=43,season_id=3).sort_values("game_date")
    # Fixed 2018 World Cup research cohort, split at date boundary.
    dates=pd.to_datetime(games.game_date).dt.date
    train=games[dates < pd.Timestamp("2018-06-29").date()]
    hold=games[dates >= pd.Timestamp("2018-06-29").date()]
    if len(train)<20 or len(hold)<8: raise RuntimeError("Incomplete independent sample")
    def convert(group):
        actions=[]
        for g in group.itertuples():
            e=loader.events(g.game_id)
            a=spadl.statsbomb.convert_to_actions(e,g.home_team_id)
            actions.append(spadl.play_left_to_right(a,g.home_team_id))
        return pd.concat(actions,ignore_index=True)
    a,b=convert(train),convert(hold)
    model=ExpectedThreat(l=12,w=8)
    model.fit(a)
    b["xT_value"]=model.rate(b)
    # xT is successful possession progression, not defensive or total player quality.
    v=b.dropna(subset=["xT_value"]).groupby(["game_id","team_id","player_id"]).xT_value.agg(["sum","count"])
    if v.empty: raise RuntimeError("No rated held-out actions")
    print(json.dumps({"source":"StatsBomb Open Data","method":"socceraction SPADL + xT","trainingMatches":len(train),"holdoutMatches":len(hold),"ratedPlayerGameRows":len(v),"productionChanged":False}))
if __name__=="__main__":main()
