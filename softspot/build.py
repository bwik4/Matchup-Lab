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
                 r: {stat: opp rank}, e: [edge stats, best first], es: score of the best one, f: fantasy proj, fs: fantasy season avg, inj}]

Edges: see edges_for.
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

# College has no injury feed, so players done for the year are listed by hand: (sport, season, player id).
# They come off the slate, edges, trends, team page and search. An entry only counts for its own season.
SEASON_OUT = {
    ("cfb", "2026", "4870921"),  # Dante Moore, ORE QB (concussion)
    ("cfb", "2026", "4685574"),  # Conner Weigman, HOU QB (shoulder)
    ("cfb", "2026", "5219834"),  # Drew Mestemaker, OKST QB (opted out, draft)
    ("cfb", "2026", "5224505"),  # Tre Page III, OKST RB (transfer portal)
    ("cfb", "2026", "5093141"),  # Jarvis Green, CLEM RB (shoulder)
    ("cfb", "2026", "5225740"),  # Tristan Smith, CLEM WR (neck)
    ("cfb", "2026", "5159078"),  # Tait Reynolds, CLEM QB (knee)
    ("cfb", "2026", "5079438"),  # David Eziomume, CLEM RB (leg)
}
# Hand-entered college tags: team, player, position, status, detail, last day it shows (ET).
CFB_TAGS = [
    ("ORE", "Dierre Hill Jr.", "RB", "questionable", "Foot", "2026-12-30"),
    ("CLEM", "Juju Preston", "WR", "questionable", "Groin", "2026-12-30"),
    ("CLEM", "T.J. Moore", "WR", "questionable", "Concussion", "2026-12-30"),
    ("CLEM", "Tyler Brown", "WR", "questionable", "Ankle", "2026-12-30"),
    ("OKST", "Carson Kolb", "TE", "questionable", "Ankle", "2026-12-30"),
]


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


def cfb_inj_rows(path):
    """The college injury file plus the hand-entered tags that haven't expired."""
    today = dt.datetime.now(ET).date().isoformat()
    return rd(path) + [{"team": t, "player": n, "position": p, "status": s, "label": s.title(), "detail": d}
                       for t, n, p, s, d, until in CFB_TAGS if until >= today]


def injuries(path, rows=None):
    out = {}
    for r in rd(path) if rows is None else rows:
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


# How much each stat says about a player's job. Main stats lead; side stats (a QB's rushing) need a clearer role.
EDGE_W = {"QB|passing_yards": 1, "QB|completions": 0.85, "QB|passing_tds": 0.8, "QB|rushing_yards": 0.55,
          "RB|rushing_yards": 1, "RB|carries": 0.85, "RB|receiving_yards": 0.6, "RB|receptions": 0.6,
          "WR|receiving_yards": 1, "WR|receptions": 0.9, "WR|targets": 0.8, "TE|receiving_yards": 1, "TE|receptions": 0.9, "TE|targets": 0.8,
          **{f"{p}|{k}": w for p in ("G", "F", "C") for k, w in (("pts", 1), ("reb", 0.9), ("ast", 0.9), ("pra", 0.9), ("fg3m", 0.75))}}


def edge_cuts(raw, stats_by_pos):
    """{"POS|stat": average that puts him in the top 40% of his position}, among every team's 12 busiest players."""
    teams, pool = defaultdict(list), defaultdict(list)
    for pl in raw:
        if pl["p"] in stats_by_pos:
            av = {k: mean([x[2].get(k) for x in pl["games"]]) for k, _ in stats_by_pos[pl["p"]]}
            size = sum(v or 0 for v in av.values()) * (0.4 if pl["p"] == "QB" else 1)
            teams[pl["tm"]].append((size, pl["p"], av))
    for v in teams.values():
        for _, pos, av in sorted(v, key=lambda x: -x[0])[:12]:
            for k, x in av.items():
                if x is not None:
                    pool[f"{pos}|{k}"].append(x)
    return {k: round(sorted(v)[int(len(v) * 0.6)], 2) for k, v in sorted(pool.items())}


