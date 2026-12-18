"""
SoftSpot - public site data
===========================
Turns the Matchup Lab data files (data/, data/nba, data/cbb, data/cfb) into four small JSON files
the public SoftSpot site reads: softspot/data/{nfl,nba,cbb,cfb}.json.

Only general stats go in: games, lines, defense vs position ranks, player averages, projections
and edges. Nothing from the private parts of Matchup Lab (ESPN leagues, notes, bets) is read.

Each file:
  built        when it was made (UTC)
  label        "Week 16" or "Today"
  n            number of defenses ranked (rank 1 = allows the least = toughest, n = easiest)
  stats        {position: [[stat key, label], ...]} for that sport
  games        [{id, t (ISO time), a, h, an, hn, sp (home spread, + = home favored), tot, aml, hml}]
  players      [{n, tm, op, g, p, home, gp, s: {stat: [season avg, L5 avg]}, pj: {stat: proj},
                 r: {stat: opp rank}, e: [edge stats], f: fantasy proj, fs: fantasy season avg, inj}]

Edges (same idea as Matchup Lab): the opponent ranks in the easiest ~28% against his position in a stat,
he is in the top 40% of his position in it, and he isn't trending down (L5 >= 90% of his season).
Projection: (65% season + 35% L5) x (what the opponent allows his position / league average),
kept between 0.8x and 1.25x.

Usage:  python softspot/build.py            (reads ./data, writes ./softspot/data)
"""
import csv
import datetime as dt
import json
import os
from collections import defaultdict
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, "data")
OUT = os.path.join(ROOT, "softspot", "data")

NFL_STATS = {
    "QB": [["passing_yards", "Pass Yds"], ["passing_tds", "Pass TD"], ["completions", "Completions"], ["rushing_yards", "Rush Yds"]],
    "RB": [["rushing_yards", "Rush Yds"], ["carries", "Carries"], ["receptions", "Receptions"], ["receiving_yards", "Rec Yds"]],
    "WR": [["receiving_yards", "Rec Yds"], ["receptions", "Receptions"], ["targets", "Targets"]],
    "TE": [["receiving_yards", "Rec Yds"], ["receptions", "Receptions"], ["targets", "Targets"]],
}
CFB_STATS = {
    "QB": [["passing_yards", "Pass Yds"], ["passing_tds", "Pass TD"], ["rushing_yards", "Rush Yds"]],
    "RB": [["rushing_yards", "Rush Yds"], ["carries", "Carries"], ["receiving_yards", "Rec Yds"]],
    "WR": [["receiving_yards", "Rec Yds"], ["receptions", "Receptions"]],
    "TE": [["receiving_yards", "Rec Yds"], ["receptions", "Receptions"]],
}
BB = [["pts", "Points"], ["reb", "Rebounds"], ["ast", "Assists"], ["fg3m", "3PM"], ["pra", "PRA"]]
BB_STATS = {"G": BB, "F": BB, "C": BB}


def rd(path):
    if not os.path.exists(path):
        return []
    with open(path, newline="") as f:
        return list(csv.DictReader(f))


def num(x):
    try:
        v = float(x)
        return v if v == v else None
    except (TypeError, ValueError):
        return None


def r1(x):
    return None if x is None else round(x, 1)


