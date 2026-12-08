# Matchup Lab

Betting and fantasy research for the NFL, laid out like an app with a sidebar (a bottom tab bar on phones):

- **Home**: every game for the week, grouped by day, with spread, moneyline and total. Tap a game for its research page: **Odds**, **Matchup** (offense vs defense ranks over the last 3, last 5 or full season), **Players** (starting QBs and top receivers/rushers with matchup grades), **Usage share** (target and carry share, overall or red zone) and **Game lines** (each team's ATS and over/under history, plus head to head).
- **Stats**: team stats and betting records, defense vs position, and player prop cards with hit rates.
- **Fantasy**: fantasy points each defense allows to QB/RB/WR/TE/K with every game log against it, and a player outlook with rest-of-season strength of schedule, week-by-week matchup difficulty, one week-by-week table for his whole season (played weeks with results, box scores, actual points and stats; upcoming weeks with matchups and projections), past players at his position vs each opponent, and weekly projections. Free NFL data from [nflverse](https://github.com/nflverse/nflverse-data), rebuilt automatically every Tuesday.

## What's in here

| File | What it does |
|---|---|
| `index.html` | The whole website: layout, styles, charts and tables. Edit this to change how it looks or what it shows. Pages are linked with addresses like `#home`, `#game/2026_08_TEN_CIN/odds`, `#stats/players`, `#fantasy` and `#trends`. |
| `pipeline.py` | Downloads the raw nflverse data and calculates everything (points allowed, ranks, averages). Edit this to add new stats. |
| `data/` | The CSV files the pipeline creates. The website reads these. |
| `.github/workflows/update-data.yml` | Tells GitHub to rerun the pipeline every Tuesday and save the new data. |

## Put it online (free, one time, about 10 minutes)

1. Make a free account at [github.com](https://github.com).
2. Click **+** (top right) → **New repository**. Name it `nfl-matchup-lab`, set it to **Public**, and click **Create repository**.
3. On the next page click **uploading an existing file**. Drag in everything from this folder **except** the `.github` folder (the web uploader skips hidden folders). Click **Commit changes**.
4. Add the auto-update file: click **Add file → Create new file**. For the name, type `.github/workflows/update-data.yml` (the slashes create the folders). Paste in the contents of that file from this folder, then **Commit changes**.
5. Turn on the website: **Settings → Pages**. Under "Branch" pick `main` and `/ (root)`, then **Save**. After a minute your site is live at `https://YOUR-USERNAME.github.io/nfl-matchup-lab/`.
6. Let the updater save data: **Settings → Actions → General → Workflow permissions** → choose **Read and write permissions** → **Save**.

## Updating the data

- **Automatic:** every Tuesday morning.
- **Manual:** go to the **Actions** tab → **Update NFL data** → **Run workflow**. The site updates a minute or two after it finishes.

## Editing

- **Small changes** (wording, colors, column names): open the file on GitHub, click the pencil icon, edit and commit. Colors are all at the top of `index.html` under `:root`.
- **Bigger changes:** use [VS Code](https://code.visualstudio.com) on your computer (or GitHub Desktop to sync files back and forth).

### Testing on your computer

Double-clicking `index.html` won't load the data (browsers block local file reads). Instead:

- **Easiest:** in VS Code install the **Live Server** extension, right-click `index.html` → **Open with Live Server**.
- **Or** with Python installed, run `python -m http.server` in this folder and open http://localhost:8000.

To rebuild the data yourself: install Python from [python.org](https://www.python.org/downloads/), then run `pip install pandas` and `python pipeline.py`.

## Notes

- Fantasy points come straight from nflverse. Half PPR = the average of standard and PPR.
- Kickers (nflverse leaves their fantasy points at 0) are scored the same in every format: FG under 40 yards = 3, 40–49 = 4, 50+ = 5, extra point = 1, missed FG or XP = −1. "Kicking pts" = 3 per FG + 1 per XP, the usual sportsbook kicker prop. Kickers show up in Defense vs position, the game Matchup tab, Players, Fantasy and box scores.
- Rank 1 = the defense that allows the most points to that position (best matchup to target).
- Betting lines come from the nflverse schedule (consensus lines, refreshed with each daily update), not live odds from your book.
- Fantasy projections = the player's points per game (65% season average, 35% last 5 games, leaning on last season early on) × how much each opponent allows to his position vs the league average, with a small home/road bump. They don't account for injuries or role changes.
- Players who changed teams show their most recent team.
- The season is detected automatically from the date (from August onward it uses the new season).

- Trends = hit rates for the standard sportsbook line steps closest to each player's median over his last 10 games, over and under, across H2H, last 3/5/10 and both seasons. Matchup grade comes from how much the opponent allows for that stat (A = easiest for the bet). No live odds, so check your book for the exact line and price.

## Combine Players

Tools → **Combine Players** (`#combine`, `combine.js`) works for every sport. Add up to 8 players, pick a stat, and see their combined average (Season, L10, L5, L3), next-game projection, median, floor/ceiling, hit rate over your line, a combined game log, and each player's next opponent with its defense rank vs his position (1st = toughest). **Played Together** only counts games where every player played (same date in basketball, same week in football); **All Games** adds up each player's own averages. Picks are saved in this browser.

## Sportsbook lines and odds (optional)

`props.py` pulls real player prop lines and odds from [The Odds API](https://the-odds-api.com) into `data/props.csv`, which the Trends tab uses for book lines, odds and the Edge sort. It only runs when the repo secret `ODDS_API_KEY` is set, and it pulls the whole week once, on the morning of the week's first game, to stay inside the free plan's 500 credits a month. To pull right away, run the "Update NFL data" workflow by hand with "Pull sportsbook props now" checked.

## NBA

Use the NFL / NBA buttons at the top of Home or Trends. `nba_pipeline.py` builds `data/nba/` every morning from SportsDataverse's free hoopR data (ESPN box scores and schedule): player game logs for this season and last, the schedule with records, defense vs position ranks for guards, forwards and centers, and team colors. Spreads, totals and moneylines come from ESPN's scoreboard when it has them. NBA Trends uses estimated lines (the half-point steps around each player's L10 median) for points, rebounds, assists, threes and the common combos.

## College football

Pick CFB with the buttons at the top of Home or Trends. `cfb_pipeline.py` builds `data/cfb/` every morning from SportsDataverse's free ESPN college football data: QB/RB/WR/TE game logs (this season, plus last season for returning players), the FBS schedule with AP ranks, records and lines (closing lines for finished games, ESPN's scoreboard for upcoming ones), defense vs position ranks for every FBS defense, and team colors. CFB Trends uses estimated lines, like NBA.

## College basketball

Pick CBB with the buttons at the top of Home, Totals or Trends. `cbb_pipeline.py` builds `data/cbb/` every morning from SportsDataverse's free hoopR men's college basketball data (ESPN box scores and schedule) plus lines from ESPN's scoreboard. There's no fantasy section for CBB.

- **Home**: each day's games with spread, moneyline, total and the model's projected total. Tap a game for **Odds**, **Totals**, **Matchup**, **Players** and **Game lines** (ATS and over/under history).
- **Totals**: the over/under board for a day (posted total vs the model's projection, pace, each team's O/U record and average game total), the model's track record, and a sortable over/under profile for every D1 team (home / away / neutral, conference / non-conference, last 5 / 10, 1st and 2nd half totals, pace, tempo / offense / defense ranks).
- **Trends**: player prop hit rates (points, rebounds, assists, threes and combos), same as NBA.

The projected total works like KenPom: each team gets a tempo (possessions per 40 minutes) and points per 100 possessions on offense and defense, adjusted for opponent and home court; early in the season it leans on last season. Projections are saved each morning so finished games can be graded.

Files: `totals.csv` (one row per team per game, this season and last: final total, closing total, O/U result and margin, halves, OT, possessions, efficiency, shooting volume), `games.csv` (schedule, lines, projections), `ratings.csv` (team ratings), `lines.csv` (every line pulled so far; the first few runs backfill last season's closing lines), `logs.csv`, `dvp.csv`, `teams.csv`.

## Skewed numbers (*)

Every defense vs position table marks a number with an orange `*` when one big game is carrying it: swapping the defense's biggest game at that position for a typical one (the median of its other games) would drop the per-game average by 15% or more, and that game was at least double the typical one. It needs 4+ games, and skips TD, INT, sack and red-zone stats (one play always swings those). Hover or tap the `*`, or open the "Skewed by one big game" list under the table, to see the game, the player and what the number would be without the outlier. It's worked out in the browser from the logs, so the pipelines didn't change.


## Editing the look and layout (no code)

Click **Edit site** at the bottom of any page (or add `?edit` to the address). A panel opens:

- **Clicking the page** (top of the panel): *Uses the site* (normal clicking), *Select & style*, or *Renames words*.
- **Selected** (*Select & style* mode): click anything on the page (a title, a button, a tile, the time bar under each game, a whole box) and change just that kind of piece: background / text / border color, size, spacing, width, border, corners, see-through, bold, italic, ALL CAPS, line-up, move it earlier or later among its neighbours, or delete it. *Select the part around it* climbs out to the bigger piece. Changes hit every piece like it (outlined in light blue); tick *Only on this page* and/or *Only for NFL* to narrow that.
- **Renames work for every version**: rename text that has a player, team, position, number or date in it (e.g. "Aaron Rodgers · QB · PIT" → "Aaron Rodgers (PIT QB)") and it changes that same kind of text for every player, team and game. The rename box shows each changing part; click one to keep only that exact one.
- **Look**: site name, colors, fonts, text size, corner roundness, spacing, page width, and a few presets.
- **Layout**: every box gets ↑ ↓ and Hide buttons in its corner. Hidden boxes, columns, tabs, styled/deleted pieces and re-ordered parts are listed here so you can edit, undo or bring them back.
- **Words**: turn on *Click to rename*, then click any title, tab, button, column header or note and type new words. Column headers and tab buttons can also be hidden from that popup. Turn it off to click around the site normally.
- **Publish**: *Publish to GitHub* saves your changes for everyone (needs a GitHub key, steps are in the panel). *Download file* gives you `site-config.json` to upload to the repo by hand instead.

Until you publish, your edits only show in your own browser. Everything is stored in `site-config.json`; the data updates never touch it. To undo everything, put `{}` in that file.

## Tools, Props screener, Compare, Injuries, Home dashboard

`tools.js` adds these pages (all sports):

- **Tools**: every page and tool as cards, with categories, a sport picker, search and favorites.
- **Props (screener)**: pick a position, stat and line; every player is ranked by projection minus the line, with L5/L10/season hit rates, the opponent's rank against that position and his average vs the 3 most similar defenses he's faced.
- **Compare & start/sit**: 2 to 4 players side by side with a start/sit call and the reasons.
- **Injuries**: NFL from Sleeper, NBA from the league's official report (both refreshed hourly by `injuries.py`), college from box-score absences. Tabs by position, one Defense tab.
- **Home**: quick tools, starred players, best matchups, your Sleeper team and Sleeper trending adds/drops.

Favorites, compare picks and your Sleeper username are saved in the browser you use.

## Explore, profiles, Tale Of The Tape, Shot Zones, Bet Slip

`views.js` adds these (all sports unless noted):

- **Explore** (side menu): simple layouts that sit on top of the full pages. **Quick Look** (one line per game with ▲ easy / ▼ tough position matchups; also at the top of Home), **Heatmap** (every defense vs every position), **Top Edges** (one angle per card), **Board** (player table with opp rank, L5 bars and + Add) and **Totals Board** (NBA/CBB, line vs projection).
- **Player profile** `#player/<sport>/<id>`: averages (season, L10, L5, L3, vs opponent), projection, estimated line and hit rate, the next defense vs his position, game log, and shot zones for NBA.
- **Team profile** `#team/<sport>/<team>`: record, points for/against, offense ranks, defense vs position, players, schedule, and shot zones for NBA.
- **Tale Of The Tape** `#tape/<sport>/<away>/<home>`: both teams side by side (defense, offense, players, results).
- **Shots** (NBA): where each defense gives up makes by zone (overall or to guards / forwards / centers), best spots on the next slate, and who shoots from where. Built daily by `nba_shots.py` from ESPN play-by-play into `data/nba/shot_team.csv` and `shot_player.csv`. ESPN's free data has no defender-distance tracking, so "Ast'd %" (share of makes that were assisted) stands in for open looks.
- **Search** at the top finds any player or team in the current sport. **Bet Slip** (bottom right) keeps picks in your browser and works out parlay odds from the prices you type in.

Every player name and team on these pages opens that profile.

## Player Edges and Totals Check

- **Player Edges** (player profiles, and the Matchup tab of every game): for each player, the 1–3 spots where a strong part of his game meets a soft spot in the defense. A stat counts when the defense ranks in the easiest ~28% against his position, he's in the top 40% of his position in it, and he isn't trending down. Also counted: a big jump vs the defenses most like this one, and (NBA) a shot zone where he makes 1+ per game at an above-league rate and the defense gives his position some of the most makes there. Players with no edge aren't listed.
- **Totals Check** (NBA and CBB Matchup tab, and the Totals Board): Ben's over rule, which needs both teams top 10 in offensive efficiency, bottom 10 in defensive efficiency and top 10 in possessions per game. The under is the mirror. CBB uses the top / bottom 10% (about 37 of 366) because a literal top 10 almost never happens. NBA efficiency and pace come from `data/nba/team_eff.csv`, built daily by `nba_shots.py`. Possessions = FGA + 0.44 × FTA − offensive rebounds + turnovers.

## My League (ESPN fantasy basketball)

The NBA Fantasy page can load your private ESPN league: My Team, Matchup, Waivers, Trade, Trade Finder and League tabs.

1. In this repo, go to **Settings → Secrets and variables → Actions** and add three secrets:
   `ESPN_S2` (the espn_s2 cookie), `ESPN_SWID` (the SWID cookie, braces included) and `ESPN_LEAGUE_ID`.
2. Go to **Actions → Update ESPN league → Run workflow**. After that it refreshes every 2 hours.

`espn_league.py` writes `data/nba/league/`. `league.js` builds the tabs. Projections and values come from
`nbaProjections()` / `nbaValues()` in `index.html`, scored with your league's own scoring settings.
Trade values count starters fully and bench players at half, so a trade that fills a thin position can help both teams.

## Lift Lab

`lift/` is a separate lifting tracker. Workouts are in `lift/data.json`; new ones are saved from the site using the same GitHub key as Edit mode.

## Notes

`notes.js` is the Notes and Fantasy Notes pages. Notes are saved in the browser, and sync only to a private repo (never this one).
