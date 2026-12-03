"""
Matchup Lab - ESPN fantasy basketball league import
===================================================
Reads your private ESPN fantasy basketball league and writes the files behind the
My League tools on the NBA Fantasy page (My Team, This Week's Matchup, Waivers,
Trade Analyzer, Trade Finder).

Your ESPN login never goes in this repo. The script reads it from three GitHub Secrets
(Settings > Secrets and variables > Actions):
  ESPN_S2          the espn_s2 cookie from fantasy.espn.com
  ESPN_SWID        the SWID cookie, curly braces included
  ESPN_LEAGUE_ID   the number after leagueId= in your league's web address
If any of them is missing the script does nothing, so the daily update never breaks.

Outputs (in --out, default ./data/nba/league):
  league.json       league name, size, scoring type, lineup slots, scoring points,
                    your team id, this matchup's dates
  teams.csv         every team: record, points for, standing, which one is yours
  rosters.csv       every rostered player: team, ESPN positions, lineup slot, injury
  free_agents.csv   the top 200 free agents and waiver players (by % rostered)
  matchups.csv      this matchup period's games with points so far

Usage:
  pip install espn_api
  ESPN_S2=... ESPN_SWID=... ESPN_LEAGUE_ID=... python espn_league.py --out data/nba/league
"""
import argparse
import csv
import datetime as dt
import json
import os
from zoneinfo import ZoneInfo

ET = ZoneInfo("America/New_York")
# ESPN basketball stat ids -> the stat names in data/nba/logs.csv (the site scores games with these)
STAT_KEYS = {0: "pts", 1: "blk", 2: "stl", 3: "ast", 6: "reb", 11: "tov", 13: "fgm", 14: "fga",
             15: "ftm", 16: "fta", 17: "fg3m", 18: "fg3a", 37: "dd", 38: "td"}
# ESPN fantasy team codes -> the codes in the box scores (data/nba/teams.csv)
TEAM_FIX = {"NOP": "NO", "GSW": "GS", "NYK": "NY", "PHL": "PHI", "PHO": "PHX", "SAS": "SA", "UTA": "UTAH", "WAS": "WSH"}
SLOT_NAMES = {0: "PG", 1: "SG", 2: "SF", 3: "PF", 4: "C", 5: "G", 6: "F", 7: "SG/SF", 8: "G/F", 9: "PF/C",
              10: "F/C", 11: "UTIL", 12: "BE", 13: "IR"}


def write_csv(path, rows, cols):
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def player_row(p, team_id=""):
    elig = [s for s in (p.eligibleSlots or []) if s in ("PG", "SG", "SF", "PF", "C")]
    ret = getattr(p, "expected_return_date", None)
    return {
        "team_id": team_id, "espn_id": p.playerId, "player": p.name, "pro_team": TEAM_FIX.get(p.proTeam, p.proTeam),
        "positions": "/".join(elig) or p.position, "slot": getattr(p, "lineupSlot", "") or "",
        "injury": (p.injuryStatus or "ACTIVE") if isinstance(p.injuryStatus, str) else "ACTIVE",
        "return_date": ret.isoformat() if ret else "",
    }