def edges_for(players, n, D, lg, cut):
    """Each player's edges, best first (mkP in index.html uses the same rules for games off the slate):
      - the defense is in the easiest 28% against his position in the stat
      - he produces enough in it: his season average, or season and L5 together, reaches the position cutoff.
        The softer the defense the lower that bar goes (down to 75%); side stats need 120% of it
      - he isn't trending down (L5 at least 90% of his season)
    Score = stat weight x (rank softness and how far above average the defense allows). Top three are kept."""
    soft, tough = n - round(n * 0.28), round(n * 0.28)
    for p in players:
        e, t = [], []
        for key, v in p["s"].items():
            r, pk = p["r"].get(key), f'{p["p"]}|{key}'
            w, c = EDGE_W.get(pk), cut.get(pk)
            if r is None or not v[0] or not w or c is None:
                continue
            level = max(v[0], (v[0] + v[1]) / 2)
            if r > soft:
                s_ = (r - soft) / (n - soft)
                need = c * (1 - 0.25 * s_) * (1.2 if w < 0.7 else 1)
                if level >= need and v[1] >= 0.9 * v[0]:
                    a = lg.get((p["p"], key)) or 0
                    over = min(1, max(0, (D[(p["op"], p["p"], key)][0] / a - 1) / 0.3)) if a else 0
                    e.append((round(w * (0.4 + 0.35 * s_ + 0.25 * over), 3), key))
            elif r <= tough and v[0] >= c:
                t.append((round(w * (1 + (tough - r) / tough), 3), key))
        e.sort(key=lambda x: (-x[0], x[1]))
        t.sort(key=lambda x: (-x[0], x[1]))
        p["e"], p["t"] = [k for _, k in e[:3]], [k for _, k in t[:3]]
        p["es"] = e[0][0] if e else 0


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
                     ["long_reception", "Long Rec"], ["rz_carries", "RZ Att"], ["rz_targets", "RZ Tgts"], ["rush_rec_yds", "Rush + Rec Yds"], ["pass_rush_yds", "Pass + Rush Yds"],
                     ["k_pts", "Kicking Pts"], ["fg_made", "FG Made"], ["fg_att", "FG Att"], ["fg_long", "Long FG"], ["pat_made", "XP Made"]],
            "show": {"K": ["k_pts", "fg_made", "fg_att", "fg_long", "pat_made"],
                     "QB": ["attempts", "completions", "passing_yards", "passing_tds", "passing_interceptions", "carries", "rushing_yards", "rushing_tds"],
                     "RB": ["carries", "rushing_yards", "ypc", "rushing_tds", "long_rush", "targets", "target_share", "receptions", "receiving_yards", "rz_carries"],
                     "WR": ["targets", "target_share", "receptions", "receiving_yards", "receiving_tds", "long_reception", "rz_targets"],
                     "TE": ["targets", "target_share", "receptions", "receiving_yards", "receiving_tds", "long_reception", "rz_targets"]},
            "pick": {"K": ["k_pts", "fg_made", "pat_made"],
                     "QB": ["passing_yards", "completions", "attempts", "passing_tds", "rushing_yards", "pass_rush_yds"],
                     "RB": ["rushing_yards", "carries", "receptions", "receiving_yards", "rush_rec_yds", "rushing_tds"],
                     "WR": ["receiving_yards", "receptions", "targets", "receiving_tds", "long_reception"],
                     "TE": ["receiving_yards", "receptions", "targets", "receiving_tds", "long_reception"]},
            "vol": {"QB": "attempts", "RB": "carries", "WR": "targets", "TE": "targets", "K": "k_pts"}},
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


def log_vals(r, keys):
    vals = []
    for k in keys:
        v = num(r.get(k))
        vals.append(None if v is None else (round(v, 1) if v != int(v) else int(v)))
    return vals


def log_row(r, cur, order):
    """[1 = this season, week or date, opponent, 1 home / 0 away / None]"""
    return [1 if r["season"] == cur else 0, r[order] if order != "week" else int(num(r["week"]) or 0), r["opp"],
            1 if r.get("home") in ("1", "1.0", "True", "true") else (0 if r.get("home") not in (None, "") else None)]


def by_time(x):
    return (x[0], str(x[1]).zfill(12))


def trim(v):
    """Drop empty columns off the end of a log row (the page reads a missing column as no value)."""
    while v and v[-1] is None:
        v.pop()
    return v


def slate_trends(sport, logs_all, cur, P, D, order, keep, ok=lambda r: True, book=None):
    """Game logs (this + last season) for the slate players -> {sport}_trends.json."""
    cfg = PROF[sport]
    keys = [c[0] for c in cfg["cols"]]
    keep_s, ids = {cur, str(int(cur) - 1)}, {o["id"] for o in P}
    pl = defaultdict(list)
    for r in logs_all:
        if r["season"] in keep_s and r["player_id"] in ids and ok(r):
            pl[r["player_id"]].append(log_row(r, cur, order) + log_vals(r, keys))
    for v in pl.values():
        v.sort(key=by_time)
    trends(sport, cfg, keys, pl, P, D, keep, book)


# ---------------------------------------------------------------- every team and every player (search, team pages, profiles, any matchup)
K_STATS = [["k_pts", "Kicking Pts"], ["fg_made", "FG Made"], ["pat_made", "XP Made"]]


