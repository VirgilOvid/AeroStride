# AeroStride

Android running alpha and browser preview, based on [Aero 0.5.5](https://github.com/VirgilOvid/AeroStride/commit/8825298a56bff060cc9c84188eab24d59866adbe).
AeroStride uses its own application ID, app.aero.stride. The cycling project's signing keys, release workflows and update feeds stay separate.

## Alpha 6 development

See [Android signing and map keys](docs/Alpha-6.md) and the [Railway deployment handoff](docs/Railway.md). The debug build has its own app ID, app.aero.stride.alpha6. A signed release uses the permanent ID, app.aero.stride. The permanent signer is owner-controlled and the routing key stays in Railway.

## Alpha 5 onboarding

See [first launch and account connections](docs/Alpha-5.md). Use the Plan tab to create, edit, pause, resume, switch or end a plan. Use Calendar to skip, move or swap sessions. Previously saved plans are preserved. Clearing a plan leaves recorded runs intact.

## Running plans

See the [running engine](docs/Running-engine.md) for workout selection, the research behind it, an example 10K plan and current limits. The [handoff review](docs/handoff/review.md) traces all 76 source entries.

## Run the app

Use Node 24, a JDK 21 installation and Android SDK 37 for the native build.

```sh
npm ci
npm run dev
```

The React browser client starts with an empty profile. Append `?demo=1` in a fresh browser profile for sample history. Open Today to compare the recommended session and available alternatives. In Library, choose Custom to enter a session. Use Calendar to review the schedule or progress. Plan saves a race date, availability, preferred long days and weekly limit. Browser previews advance timed steps and accept manual laps on measured steps. They never add an activity to Progress.

```sh
npm test
npm run demo
npm run build
npm run test:ui
cd android
./gradlew :app:assembleDebug
```

Set CHROMIUM_PATH for the UI tests if Chrome is outside /usr/bin/google-chrome. The debug APK is in android/app/build/outputs/apk/debug. Each main build uploads a short-lived private test artifact. Debug builds from fresh runners can have different signing keys. Preserve local run data before replacing an installation.

## Outdoor recorder

Open **Today → Set up outdoor run** for a continuous timed run, or choose repeats. Use **Open outdoor recorder → Setup** to find a paired belt, set an optional work pace or heart-rate cap, and choose screen and map options. Grant precise location for outdoor recording. Activity recognition enables cadence on phones with a step detector.

- Swipe between HUD, Map + Stats and Splits. Tap the large value to change the main metric. Steps opens the sequence. The sun button switches to daylight mode.
- Lap / Next ends a step early. During a single continuous run or the last step, + Lap records a marker and keeps the timer running. The notification also marks a lap without changing the workout.
- Hold the lock strip for two seconds. Hold again to unlock. Pause, then hold End for 1.2 seconds. Review the summary and save to Progress. Expand a saved run for its laps.
- GPS trace, lap markers and activity summaries stay local. Street tiles are opt-in. When enabled, the map loads visible tiles from [OpenStreetMap](https://www.openstreetmap.org/copyright), exposing the viewed area and IP address. A route imported before alpha 4 needs reimporting for geographic alignment.
- GPX or routed elevation supports an approximate grade around the closest route segment and climb cues. Estimated GAP uses the ratio of flat to graded running cost from [Minetti et al.](https://doi.org/10.1152/japplphysiol.01177.2001). Steep grades beyond ±20%, an unmatched position, walks and missing elevation disable it. This estimate assumes the planned direction and can be unreliable at crossings. The pace gauge and split comparisons always use raw pace. No inferred HR zones, remaining energy or belt battery are displayed.

## What to test on Android

1. Open Today and set up a personal run. Check the amounts and recovery before starting. Choose an optional paired Bluetooth heart rate sensor and grant precise location when ready.
2. Check timed intervals, distance intervals, pause, resume, manual lap and notification controls. Lock the screen during a repetition. Compare the trace and cue timing with a known reference.
3. Reopen an interrupted recording and verify the last committed step. End the run, save its summary to Progress and check that it appears only once.
4. Import a single-segment GPX file locally. Test the elevation cursor and attach the outline. Test a GPS start and manually placed geographic pins. Enable online maps only when needed.

## Phase 1 boundaries

| Area | Available | Pending |
| --- | --- | --- |
| Planning | Provisional intake, unit conversion, 4–30 week calendar, running catalog, event-specific suggestions, time and mileage estimates, substitutions and one manual slot per day | Field validation, verified event performances, goal feasibility, multiple slots and revisions |
| Recording | Android foreground service, local journal, GPS, optional paired BLE heart rate, recent pace and interval cues | Device verification, calibrated motion fallback in the host, high-rate timing, iOS |
| Routes | GPX overlay, recorded trace, optional street tiles, course profile, Google map planner and authenticated routing service | Provider deployment, live device verification of course matching and GPX export |
| Progress | Local activity summaries and uncertainty flags | Cross-device plan sync, in-app journal removal and forecasts |

No analytics or automatic cloud sync. Optional account access, recent activity import and coaching are described above. On Android, start a suggested session from Today or enter a personal run. Library and Calendar previews cannot create recordings. Mixed sessions have estimated budgets. Review time and distance before starting.

See the [UI contract](docs/UI-contract.md) and [roadmap](docs/roadmap.csv).
