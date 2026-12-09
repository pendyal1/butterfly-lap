# Verification notes

## Current dashboard

[CI run 42](https://github.com/pendyal1/butterfly-lap/actions/runs/48228446772) checked app commit [`9dbbe9f`](https://github.com/pendyal1/butterfly-lap/commit/9dbbe9fc06d1d2f94b5291bf88c28466337bcc72). It finished on **December 8, 2026, Eastern time** (December 9 UTC). Every step passed.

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

## Live app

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

That run confirmed `gemini-3.8-flash` and Google Gen AI SDK `2.34.0`. Its [original CI run](https://github.com/pendyal1/butterfly-lap/actions/runs/46561139755) had 33 Python and 10 browser tests. Those counts describe that earlier version; they aren't the current suite totals.
