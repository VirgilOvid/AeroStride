# AeroStride UI handoff

The public entry point is [core/index.ts](../core/index.ts). The UI can render a
recording now from the fixtures below. The Android module is a native library.
The [React host](../mobile/main.tsx) connects through [StrideRecorder](../android/app/src/main/java/app/aero/stride/StrideRecorder.java). iOS is pending.

## Try a paused interval

Run this from the repository root with Node 24 using `node --input-type=module`.
The JSON files are synthetic and contain no live credentials or coordinates.

```js
import {compile, recording} from './core/index.ts'
import workout from './examples/mixed.json' with {type:'json'}
import paused from './examples/paused.json' with {type:'json'}

const {steps, wire} = compile(workout, {fixtures:true})
console.log(recording(paused, steps))
```

This yields step 2 of 9, halfway through the first 400 m, with 200 m remaining.
The next step is a 90 s walk. Active time is 10 min 50 s and distance is 1.4 km.
Heart rate is absent. The available controls are resume and stop.

The same [mixed workout](../examples/mixed.json) drives `npm run demo`.
It has 600 s easy, four 400 m work bouts with three 90 s walks, and 480 s easy.
A 15 s pause, incomplete disk write and simulated process restart leave the
completed replay at 29 min 10 s, 4.3 km and nine distinct transitions. These
totals depend on the simulated speeds. A different runner will see different totals.

## State and controls

Use [RunStatus](../core/recording.ts) as the native snapshot shape. Keep the
original compiled steps with each recording. Match the session UUID before
applying updates and ignore older or repeated revisions of that session.
After recovery accept a fresh initial snapshot even if the revision is unchanged.
Leave timekeeping, distance and cues to the native recorder.

| Field from recording() | Meaning |
| --- | --- |
| state | active, paused, finished or ended-early |
| commands | Allowed actions for the current state. Stop ends a session. Lap advances the current step manually. |
| current, next | Expanded steps with phase and target. Either can be null. |
| stepNumber, stepCount | One-based step position and total. Position becomes null on completion. |
| remaining | Value and unit in seconds or metres, or null once complete |
| activeSeconds, metres | Cumulative active time and accepted distance |
| estimatedMetres, unmeasuredSeconds | Cumulative uncertainty. Avoid pace extrapolation over gaps. |
| heartBpm | Missing or stale is null. Do not display zero. |

A stopped session may have ended early. Use `activity(status, localStartDate, slotId)`
only for a stopped recording with positive active time. Its id is the recorder
UUID. The optional sessionId on the resulting activity is the planned calendar
slot. Reuse both IDs on retry. Call `progress(rows, firstDay, lastDay)` over
one owner's records. Dates are inclusive. A manual lap advances structure
without certifying that the distance or effort was achieved.

## Onboarding and planning

- Call `goal({metres:5000, secPerKm:300})` for a 25 minute 5K. Time, pace and speed are optional. Ask for correction if supplied targets disagree.
- Use local YYYY-MM-DD dates, Monday-first minutes per day and zero-based long days. Omit history when it is unknown. An empty array means a known empty history.
- Use `intake()` for provisional evidence and the opening ceiling. Verified event level and tolerance review come from reviewed evidence. Keep goal speed separate.
- `calendar(event, weeks)` returns the exact pre-race dates. It does not prescribe workouts.
- Use `runningPlan(today, plan, activities, agenda)` for date-level recommendations, alternatives, reasons and flags. See [running engine](Running-engine.md). Use the same card for Today and the recorder. Library and Calendar open previews.
- For `conflicts()`, pass the full proposal with offset-bearing start times, the runner's time zone and completed running only. Use the opening ceiling for initial weekly limits. Collect explicit review for missing or out-of-window exposure evidence.
- `choices()` accepts an already ranked pool of same-intent candidates. Hide null alternatives. Present conflicts when no candidate fits. A rest day or blocked lock cannot silently become a substitute.
- Only enable fixtures in development. Production needs a trusted catalog of approved versions and review of candidate eligibility.

## Android host integration

The module is `:recorder` under [android](../android). It uses API 26+.
Start from a visible activity after confirmation and precise location permission.
Motion permission enables the step detector when available. Request Bluetooth
connect permission for an optional selected belt where required. Handle
notification permission in the host. Keep account selection and permission
checks in the trusted host. Never accept an arbitrary owner from web content.

```java
Intent intent = new Intent(this, AndroidRunService.class)
    .setAction(AndroidRunService.NEW)
    .putExtra("owner", ownerId.toString())
    .putExtra("session", recordingId.toString())
    .putExtra("wire", wire);
startForegroundService(intent);
```

Use UUIDs for both IDs. Persist them and the start date before launching.
Optional extras are belt (selected address string) and stepMetres (calibrated
double, omitted when unknown). For recovery, reuse the IDs with
`AndroidRunService.RECOVER` and omit wire. An interrupted session returns paused.
Bind in the same process to `AndroidRunService.Local`. Read `snapshot()` and
`issue()` and call `action(recordingId, command)`. A null snapshot means no
status yet. Clear state on owner change. The plugin serializes the Java records for the TypeScript client, which polls every 500 ms and fetches trace points by offset. The service remains the time source.

Recording works locally without routing or a belt. The journal saves usable BPM,
not full R–R streams. The server routing module is deliberately separate.
Never bundle its key in the app. The current quota counters are process-local.
Live route rendering, provider consent and physical-device validation are pending.