def iso(day, time):
    try:
        hh, mm = (time or "12:00").split(":")[:2]
        d = dt.datetime.fromisoformat(day).replace(hour=int(hh), minute=int(mm), tzinfo=ET)
        return d.astimezone(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    except Exception:
        return None


def meta(path):
    return {k: v for k, v in (l.strip().split("=", 1) for l in open(path) if "=" in l)} if os.path.exists(path) else {}


def defense(rows, window=None):
    """{(defense, pos, stat): (per_game, rank)} and league averages {(pos, stat): avg}."""
    d, tot = {}, defaultdict(list)
    for r in rows:
        if window and r.get("window") != window:
            continue
        pg, rk = num(r["per_game"]), num(r["rank"])
        if pg is None or rk is None:
            continue
        d[(r["defense"], r["position"], r["stat"])] = (pg, int(rk))
        tot[(r["position"], r["stat"])].append(pg)
    return d, {k: sum(v) / len(v) for k, v in tot.items() if v}


def injuries(path):
    out = {}
    for r in rd(path):
        st = (r.get("status") or "").lower()
        if st:
            out[(r.get("team"), (r.get("player") or "").strip().lower())] = st
    return out


def players_from_logs(logs, order_key, stat_fn, fant_fn=None, min_games=3, recent=None):
    """Group game logs by player -> list of (order, team, stats dict) sorted newest last."""
    by = defaultdict(list)
    for r in logs:
        s = stat_fn(r)
        if s is None:
            continue
        by[(r["player_id"], r["player"].strip(), r["position"])].append((order_key(r), r["team"], s, fant_fn(r) if fant_fn else None))
    out = []
    for (pid, name, pos), g in by.items():
        g.sort(key=lambda x: x[0])
        if len(g) < min_games or (recent and g[-1][0] < recent):
            continue
        out.append({"id": pid, "n": name, "p": pos, "tm": g[-1][1], "games": g})
    return out


def summarize(pl, stats, D, lg, n, opp, home, inj_st):
    """Season / L5 averages, projections, opponent ranks and edges for one player."""
    g = pl["games"]
    last5 = g[-5:]
    s, pj, rk = {}, {}, {}
    for key, _ in stats:
        vals = [x[2].get(key) for x in g if x[2].get(key) is not None]
        l5 = [x[2].get(key) for x in last5 if x[2].get(key) is not None]
        if not vals:
            continue
        sa, la = sum(vals) / len(vals), (sum(l5) / len(l5) if l5 else sum(vals) / len(vals))
        s[key] = [r1(sa), r1(la)]
        dv = D.get((opp, pl["p"], key))
        base = 0.65 * sa + 0.35 * la
        if dv:
            rk[key] = dv[1]
            avg = lg.get((pl["p"], key)) or 0
            f = min(1.25, max(0.8, dv[0] / avg)) if avg else 1
            pj[key] = r1(base * f)
        else:
            pj[key] = r1(base)
    return s, pj, rk


def edges_for(players, stats_by_pos, n):
    """Mark each player's edge stats (soft defense + he's good at it + not trending down)."""
    pool = defaultdict(list)
    for p in players:
        for key, v in p["s"].items():
            pool[(p["p"], key)].append(v[0])
    cut = {k: sorted(v)[int(len(v) * 0.6)] if v else 0 for k, v in pool.items()}
    soft = n - round(n * 0.28)
    tough = round(n * 0.28)
    for p in players:
        e, t = [], []
        for key, v in p["s"].items():
            r = p["r"].get(key)
            if r is None or not v[0]:
                continue
            good = v[0] >= cut.get((p["p"], key), 0) and v[0] > 0
            if good and r > soft and v[1] >= 0.9 * v[0]:
                e.append(key)
            elif good and r <= tough:
                t.append(key)
        p["e"], p["t"] = e, t


def slate_days(games, today, days=2):
    """Games from today on, the next `days` dates that have games."""
    up = sorted({g["gameday"] for g in games if g["gameday"] >= today and g.get("status") != "final"})
    keep = set(up[:days])
    return [g for g in games if g["gameday"] in keep and g.get("status") != "final"]


def game_obj(g, names):
    return {"id": g["game_id"], "t": iso(g["gameday"], g.get("gametime")), "a": g["away_team"], "h": g["home_team"],
            "an": names.get(g["away_team"], g["away_team"]), "hn": names.get(g["home_team"], g["home_team"]),
            "sp": num(g.get("spread_line")), "tot": num(g.get("total_line")),
            "aml": num(g.get("away_moneyline")), "hml": num(g.get("home_moneyline")),
            "ar": num(g.get("away_rank")), "hr": num(g.get("home_rank")), "neu": g.get("neutral") in ("1", "1.0", "True")}


def attach(players_raw, games, stats_by_pos, D, lg, n, inj, fant=None, per_team=None):
    by_team = {}
    for g in games:
        by_team.setdefault(g["a"], (g, g["h"], False))
        by_team.setdefault(g["h"], (g, g["a"], True))
    out = []
    for pl in players_raw:
        if pl["tm"] not in by_team or pl["p"] not in stats_by_pos:
            continue
        g, opp, home = by_team[pl["tm"]]
        st = inj.get((pl["tm"], pl["n"].lower()))
        if st in ("out", "ir", "injured reserve", "suspended"):
            continue
        s, pj, rk = summarize(pl, stats_by_pos[pl["p"]], D, lg, n, opp, home, st)
        if not s:
            continue
        o = {"n": pl["n"], "tm": pl["tm"], "op": opp, "g": g["id"], "p": pl["p"], "home": home, "gp": len(pl["games"]),
             "s": s, "pj": pj, "r": rk}
        if st:
            o["inj"] = st
        if fant:
            fs = [x[3] for x in pl["games"] if x[3] is not None]
            f5 = fs[-5:]
            if fs:
                base = 0.65 * sum(fs) / len(fs) + 0.35 * sum(f5) / len(f5)
                dv = D.get((opp, pl["p"], fant))
                avg = lg.get((pl["p"], fant))
                fac = min(1.25, max(0.8, dv[0] / avg)) if dv and avg else 1
                o["f"], o["fs"], o["fr"] = r1(base * fac), r1(sum(fs) / len(fs)), dv[1] if dv else None
        out.append(o)
    # keep each team's main players only (biggest role first)
    if per_team:
        key = per_team
        grp = defaultdict(list)
        for o in out:
            grp[o["tm"]].append(o)
        out = [o for v in grp.values() for o in sorted(v, key=key, reverse=True)[:12]]
    return out


def write(sport, obj):
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, f"{sport}.json"), "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"softspot {sport}: {len(obj['games'])} games, {len(obj['players'])} players")


