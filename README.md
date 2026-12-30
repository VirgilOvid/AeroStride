# AeroStride

A standalone running project for Aero. Phase 1 is headless. The Android recorder uses
`app.aero.stride`. The upstream cycling application is preserved in [the original
commit](https://github.com/VirgilOvid/AeroStride/commit/8825298a56bff060cc9c84188eab24d59866adbe). Its signing, update
feeds and release workflows are excluded from this branch.

Use Node 24 and JDK 21. No npm dependencies, API keys or network are needed for replay.

```sh
npm test
npm run demo
```

The demo passes a TypeScript workout to the Java engine, interrupts a simulated
run and reopens its journal. Synthetic data only. No consumer app or medical
recommendation is included. See [the revised roadmap](docs/roadmap.csv).

## Phase 1 alpha

Start with the [UI contract](docs/UI-contract.md) and [example snapshots](examples).
The first milestone is an interrupted mixed run on Android. The checks run strict
TypeScript validation, replay the Java engine and build the recorder debug library
with Gradle. A passing build alone cannot establish on-device behavior.

| Area | Implemented | Still open |
| --- | --- | --- |
| Intake | Unit conversions, provisional track, weekly ceiling and doubles gates | Full questionnaire, evidence review, confirmation and goal feasibility |
| Workout and calendar | Versioned compiler, 4–30 week date windows, proposed schedule checks and filtered alternatives | Approved workout catalog, individual progression, calendar edits and durable revisions |
| Recording | Foreground service, local journal, mixed intervals, manual laps, GPS and bounded step fallback, optional BLE HR | Host integration, high-rate sensor timing, calibration, strap selection, field tests and iOS |
| Routes | Local recorded points and isolated server-side directions client with mock responses | Authenticated proxy, shared quota storage, saved routes, GPX, live maps and provider verification |
| Progress | Activity deduplication, completed slots and confidence flags | Account sync, reconciliation across providers, consent controls, trends and forecasts |

No remote training or telemetry service is enabled. Keep real athlete data out of
examples and test runs. Do not enable automatic prescription from the design fixtures.