def main(out):
    s2, swid, lid = os.environ.get("ESPN_S2"), os.environ.get("ESPN_SWID"), os.environ.get("ESPN_LEAGUE_ID")
    if not (s2 and swid and lid):
        print("league: ESPN_S2 / ESPN_SWID / ESPN_LEAGUE_ID secrets not set, skipping")
        return
    from espn_api.basketball import League

    lid = "".join(ch for ch in lid if ch.isdigit())  # a full league link works too
    swid = swid.strip()
    if not swid.startswith("{"):
        swid = "{" + swid.strip("{}") + "}"
    today = dt.date.today()
    year = today.year + 1 if today.month >= 9 else today.year  # ESPN names a season by the year it ends
    league = League(league_id=int(lid), year=year, espn_s2=s2.strip(), swid=swid)
    os.makedirs(out, exist_ok=True)

    raw = league.espn_request.league_get(params={"view": ["mSettings", "mTeam"]})
    st = raw.get("settings", {})
    slots = {SLOT_NAMES.get(int(k), k): v for k, v in (st.get("rosterSettings", {}).get("lineupSlotCounts") or {}).items() if v}
    scoring = {}
    for item in st.get("scoringSettings", {}).get("scoringItems", []):
        key = STAT_KEYS.get(item.get("statId"))
        if key:
            scoring[key] = item.get("points", 0)
        else:
            print(f"league: scoring stat {item.get('statId')} isn't tracked by the site, left out")

    # which team is yours: the one whose owner is your SWID
    mine = None
    for t in league.teams:
        owners = [o.get("id") if isinstance(o, dict) else o for o in (t.owners or [])]
        if any(str(o).upper() == swid.upper() for o in owners):
            mine = t.team_id

    # scoring period (one per day of the NBA season) -> date, from ESPN's NBA schedule
    sp_date = {}
    for games_by_sp in (getattr(league, "pro_schedule", {}) or {}).values():
        for sp, games in games_by_sp.items():
            d = dt.datetime.fromtimestamp(games[0]["date"] / 1000, tz=dt.timezone.utc).astimezone(ET).date()
            sp_date[int(sp)] = min(d, sp_date.get(int(sp), d))
    period = league.currentMatchupPeriod
    sps = [int(x) for x in getattr(league, "matchup_ids", {}).get(period, [])]
    days = sorted(sp_date[s] for s in sps if s in sp_date)
    # ESPN only lists the days played so far, so run the matchup through that week's Sunday
    # (NBA fantasy matchups run Monday to Sunday; long weeks like the All-Star break can run longer)
    today_et = dt.datetime.now(ET).date()
    first = days[0] if days else today_et - dt.timedelta(days=today_et.weekday())
    last = max(days[-1] if days else today_et, today_et)
    start, end = first.isoformat(), (last + dt.timedelta(days=6 - last.weekday())).isoformat()

    info = {
        "name": league.settings.name, "season": year, "teams": league.settings.team_count,
        "scoring_type": league.settings.scoring_type, "slots": slots, "scoring": scoring,
        "my_team_id": mine, "matchup_period": period, "matchup_start": start, "matchup_end": end,
        "matchup_adds": league.settings.matchup_acquisition_limit,
        "built_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    }
    with open(f"{out}/league.json", "w") as f:
        json.dump(info, f, indent=1)

    teams, rosters = [], []
    for t in league.teams:
        teams.append({"team_id": t.team_id, "name": t.team_name, "abbrev": t.team_abbrev, "wins": t.wins,
                      "losses": t.losses, "ties": t.ties, "points_for": round(t.points_for or 0, 1),
                      "standing": t.standing, "mine": int(t.team_id == mine)})
        rosters += [player_row(p, t.team_id) for p in t.roster]
    write_csv(f"{out}/teams.csv", teams, ["team_id", "name", "abbrev", "wins", "losses", "ties", "points_for", "standing", "mine"])
    pcols = ["team_id", "espn_id", "player", "pro_team", "positions", "slot", "injury", "return_date"]
    write_csv(f"{out}/rosters.csv", rosters, pcols)

    try:
        fa = league.free_agents(size=200)
        write_csv(f"{out}/free_agents.csv", [player_row(p) for p in fa], pcols)
    except Exception as err:
        print(f"league: free agents unavailable ({err})")

    rows = []
    try:
        for b in league.box_scores():
            h, a = b.home_team, b.away_team
            rows.append({"home_id": getattr(h, "team_id", h), "away_id": getattr(a, "team_id", a),
                         "home_score": round(getattr(b, "home_score", 0) or 0, 1), "away_score": round(getattr(b, "away_score", 0) or 0, 1)})
    except Exception as err:
        print(f"league: live scores unavailable ({err}), using the scoreboard")
        for m in league.scoreboard():
            h, a = m.home_team, m.away_team
            rows.append({"home_id": getattr(h, "team_id", h), "away_id": getattr(a, "team_id", a),
                         "home_score": m.home_final_score, "away_score": m.away_final_score})
    write_csv(f"{out}/matchups.csv", rows, ["home_id", "away_id", "home_score", "away_score"])
    print(f"league: {info['name']} · {len(teams)} teams · {len(rosters)} rostered · your team id {mine} · matchup {start} to {end}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/nba/league")
    main(ap.parse_args().out)
