import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { preview } from 'vite';
const server = await preview({
  build: { outDir: 'dist-mobile' },
  preview: { host: '127.0.0.1', port: 0 },
});
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || '/usr/bin/google-chrome',
  args: ['--disable-gpu'],
});
const errors = [];
async function screen(width, height) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (err) => errors.push(err.message));
  page.setDefaultTimeout(8000);
  return page;
}
async function hold(page, button, duration) {
  const key = page.getByRole('button', { name: button });
  await key.waitFor();
  await page.waitForFunction(() => !document.querySelector('.run-controls .hold-key')?.disabled);
  const b = await key.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(duration);
  await page.mouse.up();
}
try {
  const p = await screen(390, 844);
  const click = (label) =>
    p
      .getByRole('button', { name: label, exact: typeof label === 'string' })
      .first()
      .click();
  const tab = (label) => p.locator('nav').getByText(label, { exact: true }).click();
  await p.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
  await p.goto(url + '?demo=1');
  assert.deepEqual(await p.locator('.focus-tile').allTextContents(), [
    'Easy',
    'Long',
    'Tempo',
    'Intervals',
    'Hills',
    'Speed',
  ]);
  await click('Tempo');
  assert.ok((await p.locator('.library-entry').count()) > 5);
  await p.getByRole('searchbox').fill('RUN-NS-04');
  await p.getByText(/5 × 6 min controlled/).waitFor();
  await tab('Today');
  await click(/Shorter ·/);
  assert.equal(await p.locator('rect[data-phase="work"]').count(), 0);
  await click(/Preview today/);
  await click('Back');
  await tab('Library');
  await p.getByRole('searchbox').fill('RUN-VO2-02');
  await click('Preview →');
  await click('Steps');
  assert.equal(await p.locator('rect[data-phase="work"]').count(), 4);
  await click('Close');
  await click('Start preview');
  await click('Lap / Next');
  await p
    .getByText(/Rep 1.4 · fast/i)
    .first()
    .waitFor();
  await click('Daylight');
  await click('Map + Stats');
  await click('Splits');
  await click('HUD');
  await click(/Pause run/);
  await hold(p, /Hold to end/, 140);
  await click('Resume');
  await click(/Pause run/);
  await hold(p, /Hold to end/, 1350);
  await tab('Library');
  await p.getByRole('searchbox').fill('RUN-VO2-02');
  await click('☆ Favorite');
  await click('Favorites');
  await tab('Routes');
  await p.context().grantPermissions(['geolocation']);
  await p.context().setGeolocation({ latitude: 38, longitude: -78, accuracy: 5 });
  await click(/Use my location/);
  const map = p.locator('svg.map');
  for (const x of [80, 180, 250]) await map.click({ position: { x, y: 120 } });
  await click('Undo');
  await click('Save & attach route →');
  await p.getByText(/My route/).waitFor();
  const route = await p.evaluate(() => JSON.parse(localStorage.getItem('stride.1.route')));
  assert.equal(route.geo.length, 3);
  assert.equal(route.geo[0].lon, -78);
  assert.ok(route.distKm > 0.1 && route.distKm < 2);
  await tab('Routes');
  await click('New route');
  await p.locator('[type=file]').setInputFiles({
    name: 'run.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(
      '<gpx><trk><trkseg><trkpt lat="38" lon="-78"><ele>101</ele></trkpt><trkpt lat="38.01" lon="-78"><ele>104</ele></trkpt></trkseg></trk></gpx>',
    ),
  });
  await p.getByText('run.gpx').waitFor();
  await click(/Save & attach/);
  await tab('Plan');
  await click(/Edit plan/);
  await click('mi');
  await click('Speed');
  await p.getByLabel('Speed (mph)').fill('8');
  await p.getByLabel('Plan weeks').press('End');
  await click(/Continue/);
  await click(/Continue/);
  await click(/Continue/);
  await click(/Save 30-week/);
  await p.getByText('Week 1 / 30').waitFor();
  await click('Customize');
  await click('Continuous');
  await p.getByText('Continuous · 5000 m').waitFor();
  await click('Repeats');
  await p.getByRole('button', { name: 'Metres', exact: true }).last().click();
  await p.getByText('200 m easy between').waitFor();
  await click('Add to calendar');
  await p.getByText('4 × 400 m').waitFor();
  await click('Progress');
  await p.getByText('Last seven days').waitFor();
  await p.reload();
  await p.getByText('4 × 400 m').waitFor();
  assert.equal(await p.evaluate(() => localStorage.getItem('stride.1.activities')), null);
  for (const width of [320, 390, 430]) {
    await p.setViewportSize({ width, height: 720 });
    for (const name of ['Today', 'Library', 'Routes', 'Calendar', 'Plan']) {
      await tab(name);
      assert(
        await p.locator('main').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        name + ' overflow at ' + width,
      );
    }
  }
  console.log('Mobile navigation, previews, GPX, scheduling and local persistence passed');
  const q = await screen(350, 780);
  await q.addInitScript(() => {
    window.androidBridge = {};
    window.asks = [];
    window.Capacitor = {
      PluginHeaders: [
        { name: 'StrideServices', methods: [{ name: 'action', rtype: 'promise' }] },
        { name: 'StrideMap', methods: [{ name: 'show', rtype: 'promise' }] },
      ],
      nativePromise: async (_, method, args) => {
        if (method === 'show')
          return {
            points: [
              { lat: 38, lon: -78, gap: false },
              { lat: 38.01, lon: -78, gap: false },
            ],
          };
        if (args.action === 'route') {
          const spec = JSON.parse(args.spec);
          window.asks.push(spec);
          if (spec.variant === 1) throw Error('Route limit reached');
          return {
            route: {
              metres: spec.metres ?? 1100,
              provider: 'openrouteservice',
              points: spec.points ?? [
                [-78, 38, 104],
                [-78, 38.0225, 144],
                [-78, 38, 104],
              ],
              ascentM: 40,
            },
          };
        }
        return { email: 'a@example.org', maps: true, routing: true };
      },
    };
  });
  await q.goto(url);
  await q.getByRole('button', { name: /Explore without/ }).click();
  await q.locator('nav').getByText('Routes').click();
  await q.getByText('Enter coordinates', { exact: true }).click();
  await q.getByLabel('Latitude').fill('38');
  await q.getByLabel('Longitude').fill('-78');
  const pickRoute = (name) => q.getByRole('button', { name }).first().click();
  await pickRoute('Set start');
  assert.equal(await q.getByRole('button', { name: 'Find loop' }).isDisabled(), true);
  assert.deepEqual(await q.evaluate(() => window.asks), []);
  await q.getByLabel(/Allow AeroStride/).check();
  await pickRoute('Find loop');
  await q.getByLabel('Elevation cursor').waitFor();
  await pickRoute('Another loop');
  await q.getByRole('alert').waitFor();
  assert.equal(await q.getByLabel('Elevation cursor').count(), 1);
  await pickRoute('Return to pins');
  await pickRoute('Edit pins in Google Maps');
  await pickRoute('Follow paths');
  await q.getByText(/© openrouteservice/).waitFor();
  assert.deepEqual(await q.evaluate(() => window.asks), [
    { origin: [-78, 38], metres: 5000, variant: 0 },
    { origin: [-78, 38], metres: 5000, variant: 1 },
    {
      points: [
        [-78, 38],
        [-78, 38.01],
      ],
    },
  ]);
  await q.close();
  console.log('Route consent, loops, provider failures and native pin editing passed');
  const a = await screen(390, 844);
  // Exercise the real Capacitor JS client with a simulated device transport.
  await a.addInitScript(() => {
    window.androidBridge = {};
    const names = ['start', 'read', 'command', 'belts', 'awake'];
    let status;
    window.Capacitor = {
      PluginHeaders: [
        { name: 'StrideRecorder', methods: names.map((name) => ({ name, rtype: 'promise' })) },
      ],
      nativePromise: async (_, method, args) => {
        if (method === 'start') {
          if (!args.wire.includes('work,mm,400000,open')) throw Error('Incorrect workout');
          status = {
            session: args.session,
            revision: 4,
            paused: false,
            stopped: false,
            heartBpm: 142,
            unknownMs: 0,
            estimatedMm: 0,
            frame: {
              index: 0,
              activeMs: 60000,
              mm: 200000,
              remaining: 200000,
              unit: 'mm',
              done: false,
            },
          };
        }
        if (method === 'command') {
          status.paused = args.action !== 'resume';
          status.stopped = args.action === 'stop';
          status.revision++;
        }
        if (method === 'read')
          return {
            status,
            accuracy: 4.7,
            cadence: 172,
            laps: [],
            points: args.offset
              ? []
              : [
                  { lat: 38, lon: -78, gap: true },
                  { lat: 38.001, lon: -77.999, gap: false },
                ],
          };
        return { devices: [] };
      },
    };
  });
  await a.goto(url);
  const tap = (label) => a.getByRole('button', { name: label }).first().click();
  await a.getByText('Build a plan', { exact: false }).first().waitFor();
  assert.doesNotMatch(await a.locator('body').innerText(), /5K|Foundation|Aspirant|Short walk/);
  await tap(/Build a plan/);
  await tap(/Start running/);
  await tap(/Start my plan/);
  await a.locator('nav').getByText('Today', { exact: true }).click();
  await a.getByText('First jogs', { exact: true }).waitFor();
  await tap(/Open today/);
  await a.getByRole('button', { name: /Start outdoor/ }).waitFor();
  await tap(/^Back$/);
  await tap(/^Intervals$/);
  await a.getByRole('searchbox').fill('RUN-VO2-02');
  await tap(/Preview →/);
  await a.getByRole('button', { name: /Start preview/ }).waitFor();
  await tap(/^Back$/);
  await a.locator('nav').getByText('Today', { exact: true }).click();
  await tap(/Set up outdoor/);
  await tap(/^Repeats$/);
  await tap(/^Metres$/);
  await tap(/Open outdoor/);
  await tap(/^Setup$/);
  await a.getByLabel('Work pace').fill('5:00');
  await tap(/^Close$/);
  await tap(/Start outdoor/);
  await a.getByText('GPS ±5 m').waitFor();
  await a.getByText('172', { exact: false }).waitFor();
  await a.locator('.run-cell strong').filter({ hasText: '142' }).waitFor();
  await a.getByText('4:55–5:05 /km', { exact: true }).waitFor();
  await tap(/Map \+ Stats/);
  await a.getByLabel('Course and recorded GPS trace').waitFor();
  assert.equal(await a.locator('.run-tiles img').count(), 0);
  for (const [width, height] of [
    [320, 640],
    [390, 844],
    [430, 932],
  ]) {
    await a.setViewportSize({ width, height });
    for (const name of ['HUD', 'Map + Stats', 'Splits']) {
      await tap(name);
      await a.waitForTimeout(80);
      assert.ok(
        await a.locator('.run-body').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
        name + ' overflow',
      );
      assert.ok(
        await a
          .locator('.run-controls')
          .evaluate((e) => e.getBoundingClientRect().bottom <= window.innerHeight + 1),
      );
    }
  }
  await tap('HUD');
  await hold(a, /Hold 2s to lock/, 2150);
  await a.getByLabel('Touch locked').waitFor();
  await hold(a, /Hold 2s to unlock/, 2150);
  await tap(/Pause run/);
  await tap(/Resume/);
  await tap(/Pause run/);
  await hold(a, /Hold to end/, 1350);
  await tap(/Save to Progress/);
  await a.getByText(/Ended early/).waitFor();
  await tap(/Ended early/);
  await a.getByText(/Lap 1 ·/).waitFor();
  assert.equal(
    await a.evaluate(() => JSON.parse(localStorage.getItem('stride.1.activities'))[0].metres),
    200,
  );
  assert.deepEqual(errors, []);
  console.log('Android client transport simulation passed');
  const clean = await screen(360, 740);
  await clean.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
  await clean.addInitScript(() => {
    window.androidBridge = {};
    let account = '',
      connected = false,
      provider = '';
    window.Capacitor = {
      PluginHeaders: [{ name: 'StrideServices', methods: [{ name: 'action', rtype: 'promise' }] }],
      nativePromise: async (_, method, args) => {
        if (method !== 'action') return {};
        const { action } = args;
        const extra = {};
        if (action === 'signin') account = args.email;
        if (action === 'signout') {
          account = '';
          provider = '';
          connected = false;
        }
        if (action === 'saveCoach') provider = args.provider;
        if (action === 'coach') {
          window.sent = args.context;
          extra.choice = 1;
        }
        if (action === 'import' && account && args.source === 'aero') {
          connected = true;
          extra.runs = Array.from({ length: 12 }, (_, i) => ({
            type: 'Run',
            id: 'r' + i,
            start_date_local: new Date(Date.UTC(2026, 11, 27 - i * 2)).toISOString(),
            distance: 8000,
            moving_time: 2400,
          }));
          extra.runs.push({
            type: 'Ride',
            id: 'bike',
            start_date_local: '2026-12-29',
            distance: 100000,
            moving_time: 12000,
          });
        }
        return { email: account, linked: connected, provider, model: 'trial', ...extra };
      },
    };
  });
  const press = (name) => clean.getByRole('button', { name }).first().click();
  const nav = (name) => clean.locator('nav').getByText(name, { exact: true }).click();
  const screenText = () => clean.locator('body').innerText();
  await clean.goto(url);
  await press(/Explore without/);
  for (const name of ['Today', 'Calendar', 'Plan']) {
    await nav(name);
    assert.doesNotMatch(await screenText(), /5K|Foundation|Aspirant|Short walk|Race day/);
  }
  assert.equal(await clean.evaluate(() => localStorage.getItem('stride.1.plan')), null);
  await nav('Today');
  await press(/Account & connections/);
  await clean.getByLabel('Email', { exact: true }).fill('example@example.test');
  await clean.getByLabel('Password', { exact: true }).fill('sample-password');
  await press(/Sign in to Aero/);
  await press(/Import with Aero/);
  await clean.getByText(/12 running days/).waitFor();
  await clean.getByLabel('Model ID').fill('trial');
  await clean.getByLabel(/Personal OpenAI/).fill('sample-key');
  await press(/Save coach/);
  await clean.getByText(/Saved on this device/).waitFor();
  assert.doesNotMatch(
    await clean.evaluate(() => JSON.stringify(localStorage)),
    /sample-password|sample-key|example@example.test|bike/,
  );
  await press(/^Done$/);
  await press(/Build a plan/);
  await press(/Train for a race/);
  await press(/^10K/);
  await clean.getByText(/From recent runs/).waitFor();
  assert.doesNotMatch(await screenText(), /How often/);
  assert.equal(await clean.evaluate(() => localStorage.getItem('stride.1.plan')), null);
  await press(/Start my plan/);
  await clean.getByText('Week 1 / 8').waitFor();
  await nav('Today');
  await clean.locator('summary').filter({ hasText: 'AI coach' }).click();
  await press(/Ask coach/);
  await clean.getByText('Use for today').waitFor();
  assert.doesNotMatch(
    await clean.evaluate(() => window.sent),
    /sample-|example.test|start_date|lat|lon/,
  );
  await nav('Plan');
  await press(/Pause plan/);
  await nav('Calendar');
  assert.equal(await clean.locator('.run-title').count(), 0);
  await nav('Plan');
  await press(/Resume plan/);
  await nav('Calendar');
  await press(/^Skip$/);
  await clean.getByText('Skipped', { exact: true }).waitFor();
  await press(/^Restore$/);
  await nav('Plan');
  await press(/Edit plan/);
  await clean.locator('select').first().selectOption('21097.5');
  for (let i = 0; i < 3; i++) await press(/Continue/);
  await press(/Save 8-week/);
  await clean.reload();
  await clean.locator('nav').waitFor();
  assert.match(await screenText(), /Half/);
  await nav('Plan');
  clean.once('dialog', (d) => d.accept());
  await press(/End plan/);
  assert.equal(await clean.evaluate(() => localStorage.getItem('stride.1.plan')), null);
  assert.equal(
    await clean.evaluate(() => JSON.parse(localStorage.getItem('stride.1.imports')).length),
    12,
  );
  assert.deepEqual(errors, []);
  console.log('Fresh install, skip, account, history, coach, pause, edit and removal passed');
} finally {
  await browser.close();
  server.httpServer.close();
}