def nkey(name):
    """'Tre' Harris', 'Joshua Palmer Jr.' -> letters only, no suffix, so names from different sources match."""
    w = "".join(c for c in name.lower().replace("-", " ") if c.isalnum() or c == " ").split()
    while len(w) > 2 and w[-1] in ("jr", "sr", "ii", "iii", "iv", "v"):
        w.pop()
    return "".join(w)


def save(path, obj):
    """Write only when something changed, so an update with nothing new has nothing to commit."""
    txt = json.dumps(obj, separators=(",", ":"))
    if os.path.exists(path) and open(path).read() == txt:
        return
    with open(path, "w") as f:
        f.write(txt)


def fantasy_ranks(by, cur, fant, weekly):
    """({id(log row): finish at his position that week}, {player_id: rank at his position by season average})"""
    wk, av, most = defaultdict(list), defaultdict(list), 0
    for pid, rs in by.items():
        now = [fant(r) for r in rs if r["season"] == cur and fant(r) is not None]
        most = max(most, len(now))
        for r in rs:
            if weekly and fant(r) is not None:
                wk[(r["season"], r["week"], r["position"])].append((fant(r), id(r)))
    for pid, rs in by.items():
        now = [fant(r) for r in rs if r["season"] == cur and fant(r) is not None]
        if now and len(now) >= most / 2:
            av[rs[-1]["position"]].append((sum(now) / len(now), pid))
    place = lambda groups: {k: 1 + sum(1 for x, _ in v if x > p) for v in groups.values() for p, k in v}
    return place(wk), place(av)


