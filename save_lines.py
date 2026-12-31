"""Keeps every betting line the site sees, so projections can be tested against them later.
Reads the files the other scripts just wrote and only ever adds rows:
  data/history/{nfl,nba,cfb,cbb}_lines.csv   a new row each time a game's spread, total or moneyline changes before kickoff
  data/history/nfl_props.csv                 every sportsbook props pull (props.py replaces its own file each week)
The last row for a game before it starts is the closing line as far as this site knows. Uses no Odds API credits."""
import csv
import datetime as dt
import os
from zoneinfo import ZoneInfo

FILES = {"nfl": "data/games.csv", "nba": "data/nba/games.csv", "cfb": "data/cfb/games.csv", "cbb": "data/cbb/games.csv"}
LINES = ["spread_line", "total_line", "away_moneyline", "home_moneyline", "away_spread_odds", "home_spread_odds", "over_odds", "under_odds"]
COLS = ["saved_at", "game_id", "gameday", "gametime", "away_team", "home_team"] + LINES
OUT = "data/history"


def read(path):
    if not os.path.exists(path):
        return []
    with open(path, newline="", encoding="utf-8") as f:
        return list(csv.DictReader(f))


def add(path, cols, rows):
    new = not os.path.exists(path)
    with open(path, "a", newline="", encoding="utf-8") as f:
        w = csv.DictWriter(f, fieldnames=cols, extrasaction="ignore")
        if new:
            w.writeheader()
        w.writerows(rows)


def norm(v):
    """'3', '3.0' and 3 are the same line; blank and 'nan' are no line."""
    try:
        x = float(v)
        return "" if x != x else f"{x:g}"
    except (TypeError, ValueError):
        return ""


def started(g):
    """Kickoff has passed (times in the files are Eastern). A live or old line is not a pregame line."""
    try:
        t = dt.datetime.fromisoformat(f"{g['gameday']}T{g.get('gametime') or '23:59'}").replace(tzinfo=ZoneInfo("America/New_York"))
        return t <= dt.datetime.now(dt.timezone.utc)
    except ValueError:
        return False


def save_games(sport, path, now):
    out = f"{OUT}/{sport}_lines.csv"
    last = {r["game_id"]: [norm(r.get(c)) for c in LINES] for r in read(out)}
    rows = []
    for g in read(path):
        if g.get("status") not in ("upcoming", "scheduled") or started(g):
            continue
        vals = [norm(g.get(c)) for c in LINES]
        if any(vals) and vals != last.get(g["game_id"]):
            rows.append({**g, **dict(zip(LINES, vals)), "saved_at": now})
    if rows:
        add(out, COLS, rows)
    print(f"lines: {sport} {len(rows)} new or changed")


def save_props():
    rows, out = read("data/props.csv"), f"{OUT}/nfl_props.csv"
    if not rows:
        return
    seen = {(r["game_id"], r["player_id"], r["stat"], r["fetched_at"]) for r in read(out)}
    rows = [r for r in rows if (r["game_id"], r["player_id"], r["stat"], r["fetched_at"]) not in seen]
    if rows:
        add(out, list(rows[0]), rows)
    print(f"lines: nfl props {len(rows)} new")


if __name__ == "__main__":
    os.makedirs(OUT, exist_ok=True)
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ")
    for s, p in FILES.items():
        try:
            save_games(s, p, stamp)
        except Exception as err:  # one sport never blocks the rest
            print(f"lines: {s} skipped: {err}")
    save_props()
