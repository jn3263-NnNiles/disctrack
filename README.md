# DiscTrack

[Play DiscTrack online](https://disctrack-ultimate.jn3263.chatgpt.site)

DiscTrack is a browser-based Ultimate Frisbee arcade and training log. It combines timing-based gameplay, tactical passing decisions, and statistics for tracking real-world throwing practice. The project was inspired by Ultimate Frisbee and the challenge of making sports training more engaging through video games.

## Arcade modes

| Mode | Goal | Rules |
| --- | --- | --- |
| Universe Point | Break a 14–14 tie | Complete three passes. One turnover ends the match. |
| Combo Rush | Make seven catches in 35 seconds | Consecutive catches multiply points up to 5×. A miss resets the combo and costs four seconds. The run continues until the clock expires or you end it. |
| Playbook | Reach the end zone | A safe cut advances one zone. A deep shot can skip a zone with a narrower power and catch window. The second turnover ends the drive. |
| Throw Lab | Complete three practice catches | The target moves more slowly, the release window is wider, and players can retry without a defender or timer. |

Rookie difficulty highlights where to lead the next pass. Pro has faster cutters and a tighter release window. The optional wind challenge changes the disc's trajectory and displays the direction of the wind. The last-throw panel helps players understand the power, aim, and result of their pass.

The moving receiver, defender, power meter, disc arc, flight trail, catch markers, scoreboard, and original synthesized sound effects help communicate the game state. Reduced-motion preferences disable the flight trail and expanding catch ring.

## Controls

| Action | Keyboard | Mouse or touch |
| --- | --- | --- |
| Aim | Up and Down keys | Point or tap on the field, or use the aim buttons |
| Throw | Hold Space, then release inside the lime power window | Hold the throw button, then release |
| Choose a Playbook route | 1 for a safe cut, 2 for a deep shot | Select a route under the field |
| Pause or resume | Escape | Use the Pause or Resume button |

Enable or mute game audio using the page header. Audio starts after the first interaction with the play button. The Copy mode link button makes it easy to share a particular arcade mode.

## Training log

- Open **Training log** and choose Precision Ladder, Sideline Challenge, or Deep Shot.
- Select Forehand, Backhand, or Hammer and mark the landing position. Undo removes the last unsaved throw.
- Save a session to keep its accuracy, points, and individual throw data.
- View accuracy by throw type. The accuracy summary excludes demo sessions.
- Export CSV to download one row per saved throw, including the session date, drill, throw type, hit or miss, normalized landing position, and demo flag.

Arcade scores, recent matches, training sessions, and sound preferences are stored in the browser on the current device. They do not require a server database. Playing the hosted site and opening a local copy use different browser storage.

## Run locally

From the repository directory:

```sh
python3 -m http.server 8765 --directory dist
```

Open [http://localhost:8765](http://localhost:8765). The website uses plain HTML, CSS, JavaScript, Canvas, and Web Audio. There is no dependency installation or build step.

| File | Purpose |
| --- | --- |
| `dist/index.html` | Arcade and training page structure |
| `dist/arcade.js` | Game rules, state, animation, controls, and arcade records |
| `dist/sound.js` | Original synthesized sound effects and mute preference |
| `dist/app.js` | Training drills, scores, history, statistics, and CSV export |
| `dist/arcade.css` and `dist/style.css` | Responsive arcade and training layouts |
| `.openai/hosting.json` | OpenAI Sites hosting configuration |
| `PROMPTS.md` | Nine reconstructed development prompts with verified commits |

## Development history

The project started as a throw tracker, then grew into an arcade game and added distinct game modes and sound. Nine additional development rounds followed. Each round was committed individually and pushed to the OpenAI Sites Git repository.

| Round | Commit | Improvement |
| --- | --- | --- |
| 1 | `8fb0ff1` | Throw Lab |
| 2 | `1706284` | Pause and resume |
| 3 | `1cbe741` | Last-throw feedback |
| 4 | `05b6ec9` | Crosswind challenge |
| 5 | `60d3ef7` | Disc trails and catch markers |
| 6 | `6ecd5fc` | Recent match history |
| 7 | `b4da33e` | Accuracy by throw type |
| 8 | `0efe290` | CSV export |
| 9 | `691fee2` | Direct links to arcade modes |

This README and the prompt log are included in a separate documentation commit.

## Verification

The final code passed JavaScript syntax checks and focused automated tests of pause/resume, unlimited Throw Lab retries, wind compensation, Combo Rush scoring, Playbook routes, saved match records, direct links, training hit rates, and CSV output.