def built():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def nfl():
    m = meta(os.path.join(DATA, "meta.txt"))
    season = m.get("season")
    games = rd(os.path.join(DATA, "games.csv"))
    weeks = sorted({int(g["week"]) for g in games if g.get("status") != "final"})
    wk = weeks[0] if weeks else None
    names = {r["team"]: r["nick"] for r in rd(os.path.join(DATA, "team_info.csv"))}
    G = [game_obj(g, names) for g in games if wk and int(g["week"]) == wk and g.get("status") != "final"]
    D, lg = defense(rd(os.path.join(DATA, "matchups.csv")), "season")
    keys = {k for v in NFL_STATS.values() for k, _ in v}
    logs = [r for r in rd(os.path.join(DATA, "logs.csv")) if r["season"] == season]
    last_wk = max((int(r["week"]) for r in logs), default=0)
    raw = players_from_logs(logs, lambda r: int(r["week"]), lambda r: {k: num(r.get(k)) for k in keys}, lambda r: num(r.get("fp_ppr")),
                            min_games=3, recent=last_wk - 3)
    P = attach(raw, G, NFL_STATS, D, lg, 32, injuries(os.path.join(DATA, "injuries.csv")), fant="fp_ppr",
               per_team=lambda o: (o.get("fs") or 0))
    edges_for(P, NFL_STATS, 32)
    write("nfl", {"built": built(), "label": f"Week {wk}" if wk else "", "n": 32, "stats": NFL_STATS, "games": G, "players": P,
                  "fantasy": "PPR"})


def espn_fp(r):
    v = {k: num(r.get(k)) or 0 for k in ("pts", "fg3m", "fga", "fgm", "fta", "ftm", "reb", "ast", "stl", "blk", "tov")}
    return v["pts"] + v["fg3m"] - v["fga"] + 2 * v["fgm"] - v["fta"] + v["ftm"] + v["reb"] + 2 * v["ast"] + 4 * v["stl"] + 4 * v["blk"] - 2 * v["tov"]


