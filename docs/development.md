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

The live app is service `what-if`, project `ieor-4570-f26-ap4839`, region `us-east1`: [open What if?](https://what-if-1027747864849.us-east1.run.app/). It is deployed from the repository Dockerfile, which builds the frontend and runs `app.server`. The optional function package below can also deploy the same app.

```bash
gcloud run deploy what-if --source . \
  --project your-project-id --region us-east1 \
  --service-account your-runtime-service-account \
  --min 0 --max 2 --concurrency 8 --cpu 1 --memory 512Mi --timeout 90 \
  --iap --no-allow-unauthenticated \
  --set-env-vars GOOGLE_CLOUD_PROJECT=your-project-id,GOOGLE_CLOUD_LOCATION=global,GEMINI_MODEL=gemini-3.8-flash
```

The runtime service account needs Vertex access. The deployed app requires Columbia Google sign-in through Identity-Aware Proxy (IAP). Its IAP policy grants `roles/iap.httpsResourceAccessor` to `domain:columbia.edu`. The IAP service agent has `roles/run.invoker`; `allUsers` and `allAuthenticatedUsers` do not.

For a new service, enable IAP and set its access policy in Cloud Run → Security → Edit policy. The `--iap` flag enables the sign-in gate; the domain policy decides who can enter. Keep both deployment flags above so later releases retain authentication.

After deploying, check that the new revision is ready and receives traffic. Open the app signed out: it should redirect to Google sign-in, including for `/health` and API requests. Then sign in with a Columbia account and load the Monza example. `/health` is protected too, so an anonymous health request should not return the app's JSON. Cloud Run's container startup checks run separately from this browser authentication.

### Continuous deployment from GitHub

The Cloud Build trigger `what-if-main` in `us-east1` uses [cloudbuild.yaml](../cloudbuild.yaml) for pushes to `main` in `pendyal1/what-if`. The GitHub repository is connected and the trigger is enabled. [Open the trigger](https://console.cloud.google.com/cloud-build/triggers;region=us-east1/edit/28e845b1-2158-42b4-b53c-4fc5522ef41c?project=ieor-4570-f26-ap4839). The dedicated build identity `what-if-deployer@ieor-4570-f26-ap4839.iam.gserviceaccount.com` has the following resource-scoped grants. No service-account key is needed.

| Grant | Resource scope |
| --- | --- |
| Cloud Run Developer (`roles/run.developer`) | The existing `what-if` service in `us-east1` only |
| Artifact Registry Writer (`roles/artifactregistry.writer`) | The dedicated Docker repository `what-if-deployments` in `us-east1` only |
| Service Account User (`roles/iam.serviceAccountUser`) | Existing runtime identity `1027747864849-compute@developer.gserviceaccount.com` only |
| Logs Writer (`roles/logging.logWriter`) | Project `ieor-4570-f26-ap4839` |

Each build installs the Python dependencies and runs the unit suite, checks and builds the frontend, checks the 3D geometry, then builds and pushes a Docker image tagged with the Git commit SHA. Deployment updates only the image and source labels of the existing `what-if` Cloud Run service. It retains the runtime identity, environment variables, scaling and authentication settings. The build refuses to deploy if IAP is disabled or public access is present. Post-deployment checks verify readiness, the retained environment and identity, the absence of public invoker bindings, and the Google sign-in redirect. The IAP policy continues to control Columbia access; the build identity cannot edit that policy.

Use the Cloud Build trigger's build history to inspect deployments. The deployed revision has a `commit-sha` label to identify its source. A failed test or build stops before deployment. The separate GitHub validation workflow continues to run the broader browser and live-source suite.

The [manual GitHub deployment workflow](../.github/workflows/deploy.yml) remains an optional recovery path. It needs Workload Identity Federation and repository variables `WIF_PROVIDER`, `DEPLOY_SERVICE_ACCOUNT` and `RUNTIME_SERVICE_ACCOUNT`; it is not the automatic deployment path. For another project, change the project, service, image repository, runtime identity and health URL in the build configuration, then configure a separate trigger.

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
  --iap --no-allow-unauthenticated \
  --update-env-vars GOOGLE_CLOUD_PROJECT=your-project-id,GOOGLE_CLOUD_LOCATION=global,GEMINI_MODEL=gemini-3.8-flash
```

The inline package fetches the display-car asset from a fixed GitHub commit and verifies its SHA-256 checksum. Docker serves that asset from the image. The original asset and attribution are listed in [data/car_asset.json](../data/car_asset.json).

## Operating limits

The deployed configuration uses 0 minimum instances, 2 maximum instances, 1 CPU, 512 MiB memory, concurrency 8 and a 90-second timeout.

Each process allows three AI workflows at once, 12 uncached AI requests per signed-in user per 10 minutes and 100 per hour overall. The protected deployment verifies the IAP assertion's signature, issuer, audience and expiry and hashes its subject for quota accounting. It never uses unsigned email or forwarded-IP headers. The expected audience for this service is `/projects/1027747864849/locations/us-east1/services/what-if`; set `WHAT_IF_IAP_AUDIENCE` explicitly for another IAP deployment. Local runs without IAP configuration use the direct peer address.

Cached question reviews and completed analyses, preset analyses, sliders, invalid requests and requests rejected because all workflow slots are occupied do not spend AI allowance. Failed AI attempts still count because upstream work may have incurred cost. A genuine limit returns its user/service scope and wait in seconds, plus `Retry-After`. The UI retries short capacity conflicts up to three times, but never automatically repeats an accepted stream or a quota-limited request. A failed question review disables the previous plan.

Data and replay loading use a separate allowance of 60 requests per user per 10 minutes, with one ingestion and one replay load at a time. Request bodies are limited to 4 KiB and questions to 800 characters.

Plans, successfully reviewed analyses and slider results share a 128-entry, one-hour memory cache. AI reviews that failed are not cached as completed analyses, so another attempt can recover. Historical sessions are limited to 12 on disk and four in memory; pair contexts are limited to 32 in memory. These caches and counters reset with instances. They aren't shared quotas or a hard billing cap. Logs record rate-limit scope and wait without questions, identity tokens or user identifiers. The app doesn't store questions in a database or log their text. The example and slider calculations don't call the model.

Cloud Run, builds, storage and Vertex AI can incur charges. Check usage in the deployment project rather than relying on the app's rate limits as a cost estimate.
