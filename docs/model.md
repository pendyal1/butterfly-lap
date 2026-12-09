# How the model works

The question is local: what would need to change at one pit stop for one driver to be ahead of another at the end of a selected lap? The comparison uses lap-crossing timestamps. It doesn't estimate the exact order at the pit-exit line or simulate the rest of the race.

## Check the data first

The app loads the selected race and checks both drivers around the chosen stop. A comparison needs continuous, finite lap crossings and a dry, green-flag window. Wet running, unknown compounds, yellow flags and neutralizations block the analysis.

Pit-timing candidates stay within two laps of the recorded stop and between adjacent stops. Both the recorded and proposed stops must be complete by the comparison lap. Fitting needs at least six clean laps in each adjacent stint, including at least four training and two held-out observations. Effective stint slopes must be within ±0.75 seconds per lap, and held-out pace MAE must be no greater than 1.5 seconds.

These checks decide whether the app can run the calculation. They don't establish that the changed strategy would work in a real race. Pit duration can still be available when there isn't enough clean data for pit timing.

Every source snapshot has a checksum. The backend checks eligibility and parameters again before running a tool. If the underlying data changes, the selection needs to be reviewed again.

## Pit duration

The model subtracts the requested saving from the selected driver's recorded timestamps after the out-lap. Later pace and the rival's strategy stay fixed. The search uses bisection and returns a successful bound within 0.001 seconds.

In the Monza 2023 example, Leclerc's recorded gap to Sainz at the end of lap 24 is **+0.718 seconds**. Saving `s` seconds changes it to `0.718 − s`. To be 0.010 seconds ahead, the exact threshold is **0.728 seconds**; the search returns **0.728515625**, displayed as **0.729 seconds**.

OpenF1 records **23.9 seconds in the pit lane** for Leclerc's lap-20 stop. Stationary service time is missing. The calculation assumes a reduction in total pit-lane time, without assigning the saving to a particular part of the stop.

## Pit timing

The baseline fits clean lap pace separately for the stints before and after the stop:

`pace = intercept + effective_slope × tyre_age`

These slopes include the effects of fuel, traffic and tyres. They aren't isolated measurements of tyre degradation.

For each candidate lap, the model changes the tyre schedule, moves the measured excess time around the in/out laps and adds the pace difference to the recorded timestamps. Historical residuals stay on their original laps. Keeping the original stop therefore reproduces the recorded gap exactly. This is useful for checking the implementation, but doesn't independently prove that the alternate strategy is accurate.

The search checks every allowed integer lap, chooses the smallest absolute change and breaks equal-distance ties toward the earlier stop.

### Monza reference case

The fixed example compares Leclerc with Sainz using OpenF1 session **9157**, the race on **September 3, 2023**. Its raw observations and checksums are in [the manifest](../data/manifest.json). Its original calculation stays in `app/reference_model.py`, so changes to the general race pipeline don't silently change the benchmark.

| Fit | Training laps | Intercept | Effective slope |
| --- | --- | --- | --- |
| Leclerc medium | 6–14 | 86.049844 s | +0.061400 s/lap of tyre age |
| Leclerc hard | 25–34 | 85.784455 s | +0.031182 s/lap of tyre age |

The in/out-lap excess is about **3.939 + 20.058 seconds** relative to fitted clean pace. This is a different measurement from total pit-lane time. Moving the same total excess doesn't change the endpoint after both stops are complete; the tyre schedule and pace differences do.

The reference search tests laps **18–22**, with comparison laps **21–24**. At lap 24, stopping on lap **19** gives a gap of **−0.589 seconds**. Sainz keeps his recorded strategy. Held-out pace MAE is **0.333252 seconds** over nine laps; RMSE is **0.409970 seconds**. That error matters when interpreting a small gap.

## Comparing pace models

For eligible races outside the fixed example, the modeling specialist uses three tools: `fit_pace_regressions`, `backtest_pace_models` and `select_pace_model`. Each calls predefined Python code.

