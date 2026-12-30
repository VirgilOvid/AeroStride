# AeroStride

A standalone running project for Aero. Phase 1 is headless. The Android recorder uses
`app.aero.stride`. The upstream cycling application is preserved in [the original
commit](../../commit/8825298a56bff060cc9c84188eab24d59866adbe). Its signing, update
feeds and release workflows are excluded from this branch.

Use Node 24 and JDK 21. No npm dependencies, API keys or network are needed for replay.

```sh
npm test
npm run demo
```

The demo passes a TypeScript workout to the Java engine, interrupts a simulated
run and reopens its journal. Synthetic data only. No consumer app or medical
recommendation is included. See [the revised roadmap](docs/roadmap.csv).
