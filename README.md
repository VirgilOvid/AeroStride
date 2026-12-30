# AeroStride

Android running alpha and browser preview, based on [Aero 0.5.5](https://github.com/VirgilOvid/AeroStride/commit/8825298a56bff060cc9c84188eab24d59866adbe).
AeroStride uses its own application ID, app.aero.stride. The cycling project's signing keys, release workflows and update feeds stay separate.

## Run the app

Use Node 24, a JDK 21 installation and Android SDK 37 for the native build.

```sh
npm ci
npm run dev
```

The React browser client shows a demo with sample history. Open Today to compare the recommended session and available alternatives. In Library, choose Custom to enter a session. Use Calendar to review the schedule or progress. Plan saves a race date, availability, preferred long days and weekly limit. Browser previews advance timed steps and accept manual laps on measured steps. They never add an activity to Progress.

```sh
npm test
npm run demo
npm run build
npm run test:ui
cd android
./gradlew :app:assembleDebug
```

Set CHROMIUM_PATH for the UI tests if Chrome is outside /usr/bin/google-chrome. The debug APK is in android/app/build/outputs/apk/debug. Each main build uploads a short-lived private test artifact. Debug builds from fresh runners can have different signing keys. Preserve local run data before replacing an installation.

## What to test on Android

1. Open Today and set up a personal run. Check the amounts and recovery before starting. Choose an optional paired Bluetooth heart rate sensor and grant precise location when ready.
2. Check timed intervals, distance intervals, pause, resume, manual lap and notification controls. Lock the screen during a repetition. Compare the trace and cue timing with a known reference.
3. Reopen an interrupted recording and verify the last committed step. End the run, save its summary to Progress and check that it appears only once.
4. Import a single-segment GPX file locally. Test the elevation cursor and attach the outline. Sample loops and freehand sketches are illustrations only.

## Phase 1 boundaries

| Area | Available | Pending |
| --- | --- | --- |
| Planning | Provisional intake, unit conversion, 4–30 week calendar, one manual slot per day, checks on known amounts | Reviewed workout catalog, automatic progression, goal feasibility, multiple slots and revisions |
| Recording | Android foreground service, local journal, GPS, optional paired BLE heart rate, recent pace and interval cues | Device verification, calibrated motion fallback in the host, high-rate timing, iOS |
| Routes | Local GPX outline, incremental recorded trace and isolated routing client with mocked tests | Authenticated directions service, basemaps, route matching and GPX export |
| Progress | Local activity summaries and uncertainty flags | Accounts, cross-device sync, in-app journal removal and forecasts |

No analytics or cloud sync. Library sessions and suggested choices use development fixtures. Only manually entered sessions start an outdoor recording. The weekly check uses known fixed distances and durations. Review mixed workouts yourself before starting.

See the [UI contract](docs/UI-contract.md) and [roadmap](docs/roadmap.csv).