def team_files(sport, logs_all, cur, D, lg, n, stats, order, tc, dv_rows, fs, us, games, tinfo, inj_rows, weight,
               cut, ok=lambda r: True, roster=None, min_avg=None, fant=None):
    """Everything about every team, whether or not it plays this week and whether or not a player is hurt:
      data/t/{sport}/{TEAM}.json   record, ranks, past games, schedule, what its defense allows, and all its players' game logs
      data/{sport}_m.json          shared settings: teams, stat columns, league averages, edge cutoffs
      data/{sport}_x.json          the search list: [id, name, position, team, injury, prominence 0-99]
    roster: {player_id: (name, position, team, on the roster now)} when there is a real roster list (NFL).
    fant: fantasy points for a game, for the Fantasy side of player profiles. Players get fl = [points, finish at his position that week]
      for every game in log (dgf holds the same for the rows in dg; finish is NFL only) and fk = rank at his position by average, among players with at least half a season."""
    cfg = PROF[sport]
    keys = [c[0] for c in cfg["cols"]]
    prev = str(int(cur) - 1)
    stats = dict(stats, K=K_STATS) if sport == "nfl" else stats
    roster = roster or {}
    picks = {k for v in cfg["pick"].values() for k in v} | {r[2] for r in dv_rows} | {k for v in stats.values() for k, _ in v}
    if fant and sport == "nfl":
        picks.add("fp_ppr")
    dk = sorted(f"{p}|{st}" for p, st in {(k[1], k[2]) for k in D if k[2] in picks})
    allow = defaultdict(dict)
    for (dfn, pos, st), (pg, rk) in D.items():
        if st in picks:
            allow[dfn][f"{pos}|{st}"] = [r2(pg), rk]
    # players
    by, grp = defaultdict(list), defaultdict(list)
    for r in logs_all:
        if r["season"] not in (cur, prev) or not ok(r):
            continue
        by[r["player_id"]].append(r)
        if r["position"] in cfg["vol"]:
            grp[(r["season"], r.get("game_id") or f'{r["week"]}|{r["team"]}', r["team"], r["position"], r["opp"])].append(r)
    finish, frank = fantasy_ranks(by, cur, fant, order == "week") if fant else ({}, {})
    inj = {}
    for r in inj_rows:
        if (r.get("status") or "") and (r.get("position") or "") not in ("DB", "LB", "DL", "OL", "CB", "S", "DE", "DT"):
            inj.setdefault(nkey(r["player"]), []).append(r)
    pls, gone = defaultdict(list), defaultdict(list)
    when = lambda r: (r["season"], str(r[order]).zfill(12))
    for pid in list(by) + [p for p in roster if p not in by]:
        if (sport, cur, pid) in SEASON_OUT:
            continue
        rs = sorted(by.get(pid, []), key=when)
        now = [r for r in rs if r["season"] == cur]
        if not now and sport in ("cbb", "cfb"):
            continue  # last year's college players: graduated or transferred, no way to tell where they are
        last = rs[-1] if rs else None
        name, pos = (last["player"].strip(), last["position"]) if last else roster[pid][:2]
        if pos not in cfg["show"]:
            continue
        team, on = (last["team"], bool(now)) if last else (None, False)
        if pid in roster:
            team, on = roster[pid][2], roster[pid][3]
        hurt = [i for i in inj.get(nkey(name), []) if i["team"] == team] or ([i for i in inj.get(nkey(name), [])] if not now and len(inj.get(nkey(name), [])) == 1 else [])
        if hurt:
            team, on = hurt[0]["team"], True
        sm, l5 = {}, now[-5:]
        for k, _ in stats.get(pos, []):
            f = (lambda r: sum(num(r.get(c)) or 0 for c in DERIVED[k])) if k in DERIVED else (lambda r: num(r.get(k)))
            v = [x for x in map(f, now) if x is not None]
            v5 = [x for x in map(f, l5) if x is not None]
            if v:
                sm[k] = [r1(sum(v) / len(v)), r1(sum(v5) / len(v5) if v5 else sum(v) / len(v))]
        o = {"id": pid, "n": name, "p": pos, "gp": len(now), "s": sm, "log": [log_row(r, cur, order) + trim(log_vals(r, keys)) for r in rs]}
        if fant and any(fant(r) is not None for r in now):
            o["fl"] = [[r2(fant(r)) if fant(r) is not None else None] + ([finish[id(r)]] if id(r) in finish else []) for r in rs]
            if pid in frank:
                o["fk"] = frank[pid]
        if hurt:
            o["inj"] = [hurt[0]["status"].lower(), hurt[0].get("label") or "", (hurt[0].get("detail") or "")[:40]]
        if not on:
            o["off"] = 1
        if len(now) >= 3 and (not min_avg or mean([num(r.get(min_avg[0])) or 0 for r in l5]) >= min_avg[1]):
            o["q"] = 1  # enough of a role to project and to call an edge
        els = defaultdict(list)
        for r in now:
            if r["team"] != team:
                els[r["team"]].append(r)
        if els:
            o["ot"] = {str(log_row(r, cur, order)[1]): t for t, v in els.items() for r in v}
            for t, v in els.items():
                gone[t].append([pid, name, pos, [log_row(r, cur, order) + trim(log_vals(r, keys)) for r in v]])
        o["_w"] = sum(weight(r) or 0 for r in now) or 0.3 * sum(weight(r) or 0 for r in rs)
        pls[team].append(o)
    order_w = sorted((o["_w"] for v in pls.values() for o in v))
    import bisect
    # the top three at each position in every game against each defense
    dg = defaultdict(lambda: defaultdict(list))
    for (season, gid, team, pos, opp), rs in grp.items():
        vk = cfg["vol"][pos]
        rs.sort(key=lambda r: -(num(r.get(vk)) or 0))
        for role, r in enumerate(rs[:3], 1):
            if num(r.get(vk)):
                x = log_row(r, cur, order)
                fp = fant(r) if fant else None
                dg[opp][pos].append(([x[0], x[1], team, r["player"].strip(), role] + trim(log_vals(r, keys)),
                                     None if fp is None else [r2(fp)] + ([finish[id(r)]] if id(r) in finish else [])))
    # past games and schedule
    teams = sorted({r["team"] for r in logs_all if r["season"] == cur} | {t for t in pls if t})
    lines = lines_hist(games, teams, order)
    up = defaultdict(list)
    for g in sorted((g for g in games if g.get("status") != "final"), key=lambda g: iso(g["gameday"], g.get("gametime")) or ""):
        for t, opp, home in ((g["away_team"], g["home_team"], 0), (g["home_team"], g["away_team"], 1)):
            x = [g["game_id"], g.get("week") or g["gameday"], iso(g["gameday"], g.get("gametime")), opp, None if g.get("neutral") in ("1", "1.0", "True") else home, home]
            if num(g.get("spread_line")) is not None or num(g.get("total_line")) is not None:
                x += [num(g.get("spread_line")), num(g.get("total_line")), num(g.get("away_moneyline")), num(g.get("home_moneyline"))]
            up[t].append(x)
    rec, info = records(games), {r["team"]: r for r in tinfo}
    tdir = os.path.join(OUT, "t", sport)
    os.makedirs(tdir, exist_ok=True)
    search = []
    for t in teams:
        ps = sorted(pls.get(t, []), key=lambda o: (-o["_w"], o["n"]))
        for o in ps:
            w = int(99 * bisect.bisect_left(order_w, o.pop("_w")) / max(1, len(order_w) - 1))
            search.append([o["id"], o["n"], o["p"], t, o["inj"][0] if o.get("inj") else "", w])
        opps = {r[2] for o in ps for r in o["log"]}
        faced = {p: sorted(sorted(v, key=lambda x: (x[0][2], x[0][4])), key=lambda x: by_time(x[0]), reverse=True) for p, v in sorted(dg.get(t, {}).items())}
        save(os.path.join(tdir, f"{t}.json"), {
            "tc": tc["t"].get(t), "fs": fs["t"].get(t), "us": (us or {}).get(t), "lines": lines.get(t, []), "up": up.get(t, []), "allow": allow.get(t, {}),
            "dr": {x: [(allow[x].get(k) or [0, None])[1] for k in dk] for x in sorted(opps) if x in allow},
            "dg": {p: [x[0] for x in v] for p, v in faced.items()},
            **({"dgf": {p: [x[1] for x in v] for p, v in faced.items() if any(x[1] for x in v)}} if fant else {}),
            "pl": ps, "gone": gone.get(t, [])})
    for f in os.listdir(tdir):
        if f[:-5] not in teams:
            os.remove(os.path.join(tdir, f))
    save(os.path.join(OUT, f"{sport}_m.json"), {
        "season": int(cur), "teams": {t: [info.get(t, {}).get("name") or t, info.get(t, {}).get("nick") or t, info.get(t, {}).get("color") or "#3a4656", rec.get(t, "")] for t in teams},
        "cols": cfg["cols"], "show": cfg["show"], "pick": cfg["pick"], "derived": DERIVED, "stats": stats, "dk": dk,
        "lg": {f"{p}|{k}": round(v, 3) for (p, k), v in sorted(lg.items()) if f"{p}|{k}" in dk}, "cut": cut, "w": {k: w for k, w in EDGE_W.items() if k in cut}})
    save(os.path.join(OUT, f"{sport}_x.json"), search)
    print(f"softspot {sport} teams: {len(teams)}, players: {len(search)}")