def bb_stats(r):
    if (num(r.get("min")) or 0) <= 0:
        return None
    s = {k: num(r.get(k)) for k in ("pts", "reb", "ast", "fg3m", "min")}
    s["pra"] = (s["pts"] or 0) + (s["reb"] or 0) + (s["ast"] or 0)
    return s


def basketball(sport, fantasy):
    base = os.path.join(DATA, sport)
    m = meta(os.path.join(base, "meta.txt"))
    season = m.get("dvp_season") or m.get("season")
    today = dt.datetime.now(ET).date().isoformat()
    teams = rd(os.path.join(base, "teams.csv"))
    names = {r["team"]: r.get("nick") or r["team"] for r in teams}
    G = [game_obj(g, names) for g in slate_days(rd(os.path.join(base, "games.csv")), today, 2)]
    D, lg = defense(rd(os.path.join(base, "dvp.csv")))
    n = len({k[0] for k in D}) or 30
    logs = [r for r in rd(os.path.join(base, "logs.csv")) if r["season"] == season]
    recent = (dt.date.fromisoformat(today) - dt.timedelta(days=14)).isoformat()
    raw = players_from_logs(logs, lambda r: r["date"], bb_stats, espn_fp if fantasy else None, min_games=3, recent=recent)
    for pl in raw:  # rotation players only: 15+ minutes a game lately
        mins = [x[2]["min"] or 0 for x in pl["games"][-5:]]
        pl["mpg"] = sum(mins) / len(mins)
    raw = [pl for pl in raw if pl["mpg"] >= 15]
    P = attach(raw, G, BB_STATS, D, lg, n, injuries(os.path.join(base, "injuries.csv")), fant="pra" if fantasy else None,
               per_team=lambda o: o["s"].get("pra", [0])[0] or 0)
    edges_for(P, BB_STATS, n)
    write(sport, {"built": built(), "label": "Today", "n": n, "stats": BB_STATS, "games": G, "players": P,
                  "fantasy": "ESPN points" if fantasy else None})


def cfb():
    base = os.path.join(DATA, "cfb")
    today = dt.datetime.now(ET).date().isoformat()
    names = {r["team"]: r.get("nick") or r["team"] for r in rd(os.path.join(base, "teams.csv"))}
    games = rd(os.path.join(base, "games.csv"))
    up = sorted({g["gameday"] for g in games if g["gameday"] >= today and g.get("status") != "final"})
    keep = set(up[:7])  # bowl season: the next week of games
    G = [game_obj(g, names) for g in games if g["gameday"] in keep and g.get("status") != "final"]
    D, lg = defense(rd(os.path.join(base, "dvp.csv")))
    n = len({k[0] for k in D}) or 136
    keys = {k for v in CFB_STATS.values() for k, _ in v}
    season = max((r["season"] for r in rd(os.path.join(base, "logs.csv"))[:1]), default=None)
    logs = rd(os.path.join(base, "logs.csv"))
    season = max((r["season"] for r in logs), default=None)
    logs = [r for r in logs if r["season"] == season and not r["player"].strip().endswith("Team")]
    raw = players_from_logs(logs, lambda r: r["date"], lambda r: {k: num(r.get(k)) for k in keys}, min_games=3)
    P = attach(raw, G, CFB_STATS, D, lg, n, injuries(os.path.join(base, "injuries.csv")),
               per_team=lambda o: sum((v[0] or 0) for v in o["s"].values()))
    edges_for(P, CFB_STATS, n)
    write("cfb", {"built": built(), "label": "Bowls" if G else "", "n": n, "stats": CFB_STATS, "games": G, "players": P, "fantasy": None})


if __name__ == "__main__":
    for fn in (nfl, lambda: basketball("nba", True), lambda: basketball("cbb", False), cfb):
        try:
            fn()
        except Exception as e:  # one sport failing never breaks the others or the daily update
            print("softspot build error:", repr(e))
