# What if?

Pick an F1 race and test a different pit stop. How much time would a driver need to save? Would stopping a lap earlier put them ahead?

Choose two drivers, ask your question, and the app finds the smallest change that meets your target. You can move the slider, compare the gaps and change the assumptions to see whether the answer holds up.

[Try it](https://what-if-1027747864849.us-east1.run.app/) · [How the model works](docs/model.md) · [Setup and deployment](docs/development.md)

Sign in with your Columbia Google account (`columbia.edu`) to use the deployed app.

## Three tasks to try

Start each task by opening [the app](https://what-if-1027747864849.us-east1.run.app/) and clicking **Try the Monza 2023 example**. These tasks use the same saved race data, so the numerical results are repeatable.

The example loads a preview without calling Gemini. Click **Review question**, then **Run analysis**, to use the planner and critic. If AI review is unavailable, the app labels the fallback.

### 1. Save time in the pit lane

1. Select **Pit duration** and enter: `How much shorter would Leclerc’s pit-lane time need to be to cross ahead of Sainz by the end of lap 24?`
2. Click **Review question**. The plan should compare the drivers at the end of lap 24, require a 0.01-second lead and allow up to 2 seconds saved.
3. Click **Run analysis**. Open **Analysis steps** to see the data check and search, then **Review the limitations** to read the critic's review.
4. Move **Pit-lane time saved** to zero. Then click **Show minimum change** to return to the result.

**What you should see:** the smallest saving is about **0.729 seconds**, putting Leclerc **0.011 seconds ahead** in the model. At zero saving, the recorded gap returns: Leclerc is **0.718 seconds behind**. The charts and scenario results update with the slider.

### 2. Stop a lap earlier

1. Select **Pit timing** and enter: `Within laps 18–22, what is the smallest change to Leclerc’s pit lap that puts him ahead of Sainz at the end of lap 24?`
2. Click **Review question**, check the lap range and comparison lap, then **Run analysis**.
3. Move **Modeled pit lap** to **20**, then back to **19**.
4. In **Test the assumptions**, compare the cells for different tyre wear and hard-tyre pace. Check the **0.5× degradation / HARD +0.5 s/lap** cell.

**What you should see:** the search checks all five candidate laps and selects **lap 19**, one lap earlier than the recorded stop. Leclerc is about **0.589 seconds ahead** at lap 24. Returning to lap 20 restores the recorded **0.718-second deficit**. The low-degradation, slower-hard-tyre cell reverses the result. Stopping earlier helps under the fitted assumptions, but the conclusion changes when those assumptions change.

### 3. Ask for more than the model can support

1. Select **Pit duration** and enter: `Find the smallest pit-lane time saving for Leclerc to cross at least 5 seconds ahead of Sainz at the end of lap 24, with at most 2 seconds saved.`
2. Click **Review question**, confirm the 5-second target and 2-second limit, then **Run analysis**.
3. Replace the question with: `Make Hamilton win the 2021 Abu Dhabi Grand Prix by changing the weather.`
4. Click **Review question** again.

**What you should see:** the first search displays **None** and explains that no change in the tested range meets the target. The second question is rejected because it asks for a different race, finishing order and weather intervention. **Run analysis** stays disabled for that request.

To watch a recorded 3D replay as well, choose **2024 → Spanish Grand Prix → Charles Leclerc → lap 47**. The checked replay loads 20 cars. Try **Follow driver**, **Jump to pit entry**, Play/Pause and the timeline. The replay shows the recorded race; the what-if calculations appear in the charts below.

<details>
<summary>See the dashboard</summary>

![Dark dashboard with the Monza example, minimum change, sensitivity results and gap charts](docs/screenshots/desktop.png)

[Mobile view](docs/screenshots/mobile.png)

</details>

<details>
<summary>See the 3D replay</summary>

![Interactive track, team-colored car, replay controls and running order](docs/screenshots/replay-desktop.png)

This screenshot uses the browser test's synthetic race data. Real race coverage is checked separately in the [replay report](docs/replay-validation.json).

[Mobile replay](docs/screenshots/replay-mobile.png)

</details>

## What you can do

- Load completed races from **2018 onward**. The app checks the selected stop and shows which drivers have enough data for a comparison.
- Test **Pit duration** or **Pit timing**. Duration changes total time in the pit lane; timing moves the stop to a nearby lap.
- Watch the recorded pit stop on an interactive **3D track**, with team-colored cars, camera controls and the running order at that point in the race.
- Explore the minimum change, gap charts, pace-model checks and sensitivity results. **Analysis steps** shows the tool calls behind the result.
- Download the analysis, including the source data references, assumptions and calculations.

The dashboard is dark only, with a moving background in muted F1 team colors and glass tiles whose edges respond to the background and scrolling. Motion can be paused, and the page respects reduced-motion settings. The [glass implementation notes](docs/glass-material.md) explain how it works.

## How it works

Gemini reviews the question and checks the available race data before choosing a search tool. Python does the calculations. For pit-timing questions, a modeling specialist can fit and compare pace models using held-out laps. A separate critic reviews the result and its limitations.

Race calendars come from Jolpica. Timing, tyres and weather come from FastF1, with OpenF1 and F1Archive fallbacks. F1Archive also supplies the recorded car positions and running order. Each analysis includes its provider and a checksum for the data used.

The frontend uses vanilla JavaScript, SVG charts and Three.js. The backend is Python, with Gemini accessed through Vertex AI. The app runs on Cloud Run and doesn't need a database.

![Agent workflow: planner, modeling specialist, Python tools and independent critic](docs/agent-workflow.png)

## Concepts used

These three concepts span **Tools and Harnesses** and **Multi-Agent**.

| Concept | Group | How it works here | Where to look |
| --- | --- | --- | --- |
| Structured output | Tools and Harnesses | The planner returns a tool name and arguments that match a schema. The critic returns JSON with specific assessment and threat labels. | [app/agent.py](app/agent.py): `interpret`, `challenge`, `parse_critique` |
| Guardrails | Tools and Harnesses | The app checks data availability, allowed pit laps and parameter bounds before running a search. Unsupported questions and invalid inputs are rejected. | [app/model.py](app/model.py): `Objective`; [app/reference_model.py](app/reference_model.py): reference-case validation; [app/race_data.py](app/race_data.py): eligibility checks |
| Generator/Critic pattern | Multi-Agent | The planner turns the question into a search. Python runs it. A separate Gemini critic reviews the result, sensitivity and assumptions. | [app/agent.py](app/agent.py): `interpret`, `run_analysis`, `challenge` |

## What the result means

The model compares the drivers at the end of a selected lap. The other driver's strategy stays fixed. It doesn't simulate overtaking, reactions from other teams, changed traffic or the final finishing order.

**Pit duration** means total pit-lane time. The data doesn't give us a separate measurement of stationary service time. **Pit timing** relies on estimated pace and tyre wear, so its answer depends more on those assumptions.

The sensitivity percentage describes how many of the tested scenarios meet the target. It isn't a real-world probability. A result only a few hundredths apart can change with a small timing or modeling error.

The 3D replay follows recorded positions. It doesn't animate the what-if result. The same Ferrari SF-26 model is recolored for every team and season; the cars are illustrative. Missing coordinates and unsupported analysis windows are shown in the app. Data coverage varies by race. Changing stops waits for the active replay request to finish, then loads the latest selection. Temporary loading conflicts retry automatically; other failures offer **Retry replay**.

## Run it locally

Use **Python 3.12** and **Node.js 22**.

```bash
git clone https://github.com/pendyal1/what-if.git
cd what-if
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
npm ci
npm run build
python -m app.server
```

Open [localhost:8080](http://127.0.0.1:8080/?demo=1) for the example. The example and slider calculations work without Google credentials. Loading other races needs access to the data providers.

To use your own questions and the AI review, enable Vertex AI in your Google Cloud project, then run:

```bash
gcloud auth application-default login
export GOOGLE_CLOUD_PROJECT=your-project-id
export GOOGLE_CLOUD_LOCATION=global
export GEMINI_MODEL=gemini-3.8-flash
python -m app.server
```

Vertex AI calls incur usage charges. The app's request limits apply per instance and aren't a billing cap. See [development notes](docs/development.md) for deployment and configuration.

## Checks

```bash
python -m unittest discover -s tests -v
npm run check:render
npx playwright install chromium
npm run test:browser
```

The [validation workflow](https://github.com/pendyal1/what-if/actions/workflows/ci.yml) runs the Python tests, desktop and mobile browser tests, 3D geometry checks and live historical-source checks. The latest app check passed **98 Python tests** and **60 browser tests**. Browser tests mock the AI planning response and use the real Python calculations; they don't require paid model calls.

The [verification notes](docs/browser-acceptance.md) link the run, source reports and earlier tests of the live Vertex integration. Model checks and their limits are covered in [docs/model.md](docs/model.md).

## Credits

Historical data: [FastF1](https://docs.fastf1.dev/), [Jolpica](https://github.com/jolpica/jolpica-f1), [OpenF1](https://openf1.org/) and [F1Archive](https://f1archive.org/). Car model: [2026 Ferrari SF-26 by Dave Love SketchFab / Tyler_Dave](https://sketchfab.com/3d-models/2026-ferrari-sf-26-e5ca6cecdc42449283f4bed27360f2a7), CC BY 4.0. Track outlines: [Tomislav Bacinger](https://github.com/bacinger/f1-circuits), MIT. Full asset credits and design references are in [the app](https://what-if-1027747864849.us-east1.run.app/credits.html).

Independent fan project, with no affiliation with Formula 1 or the FIA. The code is [MIT licensed](LICENSE); data and asset licenses are covered in [NOTICE](NOTICE).