def subset(x, keep):
    return dict(x, t={t: v for t, v in x["t"].items() if t in keep})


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


# ---------------------------------------------------------------- Matchup Read (NFL edges)
# stat: (what he does to earn it, lowest average that counts as a real role)
READ_STATS = {"QB": {"passing_yards": ("attempts", 140)}, "RB": {"rushing_yards": ("carries", 25), "receiving_yards": ("targets", 12)},
              "WR": {"receiving_yards": ("targets", 25), "receptions": ("targets", 2.2)}, "TE": {"receiving_yards": ("targets", 25), "receptions": ("targets", 2.2)}}


def nfl_reads(logs, games, D, lg, team_now):
    """{player_id: {tm, op, h, g, r: [[stat, verdict, score, checks, avg, L5, L3 role, season role, allowed, rank, fit, projection, small role]]}}
    for every player with 4+ games and a game coming up. Five checks, each +1, 0 or -1, all counted the same:
      production  L5 vs his season average (10% either way)
      role        L3 targets, carries or attempts vs his season (10% up, 13% down)
      matchup     defense vs his position in the stat (24th or softer, 9th or tougher)
      fit         the defense's average rank in the spots he's targeted or the gaps he runs (19+ soft, 14 or less tough), from advanced.py
      projection  recent-weighted role x his yards per chance x a fifth of the matchup, vs his average (5% either way)
    4-5 = strong, 2-3 = edge, -1 to 1 = mixed, -2 or lower = tough. Tested on Weeks 6-17 of 2025 and 2026: strong beat a player's own median
    61% and 54% of the time, edge 55% and 47%, tough 40% and 42%, everyone 47% and 45%."""
    nxt = {}
    for g in upcoming(games):
        for t, o, h in ((g["away_team"], g["home_team"], 0), (g["home_team"], g["away_team"], 1)):
            nxt.setdefault(t, (o, h, g["game_id"]))
    spots, defs = {}, {}
    for t in nxt:
        try:
            with open(os.path.join(OUT, "a", "nfl", f"{t}.json")) as f:
                a = json.load(f)
        except (OSError, ValueError):
            continue
        defs[t] = a["d"]
        spots.update(a["p"])
    by = defaultdict(list)
    for r in logs:
        if r["position"] in READ_STATS:
            by[r["player_id"]].append(r)
    out = {}
    for pid, rs in by.items():
        rs.sort(key=lambda r: int(r["week"]))
        pos, tm = rs[-1]["position"], team_now.get(pid) or rs[-1]["team"]
        if len(rs) < 4 or tm not in nxt:
            continue
        opp, home, gid = nxt[tm]
        sp, dd, reads = spots.get(pid, {}), defs.get(opp, {}), []
        for st, (vol, floor) in READ_STATS[pos].items():
            x, v = [num(r.get(st)) or 0 for r in rs], [num(r.get(vol)) or 0 for r in rs]
            dv, avg = D.get((opp, pos, st)), lg.get((pos, st))
            m, va = sum(x) / len(x), sum(v) / len(v)
            if m <= 0 or va <= 0 or not dv or not avg:
                continue
            l5, v3 = sum(x[-5:]) / len(x[-5:]), sum(v[-3:]) / len(v[-3:])
            w = [0.5 ** ((len(v) - 1 - i) / 5) for i in range(len(v))]
            pj = sum(a * b for a, b in zip(v, w)) / sum(w) * sum(x) / sum(v) * (dv[0] / avg) ** 0.2
            if st == "rushing_yards":
                n, rk = [c[1] for c in sp.get("g", [])], dd.get("g", [])
            else:
                n, rk = sp.get("rm") or [c[1] for c in sp.get("m", [])], dd.get("m", [])
            fit = sum(a * (b[1] or 16) for a, b in zip(n, rk)) / sum(n) if sum(n) and len(n) == len(rk) else None
            mark = lambda val, hi, lo: 0 if val is None else 1 if val >= hi else -1 if val <= lo else 0
            c = [mark(l5 / m, 1.1, 0.9), mark(v3 / va, 1.1, 0.87), mark(dv[1], 24, 9), mark(fit, 19, 14), mark(pj / m, 1.05, 0.95)]
            sc = sum(c)
            reads.append([st, "strong" if sc >= 4 else "edge" if sc >= 2 else "tough" if sc <= -2 else "mixed", sc, c, r1(m), r1(l5), r1(v3), r1(va),
                          r1(dv[0]), dv[1], None if fit is None else round(fit), r1(pj), 1 if m < floor else 0])
        if reads:
            out[pid] = {"tm": tm, "op": opp, "h": home, "g": gid, "r": reads}
    return out


