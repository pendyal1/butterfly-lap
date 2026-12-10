# Verification notes

## Columbia sign-in

On **December 10, 2026, Eastern time**, revision **`what-if-00002-zrb`** became ready and received **100% of traffic**. IAP is enabled. Its access policy grants `roles/iap.httpsResourceAccessor` to `domain:columbia.edu`. The service's only invoker binding is the IAP service agent; there is no `allUsers` or `allAuthenticatedUsers` binding.

The live site showed Google's account chooser. Signing in with a Columbia account opened the dashboard, and the Monza example loaded its **0.729-second** saving and **0.011-second** lead through the protected API. Signed-out requests to the page, `/health` and `/api/catalog?year=2024` on both Cloud Run hostnames redirected to Google sign-in.

The old `butterfly-lap` service is paused with manual scaling set to zero. Its health URL returned **503** when checked before this authentication change. The migration checks below describe the app before IAP was enabled.

## What if? service migration

On **December 10, 2026, Eastern time**, the repository was renamed to [pendyal1/what-if](https://github.com/pendyal1/what-if). App commit [`e30a1bb`](https://github.com/pendyal1/what-if/commit/e30a1bbec549223dc113d8958e77e9dd89cf1347) was deployed from the Dockerfile as Cloud Run revision **`what-if-00001-8vl`**, receiving **100% of traffic**. The canonical app is [what-if-1027747864849.us-east1.run.app](https://what-if-1027747864849.us-east1.run.app/).

Before IAP was enabled, the public health endpoint reported service `what-if`, model `gemini-3.8-flash` and Google Gen AI SDK `2.34.0`. A live Monza question completed Gemini planning, the numerical search, 400 scenario checks and AI critique. The duration result remained **0.729 seconds saved** and **0.011 seconds ahead**. The 3D display-car download from the renamed repository was checked against its pinned SHA-256 digest.

[CI run 46](https://github.com/pendyal1/what-if/actions/runs/48614205530) passed **98 Python tests** with no skips, **30 desktop and 30 mobile browser tests**, the frontend build, rendering checks and live historical-source checks. The new live URL also loaded **20 cars** for Spain 2024, Leclerc, pit lap 47; Follow driver and Play/Pause worked. Earlier evidence below retains the service and revision names used at the time.


## Replay loading fix

[CI run 45](https://github.com/pendyal1/what-if/actions/runs/48234928867) checked app commit [`0363504`](https://github.com/pendyal1/what-if/commit/0363504aacd990863d8e4149a8fa17fff92553f0) on **December 9, 2026, Eastern time**. All **98 Python tests** and **60 browser tests** passed, along with the frontend build, rendering and historical-source checks.

New regression tests hold one replay request open while the user changes stops repeatedly. They check that only the latest queued stop loads and an old response cannot restore the wrong replay. Other tests cover automatic recovery from a busy replay slot, an explicit retry after a loading limit, and keeping the replay available when a comparison lookup fails. Server tests check overlapping requests, quota accounting and slot release after rejected requests.

Replay loading now starts independently of the analytical comparison. The browser keeps one replay request in flight, skips superseded selections and retries a temporary `replay_busy` response for up to 90 seconds. A rate limit or another failure shows **Retry replay**. Race, rival and comparison requests use a separate queue with the same latest-selection check and retry temporary `race_busy` responses. Busy responses don't consume the data-loading quota. Changing only the comparison driver doesn't fetch the positions again.

## Live replay check

Revision **`butterfly-lap-00026-pg6`** received **100% of traffic** on December 9, 2026, Eastern time. The deployed package came from the same app commit checked in run 45. The source snapshot was compared before deployment; its compressed payload matched after normalizing the platform-specific gzip header byte.

The live check used **2024 Spain → Charles Leclerc → lap 47 → Carlos Sainz**, the selection that had become stuck with an “Another replay is loading” message. It loaded **20 recorded cars**, detailed WebGL models, the pit route and running order. Rapid changes between laps 24 and 47 finished with lap 47 selected, a ready analytical preview and working playback. The retry control stayed hidden after success. Play/Pause, Follow driver, the pit-entry jump and timeline seeking were also checked during the fix.

## Dashboard and screenshot baseline

[CI run 42](https://github.com/pendyal1/what-if/actions/runs/48228446772) checked app commit [`9dbbe9f`](https://github.com/pendyal1/what-if/commit/9dbbe9fc06d1d2f94b5291bf88c28466337bcc72). It finished on **December 8, 2026, Eastern time** (December 9 UTC). Every step passed.

| Check | Result |
| --- | --- |
| Python model, data, agent and API tests | 94 passed, no skips |
| Browser tests | 25 desktop and 25 mobile passed |
| Frontend | Syntax checks, dependency installation and build passed |
| 3D rendering | Geometry, material, heading, wheel and pit-height checks passed |
| Historical ingestion | 2018 Monza, 2021 Spain and 2024 Monza loaded |
| Recorded replays | Four sessions loaded, each with 20 cars and 20 classification streams |
| Abu Dhabi pit exit | Recorded XY and schematic underpass checks passed |

The browser suite covers race and driver selection, blocked windows, question entry, searches, linked sliders and charts, source evidence, model comparisons and the replay. It also checks dark-only behavior, local fonts and transparent logos, background motion, edge relighting on scroll, pause persistence, reduced motion, WebGL fallback, keyboard controls and narrow layouts.

Browser tests mock the AI planning response and exercise the real Python calculations. Replay UI tests use an explicitly synthetic fixture. The separate source checks load historical data from the providers. They check coverage, clocks and bounds; they don't establish spatial ground truth or accuracy of an alternate race outcome.

The source check loaded the 2018 Monza session but correctly blocked its selected analysis window because of source-reported flags and rain. The 2021 Spain and 2024 Monza selections supported both analytical tools. Read [pipeline-validation.json](pipeline-validation.json) for each selection's status.

The screenshots in [screenshots/](screenshots/) come from this run. `desktop.png` and `mobile.png` show the Monza timing example; `replay-desktop.png` and `replay-mobile.png` show the synthetic replay fixture. The previous light-mode screenshots were removed after the app became dark only.

Full logs and generated source snapshots are attached to the run as `butterfly-lap-browser-evidence` and expire after 14 days. The checked reports and screenshots are retained in Git.

## Earlier dashboard deployment

The dashboard and copy update was deployed as revision **`butterfly-lap-00024-6zp`**, with all traffic routed to that revision when checked on **December 8, 2026, Eastern time**. The browser check confirmed the updated wording, the unchanged Monza duration result and the 47% scenario explanation. The page remains a dark dashboard with the recorded 3D replay beside the question panel.

These are deployment observations, separate from the automated tests above. Check Cloud Run for the current revision after any later deployment.

## Earlier Vertex checks

The original live acceptance ran on **November 30, 2026, Eastern time**, using the real Vertex integration at the [public app](https://butterfly-lap-1027747864849.us-east1.run.app/).

| Scenario | Observed result |
| --- | --- |
| Page and `/health` | Public page loaded; health reported `status: ok` |
| Duration question | Planner chose pit duration, lap 24, 0.01 s lead and a 2 s saving limit |
| Duration analysis | 13 candidate evaluations, 400 scenarios and a real critic response; minimum displayed as 0.729 s |
| Slider at zero / maximum | Recorded gap +0.718 s / estimated gap −1.282 s |
| Pit-timing analysis | Five laps checked; lap 19 selected with a −0.589 s gap |
| Timing sensitivity | 90% of assumed scenarios met the target; a grid cell reversed the conclusion |
| Impossible 5 s lead with a 2 s saving limit | No solution in the tested range |
| Critic unavailable in that case | Explicit unavailable label and checklist fallback |
| Unsupported weather / finishing-order request | Rejected, with search disabled |

That run confirmed `gemini-3.8-flash` and Google Gen AI SDK `2.34.0`. Its [original CI run](https://github.com/pendyal1/what-if/actions/runs/46561139755) had 33 Python and 10 browser tests. Those counts describe that earlier version; they aren't the current suite totals.
