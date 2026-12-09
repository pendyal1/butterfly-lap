# What if?

**Find the smallest modeled change to a race moment. Then challenge the conclusion.**

[Open the live lab](https://butterfly-lap-1027747864849.us-east1.run.app/) · [Public health endpoint](https://butterfly-lap-1027747864849.us-east1.run.app/health) · [Numerical validation](docs/validation.json)

What if? turns a narrow F1 question into a bounded, inspectable experiment. A Gemini agent interprets an objective, selects an analytical tool, and passes validated parameters to a deterministic Python engine. The interface makes the minimum change tangible through a branching timeline, a linked threshold slider, and an uncertainty envelope. A separate Gemini critic reviews the computed evidence. For dynamic pit-timing cases, a modeling specialist fits and backtests candidate pace models before the search.

The owner-directed identity combines handwritten “What” and “?” with red F1-inspired “if” lettering. The dark-only interface serves the white-handwriting transparent PNG locally, so the gradient shows around the lettering; the favicon uses the compact “if” motif. [Brand provenance](data/brand.json) records the assets and sources. This independent fan project retains its original `butterfly-lap` repository, service URL and internal data identifiers for reproducibility.

The interface follows a six-stage experiment: choose the moment, ask a question, approve the interpretation, follow the search, explore the result, then challenge it. Only one stage is visible and keyboard-reachable at a time. Completed choices stay accessible through a compact step trail; editing a question invalidates its plan and result, and changing the race resets later stages. The interactive 3D track and cars open automatically after driver selection; timing charts are an optional disclosure in the result stage. The final review shows one of assumptions, pace-model checks or source evidence at a time. An explicit example-result shortcut retains the frozen reference without claiming an agent has run. [Interaction rules](docs/user-journey.md) describe the transitions.

The earlier visual direction drew on [Outcrowd’s Investment Dashboard](https://dribbble.com/shots/26847991-Investment-Dashboard); the current progressive disclosure follows the owner’s The Receipts project. The dark glass finish retains its inspiration from [Roohi Koohi’s iOS Liquid glass effect](https://dribbble.com/shots/26303883-IOS-Liquid-glass-effect). A shared optical canvas bends the moving background through rounded tile bezels and lights each edge from the same environment. Muted F1 team colors crossfade over 18 seconds on 9/12-second paths. A pause control, reduced-motion and reduced-transparency preferences, adaptive rendering and CSS fallback preserve usability. [Material design and research](docs/glass-material.md) explains the approximation.

Russo One carries headings, Orbitron emphasizes timing values, and Titillium Web keeps controls, chart labels and evidence readable. The original font files are bundled locally with their SIL OFL licenses, so the site makes no runtime Google Fonts request. [Font provenance and checksums](data/fonts.json) identify every file.

The frozen regression benchmark is: **Charles Leclerc relative to Carlos Sainz at Monza in 2023**, around their medium-to-hard pit stops. The app compares common lap crossings, not an exact pit-exit coordinate or an alternate finishing order.

## Historical race pipeline · 2018 onward

Choose a season, a completed Grand Prix and a driver. The app loads observed pit stops, checks every rival against the selected local window, and automatically opens the nearest eligible comparison. Rival chips and the historical running-order table let you switch comparisons. Changing the stop rechecks eligibility. Missing or unsupported windows show specific reasons before AI execution. Enter an objective and click **Review my question** to make Gemini call `inspect_available_data` before choosing a numerical search.

The replay is a separate historical context layer. F1Archive supplies car coordinates, recorded track geometry, pit timestamps and running-order updates on one session clock. Playback is bounded to at most 180 seconds around an observed stop; coordinates are displayed at up to 2 Hz. The leaderboard uses the most recent source update at or before the replay time and exposes its age. Only display interpolation over gaps of at most two seconds is allowed; no location is carried forward indefinitely. The replay never shows invented alternate car trajectories. Use Play, the keyboard-accessible clock slider, pit entry/exit jumps, Orbit, Top view, Follow driver and View pit lane. A 2D map preserves the playback and leaderboard when WebGL is unavailable.

Every car uses the supplied **2026 Ferrari SF-26** geometry, recolored for its team. The selected driver and rival use full detail at 1.85× the field’s display size; other cars use a shared, vertex-clustered derivative with batched materials. The background cars preserve the source model’s proportions, four exposed wheels, wings and cockpit instead of using box proxies. Sponsor textures were removed, and driver/team labels identify the cars. The display chassis and livery are illustrative across all seasons, without historical chassis/sponsor accuracy. Main-track elevation is not measured. Pit entry, lane and exit ribbons are reconstructed from the selected stop’s recorded XY in that session, including historical layout changes. Missing coordinate spans over two seconds make the route unavailable rather than drawing a connecting road. Entry and exit timing lines have separate labels and colors. Yas Marina’s transverse pit-exit crossing is lowered beneath the opaque main-track ribbon, using schematic depth and ramps, with an explicit in-app disclosure and [F1’s circuit description](https://www.formula1.com/en/latest/article/abu-dhabi-grand-prix-helpful-information-when-visiting-the-yas-marina-circuit.2U0AuXq2kXyz6OBxk4iJOc). Field-wide observed pit windows prevent a car on the main-track bridge from being lowered into another driver’s tunnel route. All 40 geographic outlines from `bacinger/f1-circuits` are bundled as fallbacks; recorded session geometry takes priority. If recorded coordinates are unavailable, the app shows an outline and an explicit coverage message, without fabricated car locations or an instantaneous leaderboard. Model and track credits are visible in the app and in [`static/credits.html`](static/credits.html).

Calendars come from Jolpica. FastF1 loads laps, tyres, pit timing, weather and track status without telemetry. When FastF1 cannot load a recent archive, OpenF1 is a fallback from 2023 onward. F1Archive’s documented, read-only public API provides an additional fallback from 2018 onward; its nanosecond clocks are converted explicitly to seconds and its source fields are retained. No F1 login or paid external subscription is required. Provider outages and incomplete sessions are reported; no missing lap is interpolated into the engine.

For each selection the pipeline checks:

- Continuous, finite lap crossings for both drivers around the selected stop.
- Known track status and a dry, green-flag local window. Neutralized or wet windows are blocked.
- Adjacent observed stops, keeping candidate pit laps within ±2 laps and completing both stops by the checkpoint.
- For pit timing: at least six clean laps in each adjacent stint, with every fourth eligible lap held out before fitting (at least four training and two held-out laps per stint).
- Effective fitted slopes within ±0.75 s/lap and held-out clean-pace MAE no greater than 1.5 s. These are disclosed eligibility bounds, not proof of counterfactual accuracy.

Pit duration can remain available when clean-stint fitting is insufficient for pit timing. Each report includes supported capabilities, blocking reasons, source checksum, fit/holdout split and validation error. The backend enforces the report independently of Gemini.

Normalized sessions are cached in a bounded `/tmp` store (12 sessions on disk; 4 in memory); derived pair contexts are bounded to 32 in memory and can recover from the session snapshot after a cold start. Source IDs include a semantic data hash. Changed source data requires users to reload/review their selection. No database is required.

`app/reference_model.py` freezes the original independently checked Monza benchmark. `app/model.py` dispatches that benchmark or uses the generalized pair-specific engine. The benchmark’s published numbers below are not advertised as validation for every loaded race.

## The experience

1. Choose a race, driver, observed stop and eligible rival. Explore the recorded 3D track, cars and pit window.
2. Ask a supported what-if question, or choose the clearly labeled data-checked preset.
3. Review the interpreted objective, checkpoint, bounds and assumptions. Explicitly approve the search.
4. Follow actual tool events. On completion, choose **Explore the result**; an error keeps results locked and offers a route back to the plan.
5. Move the minimum-change slider and optionally reveal linked timing charts.
6. Test the assumptions, inspect the pace model or follow source evidence, one review view at a time. Return to the result without losing the explored intervention.

The reference analysis loads without an LLM call. Custom natural-language interpretation and the independent critic use **Gemini 3.8 Flash through Vertex AI**. Reference mode, unavailable critics and unsupported objectives are explicitly labeled.

![Desktop timeline, minimum-change control and sensitivity analysis](docs/screenshots/desktop.png)

[View the mobile screenshot](docs/screenshots/mobile.png). Browser evidence also captures the current dark glass material against the actual Python-backed app in reference mode.

The new replay acceptance loaded **20 recorded cars and 20 classification streams** for 2018 Monza (Hamilton, lap 28), 2021 Spain (Hamilton, lap 28) and 2024 Monza (Leclerc, lap 15). See [`docs/replay-validation.json`](docs/replay-validation.json). This verifies coverage, shared-clock joins and bounds; it does not measure coordinate accuracy against independent spatial ground truth.

![Interactive recorded pit window, team-colored cars and historical running order](docs/screenshots/replay-desktop.png)

The replay screenshot uses an explicitly synthetic browser fixture to make UI assertions reproducible. Real-source coverage is recorded separately in the validation report. [Pit-route acceptance](docs/pit-route-validation.json) additionally verifies 20 cars and classifications at 2024 Abu Dhabi (Norris, lap 26), resolves its exit crossing at source XY [4373.778, 2824.415], and checks the schematic underpass. All four checked sessions resolve a recorded pit route and exit merge. The source gives no surveyed tunnel elevation.

The 3D model also has a dedicated [geometry and rendering validation report](docs/rendering-validation.json). The pinned SF-26 asset faces +Z; a wrapper rotates it into the replay's -Z nose convention. An independent rear-light landmark checks alignment in eight movement directions. A stopped car keeps its last recorded approach heading. Checks cover finite vertices, unit normals, triangle indices, all four tyre quadrants, imported transforms, ground clearance, independent team colors and four hidden transparent overlays. Soft contact shading, closer labels and a surface beneath the recorded pit path improve grounding. These are display fixes; no historical coordinates or analytical race outcomes are changed. The background derivative has 36,153 triangles across two material batches, versus 272,038 triangles in the source. Checks also verify four wheel regions, preserved bounds, a focus/field scale ratio above 1.8, pit-height interpolation and main-track bridge isolation. Run `npm run check:render` after `npm ci`; desktop/mobile browser tests also exercise stationary headings, corners and missing-coordinate gaps.

## Architecture

```mermaid
flowchart TD
  UI["Objective and timeline"] --> G["Gemini generator on Vertex AI"]
  G --> V["Validated objective and tool registry"]
  V --> S["Deterministic Python search"]
  D["FastF1 / OpenF1 / F1Archive"] --> M["Modeling specialist + Python regressions"]
  V --> M
  M --> S
  S --> R["Seeded robustness analysis"]
  R --> C["Independent Gemini critic"]
  C --> UI
  R --> UI
```

The planner first calls `inspect_available_data`, receives the actual capability report, then makes a function call from `search_pit_duration`, `search_pit_timing` or `unsupported_objective`. The server validates every parameter again before execution. There is no general code executor, shell tool, `eval`, model-generated Python or model-generated finishing position.

The critic receives computed results and validation evidence and selects constrained challenge labels. Numerical conclusions and historical claims remain deterministic templates. A critic outage produces an explicit checklist fallback rather than a fabricated review.

**Stack:** FastF1 3.10.0, F1Archive/OpenF1/Jolpica HTTP adapters, Python 3.12, standard-library analytical engine and local HTTP server, Google Gen AI SDK, vanilla JavaScript, Three.js 0.180.0, SVG, CSS and Cloud Run. esbuild bundles the 3D renderer at build time; the browser loads no third-party runtime JavaScript. No external database is required. The same request dispatcher supports the Docker image and a Cloud Run HTTP function adapter.

## Modeling specialist and prediction tools

Dynamic pit-timing analyses now run a bounded specialist workflow: `fit_pace_regressions` → `backtest_pace_models` → `select_pace_model`. Each step is a real Gemini function call followed by predefined Python execution. Direct duration arithmetic does not need a pace regression; the frozen benchmark keeps its original model. Deterministic previews and specialist outages are explicitly labeled.

Three fixed candidates are compared: the existing separate-stint linear model, standardized ridge regression, and ridge with compound-specific quadratic tyre-age terms. Ridge uses fixed alpha 10, race lap as a progression proxy, actual observed tyre age, event-relative compounds, driver effects and, when sufficiently observed and variable, track temperature, air temperature, wind speed and prior-lap crossing gap. There is no measured fuel-load input. The small pivoted ridge solver has an independently calculated shrinkage fixture.

Weather joins use the last sample at or before lap start, at most 180 seconds old. Traffic uses the previous lap’s crossing timestamps, clipped to 30 seconds; it is not spatial separation. Optional inputs need 95% training coverage and variation; missing values use training-only medians. Feature selection and scaling are refitted inside every chronological fold. No model-generated code is executed.

Model-selection blocks lie between 60% and 80% of each qualifying stint. The final 20% of the selected driver’s eligible race laps form one final temporal test; every selection block ends before that test begins. Training includes only earlier whole-field laps, with a one-lap embargo and an actual session-clock check that every training observation ended before the test block began. A contextual model needs complete comparable folds, at least four selection and four test predictions, at least 5% lower selection MAE, and supported intervention tyre ages/pace. The final test is not used for tuning, but a disclosed 1.5-second MAE safety gate can reject a model. No independent cross-race or causal validation is claimed.

After selection, the race-specific model is refitted to all eligible historical observations. These are retrospective fits, not live forecasts. The UI shows selection/test MAE, features, missing inputs, forecast observations, fold boundaries, RMSE and empirical residual-band coverage. Prediction coefficients and full diagnostics are included in the JSON export. A 90% empirical lap-pace band is calibrated from selection residuals and evaluated on final-test laps; small, dependent samples mean it is not a counterfactual gap confidence interval. The existing scenario envelope remains an explicitly illustrative assumption analysis.

The chosen model drives the pit-timing search and slider. It changes tyre age and compound under the intervention while holding weather and the historical traffic proxy fixed. An unchanged stop still produces exact identity. Rival actions, overtaking, spatial traffic relocation and tyre warm-up physics remain outside the model.

The [published modeling validation](docs/modeling-validation.json) records fresh source snapshots checked in [CI](https://github.com/pendyal1/butterfly-lap/actions/runs/47564583453). With the fixed selection rule, 2021 Spain selected quadratic ridge: final-test MAE **0.172 s**, versus **0.182 s** for the simple comparator. At 2024 Monza the same family won selection but had worse final-test MAE: **0.283 s**, versus **0.191 s** for the baseline. The linear ridge candidate scored **0.151 s** on that test, but choosing it after seeing the test would be test-set tuning. The app exposes this mismatch; added variables and agents do not guarantee improvement. These small within-race samples are not evidence of a significant general accuracy gain.

**Try it:** select 2024 → Italian Grand Prix → Charles Leclerc → lap 15 → Carlos Sainz; eligibility and the recorded replay load automatically, choose the pit-timing suggestion, interpret, then run. Inspect the modeling specialist’s tool trace and the comparison panel even if no candidate achieves the requested order within bounds. The model may honestly retain the baseline.

## What the frozen benchmark model says

Positive gaps mean Leclerc crosses later than Sainz. Every objective requires a modeled lead of at least 0.01 s; a tie is not counted as success.

| Intervention | Supported range | Minimum at the default lap-24 checkpoint | Conditional outcome |
| --- | --- | --- | --- |
| Total pit-lane duration | 0–2 s saved | 0.728515625 s feasible search bound, displayed as approximately **0.729 s** | About 0.011 s earlier crossing |
| Pit timing | Integer laps 18–22 | **Lap 19**, one lap earlier than observed | 0.589 s earlier crossing |

These are answers to a mathematical model, not claims about what Ferrari definitely could or would have achieved.

### Direct duration model

At the end of lap 24 the observed timestamp gap is **+0.718 s**. Holding all subsequent actions and pace fixed, saving `s` seconds changes the gap to `0.718 − s`. The exact threshold for a 0.010 s lead is **0.728 s**. Bisection returns a feasible upper bound with a bracket width no larger than **0.001 s**.

OpenF1 has a **23.9 s total pit-lane duration** for Leclerc's lap-20 stop. Stationary service time is missing. The intervention is therefore an assumed reduction in total pit-lane time; it is not a claim that a wheel change could be shortened by that amount. The saving is applied after the observed out-lap, conservatively avoiding an invented distribution inside the pit lane.

### Simplified pit-timing model

The clean-pace fit is `intercept + effective_slope × tyre_age`, separately for medium and hard tyres. These are **net stint slopes**, confounded by fuel, traffic and tyre behavior:

| Fit | Training laps | Intercept | Effective slope |
| --- | --- | --- | --- |
| Leclerc medium | 6–14 | 86.049844 s | +0.061400 s/lap of age |
| Leclerc hard | 25–34 | 85.784455 s | +0.031182 s/lap of age |

For a candidate pit lap, the engine changes the medium/hard schedule, relocates the empirical in/out-lap excess, and adds the cumulative difference to observed crossing timestamps. Historical residuals remain on their original laps. This makes the observed stop an exact identity, while making the assumption about transferable residuals explicit.

The empirical in/out-lap excess is about **3.939 + 20.058 s** relative to fitted clean pace. This excess lap time is distinct from the measured pit-lane duration. Moving the same total excess does not change a checkpoint after both stops have completed; pace, tyre age and the extra old/new-tyre laps drive the endpoint difference.

The search checks every supported integer pit lap, minimizes absolute change from lap 20, and breaks equal-distance ties toward the earlier stop. Stops that would be incomplete at the selected checkpoint are excluded. Supported checkpoints are end laps **21–24**. Sainz keeps his observed stop and pace. No rival-reaction or traffic model is implemented.

## Validation

The [cross-season pipeline report](docs/pipeline-validation.json) records real ingestion for 2018 Monza (F1Archive), 2021 Spain (FastF1), and 2024 Monza (OpenF1). The tested 2018 Hamilton/Vettel stop is blocked by source-reported flags/rain; 2021 and 2024 support both tools, with held-out pace MAE **0.259 s** and **0.298 s** respectively. Availability is checked per selected stop; these are not blanket accuracy claims for a season.

The production acceptance also loaded 2021 Spain through F1Archive and checked Hamilton relative to Verstappen: first stop lap 28, checkpoint lap 32, observed gap **+1.658 s**, minimum saving about **1.669 s**, and held-out pace MAE **0.241 s**. The actual Gemini planner completed `inspect_available_data` before selecting that search. Provider-specific observations and fitting splits can produce different errors and are exposed in the report.


Run `python scripts/validate.py` to execute the tests and regenerate the published report.

| Check | Result |
| --- | --- |
| Model and API suite | **94 tests** (including regression fixtures, leakage checks, specialist tool orchestration, Flask adapters and exact binary font/PNG delivery; dependency-specific tests skip when dependencies are absent) |
| Automated desktop / mobile browser suite | **58 desktop/mobile tests**; current evidence is attached to the latest [validation workflow](https://github.com/pendyal1/butterfly-lap/actions/workflows/ci.yml) |
| Zero-change replay | **0.000 s maximum baseline error**; tolerance 0.001 s |
| Direct duration fixture | Independently calculated decimal timestamp gap and threshold agree |
| Pit-timing fixture | Independent medium/hard delta arithmetic agrees to 0.00001 s |
| Monotonicity | Larger duration savings strictly improve the modeled checkpoint gap |
| Impossible objectives | Explicit `impossible_within_bounds`, no extrapolated answer |
| Reproducible sampling | Identical seed and parameters produce identical scenario results |
| Held-out clean-lap pace MAE | **0.333252 s**, 9 laps |
| Held-out clean-lap pace RMSE | **0.409970 s** |
| Largest held-out absolute error | **0.637756 s** |
| Independent sum-versus-timestamp consistency | Maximum discrepancy **0.149 s** within checked laps |

Held-out laps are 16–18, 22–24 and 35–37; none are used in fitting. The identity baseline is exact by construction and **does not independently validate counterfactual accuracy**. The richer model's held-out error is material relative to the gap being analyzed. This is a retrospective analysis with off-window training data, not a real-time prediction system.

The browser suite has 58 desktop/mobile checks, including season/race/pair selection, a different stop and driver numbers, stale-result invalidation, and blocked neutralized windows. It covers objective entry, a mocked Vertex planning transport followed by the real Python search, SSE tool events, unsupported requests, keyboard sliders, linked charts, source evidence, the validation dialog, desktop and mobile layouts. Brand acceptance verifies actual local font loading and type roles, transparent dark PNG delivery, the if-only favicon, metadata, export filenames, focus return, unavailable-agent feedback and 44 px targets without document overflow at 320, 390 and 1440 px after fonts load. Journey acceptance covers stage isolation, explicit approval, delayed search completion, unsupported plans, failed-search recovery, navigation, progressive selection and invalidation. Dark-only checks cover stale light preferences, unchanged analysis state, contrast against the maximum interior radiance, result painting, separate result and assumption stages and honest trace navigation. Glass checks inspect actual PNG alpha pixels and clear margins, translucent surfaces, frame differences through the bezels, edge relighting while scrolling through a frozen environment, pause persistence, changing reduced-motion preferences and a WebGL-unavailable fallback. The earlier live interface was separately checked with real Vertex interpretation, 13 Python candidate evaluations, 400 seeded scenarios and a critic that marked the 0.729-second benchmark minimum fragile. Zero change reproduced the +0.718-second observed gap. Earlier live acceptance also exercised both intervention types and an impossible objective. External-model fallback remains labeled.

### Robustness assumptions

The app uses 400 draws with seed 4570. It samples a net-slope multiplier within selected value ±0.5, clipped to [0,2]; a hard-compound offset uniformly in ±0.5 s/lap; pit-loss variation uniformly in ±1 s; and an illustrative checkpoint error with standard deviation 0.25 s. These distributions are assumptions, not calibrated probabilities. Pit-loss variation cancels after both stops complete.

At the minimum-duration threshold, roughly **47% of the assumed scenarios** satisfy the requested lead. At pit lap 19, **90%** do. Neither figure is a real-world success probability. The sensitivity grid exposes a supported assumption combination that reverses the lap-19 conclusion.

## Data provenance

The frozen benchmark’s historical observations come from [OpenF1](https://openf1.org/docs/), session **9157**, the Italian Grand Prix race on **3 September 2023**. Files and SHA-256 hashes are listed in [data/manifest.json](data/manifest.json). The snapshot includes two full lap series, both drivers' pits and stints, race-control messages and weather. Incomplete lap-52 rows are excluded from computation; laps 1–51 remain available for validation.

The model uses UTC lap-start timestamps plus recorded lap durations, avoiding silent accumulated rounding drift. The selected race window has dry recorded weather and no recorded safety-car or red-flag intervention. The raw observations remain separate from simulated trajectories.

[OpenF1's access and usage notes](https://openf1.org/) describe free historical access from 2023 onward, educational and non-commercial fan uses, and appreciated attribution. This project is a non-commercial research demonstration. Data rights and trademarks remain with their owners. It is not affiliated with Formula 1, the FIA, Ferrari or OpenF1. Geographic outlines are MIT licensed; the supplied car is CC BY 4.0. Asset modifications and attribution appear in the app. Recorded coordinates remain approximate source observations.

To deliberately refresh the bounded snapshot, run `python scripts/refresh_data.py`, inspect the resulting diff, regenerate validation and rerun tests before deploying. The live app can now load completed races selected from the Jolpica calendar, using validated year/round identifiers. It never fetches arbitrary user-supplied URLs.

## Local setup

```bash
git clone https://github.com/pendyal1/butterfly-lap.git
cd butterfly-lap
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
gcloud auth application-default login
export GOOGLE_CLOUD_PROJECT=YOUR_GCP_PROJECT
export GOOGLE_CLOUD_LOCATION=global
export GEMINI_MODEL=gemini-3.8-flash
npm ci
npm run build
python -m app.server
```

Open `http://127.0.0.1:8080`. The deterministic reference and tests run without Google credentials or installed SDK dependencies. Natural-language interpretation needs Vertex access. No API key is shipped to the browser.

```bash
python -m unittest discover -s tests -v
node --check static/app.js
npm install
npx playwright install chromium
npm run test:browser
```

## Deployment and operating limits

The live service is **`butterfly-lap`**, region **`us-east1`**. It has request-based billing, 0 minimum instances, 2 maximum instances, 1 CPU, 512 MiB memory, concurrency 8 and a 90 s request timeout. Substitute your project and account for the placeholders below. The initial release used the Cloud console's HTTP-function editor. `scripts/package_function.py` embeds an immutable, checksummed snapshot of the same source into that editor's two-file format. It expands under the instance's temporary directory; no source is downloaded at runtime. The inline deployment retrieves only the immutable 4.4 MB display-car asset from a fixed GitHub commit and verifies its SHA-256 digest. Docker deployments serve that same asset from the image.

For the normal Docker-based source deployment:

```bash
gcloud run deploy butterfly-lap --source . \
  --project YOUR_GCP_PROJECT --region us-east1 \
  --account YOUR_GCP_ACCOUNT \
  --min 0 --max 2 --concurrency 8 --cpu 1 --memory 512Mi --timeout 90 \
  --set-env-vars GOOGLE_CLOUD_PROJECT=YOUR_GCP_PROJECT,GOOGLE_CLOUD_LOCATION=global,GEMINI_MODEL=gemini-3.8-flash
```

Public invocation uses a **service-scoped `roles/run.invoker` binding for `allUsers`**. The organization's Invoker IAM check remains enabled. No organization policy or billing configuration was changed. The runtime uses the project's pre-existing default compute identity and its existing permissions; no broad new project-level role was granted.

[The GitHub deployment workflow](.github/workflows/deploy.yml) validates the source, authenticates with Workload Identity Federation, and deploys only this service. It is manually dispatched and expects repository variables `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` and `RUNTIME_SERVICE_ACCOUNT`. Federated deployment identity configuration is an explicit prerequisite; it has not been enabled by copying credentials from another application. The runtime identity needs Vertex invocation permission; the deployment identity needs service deployment, build submission and permission to act as that runtime identity. Scope federation to this repository and branch.

Analyses are limited to 3 concurrent generator/critic workflows per process, 12 analytical requests per source address per 10 minutes and 100 per process per hour. Interactive data/replay requests have a separate limit of 60 per address per 10 minutes, so browsing does not consume the AI quota. One ingestion and one replay window can load concurrently per process. Request bodies are capped at 4 KiB; objective text at 800 characters; uncertainty at 1,000 draws, with 400 in the UI. Planning, reference results and slider explorations use a 128-entry, one-hour in-memory cache. Those limits reset on cold starts and **are not a hard billing cap**. Prompt text is not logged or stored in a database.

The maximum output budgets across coordinator, modeling specialist and critic total 12,096 tokens, with LOW thinking configured to leave room for complete structured output. At the [published Gemini 3.8 Flash introductory pricing](https://cloud.google.com/model-garden/pricing) checked November 30, 2026, $0.75 per million input and $3.75 per million output tokens, a typical uncached analysis is approximately **$0.02–$0.09** (three calls for duration/reference timing; up to six for dynamic pit timing), including an allowance for variable reasoning/output. The reference and sliders make no LLM calls. A light portfolio workload should be roughly a few dollars per month; build storage and shared Cloud Run free-tier usage can add cost. This is an estimate, not measured billing. Rates change, including the announced post-introductory pricing.

## Three exact demo walkthroughs

For the three numerical walkthroughs below, click **Explore an example result** first (or open `/?demo=1`). To demonstrate the race replay first, select **2024 → Italian Grand Prix → Charles Leclerc → lap 15**, keep the suggested Norris comparison, and try Follow driver, pit entry/exit and the clock slider. The checked snapshot gives a +1.127 s lap-19 baseline gap and a 1.138 s duration threshold. Interpret the prefilled objective and run the agent to reproduce it. Source snapshots can differ and are identified in the report.

**1. The fraction-of-a-second threshold (about 75 seconds)**

Enter: `How much shorter would Leclerc’s pit-lane time need to be to cross ahead of Sainz by the end of lap 24?` Choose **Review my question**, inspect the plan, then **Approve plan & start search**. When the search finishes, choose **Explore the result**. The minimum displays about **0.729 s shorter**. Press Home on the slider: the original **+0.718 s** gap returns. Press End: the modeled gap becomes **−1.282 s**. Snap back to the minimum and show why its uncertainty result is fragile.

**2. Move a lap, challenge the tyres (about 90 seconds)**

Enter: `Within laps 18–22, what is the smallest change to Leclerc’s pit lap that puts him ahead of Sainz at the end of lap 24?` Interpret and run. The exhaustive search selects **lap 19**, one lap earlier, with a modeled **−0.589 s** checkpoint gap. Move the slider to lap 20 to reproduce history. Return to lap 19 and inspect the grid: the low-degradation, slower-hard-tyre combination changes the sign. Open the validation dialog to show the **0.333 s held-out MAE**.

**3. Respect the boundary (about 60 seconds)**

Enter: `Find the smallest pit-lane time saving for Leclerc to cross at least 5 seconds ahead of Sainz at the end of lap 24, with at most 2 seconds saved.` Interpret and run. The answer is **None in bounds**. Then enter `Make Hamilton win the 2021 Abu Dhabi Grand Prix by changing the weather.` Interpretation rejects the unsupported race, driver and intervention. No invented result appears.

## Remaining limitations

- Season/race/pair selection from 2018 onward; analysis only for observed stops with eligible local windows. Coverage is per session, not a promise that every race loads.
- No reactive rivals, traffic relocation, overtaking, detailed tyre thermodynamics, fuel model, safety-car counterfactual or finishing-order simulation. Recorded replay is independent of the counterfactual engine; it is not a spatial alternate-race simulation.
- Effective degradation is not causally identified; uncertainty distributions are illustrative.
- Identity replay carries historical residuals into a changed strategy, which can fail after a different traffic encounter.
- Live LLM availability can vary; fallback is explicit. In-memory caches and rate counters are per instance.
- The deployment workflow requires federated identity configuration before its first automated production run.

Code is MIT licensed. Historical source data is excluded from the code license; see [NOTICE](NOTICE).