NBA_READ = {"pts": 8, "reb": 3.5, "ast": 2.5, "fg3m": 1.2, "pra": 14}  # stat: season average below this = small role


def nba_reads(base, logs, games, D, lg, today):
    """The NBA version of nfl_reads, same row layout. For players with 10+ games who average 15+ minutes lately and have a game coming up:
      production  L5 vs his season average (12% either way)
      role        L5 minutes vs his season (7% either way)
      matchup     defense vs his position in the stat (23rd or softer, 8th or tougher)
      fit         points and 3PM: the defense's average rank in the zones he shoots from (18+ soft, 13 or less tough);
                  rebounds, assists and PRA: the opponent's pace rank (8th or faster helps, 23rd or slower hurts)
      projection  recent-weighted minutes x his rate per minute x a fifth of the matchup, vs his average (4% either way)
    Tested on 2025-26 and 2026-27 through Dec 30: strong beat a player's own median 63% and 61% of the time, edge 56% and 55%,
    mixed 48% and 49%, tough 40% and 43%, everyone 49% and 50%."""
    nxt = {}
    for g in upcoming(games):
        for t, o, h in ((g["away_team"], g["home_team"], 0), (g["home_team"], g["away_team"], 1)):
            nxt.setdefault(t, (o, h, g["game_id"]))
    zone, mix = {}, defaultdict(dict)
    for r in rd(os.path.join(base, "shot_team.csv")):
        if r["side"] == "def" and r["position"] == "ALL":
            zone[(r["team"], r["zone"])] = num(r["rank_fgm"])
    for r in rd(os.path.join(base, "shot_player.csv")):
        mix[r["player_id"]][r["zone"]] = num(r["fga"]) or 0
    pace = {r["team"]: num(r["pace_rk"]) for r in rd(os.path.join(base, "team_eff.csv"))}
    by, old = defaultdict(list), (dt.date.fromisoformat(today) - dt.timedelta(days=14)).isoformat()
    for r in logs:
        if (num(r.get("min")) or 0) > 0:
            by[r["player_id"]].append(r)
    mark = lambda val, hi, lo: 0 if val is None else 1 if val >= hi else -1 if val <= lo else 0
    out = {}
    for pid, rs in by.items():
        rs.sort(key=lambda r: r["date"])
        pos, tm, mn = rs[-1]["position"], rs[-1]["team"], [num(r["min"]) for r in rs]
        m5 = sum(mn[-5:]) / len(mn[-5:])
        if len(rs) < 10 or tm not in nxt or m5 < 15 or rs[-1]["date"] < old:
            continue
        opp, home, gid = nxt[tm]
        ms, w = sum(mn) / len(mn), [0.5 ** ((len(mn) - 1 - i) / 8) for i in range(len(mn))]
        em, reads = sum(a * b for a, b in zip(mn, w)) / sum(w), []
        for st, floor in NBA_READ.items():
            x = [sum(num(r.get(k)) or 0 for k in ("pts", "reb", "ast")) if st == "pra" else num(r.get(st)) or 0 for r in rs]
            m, dv, avg = sum(x) / len(x), D.get((opp, pos, st)), lg.get((pos, st))
            if m < floor / 2 or not dv or not avg:
                continue
            l5, pj = sum(x[-5:]) / len(x[-5:]), em * sum(x) / sum(mn) * (dv[0] / avg) ** 0.2
            if st in ("pts", "fg3m"):
                z = {k: v for k, v in mix.get(pid, {}).items() if zone.get((opp, k)) and (st == "pts" or k in ("ab3", "c3"))}
                fit = sum(v * zone[(opp, k)] for k, v in z.items()) / sum(z.values()) if sum(z.values()) else None
                fc = mark(fit, 18, 13)
            else:
                fit = pace.get(opp)
                fc = -mark(fit, 23, 8)
            c = [mark(l5 / m, 1.12, 0.88), mark(m5 / ms, 1.07, 0.93), mark(dv[1], 23, 8), fc, mark(pj / m, 1.04, 0.96)]
            sc = sum(c)
            reads.append([st, "strong" if sc >= 4 else "edge" if sc >= 2 else "tough" if sc <= -2 else "mixed", sc, c, r1(m), r1(l5), r1(m5), r1(ms),
                          r1(dv[0]), dv[1], None if fit is None else round(fit), r1(pj), 1 if m < floor else 0])
        if reads:
            out[pid] = {"tm": tm, "op": opp, "h": home, "g": gid, "r": reads}
    return out


