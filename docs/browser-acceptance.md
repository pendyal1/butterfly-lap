# Live acceptance record

Verified against https://butterfly-lap-1027747864849.us-east1.run.app/ on November 30, 2026 (America/New_York).

| Scenario | Observed result |
| --- | --- |
| Public page and health | Page loads without sign-in; `/health` reports `status: ok` |
| Duration objective entered in the browser | Vertex returns the pit-duration tool with lap 24, 0.01 s margin and 2 s bound |
| Duration generator / tools / critic | 13 candidate tests; 400 seeded scenarios; real Vertex critic; displayed minimum 0.729 s |
| Slider Home | Gap +0.718 s, objective not met, chart and sensitivity update |
| Slider End | Gap −1.282 s, objective met, chart and sensitivity update |
| Pit-timing objective entered in the browser | Vertex selects the pit-timing tool, laps 18–22 and checkpoint 24 |
| Pit-timing generator / tools / critic | All 5 candidates checked; selects lap 19; −0.589 s gap; real Vertex critic |
| Timing sensitivity | 90% of assumed scenarios satisfy the target; low-degradation/slower-hard grid cell reverses the conclusion |
| Impossible 5 s lead / 2 s saving cap | Search reports None in bounds; two endpoint candidates checked; no extrapolation |
| External critic unavailable during impossible case | App explicitly displays the checklist and unavailable-critic label |
| Unsupported Hamilton / Abu Dhabi / weather request | Agent rejects unsupported scope and search remains disabled |

The live tests used the actual Vertex integration. `tests/browser/lab.spec.js` separately mocks only the planning transport so CI can test UI behavior and real Python tool execution without paid model calls or credentials. CI covers desktop and mobile dimensions independently; the browser's viewport override did not change the interactive tab's dimensions during the manual session, so that attempt is not counted as a mobile pass.