The candidates are the separate-stint linear model, ridge regression and ridge regression with compound-specific quadratic tyre-age terms. Ridge uses a fixed penalty of 10. Inputs include race lap, recorded tyre age, compound and driver. Weather and a prior-lap gap proxy are included only when training coverage reaches 95% and the input varies. Missing values use training-only medians.

Weather is joined to the most recent sample at or before lap start, with a maximum age of 180 seconds. The traffic proxy uses previous lap-crossing gaps, capped at 30 seconds. It doesn't measure physical separation. Fuel load isn't available.

Model selection uses chronological blocks between 60% and 80% of each qualifying stint. The final 20% of the selected driver's eligible race laps are reserved for the final test. Training uses earlier whole-field laps, with a one-lap embargo and a clock check that training observations finish before each test block starts. Feature selection and scaling are repeated within each fold.

A contextual model needs comparable folds, at least four selection and four final-test predictions, at least 5% lower selection MAE and supported tyre ages and pace for the proposed change. Final-test error doesn't choose the winner, although a disclosed 1.5-second MAE gate can reject it. After selection, the model is refitted to eligible historical observations. This is retrospective analysis.

The [current report](modeling-validation.json) shows why the comparison is useful. At 2021 Spain, quadratic ridge has final-test MAE **0.172 seconds**, compared with **0.182** for the baseline. At 2024 Monza, quadratic ridge wins selection but performs worse on the final test: **0.283 seconds**, compared with **0.191**. Linear ridge scores **0.151**, but choosing it after seeing that test would be tuning on the test set. More inputs don't guarantee a better answer.

The UI and export include model comparisons, selected features, missing inputs, fold boundaries and prediction errors. A 90% empirical pace band is calibrated on selection residuals and evaluated on the final test. The samples are small and dependent; this band doesn't describe confidence in the counterfactual gap.

## Sensitivity

The UI tests 400 scenarios with seed 4570. It varies the net-slope multiplier within the selected value ±0.5, clipped to [0, 2]; hard-compound pace within ±0.5 seconds per lap; pit loss within ±1 second; and checkpoint error with a standard deviation of 0.25 seconds. Pit-loss variation cancels once both stops are complete.

At the Monza minimum-duration threshold, roughly **47%** of these scenarios meet the target. At pit lap 19, roughly **90%** do. Those percentages describe the chosen assumptions. They aren't calibrated probabilities of success in a race. A low-degradation, slower-hard-tyre combination reverses the lap-19 conclusion.

## AI and replay

The coordinator checks `inspect_available_data` before choosing `search_pit_duration`, `search_pit_timing` or `unsupported_objective`. The server validates its arguments. The critic reviews computed evidence through a constrained response schema. A failed AI call produces a labeled fallback. Neither agent runs generated code or supplies the numerical result.

The replay is separate from the calculation. It uses recorded positions at up to 2 Hz within a window of at most 180 seconds. Display interpolation only spans gaps of up to two seconds. The running order uses the most recent update at or before the replay clock and shows its age. Missing positions aren't carried forward indefinitely.

The pit route follows recorded XY coordinates. Road width and elevation are schematic, including the Yas Marina underpass. Cars use the same recolored SF-26 geometry across seasons; selected cars are enlarged for visibility. Without WebGL, a 2D map preserves playback. Without recorded coordinates, the app shows an outline and a coverage message.

## Reports

- [Reference calculations](validation.json): zero-change checks, independent arithmetic, held-out errors and sensitivity results.
- [Historical ingestion](pipeline-validation.json): source snapshots, eligibility checks and searches across three seasons.
- [Pace-model comparison](modeling-validation.json): chronological splits, candidate results and final-test errors.
- [Recorded replay](replay-validation.json) and [pit routes](pit-route-validation.json): coverage, clocks and route checks across four sessions.
- [3D geometry](rendering-validation.json): mesh, normals, wheel regions, team materials, scale and heading checks.
- [Browser and live checks](browser-acceptance.md): current CI evidence and the earlier Vertex tests.

These reports check the implementation and document the available evidence. Independent cross-race validation of counterfactual outcomes remains open. Overtaking, changed traffic, rival reactions, tyre warm-up physics, fuel modeling, safety-car what-ifs and finishing-order prediction are outside the current model.