def use_reads(players, reads):
    """The slate's edges, tough spots and projections come from the Matchup Reads."""
    for p in players:
        R = reads.get(p["id"], {}).get("r", [])
        p["e"], p["t"], p["es"] = [], [], 0
        for r in R:
            p["pj"][r[0]] = r[11]
        real = [r for r in R if not r[12]]
        good = sorted((r for r in real if r[1] in ("strong", "edge")), key=lambda r: (-r[2], -r[11] / r[4]))
        p["e"], p["t"] = [r[0] for r in good], [r[0] for r in sorted((r for r in real if r[1] == "tough"), key=lambda r: r[2])]
        if good:
            p["es"] = round(max(r[2] for r in good) + min(0.99, (p.get("fs") or 0) / 40), 3)  # same score: the bigger producer first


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
    cut = edge_cuts(raw, NFL_STATS)
    # weekly rosters: who is on which team now, including players who haven't played
    ros, POS = {}, {"QB": "QB", "RB": "RB", "FB": "RB", "HB": "RB", "WR": "WR", "TE": "TE", "K": "K"}
    for r in rd(os.path.join(DATA, "avail.csv")):
        w = max([int(x) for x in (r.get("rost") or "").split()] or [0])
        if r["season"] == season and r["position"] in POS and w >= ros.get(r["player_id"], (0,))[0]:
            ros[r["player_id"]] = (w, r["player"].strip(), POS[r["position"]], r["team"])
    reads = nfl_reads(logs, games, D, lg, {k: v[3] for k, v in ros.items()})
    use_reads(P, reads)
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
    tc = team_compare(tgs, cfg, [["l3", "L3"], ["l5", "L5"], ["season", "Season"]], list(tgs))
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
    fs, us = season_table(fs_cfg, st, list(st)), usage(logs, set(tgs))
    with open(os.path.join(OUT, "nfl_reads.json"), "w") as f:
        json.dump(reads, f, separators=(",", ":"), sort_keys=True)
    write("nfl", {"built": built(), "label": f"Week {wks[0]}" if wks else "", "n": 32, "stats": NFL_STATS, "games": G, "players": P,
                  "fantasy": "PPR", "colors": team_colors(rd(os.path.join(DATA, "team_info.csv")), keep),
                  "tc": subset(tc, keep), "dv": dv_table(D, FB_DV, keep), "fs": subset(fs, keep),
                  "lines": lines_hist(games, keep, "week"), "us": {t: v for t, v in us.items() if t in keep}})
    every = rd(os.path.join(DATA, "logs.csv"))
    slate_trends("nfl", every, season, P, D, "week", keep, book=BOOK)
    lastw = max((v[0] for v in ros.values()), default=0)
    team_files("nfl", every, season, D, lg, 32, NFL_STATS, "week", tc, FB_DV, fs, us, games, rd(os.path.join(DATA, "team_info.csv")),
               rd(os.path.join(DATA, "injuries.csv")), lambda r: num(r.get("fp_ppr")), cut,
               roster={k: (v[1], v[2], v[3], v[0] >= lastw - 2) for k, v in ros.items()},
               fant=lambda r: num(r.get("fp_ppr")) if r["position"] in NFL_STATS else None)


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
    cut = edge_cuts(raw, BB_STATS)
    edges_for(P, n, D, lg, cut)
    games_raw = rd(os.path.join(base, "games.csv"))
    if sport == "nba":
        reads = nba_reads(base, logs, games_raw, D, lg, today)
        use_reads(P, reads)
        with open(os.path.join(OUT, "nba_reads.json"), "w") as f:
            json.dump(reads, f, separators=(",", ":"), sort_keys=True)
    keep = {x for g in G for x in (g["a"], g["h"])}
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
        tc = team_compare(by, cfg, [["l5", "L5"], ["l10", "L10"], ["season", "Season"]], list(by))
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
        tc = team_compare(by, cfg, [["l5", "L5"], ["l10", "L10"], ["season", "Season"]], list(by))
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
    fs = season_table(fs_cfg, st, list(st))
    write(sport, {"built": built(), "label": "Today", "n": n, "stats": BB_STATS, "games": G, "players": P,
                  "fantasy": "ESPN points" if fantasy else None, "colors": team_colors(teams, keep),
                  "tc": subset(tc, keep), "dv": dv_table(D, BB_DV, keep), "fs": subset(fs, keep), "lines": lines_hist(games_raw, keep)})
    every, ok = rd(os.path.join(base, "logs.csv")), lambda r: (num(r.get("min")) or 0) > 0
    slate_trends(sport, every, season, P, D, "date", keep, ok=ok)
    team_files(sport, every, season, D, lg, n, BB_STATS, "date", tc, BB_DV, fs, None, games_raw, teams, rd(os.path.join(base, "injuries.csv")),
               lambda r: sum(num(r.get(k)) or 0 for k in ("pts", "reb", "ast")), cut, ok=ok, min_avg=("min", 15), fant=espn_fp if fantasy else None)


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
    P = attach([p for p in raw if ("cfb", season, p["id"]) not in SEASON_OUT], G, CFB_STATS, D, lg, n, injuries(None, cfb_inj_rows(os.path.join(base, "injuries.csv"))),
               per_team=lambda o: sum((v[0] or 0) for v in o["s"].values()))
    cut = edge_cuts(raw, CFB_STATS)
    edges_for(P, n, D, lg, cut)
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
    tc = team_compare(by, cfg, [["l3", "L3"], ["l5", "L5"], ["season", "Season"]], list(by))
    fs_cfg = [("Record", None, 0), ("Points", True, 1), ("Points Allowed", False, 1), ("Total Yds", True, 1), ("Yds Allowed", False, 1),
              ("Pass Yds", True, 1), ("Pass Yds Allowed", False, 1), ("Rush Yds", True, 1), ("Rush Yds Allowed", False, 1),
              ("Pass TDs", True, 1), ("Rush TDs", True, 1), ("TDs Allowed", False, 1)]
    st = {}
    for t, gs in by.items():
        mn = lambda f: mean([f(r) for r in gs])
        st[t] = [rec.get(t, ""), mn(cfg[5][1]), mn(cfg[5][2]), mn(cfg[0][1]), mn(cfg[0][2]), mn(cfg[1][1]), mn(cfg[1][2]),
                 mn(cfg[2][1]), mn(cfg[2][2]), mn(cfg[3][1]), mn(cfg[4][1]),
                 mn(lambda r: None if r["d_passing_tds"] is None else r["d_passing_tds"] + r["d_rushing_tds"])]
    fs = season_table(fs_cfg, st, list(st))
    write("cfb", {"built": built(), "label": "Bowls" if G else "", "n": n, "stats": CFB_STATS, "games": G, "players": P, "fantasy": None,
                  "colors": team_colors(tinfo, keep), "tc": subset(tc, keep), "dv": dv_table(D, FB_DV, keep), "fs": subset(fs, keep),
                  "lines": lines_hist(games, keep, "week")})
    every, ok = rd(os.path.join(base, "logs.csv")), lambda r: not r["player"].strip().endswith("Team")
    slate_trends("cfb", every, season, P, D, "week", keep, ok=ok)
    team_files("cfb", every, season, D, lg, n, CFB_STATS, "week", tc, FB_DV, fs, None, games, tinfo, cfb_inj_rows(os.path.join(base, "injuries.csv")),
               lambda r: 0.4 * (num(r.get("passing_yards")) or 0) + (num(r.get("rushing_yards")) or 0) + (num(r.get("receiving_yards")) or 0), cut, ok=ok)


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
    import shutil
    shutil.rmtree(os.path.join(OUT, "p"), ignore_errors=True)  # old per-game profile files, replaced by data/t
    file_list()
