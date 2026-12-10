# Run and deploy

## Local setup

Follow the [README](../README.md#run-it-locally) with Python 3.12 and Node.js 22. `npm run build` bundles Three.js and the replay renderer into `static/scene-engine.bundle.js`. The bundle is generated and ignored by Git; it needs to be built on a fresh checkout.

`python -m app.server` serves the UI and API on port 8080. Set `PORT` to change it. The Monza example and numerical tools work without Vertex credentials. Loading historical races needs the providers to be reachable.

For natural-language questions and the critic, install `requirements.txt`, authenticate with `gcloud auth application-default login` and set `GOOGLE_CLOUD_PROJECT`. The default project in the source is the original deployment project, so set this explicitly for your own setup. The runtime identity needs permission to invoke the configured model through Vertex AI.

| Variable | Use |
| --- | --- |
| `GOOGLE_CLOUD_PROJECT` | Google Cloud project for Vertex AI. |
| `GOOGLE_CLOUD_LOCATION` | Vertex location; the deployed app uses `global`. |
| `GEMINI_MODEL` | Model ID; the deployed app uses `gemini-3.8-flash`. |
| `PORT` | Local HTTP port; defaults to `8080`. |
| `WHAT_IF_DATA_CACHE` | Historical data cache directory; defaults to `/tmp/what-if-data-v1`. |

The server reads environment variables directly. It doesn't load a `.env` file. Google credentials stay on the server.

## Checks

After installing dependencies and building the frontend:

```bash
python -m unittest discover -s tests -v
node --check static/app.js
node --check static/theme.js
node --check static/glass.js
npm run check:render
npx playwright install chromium
npm run test:browser
```

The browser suite starts its own server and creates synthetic source fixtures under `artifacts/test-data`. Leave port 8080 free. AI planning responses are mocked; searches use the real Python engine. `artifacts/` contains generated reports, screenshots and test data and is ignored by Git.

Run the external-source checks separately:

```bash
python scripts/check_race_sources.py
```

This writes reports and normalized source snapshots to `artifacts/source-validation`. It can take several minutes and depends on provider availability. It fails if no analytical session loads, fewer than two replays load, or the Abu Dhabi underpass check fails. Read each session's status as well as the overall exit status.

`python scripts/validate.py` reruns the Python suite and refreshes `docs/validation.json` for the fixed Monza benchmark. `python scripts/refresh_data.py` downloads a new benchmark snapshot. Only refresh that snapshot deliberately, then inspect the data diff and rerun validation. Live race selection uses separate session caches.

CI runs the full suite and saves screenshots, render checks, source reports and a Git bundle as artifacts for 14 days. The latest published evidence is linked in [the verification notes](browser-acceptance.md). Test counts in the README describe that recorded run.

## Cloud Run

The deployment targets service `what-if`, project `ieor-4570-f26-ap4839`, region `us-east1`. The app supports a Cloud Run HTTP function or the Docker container below. The console editor or the function command below can update it. For a normal source deployment, the repository also includes a Dockerfile that builds the frontend and runs `app.server`:

```bash
gcloud run deploy what-if --source . \
  --project your-project-id --region us-east1 \
  --service-account your-runtime-service-account \
  --min 0 --max 2 --concurrency 8 --cpu 1 --memory 512Mi --timeout 90 \
  --set-env-vars GOOGLE_CLOUD_PROJECT=your-project-id,GOOGLE_CLOUD_LOCATION=global,GEMINI_MODEL=gemini-3.8-flash
```

The runtime service account needs Vertex access. If the service should be public, grant `roles/run.invoker` to `allUsers` on that service. The current app uses service-scoped public invocation. After deploying, check the revision receiving traffic, open the app and request `/health`.

The [manual GitHub deployment workflow](../.github/workflows/deploy.yml) targets the original project. It needs Workload Identity Federation and repository variables `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` and `RUNTIME_SERVICE_ACCOUNT`. It doesn't deploy automatically on pushes. Configure federation for the intended repository and branch before using it. For another project, also change the workflow's project and health URL.

### Console function source

To package the same app for the inline editor:

```bash
npm ci
npm run build
python scripts/package_function.py
```

Use `artifacts/function/main.py` and `artifacts/function/requirements.txt`, Python 3.12 and entry point `what_if`. The generated loader embeds a checksummed source snapshot and expands it under `/tmp`. Binary fonts and PNGs are encoded separately so their bytes survive packaging.

The same package can be deployed from a terminal authenticated to the project:

```bash
gcloud run deploy what-if --source artifacts/function \
  --function what_if --base-image python312 \
  --project your-project-id --region us-east1 \
  --min 0 --max 2 --concurrency 8 --cpu 1 --memory 512Mi --timeout 90 \
  --update-env-vars GOOGLE_CLOUD_PROJECT=your-project-id,GOOGLE_CLOUD_LOCATION=global,GEMINI_MODEL=gemini-3.8-flash
```

The inline package fetches the display-car asset from a fixed GitHub commit and verifies its SHA-256 checksum. Docker serves that asset from the image. The original asset and attribution are listed in [data/car_asset.json](../data/car_asset.json).

## Operating limits

The deployed configuration uses 0 minimum instances, 2 maximum instances, 1 CPU, 512 MiB memory, concurrency 8 and a 90-second timeout.

Each process allows three AI workflows at once, 12 analytical requests per source address per 10 minutes and 100 per hour overall. Data and replay loading use a separate allowance of 60 requests per address per 10 minutes, with one ingestion and one replay load at a time. Request bodies are limited to 4 KiB and questions to 800 characters.

Analyses and slider results use a 128-entry, one-hour memory cache. Historical sessions are limited to 12 on disk and four in memory; pair contexts are limited to 32 in memory. These caches and counters reset with instances. They aren't shared quotas or a hard billing cap. The app doesn't store questions in a database or log their text. The example and slider calculations don't call the model.

Cloud Run, builds, storage and Vertex AI can incur charges. Check usage in the deployment project rather than relying on the app's rate limits as a cost estimate.
