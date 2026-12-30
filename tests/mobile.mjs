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
try {
  const p = await screen(390, 844);
  const click = (label) =>
    p
      .getByRole('button', { name: label, exact: typeof label === 'string' })
      .first()
      .click();
  const tab = (label) => p.locator('nav').getByText(label, { exact: true }).click();
  await p.clock.setFixedTime(new Date('2026-12-30T12:00:00Z'));
  await p.goto(url);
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
  assert.equal(await p.locator('rect[data-phase="work"]').count(), 4);
  await click('Start preview →');
  await click('Lap');
  await click('Pause →');
  await click(/Daylight/);
  await click('Map + Climb');
  await click('Resume →');
  await click('End');
  await click('End now');
  await tab('Library');
  await p.getByRole('searchbox').fill('RUN-VO2-02');
  await click('☆ Favorite');
  await click('Favorites');
  await tab('Routes');
  await click('Draw');
  const map = p.locator('svg.map');
  for (const x of [80, 180, 250]) await map.click({ position: { x, y: 120 } });
  await click('Undo');
  await click('Save & attach route →');
  await p.getByText(/Route sketch/).waitFor();
  await tab('Routes');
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
  const a = await screen(390, 844);
  // Exercise the real Capacitor JS client with a simulated device transport.
  await a.addInitScript(() => {
    window.androidBridge = {};
    const names = ['start', 'read', 'command', 'belts'];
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
            frame: { index: 0, activeMs: 60000, mm: 200000, remaining: 200000, unit: 'mm', done: false },
          };
        }
        if (method === 'command') {
          status.paused = args.action !== 'resume';
          status.stopped = args.action === 'stop';
          status.revision++;
        }
        if (method === 'read') return { status, points: [] };
        return { devices: [] };
      },
    };
  });
  await a.goto(url);
  const tap = (label) => a.getByRole('button', { name: label }).first().click();
  await a.getByText('Short walk', { exact: true }).waitFor();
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
  await tap(/Open outdoor/);
  await tap(/Start outdoor/);
  await a.getByText('142', { exact: true }).waitFor();
  await tap(/Pause/);
  await tap(/Resume/);
  await tap(/^End$/);
  await tap(/End now/);
  await tap(/Save to Progress/);
  await a.getByText(/Ended early/).waitFor();
  assert.equal(
    await a.evaluate(() => JSON.parse(localStorage.getItem('stride.1.activities'))[0].metres),
    200,
  );
  assert.deepEqual(errors, []);
  console.log('Android client transport simulation passed');
} finally {
  await browser.close();
  server.httpServer.close();
}
