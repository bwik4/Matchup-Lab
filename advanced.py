"""Advanced Stats for SoftSpot's NFL player profiles and team pages.
Writes softspot/data/a/nfl/{TEAM}.json = {"wk": last week counted, "season": .., "p": {player_id: {...}}, "d": {...}}
  s   [[label, value, rank or null, players ranked, tone]]   tone: good / bad / neu. For defenses good = soft matchup.
  t   one plain sentence picked from the best and worst ranks
  m   3x3 field map, deep to short then left to right: players [yards, plays], defenses [yards per attempt, rank]
  g   seven run gaps, left end to right end: [yards per carry, carries or rank]
  c   last season's yards per target vs man, zone, middle closed, middle open: [value, targets] (coverage is only published after a season ends)
  rm  running backs: targets in each spot of the 3x3 map, used by the Matchup Read (build.py)
  pa  yards per attempt with and without play action: [value, attempts]
Sources, all through nflverse: play-by-play, NFL Next Gen Stats, Pro Football Reference, FTN Data (CC BY-SA 4.0).
If any download fails nothing is written and the site keeps the last good files."""
import io
import json
import os
import sys
import urllib.request

import numpy as np
import pandas as pd

URL = "https://github.com/nflverse/nflverse-data/releases/download"
OUT = "softspot/data/a/nfl"
CACHE = os.environ.get("NFLVERSE_CACHE")
GAPS = ["Left End", "Left Tackle", "Left Guard", "Middle", "Right Guard", "Right Tackle", "Right End"]
AREAS = [(d, l) for d in ("Deep", "Mid", "Short") for l in ("left", "middle", "right")]
PFR_TEAM = {"LAR": "LA", "GNB": "GB", "KAN": "KC", "LVR": "LV", "NOR": "NO", "NWE": "NE", "SFO": "SF", "TAM": "TB"}


def get(path, **kw):
    name = path.split("/")[-1]
    if CACHE and os.path.exists(f"{CACHE}/{name}"):
        return pd.read_csv(f"{CACHE}/{name}", low_memory=False, **kw)
    with urllib.request.urlopen(f"{URL}/{path}", timeout=180) as r:
        raw = r.read()
    if CACHE:
        open(f"{CACHE}/{name}", "wb").write(raw)
    return pd.read_csv(io.BytesIO(raw), compression="gzip" if name.endswith(".gz") else None, low_memory=False, **kw)


def flag(s):
    return s.map(lambda v: str(v).lower() in ("true", "1", "1.0"))


def rows(df, who, ranked, spec):
    """spec: (label, column, higher is better, format, neutral)"""
    out, pct = [], {}
    for lab, col, hi, fmt, neutral in spec:
        v = df[col].get(who)
        if v is None or pd.isna(v) or np.isinf(v):
            continue
        rank = n = None
        tone = "neu"
        if who in ranked:
            pool = df.loc[df.index.isin(ranked), col].dropna()
            n = len(pool)
            rank = int((pool > v).sum() if hi else (pool < v).sum()) + 1
            q = (rank - 1) / max(1, n - 1)
            pct[col] = q
            if not neutral:
                tone = "good" if q <= 0.3 else "bad" if q >= 0.7 else "neu"
        text = fmt % v
        out.append([lab, "0" + text[2:] if text.startswith("-0.0") and float(text.split()[0].strip("%")) == 0 else text, rank, n, tone])
    return out, pct


def sentence(who, pct, words):
    """words: {column: (said when he ranks near the top, said when he ranks near the bottom)}; style = neither good nor bad."""
    top = sorted((q, c) for c, q in pct.items() if q <= 0.25 and words.get(c, ("", ""))[0])
    low = sorted(((1 - q, c) for c, q in pct.items() if q >= 0.75 and words.get(c, ("", ""))[1]))
    a = [words[c][0] for _, c in top[:2]]
    b = [words[c][1] for _, c in low[:1 if a else 2]]
    if len(a) == 2 and all(x.startswith("gets a big share of the ") for x in a):
        a = ["gets a big share of the targets and air yards"]
    if a and b:
        return f"{who} {' and '.join(a)}, but {who.lower()} {b[0]}."
    if a or b:
        return f"{who} {' and '.join(a or b)}."
    return "Close to average across the board."


