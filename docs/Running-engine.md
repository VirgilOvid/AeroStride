# AeroStride running engine · alpha 3

Today and Calendar use the same [planner](../core/running.ts) and [workout catalog](../core/catalog.ts). The catalog can hold many kinds of demanding sessions while a typical calendar has few. Library search accepts a handoff ID, title, focus, format or coaching cue. The six focus buttons open filtered browsing. A tap cannot turn a planned rest day into a recommendation.

## How to inspect a plan

Use the browser sample for a 10K. Look at the phase above each week and tap a run to preview the steps. Change the event in Plan and leave the history alone to see the effect of distance. Goal time and display units do not determine working intensity. The Android starting profile has a 5K completion goal, three days and no structured work until edited. Existing saved settings take precedence.

With the 30 December 2026 test date, the example uses 42 km/week of recent running, four days per week, a 16 km longest run and a Sunday long day. The 84 pre-race dates include 28 easy runs, nine long runs, eight sessions with faster work including strides and 39 days off. These are session counts. They do not measure time in physiological zones.

| Week | Example 10K plan | Other running that week |
| --- | --- | --- |
| 1 | Foundation | Two easy runs, a long outing and a recovery jog |
| 4 | Cutback | Three easy runs |
| 5 | Continuous progression through easy, steady and controlled effort | Easy, long and recovery runs |
| 6 | Continuous fartlek with steady floats | Two easy runs and a long run |
| 7 | Unbroken 20-minute tempo inside an easy start and finish | Two easy runs and a long run |
| 9 | Three miles as separate mile reps, with a three-minute jog between reps | Two easy runs and a long run |
| 10 | Three kilometres at 10K effort, broken into kilometre segments linked by steady 500 m floats | Two easy runs and a long run |
| 12 | Easy running and a few short, relaxed strides | Two short easy runs, then rest before the race |

For the same history, a mile goal uses relaxed 200s and 300s, 3K uses 400s, and 5K uses 800s and 400s. Half marathon work includes a sustained 5 km at current half effort. Marathon work includes continuous and progressive marathon rhythm. A 10-mile event uses the half-marathon family. Other custom distances use the nearest configured training family by band. These examples describe one fixture, never a prescribed progression for every runner.

## Selection and tradeoffs

1. Count backward from race day to get all 4–30 weeks. Reserve actual activities and explicit manual sessions first. Preserve unavailable dates, one session per day and the day before the race. The date planner uses local days. The separate conflicts API is for sessions with exact timestamps and time zones.
2. Use running evidence and the questionnaire. A requested finish cannot increase level. A verified event result is needed above level 3. The current mobile client has no trusted result importer. Incomplete sessions consume mileage and constrain recovery. An uncertain distance blocks automatic additions that calendar week. Only reliable completed sessions supply planning speeds. A walking or returning runner gets time on feet and walking breaks. A repeatable completion history can unlock the next bridge. An empty or zero declared baseline needs a mileage review before progressing beyond the initial jogs.
3. Allocate long days and quality sessions before filling easy days. The alpha reserves at most one long day and one faster day per rolling week, separated by at least three calendar days. A progressive long run consumes both. Structured running requires opt-in and recent running history. Hills require familiar terrain. Allow a quieter week during a longer build. Reduce the volume budget ahead of the event. Give a short, underprepared marathon request a foundation option and a later-date warning.
4. Fit the session to both the plan week and the Monday–Sunday mileage budget. Reserve time for measured steps using a slower estimate and distance for timed steps using a faster estimate. The median recent speed is a budgeting input. It never becomes a race pace target. Keep the exact time and distance totals separate in the UI. Avoid prescribing a distance above 110% of recent reliable single-run exposure. A starter without that baseline gets a provisional time-based option. Future weeks without comparable evidence in the preceding 30 days remain provisional. Replan after a recording, date change or edit. A planned run cannot establish tolerance.
5. Choose up to two distinct substitutions. Limit estimated distance, duration, faster work and effort. Prioritize the same focus. An explicitly labeled easier run can replace lost quality or endurance. It earns no credit for the original dose. Never manufacture a second choice to fill the screen.

## What was reviewed

The [original entries](handoff/workouts.csv) and [crosswalk](handoff/crosswalk.csv) are editorial inputs. The [row-level review](handoff/review.md) records the implemented versions. The 76 source IDs keep both track bounds. A row becomes one concrete version, a set of separate sessions or a reference. Additional coverage consists of 64 entries, including distinct time and distance choices for plain easy and long runs. The 140 entries represent far fewer distinct physiological stimuli.

