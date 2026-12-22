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
import sys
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


def upcoming(games, now=None):
    """Games that aren't over, soonest first. A game counts as over once it has a score or 3 hours after it
    starts (same cutoff as the page), so a score that lands late never holds the next slate back.
    A game never needs a betting line to show."""
    cut = ((now or dt.datetime.now(dt.timezone.utc)) - dt.timedelta(hours=3)).strftime("%Y-%m-%dT%H:%MZ")
    up = [g for g in games if g.get("status") != "final" and (iso(g["gameday"], g.get("gametime")) or "") > cut]
    return sorted(up, key=lambda g: iso(g["gameday"], g.get("gametime")))


def slate_days(games, days=2, now=None):
    """The next `days` dates that still have games."""
    up = upcoming(games, now)
    keep = set(sorted({g["gameday"] for g in up})[:days])
    return [g for g in up if g["gameday"] in keep]


def nfl_slate(games, now=None):
    """This week's remaining games. Once the week is down to its last few (Sunday night / Monday),
    next week's games join it, so there is always a slate up."""
    up = upcoming(games, now)
    weeks = sorted({int(g["week"]) for g in up})
    keep = weeks[:1]
    if len(weeks) > 1 and sum(int(g["week"]) == weeks[0] for g in up) <= 4:
        keep = weeks[:2]
    return keep, [g for g in up if int(g["week"]) in keep]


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
        o = {"id": pl["id"], "n": pl["n"], "tm": pl["tm"], "op": opp, "g": g["id"], "p": pl["p"], "home": home, "gp": len(pl["games"]),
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


# ---------------------------------------------------------------- game page data
# Everything the game page tabs need, for the teams on the current slate only.

def rank_list(vals, high_good):
    """1 = best. None stays None. Ties share the better rank."""
    ok = sorted([v for v in vals if v is not None], reverse=high_good)
    pos = {}
    for i, v in enumerate(ok):
        pos.setdefault(v, i + 1)
    return [None if v is None else pos[v] for v in vals]


def mean(xs):
    xs = [x for x in xs if x is not None]
    return sum(xs) / len(xs) if xs else None


def r2(x, d=1):
    return None if x is None else round(x, d)


def team_compare(by_team, cfg, wins, keep):
    """by_team: {team: [game rows oldest first]}; cfg: [(label, off_fn, def_fn)].
    Off ranks: more = better. Def ranks: less allowed = better. Ranked among every team in by_team."""
    out = {t: {} for t in keep}
    teams = list(by_team)
    for wk, _ in wins:
        n = {"l3": 3, "l5": 5, "l10": 10}.get(wk)
        rows = {}
        for t in teams:
            gs = by_team[t] if n is None else by_team[t][-n:]
            rows[t] = [(mean([fo(g) for g in gs]), mean([fd(g) for g in gs])) for _, fo, fd in cfg]
        for i in range(len(cfg)):
            ro = rank_list([rows[t][i][0] for t in teams], True)
            rdv = rank_list([rows[t][i][1] for t in teams], False)
            for j, t in enumerate(teams):
                if t in out:
                    out[t].setdefault(wk, []).append([r2(rows[t][i][0]), ro[j], r2(rows[t][i][1]), rdv[j]])
    return {"rows": [c[0] for c in cfg], "wins": wins, "n": len(teams), "t": out}


def season_table(rows_cfg, stats, keep):
    """rows_cfg: [(label, high_good, decimals)], stats: {team: [values]}."""
    teams = list(stats)
    out = {t: [] for t in keep}
    for i, (_, hg, dec) in enumerate(rows_cfg):
        vals = [stats[t][i] for t in teams]
        rk = rank_list(vals, hg) if hg is not None else [None] * len(teams)
        for j, t in enumerate(teams):
            if t in out:
                v = vals[j]
                out[t].append([v if isinstance(v, str) or v is None else round(v, dec), rk[j]])
    return {"rows": [[l, d] for l, _, d in rows_cfg], "n": len(teams), "t": {t: v for t, v in out.items() if v}}


def lines_hist(games, keep, order="gameday"):
    """ATS / over-under history this season for the slate teams. spread_line: + = home favored."""
    out = {t: [] for t in keep}
    fin = [g for g in games if g.get("status") == "final" and num(g.get("away_score")) is not None]
    fin.sort(key=lambda g: ((int(num(g.get("week")) or 0), g.get("gameday") or "") if order == "week" else (g.get("gameday") or "", g.get("gametime") or "")))
    for g in fin:
        sl, tl = num(g.get("spread_line")), num(g.get("total_line"))
        a, h = num(g["away_score"]), num(g["home_score"])
        for t, home in ((g["away_team"], False), (g["home_team"], True)):
            if t not in out:
                continue
            pf, pa = (h, a) if home else (a, h)
            sp = None if sl is None else (-sl if home else sl)
            cov = None if sp is None else pf - pa + sp
            ou = None if tl is None else pf + pa - tl
            out[t].append([g["game_id"], g.get("week") or g.get("gameday"), g["away_team"] if home else g["home_team"], home,
                           int(pf), int(pa), sp, r2(cov), tl, r2(ou)])
    return out


def records(games):
    rec = defaultdict(lambda: [0, 0, 0])
    for g in games:
        if g.get("status") != "final":
            continue
        a, h = num(g.get("away_score")), num(g.get("home_score"))
        if a is None or h is None:
            continue
        ra, rh = rec[g["away_team"]], rec[g["home_team"]]
        if a > h:
            ra[0] += 1; rh[1] += 1
        elif h > a:
            rh[0] += 1; ra[1] += 1
        else:
            ra[2] += 1; rh[2] += 1
    return {t: f"{w}-{l}" + (f"-{d}" if d else "") for t, (w, l, d) in rec.items()}


def add_game_extras(G, games_raw, rec):
    raw = {g["game_id"]: g for g in games_raw}
    for o in G:
        g = raw.get(o["id"], {})
        o["arec"] = g.get("away_record") or rec.get(o["a"], "")
        o["hrec"] = g.get("home_record") or rec.get(o["h"], "")
        for k, c in (("aso", "away_spread_odds"), ("hso", "home_spread_odds"), ("oo", "over_odds"), ("uo", "under_odds")):
            o[k] = num(g.get(c))


def team_colors(rows, keep):
    return {r["team"]: [r.get("color") or "#3a4656", r.get("color2") or ""] for r in rows if r["team"] in keep}


def dv_table(D, rows, keep):
    out = {}
    for t in keep:
        v = {}
        for pos, _, st, _ in rows:
            x = D.get((t, pos, st))
            if x:
                v[f"{pos}|{st}"] = [r2(x[0]), x[1]]
        out[t] = v
    return {"rows": rows, "t": out}


def team_game_totals(logs, games, keys, order):
    """Sum player logs into team-game rows with the opponent's sums as defense: {team: [rows oldest first]}."""
    tot = {}
    for r in logs:
        k = (r["game_id"], r["team"])
        o = tot.get(k)
        if o is None:
            o = tot[k] = {"gid": r["game_id"], "team": r["team"], "opp": r["opp"], "ord": r[order], **{x: 0.0 for x in keys}}
        for x in keys:
            o[x] += num(r.get(x)) or 0
    fin = {g["game_id"]: g for g in games if g.get("status") == "final"}
    by = defaultdict(list)
    for (gid, t), o in tot.items():
        opp = tot.get((gid, o["opp"]))
        row = {"ord": o["ord"]}
        for x in keys:
            row["o_" + x] = o[x]
            row["d_" + x] = opp[x] if opp else None
        g = fin.get(gid)
        if g and num(g.get("home_score")) is not None:
            home = g["home_team"] == t
            row["pf"], row["pa"] = (num(g["home_score"]), num(g["away_score"])) if home else (num(g["away_score"]), num(g["home_score"]))
        else:
            row["pf"] = row["pa"] = None
        by[t].append(row)
    for v in by.values():
        v.sort(key=lambda x: (num(x["ord"]) if str(x["ord"]).isdigit() else 0, str(x["ord"])))
    return by


FB_DV = [["QB", "QBs", "passing_yards", "Pass Yds"], ["QB", "QBs", "passing_tds", "Pass TD"], ["QB", "QBs", "rushing_yards", "Rush Yds"],
         ["RB", "RBs", "rushing_yards", "Rush Yds"], ["RB", "RBs", "carries", "Carries"], ["RB", "RBs", "receiving_yards", "Rec Yds"], ["RB", "RBs", "receptions", "Receptions"],
         ["WR", "WRs", "receiving_yards", "Rec Yds"], ["WR", "WRs", "receptions", "Receptions"], ["WR", "WRs", "targets", "Targets"],
         ["TE", "TEs", "receiving_yards", "Rec Yds"], ["TE", "TEs", "receptions", "Receptions"], ["TE", "TEs", "targets", "Targets"]]
BB_DV = [[p, lab, st, unit] for p, lab in (("G", "Guards"), ("F", "Forwards"), ("C", "Centers"))
         for st, unit in (("pts", "Pts"), ("reb", "Reb"), ("ast", "Ast"), ("fg3m", "3PM"), ("pra", "PRA"))]


def usage(logs, keep):
    """NFL: each player's share of his team's targets / carries (overall and red zone) over L3 / L5 / season."""
    tg = defaultdict(lambda: defaultdict(list))  # team -> week -> rows
    for r in logs:
        if r["team"] in keep:
            tg[r["team"]][int(r["week"])].append(r)
    out = {}
    for t, weeks in tg.items():
        wl = sorted(weeks)
        out[t] = {}
        for wk, n in (("l3", 3), ("l5", 5), ("season", None)):
            use = wl if n is None else wl[-n:]
            rs = [r for w in use for r in weeks[w]]
            res = {}
            for key in ("targets", "carries", "rz_targets", "rz_carries"):
                tot = sum(num(r.get(key)) or 0 for r in rs)
                by = defaultdict(float)
                pos = {}
                for r in rs:
                    v = num(r.get(key)) or 0
                    if v:
                        by[r["player"].strip()] += v
                        pos[r["player"].strip()] = r["position"]
                lst = sorted(by.items(), key=lambda x: -x[1])
                res[key] = [[nm, pos[nm], round(100 * v / tot, 1), round(v / len(use), 1)] for nm, v in lst if tot and v / tot >= 0.03][:9]
            out[t][wk] = res
    return out


# ---------------------------------------------------------------- player profiles (loaded only when a profile opens)
PROF = {
    "nfl": {"cols": [["attempts", "Att"], ["completions", "Cmp"], ["passing_yards", "Pass Yds"], ["passing_tds", "Pass TD"], ["passing_interceptions", "INT"],
                     ["carries", "Rush Att"], ["rushing_yards", "Rush Yds"], ["ypc", "YPC"], ["rushing_tds", "Rush TD"], ["long_rush", "Long Rush"],
                     ["targets", "Tgts"], ["target_share", "Tgt %"], ["receptions", "Rec"], ["receiving_yards", "Rec Yds"], ["receiving_tds", "Rec TD"],
                     ["long_reception", "Long Rec"], ["rz_carries", "RZ Att"], ["rz_targets", "RZ Tgts"], ["rush_rec_yds", "Rush + Rec Yds"], ["pass_rush_yds", "Pass + Rush Yds"]],
            "show": {"QB": ["attempts", "completions", "passing_yards", "passing_tds", "passing_interceptions", "carries", "rushing_yards", "rushing_tds"],
                     "RB": ["carries", "rushing_yards", "ypc", "rushing_tds", "long_rush", "targets", "target_share", "receptions", "receiving_yards", "rz_carries"],
                     "WR": ["targets", "target_share", "receptions", "receiving_yards", "receiving_tds", "long_reception", "rz_targets"],
                     "TE": ["targets", "target_share", "receptions", "receiving_yards", "receiving_tds", "long_reception", "rz_targets"]},
            "pick": {"QB": ["passing_yards", "completions", "attempts", "passing_tds", "rushing_yards", "pass_rush_yds"],
                     "RB": ["rushing_yards", "carries", "receptions", "receiving_yards", "rush_rec_yds", "rushing_tds"],
                     "WR": ["receiving_yards", "receptions", "targets", "receiving_tds", "long_reception"],
                     "TE": ["receiving_yards", "receptions", "targets", "receiving_tds", "long_reception"]},
            "vol": {"QB": "attempts", "RB": "carries", "WR": "targets", "TE": "targets"}},
    "cfb": {"cols": [["attempts", "Att"], ["completions", "Cmp"], ["passing_yards", "Pass Yds"], ["passing_tds", "Pass TD"], ["passing_interceptions", "INT"],
                     ["carries", "Rush Att"], ["rushing_yards", "Rush Yds"], ["rushing_tds", "Rush TD"], ["long_rush", "Long Rush"],
                     ["receptions", "Rec"], ["receiving_yards", "Rec Yds"], ["receiving_tds", "Rec TD"], ["long_reception", "Long Rec"],
                     ["rush_rec_yds", "Rush + Rec Yds"], ["pass_rush_yds", "Pass + Rush Yds"]],
            "show": {"QB": ["attempts", "completions", "passing_yards", "passing_tds", "passing_interceptions", "carries", "rushing_yards", "rushing_tds"],
                     "RB": ["carries", "rushing_yards", "rushing_tds", "long_rush", "receptions", "receiving_yards"],
                     "WR": ["receptions", "receiving_yards", "receiving_tds", "long_reception"],
                     "TE": ["receptions", "receiving_yards", "receiving_tds", "long_reception"]},
            "pick": {"QB": ["passing_yards", "completions", "passing_tds", "rushing_yards", "pass_rush_yds"],
                     "RB": ["rushing_yards", "carries", "receiving_yards", "rush_rec_yds"],
                     "WR": ["receiving_yards", "receptions"], "TE": ["receiving_yards", "receptions"]},
            "vol": {"QB": "attempts", "RB": "carries", "WR": "receptions", "TE": "receptions"}},
}
_BB = {"cols": [["min", "Min"], ["pts", "Pts"], ["reb", "Reb"], ["ast", "Ast"], ["fg3m", "3PM"], ["stl", "Stl"], ["blk", "Blk"], ["tov", "TO"]],
       "pick": ["pts", "reb", "ast", "fg3m", "pra", "pr", "pa", "ra", "sb", "stl", "blk"], "vol": "min"}
for _sp in ("nba", "cbb"):
    PROF[_sp] = {"cols": _BB["cols"], "show": {p: [c[0] for c in _BB["cols"]] for p in ("G", "F", "C")},
                 "pick": {p: _BB["pick"] for p in ("G", "F", "C")}, "vol": {p: "min" for p in ("G", "F", "C")}}
DERIVED = {"pra": ("pts", "reb", "ast"), "pr": ("pts", "reb"), "pa": ("pts", "ast"), "ra": ("reb", "ast"), "sb": ("stl", "blk")}


def profiles(sport, logs_all, cur, P, D, order, keep, ok=lambda r: True, book=None):
    """Write {sport}_p.json: game logs (this + last season) for slate players, the opponent ranks for those
    games, and every game players at each position had against the slate defenses."""
    cfg = PROF[sport]
    keys = [c[0] for c in cfg["cols"]]
    seasons = sorted({r["season"] for r in logs_all})
    keep_s = {cur, str(int(cur) - 1)} if cur else set(seasons[-2:])
    ids = {o["id"] for o in P}
    pl, dg = defaultdict(list), defaultdict(lambda: defaultdict(list))
    grp = defaultdict(list)
    for r in logs_all:
        if r["season"] not in keep_s or not ok(r):
            continue
        row = [1 if r["season"] == cur else 0, r[order] if order != "week" else int(num(r["week"]) or 0), r["opp"],
               1 if r.get("home") in ("1", "1.0", "True", "true") else (0 if r.get("home") not in (None, "") else None)]
        vals = []
        for k in keys:
            v = num(r.get(k))
            vals.append(None if v is None else (round(v, 1) if v != int(v) else int(v)))
        if r["player_id"] in ids:
            pl[r["player_id"]].append(row + vals)
        if r["opp"] in keep and r["position"] in cfg["vol"]:
            grp[(r["season"], r.get("game_id") or f'{r["week"]}|{r["team"]}', r["team"], r["position"], r["opp"])].append((r, row, vals))
    vi = {p: keys.index(k) for p, k in cfg["vol"].items()}
    for (season, gid, team, pos, opp), rs in grp.items():
        rs.sort(key=lambda x: -(x[2][vi[pos]] or 0))
        for role, (r, row, vals) in enumerate(rs[:3], 1):
            if not (vals[vi[pos]] or 0):
                continue
            dg[opp][pos].append([row[0], row[1], team, r["player"].strip(), role] + vals)
    for v in pl.values():
        v.sort(key=lambda x: (x[0], str(x[1]).zfill(12)))
    for d in dg.values():
        for v in d.values():
            v.sort(key=lambda x: (x[0], str(x[1]).zfill(12)), reverse=True)
    # opponent rank vs position for each pickable stat (this season), for every defense
    picks = {k for v in cfg["pick"].values() for k in v}
    dr = defaultdict(dict)
    for (dfn, pos, st), (pg, rk) in D.items():
        if st in picks:
            dr[dfn][f"{pos}|{st}"] = rk
    # one small file per game so a profile only downloads its own game
    import shutil
    pdir = os.path.join(OUT, "p", sport)
    shutil.rmtree(pdir, ignore_errors=True)
    os.makedirs(pdir, exist_ok=True)
    by_g = defaultdict(list)
    for o in P:
        by_g[o["g"]].append(o)
    for gid, ps in by_g.items():
        teams = {o["tm"] for o in ps} | {o["op"] for o in ps}
        logs = {o["id"]: pl.get(o["id"], []) for o in ps}
        opps = {x[2] for v in logs.values() for x in v} | teams
        obj = {"cols": cfg["cols"], "show": cfg["show"], "pick": cfg["pick"], "derived": DERIVED, "p": logs,
               "dg": {t: dg.get(t, {}) for t in teams}, "dr": {t: dr.get(t, {}) for t in opps if t in dr},
               "allow": {t: {f"{pos}|{st}": [r2(pg), rk] for (dfn, pos, st), (pg, rk) in D.items() if dfn == t and st in picks} for t in teams}}
        with open(os.path.join(pdir, f"{gid}.json"), "w") as f:
            json.dump(obj, f, separators=(",", ":"))
    print(f"softspot {sport} profiles: {len(by_g)} game files")
    trends(sport, cfg, keys, pl, P, D, keep, book)


TR_STATS = {
    "nfl": {"QB": [("passing_yards", 10), ("completions", 5), ("attempts", 10), ("passing_tds", 0.6), ("rushing_yards", 8), ("pass_rush_yds", 20)],
            "RB": [("rushing_yards", 15), ("carries", 5), ("receptions", 1.5), ("receiving_yards", 8), ("rush_rec_yds", 20), ("anytime_td", None)],
            "WR": [("receiving_yards", 15), ("receptions", 1.5), ("targets", 2.5), ("anytime_td", None)],
            "TE": [("receiving_yards", 12), ("receptions", 1.5), ("targets", 2.5), ("anytime_td", None)]},
    "cfb": {"QB": [("passing_yards", 60), ("completions", 6), ("passing_tds", 0.6), ("rushing_yards", 10), ("pass_rush_yds", 60)],
            "RB": [("rushing_yards", 20), ("carries", 5), ("receiving_yards", 8), ("rush_rec_yds", 25), ("anytime_td", None)],
            "WR": [("receiving_yards", 15), ("receptions", 1.5), ("anytime_td", None)],
            "TE": [("receiving_yards", 10), ("receptions", 1.5), ("anytime_td", None)]},
}
_BBT = [("pts", 6), ("reb", 2.5), ("ast", 1.5), ("fg3m", 0.6), ("pra", 10), ("pr", 8), ("pa", 8), ("ra", 4)]
TR_STATS["nba"] = TR_STATS["cbb"] = {p: _BBT for p in ("G", "F", "C")}
TR_LABEL = {"anytime_td": "Anytime TD", "completions": "Completions", "attempts": "Pass Attempts", "carries": "Rush Attempts", "receptions": "Receptions",
            "targets": "Targets", "passing_tds": "Pass TDs", "pts": "Points", "reb": "Rebounds", "ast": "Assists", "fg3m": "3-Pointers", "pra": "Pts + Reb + Ast", "pr": "Pts + Reb", "pa": "Pts + Ast", "ra": "Reb + Ast"}
def book_lines(path, gids=None):
    """data/props.csv -> {(player_id, stat): [line, over_price, under_price, book]} (NFL, from The Odds API)."""
    out = {}
    for r in rd(path):
        if gids is not None and r.get("game_id") not in gids:
            continue
        ln = num(r.get("line"))
        if ln is None:
            continue
        out[(r["player_id"], r["stat"])] = [ln, num(r.get("over_price")), num(r.get("under_price")), {"draftkings": "DK", "fanduel": "FD"}.get(r.get("book") or "", (r.get("book") or "")[:2].upper())]
    return out


BOOK = {}
TR_WINS = ["l5", "l10", "cur", "prev", "h2h"]
GRADES = ["F", "D-", "D", "D+", "C-", "C", "C+", "B-", "B", "B+", "A-", "A", "A+"]


def trends(sport, cfg, keys, pl, P, D, keep, book=None):
    book = book or {}
    """Hit rates over / under one line per player per stat (the line = his L10 median, set to the next .5),
    with a matchup grade from how the opponent ranks against his position. Written to {sport}_trends.json."""
    ix = {k: i + 4 for i, k in enumerate(keys)}
    def val(r, k):
        if k == "anytime_td":
            return (r[ix["rushing_tds"]] or 0) + (r[ix["receiving_tds"]] or 0) if "receiving_tds" in ix else None
        if k in DERIVED:
            vs = [r[ix[c]] for c in DERIVED[k]]
            return None if any(v is None for v in vs) else sum(vs)
        return r[ix[k]] if k in ix else None
    n_def = len({k[0] for k in D}) or 32
    labels = dict(cfg["cols"])
    items = []
    for o in P:
        logs = pl.get(o["id"], [])
        cur = [r for r in logs if r[0] == 1]
        if len(cur) < 3:
            continue
        for k, mn in TR_STATS[sport].get(o["p"], []):
            def series(rs):
                return [v for v in (val(r, k) for r in rs) if v is not None]
            l10 = series(cur[-10:])
            if len(l10) < 3:
                continue
            bk = book.get((o["id"], k))
            if bk:
                line = bk[0]
            elif k == "anytime_td":
                if sum(1 for v in l10 if v > 0) / len(l10) < 0.2:
                    continue
                line = 0.5
            else:
                b = sorted(l10)
                m = b[len(b) // 2] if len(b) % 2 else (b[len(b) // 2 - 1] + b[len(b) // 2]) / 2
                if m < mn:
                    continue
                base = (m + sum(l10) / len(l10)) / 2  # between his median and average, like a book line
                line = int(base) + 0.5
            mstat = {"anytime_td": "rushing_tds" if o["p"] in ("RB", "QB") else "receiving_tds"}.get(k, k)
            dv = D.get((o["op"], o["p"], mstat))
            rk = dv[1] if dv else None
            sets = {"l5": series(cur[-5:]), "l10": l10, "cur": series(cur), "prev": series([r for r in logs if r[0] == 0]),
                    "h2h": series([r for r in logs if r[2] == o["op"]])}
            for side in ("over", "under"):
                if side == "under" and k == "anytime_td":
                    continue
                hit = (lambda v: v > line) if side == "over" else (lambda v: v < line)
                w = [x for wk in TR_WINS for x in (sum(1 for v in sets[wk] if hit(v)), len(sets[wk]))]
                gr = None
                if rk is not None:
                    r_ = rk if side == "over" else n_def + 1 - rk
                    gr = GRADES[round((r_ - 1) / max(1, n_def - 1) * 12)]
                it = [o["id"], k, line, side[0], w, gr, rk, r2(sum(l10) / len(l10)), "".join("1" if hit(v) else "0" for v in sets["l5"])]
                if bk:
                    price = bk[1] if side == "over" else bk[2]
                    if price is None:
                        continue
                    it += [price, bk[3]]
                items.append(it)
    lab = {k: TR_LABEL.get(k) or labels.get(k, k) for pos in TR_STATS[sport].values() for k, _ in pos}
    with open(os.path.join(OUT, f"{sport}_trends.json"), "w") as f:
        json.dump({"n": n_def, "labels": lab, "wins": TR_WINS, "items": items}, f, separators=(",", ":"))
    print(f"softspot {sport} trends: {len(items)}")


def write(sport, obj):
    os.makedirs(OUT, exist_ok=True)
    path = os.path.join(OUT, f"{sport}.json")
    try:  # nothing new since the last build: keep its time stamp, so there is nothing to commit
        old = json.load(open(path))
        if json.loads(json.dumps(dict(obj, built=old.get("built")))) == old:
            obj = dict(obj, built=old["built"])
    except (OSError, ValueError, KeyError):
        pass
    with open(path, "w") as f:
        json.dump(obj, f, separators=(",", ":"))
    print(f"softspot {sport}: {len(obj['games'])} games, {len(obj['players'])} players")


def built():
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")


def nfl():
    m = meta(os.path.join(DATA, "meta.txt"))
    season = m.get("season")
    games = rd(os.path.join(DATA, "games.csv"))
    wks, slate = nfl_slate(games)
    names = {r["team"]: r["nick"] for r in rd(os.path.join(DATA, "team_info.csv"))}
    G = [dict(game_obj(g, names), wk=int(g["week"])) for g in slate]
    D, lg = defense(rd(os.path.join(DATA, "matchups.csv")), "season")
    keys = {k for v in NFL_STATS.values() for k, _ in v}
    logs = [r for r in rd(os.path.join(DATA, "logs.csv")) if r["season"] == season]
    last_wk = max((int(r["week"]) for r in logs), default=0)
    raw = players_from_logs(logs, lambda r: int(r["week"]), lambda r: {k: num(r.get(k)) for k in keys}, lambda r: num(r.get("fp_ppr")),
                            min_games=3, recent=last_wk - 3)
    P = attach(raw, G, NFL_STATS, D, lg, 32, injuries(os.path.join(DATA, "injuries.csv")), fant="fp_ppr",
               per_team=lambda o: (o.get("fs") or 0))
    edges_for(P, NFL_STATS, 32)
    keep = {x for g in G for x in (g["a"], g["h"])}
    global BOOK
    BOOK = book_lines(os.path.join(DATA, "props.csv"), {g["id"] for g in G})
    for o in P:
        bk = {st: v for (pid, st), v in BOOK.items() if pid == o["id"]}
        if bk:
            o["bk"] = bk
    add_game_extras(G, games, records(games))
    tgs = defaultdict(list)
    for r in rd(os.path.join(DATA, "team_games.csv")):
        if r["season"] == season:
            tgs[r["team"]].append({k: (num(v) if k not in ("team", "opp", "game_id") else v) for k, v in r.items()})
    for v in tgs.values():
        v.sort(key=lambda x: x["week"])
    z = lambda x: x or 0
    cfg = [("Total Yds", lambda g: g["off_total_yds"], lambda g: g["def_total_yds"]),
           ("Offensive TDs", lambda g: z(g["off_pass_td"]) + z(g["off_rush_td"]), lambda g: z(g["def_pass_td"]) + z(g["def_rush_td"])),
           ("Pass Yds", lambda g: g["off_pass_yds"], lambda g: g["def_pass_yds"]), ("Rush Yds", lambda g: g["off_rush_yds"], lambda g: g["def_rush_yds"]),
           ("Pass TDs", lambda g: g["off_pass_td"], lambda g: g["def_pass_td"]), ("Rush TDs", lambda g: g["off_rush_td"], lambda g: g["def_rush_td"]),
           ("Points", lambda g: g["pf"], lambda g: g["pa"])]
    tc = team_compare(tgs, cfg, [["l3", "L3"], ["l5", "L5"], ["season", "Season"]], keep)
    rec = records(games)
    def sm(gs, k):
        return sum(z(g[k]) for g in gs)
    def pct(a, b):
        return 100 * a / b if b else None
    fs_cfg = [("Record", None, 0), ("Points", True, 1), ("Points Allowed", False, 1), ("Total Yds", True, 1), ("Yds Allowed", False, 1),
              ("Pass Yds", True, 1), ("Pass Yds Allowed", False, 1), ("Rush Yds", True, 1), ("Rush Yds Allowed", False, 1),
              ("Giveaways", False, 1), ("Takeaways", True, 1), ("Sacks", True, 1), ("Sacks Allowed", False, 1),
              ("3rd Down %", True, 1), ("3rd Down % Allowed", False, 1), ("Red Zone TD %", True, 1), ("Red Zone TD % Allowed", False, 1)]
    st = {}
    for t, gs in tgs.items():
        mn = lambda k: mean([g[k] for g in gs])
        st[t] = [rec.get(t, ""), mn("pf"), mn("pa"), mn("off_total_yds"), mn("def_total_yds"), mn("off_pass_yds"), mn("def_pass_yds"),
                 mn("off_rush_yds"), mn("def_rush_yds"), mn("giveaways"), mn("takeaways"), mn("sacks"), mn("sacks_taken"),
                 pct(sm(gs, "off_third_conv"), sm(gs, "off_third_conv") + sm(gs, "off_third_fail")),
                 pct(sm(gs, "def_third_conv"), sm(gs, "def_third_conv") + sm(gs, "def_third_fail")),
                 pct(sm(gs, "off_rz_tds"), sm(gs, "off_rz_drives")), pct(sm(gs, "def_rz_tds"), sm(gs, "def_rz_drives"))]
    write("nfl", {"built": built(), "label": f"Week {wks[0]}" if wks else "", "n": 32, "stats": NFL_STATS, "games": G, "players": P,
                  "fantasy": "PPR", "colors": team_colors(rd(os.path.join(DATA, "team_info.csv")), keep),
                  "tc": tc, "dv": dv_table(D, FB_DV, keep), "fs": season_table(fs_cfg, st, keep),
                  "lines": lines_hist(games, keep, "week"), "us": usage(logs, keep)})
    profiles("nfl", rd(os.path.join(DATA, "logs.csv")), season, P, D, "week", keep, book=BOOK)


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
    G = [game_obj(g, names) for g in slate_days(rd(os.path.join(base, "games.csv")), 2)]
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
    keep = {x for g in G for x in (g["a"], g["h"])}
    games_raw = rd(os.path.join(base, "games.csv"))
    add_game_extras(G, games_raw, records(games_raw))
    rec = records(games_raw)
    extra = {}
    if sport == "nba":
        keys = ["pts", "reb", "ast", "fg3m", "stl", "blk", "tov"]
        by = team_game_totals(logs, games_raw, keys, "date")
        g_ = lambda k: (lambda r: r["o_" + k]), (lambda r: r["d_" + k])
        cfg = [("Points", lambda r: r["pf"] if r["pf"] is not None else r["o_pts"], lambda r: r["pa"] if r["pa"] is not None else r["d_pts"])]
        for lab, k in (("Rebounds", "reb"), ("Assists", "ast"), ("3PM", "fg3m"), ("Steals", "stl"), ("Blocks", "blk")):
            cfg.append((lab, (lambda k: lambda r: r["o_" + k])(k), (lambda k: lambda r: r["d_" + k])(k)))
        tc = team_compare(by, cfg, [["l5", "L5"], ["l10", "L10"], ["season", "Season"]], keep)
        eff = {r["team"]: r for r in rd(os.path.join(base, "team_eff.csv"))}
        fs_cfg = [("Record", None, 0), ("Points", True, 1), ("Points Allowed", False, 1), ("Off Rating", True, 1), ("Def Rating", False, 1),
                  ("Pace", True, 1), ("Rebounds", True, 1), ("Rebounds Allowed", False, 1), ("Assists", True, 1), ("3PM", True, 1),
                  ("3PM Allowed", False, 1), ("Steals", True, 1), ("Blocks", True, 1), ("Turnovers", False, 1)]
        st = {}
        for t, gs in by.items():
            mn = lambda f: mean([f(r) for r in gs])
            e = eff.get(t, {})
            st[t] = [rec.get(t, ""), mn(cfg[0][1]), mn(cfg[0][2]), num(e.get("off_eff")), num(e.get("def_eff")), num(e.get("pace")),
                     mn(lambda r: r["o_reb"]), mn(lambda r: r["d_reb"]), mn(lambda r: r["o_ast"]), mn(lambda r: r["o_fg3m"]),
                     mn(lambda r: r["d_fg3m"]), mn(lambda r: r["o_stl"]), mn(lambda r: r["o_blk"]), mn(lambda r: r["o_tov"])]
    else:
        tot = [r for r in rd(os.path.join(base, "totals.csv")) if r["season"] == season]
        d1 = {r["team"] for r in teams if r.get("d1") == "1"}
        rows = {}
        for r in tot:
            rows[(r["game_id"], r["team"])] = {k: (num(v) if k not in ("team", "opp", "game_id", "date", "site", "ou") else v) for k, v in r.items()}
        by = defaultdict(list)
        efg = lambda r: ((r["fgm"] or 0) + 0.5 * (r["fg3m"] or 0)) / r["fga"] * 100 if r and r.get("fga") else None
        for (gid, t), r in rows.items():
            r["o"] = rows.get((gid, r["opp"]))
            if t in d1:
                by[t].append(r)
        for v in by.values():
            v.sort(key=lambda x: x["date"])
        o_ = lambda r, k: r["o"][k] if r.get("o") else None
        cfg = [("Points", lambda r: r["pf"], lambda r: r["pa"]), ("Pts per 100 Poss", lambda r: r["off_eff"], lambda r: r["def_eff"]),
               ("Effective FG%", efg, lambda r: efg(r.get("o"))), ("3PM", lambda r: r["fg3m"], lambda r: o_(r, "fg3m")),
               ("FT Attempts", lambda r: r["fta"], lambda r: o_(r, "fta")), ("Off Rebounds", lambda r: r["orb"], lambda r: o_(r, "orb"))]
        tc = team_compare(by, cfg, [["l5", "L5"], ["l10", "L10"], ["season", "Season"]], keep)
        rt = {r["team"]: r for r in rd(os.path.join(base, "ratings.csv"))}
        fs_cfg = [("Record", None, 0), ("Points", True, 1), ("Points Allowed", False, 1), ("Adj Offense", True, 1), ("Adj Defense", False, 1),
                  ("Adj Tempo", True, 1), ("Effective FG%", True, 1), ("Opp Effective FG%", False, 1), ("3PM", True, 1), ("3PM Allowed", False, 1),
                  ("FT Attempts", True, 1), ("Off Rebounds", True, 1), ("Turnovers", False, 1)]
        st = {}
        for t, gs in by.items():
            mn = lambda f: mean([f(r) for r in gs])
            e = rt.get(t, {})
            st[t] = [rec.get(t, ""), mn(cfg[0][1]), mn(cfg[0][2]), num(e.get("adj_o")), num(e.get("adj_d")), num(e.get("adj_t")),
                     mn(efg), mn(lambda r: efg(r.get("o"))), mn(lambda r: r["fg3m"]), mn(lambda r: o_(r, "fg3m")),
                     mn(lambda r: r["fta"]), mn(lambda r: r["orb"]), mn(lambda r: r["tov"])]
    write(sport, {"built": built(), "label": "Today", "n": n, "stats": BB_STATS, "games": G, "players": P,
                  "fantasy": "ESPN points" if fantasy else None, "colors": team_colors(teams, keep),
                  "tc": tc, "dv": dv_table(D, BB_DV, keep), "fs": season_table(fs_cfg, st, keep), "lines": lines_hist(games_raw, keep)})
    profiles(sport, rd(os.path.join(base, "logs.csv")), season, P, D, "date", keep, ok=lambda r: (num(r.get("min")) or 0) > 0)


def cfb():
    base = os.path.join(DATA, "cfb")
    today = dt.datetime.now(ET).date().isoformat()
    names = {r["team"]: r.get("nick") or r["team"] for r in rd(os.path.join(base, "teams.csv"))}
    games = rd(os.path.join(base, "games.csv"))
    G = [game_obj(g, names) for g in slate_days(games, 7)]  # bowl season: the next week of games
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
    keep = {x for g in G for x in (g["a"], g["h"])}
    rec = records(games)
    add_game_extras(G, games, rec)
    tinfo = rd(os.path.join(base, "teams.csv"))
    fbs = {r["team"] for r in tinfo if r.get("fbs") == "1"}
    keys = ["passing_yards", "rushing_yards", "passing_tds", "rushing_tds"]
    by = {t: v for t, v in team_game_totals(logs, games, keys, "week").items() if t in fbs or t in keep}
    z = lambda x: x or 0
    cfg = [("Total Yds", lambda r: r["o_passing_yards"] + r["o_rushing_yards"], lambda r: None if r["d_passing_yards"] is None else r["d_passing_yards"] + r["d_rushing_yards"]),
           ("Pass Yds", lambda r: r["o_passing_yards"], lambda r: r["d_passing_yards"]), ("Rush Yds", lambda r: r["o_rushing_yards"], lambda r: r["d_rushing_yards"]),
           ("Pass TDs", lambda r: r["o_passing_tds"], lambda r: r["d_passing_tds"]), ("Rush TDs", lambda r: r["o_rushing_tds"], lambda r: r["d_rushing_tds"]),
           ("Points", lambda r: r["pf"], lambda r: r["pa"])]
    tc = team_compare(by, cfg, [["l3", "L3"], ["l5", "L5"], ["season", "Season"]], keep)
    fs_cfg = [("Record", None, 0), ("Points", True, 1), ("Points Allowed", False, 1), ("Total Yds", True, 1), ("Yds Allowed", False, 1),
              ("Pass Yds", True, 1), ("Pass Yds Allowed", False, 1), ("Rush Yds", True, 1), ("Rush Yds Allowed", False, 1),
              ("Pass TDs", True, 1), ("Rush TDs", True, 1), ("TDs Allowed", False, 1)]
    st = {}
    for t, gs in by.items():
        mn = lambda f: mean([f(r) for r in gs])
        st[t] = [rec.get(t, ""), mn(cfg[5][1]), mn(cfg[5][2]), mn(cfg[0][1]), mn(cfg[0][2]), mn(cfg[1][1]), mn(cfg[1][2]),
                 mn(cfg[2][1]), mn(cfg[2][2]), mn(cfg[3][1]), mn(cfg[4][1]),
                 mn(lambda r: None if r["d_passing_tds"] is None else r["d_passing_tds"] + r["d_rushing_tds"])]
    write("cfb", {"built": built(), "label": "Bowls" if G else "", "n": n, "stats": CFB_STATS, "games": G, "players": P, "fantasy": None,
                  "colors": team_colors(tinfo, keep), "tc": tc, "dv": dv_table(D, FB_DV, keep), "fs": season_table(fs_cfg, st, keep),
                  "lines": lines_hist(games, keep, "week")})
    profiles("cfb", rd(os.path.join(base, "logs.csv")), season, P, D, "week", keep, ok=lambda r: not r["player"].strip().endswith("Team"))


def file_list():
    """softspot/data/files.txt: every file the public site needs, for the public repo's deploy to copy."""
    site = os.path.dirname(OUT)
    keep = []
    for root, _, files in os.walk(site):
        for f in files:
            rel = os.path.relpath(os.path.join(root, f), site)
            if rel.endswith((".py", ".pyc", ".txt")) or rel.startswith(".") or "__pycache__" in rel:
                continue
            keep.append(rel.replace(os.sep, "/"))
    with open(os.path.join(OUT, "files.txt"), "w") as f:
        f.write("\n".join(sorted(keep)) + "\n")


if __name__ == "__main__":
    if os.environ.get("PYTHONHASHSEED") != "0":  # fixed set order: same data in, same files out (no empty commits)
        os.execve(sys.executable, [sys.executable] + sys.argv, dict(os.environ, PYTHONHASHSEED="0"))
    for fn in (nfl, lambda: basketball("nba", True), lambda: basketball("cbb", False), cfb):
        try:
            fn()
        except Exception as e:  # one sport failing never breaks the others or the daily update
            print("softspot build error:", repr(e))
    file_list()