def field(d, yards):
    d = d[d.pass_location.notna() & d.air_yards.notna()]
    dep = np.where(d.air_yards >= 20, "Deep", np.where(d.air_yards >= 10, "Mid", "Short"))
    g = d.assign(dep=dep, y=d[yards].fillna(0)).groupby(["dep", "pass_location"]).y.agg(["sum", "size"])
    return {k: (float(g.loc[k, "sum"]), int(g.loc[k, "size"])) if k in g.index else (0.0, 0) for k in AREAS}


def gaps(d):
    d = d[(d.run_location == "middle") | (d.run_location.notna() & d.run_gap.notna())]
    lab = np.where(d.run_location == "middle", "Middle", d.run_location.fillna("").str.title() + " " + d.run_gap.fillna("").str.title())
    g = d.groupby(lab).yards_gained.agg(["mean", "size"])
    return {k: (float(g.loc[k, "mean"]), int(g.loc[k, "size"])) if k in g.index else (None, 0) for k in GAPS}


def main():
    meta = dict(x.strip().split("=", 1) for x in open("data/meta.txt") if "=" in x)
    yr, wk = int(meta["season"]), int(meta["through_week"])
    logs = pd.read_csv("data/logs.csv", low_memory=False)
    logs = logs[(logs.season == yr) & logs.week.le(18)]
    ids = get("players/players.csv", usecols=["gsis_id", "pfr_id"]).dropna().drop_duplicates("pfr_id").set_index("pfr_id").gsis_id
    cols = ["game_id", "play_id", "week", "season_type", "defteam", "play_type", "pass", "rush", "qb_dropback", "qb_scramble", "qb_spike", "qb_kneel", "sack",
            "pass_attempt", "complete_pass", "interception", "pass_touchdown", "yards_gained", "air_yards", "yards_after_catch", "pass_location", "run_location",
            "run_gap", "receiver_player_id", "rusher_player_id", "passer_player_id", "passing_yards", "receiving_yards", "two_point_attempt"]
    pbp = get(f"pbp/play_by_play_{yr}.csv.gz", usecols=cols)
    pbp = pbp[(pbp.season_type == "REG") & (pbp.two_point_attempt != 1)]
    ftn = get(f"ftn_charting/ftn_charting_{yr}.csv", usecols=["nflverse_game_id", "nflverse_play_id", "is_interception_worthy", "is_play_action", "n_blitzers"])
    pbp = pbp.merge(ftn.rename(columns={"nflverse_game_id": "game_id", "nflverse_play_id": "play_id"}).drop_duplicates(["game_id", "play_id"]), on=["game_id", "play_id"], how="left")
    pbp["charted"] = pbp.is_play_action.notna()
    pbp["pa"], pbp["twp"] = flag(pbp.is_play_action), flag(pbp.is_interception_worthy)

    def pfr(kind):
        d = get(f"pfr_advstats/advstats_week_{kind}_{yr}.csv")
        d = d[d.game_type == "REG"]
        return d.assign(id=d.pfr_player_id.map(ids))

    def ngs(kind):
        d = get(f"nextgen_stats/ngs_{kind}.csv.gz")
        return d[(d.season == yr) & (d.week == 0) & (d.season_type == "REG")].drop_duplicates("player_gsis_id").set_index("player_gsis_id")

    snaps = get(f"snap_counts/snap_counts_{yr}.csv")
    snaps = snaps[(snaps.game_type == "REG") & (snaps.offense_snaps > 0)]
    snap = (snaps.assign(id=snaps.pfr_player_id.map(ids)).groupby("id").offense_pct.mean() * 100)
    att = pbp[(pbp.pass_attempt == 1) & (pbp.sack != 1) & (pbp.qb_spike != 1) & pbp.passer_player_id.notna()]
    runs = pbp[(pbp.play_type == "run") & (pbp.qb_kneel != 1) & (pbp.qb_scramble != 1)]
    info = logs.sort_values("week").drop_duplicates("player_id", keep="last").set_index("player_id")
    team = info.team.to_dict()
    try:  # the site's own current team for each player, so a traded player lands in the file his profile opens
        team.update({r[0]: r[3] for r in json.load(open("softspot/data/nfl_x.json")) if r[3]})
    except (OSError, ValueError):
        pass
    players = {}

    def keep(pid, s, pct, words, **extra):
        if len(s) >= 4:
            players[pid] = {"s": s, **({"t": sentence("He", pct, words)} if pct else {}), **extra}

    # receivers
    tot = logs[logs.position.isin(["WR", "TE"])].groupby("player_id")[["targets"]].sum()
    n, rec = ngs("receiving"), pfr("rec").groupby("id")[["receiving_drop"]].sum()
    R = tot.join(n[["avg_cushion", "avg_separation", "avg_intended_air_yards", "percent_share_of_intended_air_yards", "avg_yac_above_expectation"]])
    R["snap"], R["share"] = snap, logs.groupby("player_id").target_share.mean()
    R["drop"] = rec.receiving_drop / R.targets * 100
    cov = None
    try:  # last season's coverage file; the section just leaves it out when it isn't there
        old = get(f"pbp/play_by_play_{yr - 1}.csv.gz", usecols=["game_id", "play_id", "season_type", "receiver_player_id", "receiving_yards", "pass_attempt", "sack", "two_point_attempt"])
        old = old[(old.season_type == "REG") & (old.pass_attempt == 1) & (old.sack != 1) & (old.two_point_attempt != 1) & old.receiver_player_id.notna()]
        part = get(f"pbp_participation/pbp_participation_{yr - 1}.csv", usecols=["nflverse_game_id", "play_id", "defense_man_zone_type", "defense_coverage_type"])
        old = old.merge(part.rename(columns={"nflverse_game_id": "game_id"}), on=["game_id", "play_id"], how="left").assign(y=lambda d: d.receiving_yards.fillna(0))
        old["mof"] = old.defense_coverage_type.map({"COVER_1": "closed", "COVER_3": "closed", "COVER_2": "open", "COVER_4": "open", "COVER_6": "open", "2_MAN": "open"})
        cov = {k: v for k, v in old.groupby("receiver_player_id") if len(v) >= 25}
    except Exception as e:
        print("advanced: no coverage splits,", repr(e))
    words = {"snap": ("rarely leaves the field", "doesn't play every down"), "share": ("gets a big share of the targets", "doesn't see many targets"),
             "percent_share_of_intended_air_yards": ("gets a big share of the air yards", ""), "avg_intended_air_yards": ("works deep downfield", ""),
             "avg_separation": ("gets open", "doesn't get much separation"), "drop": ("holds on to the ball", "drops more than most"),
             "avg_yac_above_expectation": ("makes plays after the catch", "doesn't add much after the catch")}
    spec = [("Snap share", "snap", 1, "%.0f%%", 0), ("Target share", "share", 1, "%.1f%%", 0), ("Air yards share", "percent_share_of_intended_air_yards", 1, "%.0f%%", 0),
            ("Depth of target", "avg_intended_air_yards", 1, "%.1f yds", 1), ("Separation", "avg_separation", 1, "%.1f yds", 0), ("Cushion", "avg_cushion", 1, "%.1f yds", 1),
            ("Drop rate", "drop", 0, "%.1f%%", 0), ("YAC over expected", "avg_yac_above_expectation", 1, "%+.1f yds", 0)]
    tg = dict(tuple(att[att.receiver_player_id.notna()].groupby("receiver_player_id")))
    for pos, bar in (("WR", 3), ("TE", 2)):
        P = R[R.index.map(info.position) == pos]
        ranked = set(P.index[P.targets >= bar * wk])
        for pid in P.index[P.targets >= max(5, wk)]:
            s, pct = rows(P, pid, ranked, spec)
            x = {}
            if pid in tg:
                x["m"] = [[round(y), k] for y, k in field(tg[pid], "receiving_yards").values()]
            if cov and pid in cov:
                o = cov[pid]
                x["c"] = [[round(q.y.mean(), 1), len(q)] if len(q) else [None, 0] for q in
                          (o[o.defense_man_zone_type == "MAN_COVERAGE"], o[o.defense_man_zone_type == "ZONE_COVERAGE"], o[o.mof == "closed"], o[o.mof == "open"])]
            keep(pid, s, pct, words, **x)

    # running backs
    B = logs[logs.position.isin(["RB", "FB"])]
    tc = logs.groupby(["team", "week"]).carries.sum()
    B = B.assign(cs=B.carries / [max(1, tc[k]) for k in zip(B.team, B.week)] * 100)
    n, ru = ngs("rushing"), pfr("rush").groupby("id")[["carries", "rushing_yards_before_contact", "rushing_yards_after_contact", "rushing_broken_tackles"]].sum()
    R = B.groupby("player_id").agg(carries=("carries", "sum"), cs=("cs", "mean")).join(n[["rush_yards_over_expected_per_att", "percent_attempts_gte_eight_defenders"]])
    R["snap"], R["bt"] = snap, ru.rushing_broken_tackles
    R["ybc"], R["yac"] = ru.rushing_yards_before_contact / ru.carries, ru.rushing_yards_after_contact / ru.carries
    words = {"snap": ("rarely leaves the field", "splits time"), "cs": ("handles most of the carries", "shares the carries"),
             "rush_yards_over_expected_per_att": ("gains more than his blocking gives him", "gains less than expected"), "ybc": ("gets good blocking", "gets hit early"),
             "yac": ("gets yards after contact", "doesn't get much after contact"), "bt": ("breaks a lot of tackles", "doesn't break many tackles")}
    spec = [("Snap share", "snap", 1, "%.0f%%", 0), ("Carry share", "cs", 1, "%.0f%%", 0), ("Yards over expected per carry", "rush_yards_over_expected_per_att", 1, "%+.1f", 0),
            ("Yards before contact", "ybc", 1, "%.1f", 0), ("Yards after contact", "yac", 1, "%.1f", 0), ("Broken tackles", "bt", 1, "%.0f", 0),
            ("Runs vs 8+ in the box", "percent_attempts_gte_eight_defenders", 1, "%.0f%%", 1)]
    ranked, rn = set(R.index[R.carries >= 5 * wk]), dict(tuple(runs.groupby("rusher_player_id")))
    for pid in R.index[R.carries >= max(8, 1.5 * wk)]:
        s, pct = rows(R, pid, ranked, spec)
        x = {"g": [[None if y is None else round(y, 1), k] for y, k in gaps(rn[pid]).values()]} if pid in rn else {}
        if pid in tg:
            x["rm"] = [k for _, k in field(tg[pid], "receiving_yards").values()]  # where he's targeted, for the Matchup Read
        keep(pid, s, pct, words, **x)

    # quarterbacks
    n, ps = ngs("passing"), pfr("pass").groupby("id")[["times_pressured", "passing_bad_throws"]].sum()
    R = logs[logs.position == "QB"].groupby("player_id")[["attempts", "sacks_suffered"]].sum()
    R = R.join(n[["avg_intended_air_yards", "completion_percentage_above_expectation", "avg_time_to_throw"]])
    R["press"], R["bad"] = ps.times_pressured / (R.attempts + R.sacks_suffered) * 100, ps.passing_bad_throws / R.attempts * 100
    ch = att[att.charted]
    R["twp"], R["pay"] = ch.groupby("passer_player_id").twp.mean() * 100, ch[ch.pa].groupby("passer_player_id").yards_gained.mean()
    words = {"avg_intended_air_yards": ("throws deep", "keeps it short"), "twp": ("protects the ball", "puts the ball in danger more than most"),
             "completion_percentage_above_expectation": ("completes tough throws", "misses throws he should make"), "bad": ("is accurate", "misses more than most"),
             "press": ("stays clean", "faces a lot of pressure"), "avg_time_to_throw": ("gets rid of it fast", ""), "pay": ("is dangerous off play action", "doesn't get much from play action")}
    spec = [("Depth of target", "avg_intended_air_yards", 1, "%.1f yds", 1), ("Turnover-worthy throws", "twp", 0, "%.1f%%", 0),
            ("Completion % over expected", "completion_percentage_above_expectation", 1, "%+.1f", 0), ("Bad throw rate", "bad", 0, "%.1f%%", 0),
            ("Pressure rate faced", "press", 0, "%.0f%%", 0), ("Time to throw", "avg_time_to_throw", 0, "%.2f sec", 1), ("Yards per play action pass", "pay", 1, "%.1f", 0)]
    ranked, th = set(R.index[R.attempts >= 12 * wk]), dict(tuple(att.groupby("passer_player_id")))
    for pid in R.index[R.attempts >= max(15, 4 * wk)]:
        s, pct = rows(R, pid, ranked, spec)
        x = {}
        if pid in th:
            c = th[pid][th[pid].charted]
            x = {"m": [[round(y), k] for y, k in field(th[pid], "passing_yards").values()],
                 "pa": [[round(q.yards_gained.mean(), 1), len(q)] if len(q) else [None, 0] for q in (c[c.pa], c[~c.pa])]}
        keep(pid, s, pct, words, **x)

    # defenses
    de = pfr("def")
    T = de.assign(team=de.team.replace(PFR_TEAM)).groupby("team")[["def_pressures", "def_missed_tackles", "def_tackles_combined"]].sum()
    db = pbp[(pbp.qb_dropback == 1) & (pbp.qb_spike != 1)]
    X = pd.DataFrame({"press": T.def_pressures / db.groupby("defteam").size() * 100, "miss": T.def_missed_tackles / (T.def_missed_tackles + T.def_tackles_combined) * 100})
    bl = db[db.n_blitzers.notna()]
    X["blitz"] = (bl.n_blitzers > 0).groupby(bl.defteam).mean() * 100
    k = att.groupby("defteam").agg(n=("pass_attempt", "size"), c=("complete_pass", "sum"), y=("passing_yards", "sum"), t=("pass_touchdown", "sum"),
                                   i=("interception", "sum"), ad=("air_yards", "mean"), yac=("yards_after_catch", "sum"))
    cap = lambda s: s.clip(0, 2.375)
    X["rate"] = (cap((k.c / k.n - 0.3) * 5) + cap((k.y / k.n - 3) * 0.25) + cap(k.t / k.n * 20) + cap(2.375 - k.i / k.n * 25)) / 6 * 100
    X["adot"], X["yac"] = k.ad, k.yac / k.c
    pl = pbp[(pbp["pass"] == 1) | (pbp.rush == 1)]
    X["boom"] = (pl.yards_gained >= np.where(pl["pass"] == 1, 20, 10)).groupby(pl.defteam).mean() * 100
    X["pay"] = ch[ch.pa].groupby("defteam").yards_gained.mean()
    words = {"press": ("get a lot of pressure", "don't get much pressure"), "blitz": ("blitz a lot", ""), "miss": ("tackle well", "miss tackles"),
             "rate": ("are hard to throw on", "are easy to throw on"), "yac": ("limit yards after the catch", "give up yards after the catch"),
             "boom": ("don't give up big plays", "give up big plays"), "pay": ("handle play action", "get beat by play action")}
    spec = [("Pressure rate", "press", 1, "%.0f%%", 0), ("Blitz rate", "blitz", 1, "%.0f%%", 1), ("Missed tackle rate", "miss", 0, "%.1f%%", 0), ("Passer rating allowed", "rate", 0, "%.1f", 0),
            ("Depth of target allowed", "adot", 0, "%.1f yds", 1), ("YAC allowed per catch", "yac", 0, "%.1f yds", 0), ("Explosive plays allowed", "boom", 0, "%.1f%%", 0),
            ("Yards per play action pass", "pay", 0, "%.1f", 0)]
    F = {t: field(g, "passing_yards") for t, g in att.groupby("defteam")}
    G = {t: gaps(g) for t, g in runs.groupby("defteam")}
    per = lambda v: v[0] / v[1] if v[1] else None

    def ranks(vals):
        have = [v for v in vals.values() if v is not None]
        return {t: None if v is None else sum(h < v for h in have) + 1 for t, v in vals.items()}
    fr = {a: ranks({t: per(F[t][a]) for t in F}) for a in AREAS}
    gr = {a: ranks({t: G[t][a][0] for t in G}) for a in GAPS}
    flip = {"good": "bad", "bad": "good", "neu": "neu"}  # a strong defense is a tough matchup, so it shows red
    files = {}
    for t in X.index:
        s, pct = rows(X, t, set(X.index), spec)
        files[t] = {"season": yr, "wk": wk, "p": {}, "d": {
            "s": [r[:4] + [flip[r[4]]] for r in s], "t": sentence("They", pct, words),
            "m": [[None if per(F[t][a]) is None else round(per(F[t][a]), 1), fr[a][t]] for a in AREAS],
            "g": [[None if G[t][a][0] is None else round(G[t][a][0], 1), gr[a][t]] for a in GAPS]}}
    for pid, v in players.items():
        if team.get(pid) in files:
            files[team[pid]]["p"][pid] = v
    if len(files) != 32 or len(players) < 60:
        raise RuntimeError(f"only {len(files)} teams and {len(players)} players, keeping the old files")
    os.makedirs(OUT, exist_ok=True)
    for t, v in files.items():
        with open(f"{OUT}/{t}.json", "w") as f:
            json.dump(v, f, separators=(",", ":"), allow_nan=False)
    print(f"advanced: {len(players)} players, {len(files)} defenses through week {wk}")


if __name__ == "__main__":
    try:
        main()
    except Exception as err:  # never fail the daily update
        print("advanced: skipped,", repr(err), file=sys.stderr)
        sys.exit(1)