| Access | Handoff | Added | Meaning |
| --- | ---: | ---: | --- |
| Plan candidate | 37 | 64 | The alpha can consider this version after individual checks. |
| Preview only | 24 | 0 | Rehearse a structure without prescribing or recording it. Includes technique work, harder combinations and higher-volume threshold sessions. |
| Coach review | 15 | 0 | Reference only. Includes maximal tests, specialist plyometrics, doubles and high-load race rehearsals. |

The word approved in the compiler is an application flag for an eligible alpha version. It does not represent independent coaching or medical approval.

- The compiler totals actual steps. RUN-NS-04 has a 10-minute warm-up, five six-minute efforts, four one-minute jogs and a 12-minute easy finish. It takes 56 minutes. RUN-NS-03 takes 61. Neither receives time padding.
- Walking, recovery jogging, easy downhill returns, active floats and continuous changes of effort use different step targets. The compiler can include the last recovery when the walk or float completes the pattern. Otherwise recovery occurs only between reps. Miles are 1,609.344 metres. A 1,600 m rep remains distinct.
- RUN-VO2-06 exposes three independent previews. RUN-BASE-04 and the three double rows preserve two separate sessions apiece. RUN-DRL-05 stays descriptive because a jump count cannot be measured by GPS. Drill passes require a marked surface and coaching review before live use.
- The two supplied printable PDFs were identical. Their beginner and intermediate schedules helped check variety and spacing. The other chart describes one key session per week and has inconsistent week-seven instructions. Neither its race predictor nor its weekly doses feed the algorithm.

## Evidence and limits

| Evidence | Application and limitation |
| --- | --- |
| [NHS beginner plan](https://www.nhs.uk/better-health/get-active/get-running-with-couch-to-5k/couch-to-5k-running-plan/) and [Boston Athletic Association 10K plans](https://www.baa.org/races/boston-10k/info-for-athletes/b-a-a-10k-training/) | Practical examples of walk breaks, rest, easy mileage, long outings and selective faster work. They are examples of coaching practice. |
| [Haugen et al. on distance runners](https://pubmed.ncbi.nlm.nih.gov/35362850/) and [middle-distance preparation](https://pubmed.ncbi.nlm.nih.gov/34021488/) | Event specificity and changing emphasis over a season. Elite training volume and doubles require separate judgement. |
| [Analysis of 151,813 marathon performances](https://pubmed.ncbi.nlm.nih.gov/39616560/) and [individual participant meta-analysis of intensity distribution](https://pubmed.ncbi.nlm.nih.gov/39888556/) | Much of the additional training in faster marathon groups was easy running. Observational associations cannot set an individual dose. There is no universal fixed zone split here. |
| [Interval protocols and oxygen exposure](https://pubmed.ncbi.nlm.nih.gov/42237396/) and [running D′ balance validation](https://pubmed.ncbi.nlm.nih.gov/40132598/) | Acute oxygen exposure is one outcome. Preserve short speed work, aerobic intervals, sustained tempo and continuous running as different tools. There is no cycling reserve model or percentage-of-FTP target. |
| [Single-session exposure cohort](https://bjsm.bmj.com/content/early/2025/07/07/bjsports-2024-109380) | The previous 30-day longest run informs a review threshold. It cannot certify safety or justify an automatic weekly ramp. |
| [Taper meta-analysis](https://pubmed.ncbi.nlm.nih.gov/37163550/) | Lower the volume budget while retaining a small amount of familiar faster running when appropriate. Exact taper timing is provisional. |

Calendar spacing, phase lengths, speed margins, effort ranks, workload limits, bridge criteria and readiness warnings are product assumptions. The studies do not validate those numbers or the generated plans. The alpha can underfill a week. It cannot promise a target finish, prescribe personal threshold speed, diagnose injury or approve high-performance training. Manual runs are personal choices. Estimates are not live hard stops. Full plan revision history, verified performances, field validation of GPS and cues, and the new live screen remain open.

See [running tests](../tests/running.test.mjs) for 27 durations across five levels, six race families, dose calculations and the Android player replay. [Mobile checks](../tests/mobile.mjs) exercise browser and simulated Android controls.
