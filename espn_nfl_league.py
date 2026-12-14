"""
Matchup Lab - ESPN fantasy football league import
=================================================
Reads your private ESPN fantasy football league and writes the files behind the
My League card on the NFL Fantasy page (My Team, Add / Drop, Matchup, League).

Uses the same two cookies as the basketball import (GitHub Secrets ESPN_S2 and ESPN_SWID)
plus the football league id: the secret ESPN_NFL_LEAGUE_ID, or --league on the command line.
If the cookies or the league id are missing the script does nothing, so updates never break.

Outputs (in --out, default ./data/nfl/league):
  league.json       league name, season, current week, lineup slots, points per reception,
                    your team id
  teams.csv         every team: record, points for/against, standing, which one is yours
  rosters.csv       every rostered player this week: slot, position, NFL team, injury, opponent,
                    ESPN projection and points so far, season average, bye
  free_agents.csv   the top free agents and waiver players this week, same columns
  matchups.csv      this week's matchups: scores so far and ESPN projected totals

Usage:
  pip install espn_api
  ESPN_S2=... ESPN_SWID=... python espn_nfl_league.py --league 456190046 --out data/nfl/league
"""
import argparse
import csv
import datetime as dt
import json
import os

# ESPN team codes -> the codes the rest of the site uses (nflverse)
TEAM_FIX = {"LAR": "LA", "WSH": "WAS", "JAC": "JAX"}
INJ = {"INJURY_RESERVE": "IR"}
PCOLS = ["team_id", "espn_id", "player", "position", "pro_team", "slot", "injury", "opp", "opp_rank", "bye", "played",
         "proj", "pts", "avg", "proj_avg", "total", "owned"]


def write_csv(path, rows, cols):
    with open(path, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        w.writeheader()
        w.writerows(rows)


def fix(team):
    return TEAM_FIX.get(team, team)


def row(p, team_id=""):
    inj = p.injuryStatus if isinstance(p.injuryStatus, str) else ""
    return {
        "team_id": team_id, "espn_id": p.playerId, "player": p.name, "position": p.position,
        "pro_team": fix(p.proTeam), "slot": getattr(p, "slot_position", "") or getattr(p, "lineupSlot", "") or "",
        "injury": INJ.get(inj, inj if inj and inj != "ACTIVE" else ""),
        "opp": fix(getattr(p, "pro_opponent", "") or "") if getattr(p, "pro_opponent", "None") != "None" else "",
        "opp_rank": getattr(p, "pro_pos_rank", "") or "",
        "bye": int(bool(getattr(p, "on_bye_week", False))),
        "played": int(getattr(p, "game_played", 0) >= 100),
        "proj": round(getattr(p, "projected_points", 0) or 0, 1), "pts": round(getattr(p, "points", 0) or 0, 1),
        "avg": round(getattr(p, "avg_points", 0) or 0, 1), "proj_avg": round(getattr(p, "projected_avg_points", 0) or 0, 1),
        "total": round(getattr(p, "total_points", 0) or 0, 1), "owned": getattr(p, "percent_owned", ""),
    }


def main(out, lid):
    s2, swid = os.environ.get("ESPN_S2"), os.environ.get("ESPN_SWID")
    lid = lid or os.environ.get("ESPN_NFL_LEAGUE_ID")
    if not (s2 and swid and lid):
        print("nfl league: ESPN_S2 / ESPN_SWID / league id not set, skipping")
        return
    from espn_api.football import League

    lid = "".join(ch for ch in str(lid) if ch.isdigit())
    swid = swid.strip()
    if not swid.startswith("{"):
        swid = "{" + swid.strip("{}") + "}"
    today = dt.date.today()
    year = today.year if today.month >= 8 else today.year - 1  # ESPN names a football season by the year it starts
    league = League(league_id=int(lid), year=year, espn_s2=s2.strip(), swid=swid)
    os.makedirs(out, exist_ok=True)

    raw = league.espn_request.league_get(params={"view": ["mSettings"]})
    st = raw.get("settings", {})
    from espn_api.football.constant import POSITION_MAP
    slots = {}
    for k, v in (st.get("rosterSettings", {}).get("lineupSlotCounts") or {}).items():
        name = POSITION_MAP.get(int(k), str(k))
        if v and name:
            slots[name] = v
    rec = 0
    for item in st.get("scoringSettings", {}).get("scoringItems", []):
        if item.get("statId") == 53:  # reception
            rec = item.get("points", 0)

    mine = None
    for t in league.teams:
        owners = [o.get("id") if isinstance(o, dict) else o for o in (t.owners or [])]
        if any(str(o).upper() == swid.upper() for o in owners):
            mine = t.team_id

    week = league.current_week
    info = {
        "name": league.settings.name, "league_id": int(lid), "season": year, "week": week, "teams": league.settings.team_count,
        "scoring_type": getattr(league.settings, "scoring_type", ""), "slots": slots, "rec": rec, "my_team_id": mine,
        "reg_weeks": getattr(league.settings, "reg_season_count", None),
        "built_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
    }

    teams = []
    for t in league.teams:
        teams.append({"team_id": t.team_id, "name": t.team_name, "abbrev": t.team_abbrev, "wins": t.wins, "losses": t.losses,
                      "ties": t.ties, "points_for": round(t.points_for or 0, 1), "points_against": round(t.points_against or 0, 1),
                      "standing": t.standing, "streak": f"{getattr(t, 'streak_type', '')[:1]}{getattr(t, 'streak_length', '')}",
                      "mine": int(t.team_id == mine)})

    rosters, matchups, seen = [], [], set()
    for b in league.box_scores(week):
        h, a = b.home_team, b.away_team
        hid, aid = getattr(h, "team_id", h), getattr(a, "team_id", a)
        matchups.append({"home_id": hid, "away_id": aid, "home_score": round(b.home_score or 0, 1), "away_score": round(b.away_score or 0, 1),
                         "home_proj": round(b.home_projected or 0, 1), "away_proj": round(b.away_projected or 0, 1)})
        for tid, lineup in ((hid, b.home_lineup), (aid, b.away_lineup)):
            for p in lineup or []:
                rosters.append(row(p, tid))
                seen.add(p.playerId)
    # teams without a matchup this week (bye in playoffs): use their roster
    for t in league.teams:
        for p in t.roster:
            if p.playerId not in seen:
                rosters.append(row(p, t.team_id))

    fa = []
    try:
        fa = [row(p) for p in league.free_agents(week=week, size=250)]
    except Exception as err:
        print(f"nfl league: free agents unavailable ({err})")

    with open(f"{out}/league.json", "w") as f:
        json.dump(info, f, indent=1)
    write_csv(f"{out}/teams.csv", teams, ["team_id", "name", "abbrev", "wins", "losses", "ties", "points_for", "points_against", "standing", "streak", "mine"])
    write_csv(f"{out}/rosters.csv", rosters, PCOLS)
    write_csv(f"{out}/free_agents.csv", fa, PCOLS)
    write_csv(f"{out}/matchups.csv", matchups, ["home_id", "away_id", "home_score", "away_score", "home_proj", "away_proj"])
    print(f"nfl league: {info['name']} · week {week} · {len(teams)} teams · {len(rosters)} rostered · {len(fa)} free agents · your team id {mine}")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="data/nfl/league")
    ap.add_argument("--league", default=None)
    a = ap.parse_args()
    main(a.out, a.league)
