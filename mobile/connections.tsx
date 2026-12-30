import { registerPlugin } from '@capacitor/core';
import { useEffect, useState } from 'react';
import { android } from './recorder';
import { baseline, runningHistory, type Imported } from '../core/history';
import { add, local, type Card, total, distance } from './model';
import { CTA, Switch } from './widgets';

export type Status = {
  maps?: boolean;
  routing?: boolean;
  route?: { points: number[][]; metres: number; ascentM: number | null; provider: string };
  email: string;
  linked: boolean;
  provider: string;
  model: string;
  notice?: string;
  choice?: number;
  runs?: unknown[];
};
export const api = registerPlugin<{ action: (args: Record<string, string>) => Promise<Status> }>(
  'StrideServices',
);
export function useServices() {
  const [services, update] = useState<Status>({
    email: '',
    linked: false,
    provider: '',
    model: '',
  });
  useEffect(() => {
    if (android)
      api
        .action({ action: 'status' })
        .then((s) => {
          if (s && typeof s.email === 'string') update(s);
        })
        .catch(() => {});
  }, []);
  return { services, update };
}
function tcx(xml: string, today: string) {
  if (/<!DOCTYPE/i.test(xml)) throw Error('Unsupported TCX.');
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.querySelector('parsererror')) throw Error('Could not read the TCX file.');
  const data = [...doc.querySelectorAll('Activity[Sport="Running"]')].flatMap((a) => {
    const laps = [...a.querySelectorAll('Lap')];
    const sum = (name: string) =>
      laps.reduce(
        (s, l) => s + Number([...l.children].find((e) => e.localName === name)?.textContent),
        0,
      );
    const start =
      a.querySelector('Id')?.textContent?.trim() || laps[0]?.getAttribute('StartTime') || '';
    if (!Number.isFinite(Date.parse(start))) return [];
    return [
      {
        type: 'Run',
        id: Date.parse(start),
        start_date: start,
        start_date_local: local(new Date(start)),
        distance: sum('DistanceMeters'),
        moving_time: sum('TotalTimeSeconds'),
      },
    ];
  });
  return runningHistory(data, today, 'TCX');
}
export function Connections({
  today,
  existing,
  replace,
  close,
  mi,
  services: s,
  update,
}: ReturnType<typeof useServices> & {
  today: string;
  mi: boolean;
  existing: Imported[];
  replace: (r: Imported[]) => void;
  close: () => void;
}) {
  const [email, mail] = useState(''),
    [password, pass] = useState(''),
    [code, pin] = useState(''),
    [create, signup] = useState(false);
  const [icu, key] = useState(''),
    [secret, token] = useState(''),
    [provider, pick] = useState(s.provider || 'OpenAI'),
    [model, select] = useState(s.model || '');
  const [busy, wait] = useState(false),
    [status, info] = useState(''),
    [error, warn] = useState('');
  async function call(action: string, fields: Record<string, string> = {}) {
    if (busy) return;
    wait(true);
    warn('');
    info('');
    try {
      const result = await api.action({ action, ...fields });
      const { runs, choice, ...next } = result;
      update(next);
      let message =
        result.notice ||
        (
          {
            code: 'Check your email for a code.',
            signup: 'Account created.',
            signin: 'Signed in.',
            saveCoach: 'Saved on this device. Ask the coach from Today.',
            disconnect: 'Connection and imported runs removed.',
            signout: 'Signed out. Local runs and plans stay on this phone.',
          } as Record<string, string>
        )[action] ||
        'Done.';
      if (action === 'import') {
        const records = runningHistory(runs, today);
        replace([...existing.filter((r) => r.source !== 'Intervals.icu'), ...records]);
        message = records.length
          ? records.length + ' runs imported.'
          : 'No eligible runs found in the last four weeks. You can still set up manually.';
      }
      if (action === 'disconnect' || action === 'signout')
        replace(existing.filter((r) => r.source !== 'Intervals.icu'));
      info(message);
    } catch (e) {
      warn(e instanceof Error ? e.message : 'Connection unavailable.');
    } finally {
      wait(false);
      if (action !== 'code') {
        pass('');
        pin('');
      }
      token('');
      key('');
    }
  }
  const h = baseline(existing, today);
  return (
    <section className="connections">
      <div className="line">
        <h2>Connections</h2>
        <button disabled={busy} className="link" onClick={close}>
          Done
        </button>
      </div>
      <p>Optional. Training stays on this phone. Import only runs you want to use for planning.</p>
      {!!existing.length && (
        <div className="first-run">
          <b>
            {h.count} running days · {distance(h.weekly, mi)}/week
          </b>
          <p>
            {add(today, -28)} – {add(today, -1)} · Longest {distance(h.longest, mi)} ·{' '}
            {h.sufficient ? 'Ready for plan setup' : 'Limited history'}
          </p>
        </div>
      )}
      {android && (
        <fieldset disabled={busy}>
          <h2>Aero account</h2>
          {s.email ? (
            <>
              <b>{s.email}</b>
              <button className="btn-flat" onClick={() => call('signout')}>
                Sign out & clear connections
              </button>
              <p>
                Removes imported Intervals.icu history and stored keys here. Your plan and recorded
                runs stay on this device.
              </p>
            </>
          ) : (
            <>
              <Switch
                value={create ? 'Create account' : 'Sign in'}
                items={['Sign in', 'Create account']}
                change={(x) => signup(x === 'Create account')}
              />
              <label>
                Email
                <input
                  type="email"
                  value={email}
                  autoCapitalize="none"
                  onChange={(e) => mail(e.target.value)}
                />
              </label>
              <label>
                Password
                <input
                  type="password"
                  autoComplete={create ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => pass(e.target.value)}
                />
              </label>
              {create && (
                <>
                  <p>Use at least 10 characters.</p>
                  <button
                    disabled={!email}
                    className="btn-flat"
                    onClick={() => call('code', { email })}
                  >
                    Send email code
                  </button>
                  <label>
                    Verification code
                    <input inputMode="numeric" value={code} onChange={(e) => pin(e.target.value)} />
                  </label>
                </>
              )}
              <CTA
                text={create ? 'Create account' : 'Sign in to Aero'}
                disabled={!email || !password || (create && !code)}
                onClick={() => call(create ? 'signup' : 'signin', { email, password, code })}
              />
              <p>
                Use an existing Aero connection below after signing in. Cycling plans and workouts
                stay separate.
              </p>
            </>
          )}
        </fieldset>
      )}
      {android && (
        <fieldset disabled={busy}>
          <h2>Intervals.icu</h2>
          <p>
            Read the last four weeks of runs, including distance and time. No uploads. A personal
            key grants broader access and is stored encrypted on Android.
          </p>
          {s.linked ? (
            <>
              <CTA
                text="Refresh runs"
                onClick={() => call('import', { source: 'refresh', day: today })}
              />
              <button className="btn-flat" onClick={() => call('disconnect')}>
                Disconnect & remove imports
              </button>
            </>
          ) : (
            <>
              {s.email && (
                <CTA
                  text="Import with Aero connection"
                  onClick={() => call('import', { source: 'aero', day: today })}
                />
              )}
              <label>
                Personal API key
                <input
                  type="password"
                  autoComplete="off"
                  value={icu}
                  onChange={(e) => key(e.target.value)}
                />
              </label>
              <button
                className="btn-flat"
                disabled={!icu.trim()}
                onClick={() => call('import', { source: 'personal', secret: icu, day: today })}
              >
                Import recent runs
              </button>
            </>
          )}
        </fieldset>
      )}
      <fieldset disabled={busy}>
        <h2>Other running apps</h2>
        <p>Import running activities from TCX files, up to 5 MB each. Only summaries are kept.</p>
        <label className="btn-flat">
          Choose TCX files
          <input
            aria-label="Choose TCX files"
            className="file"
            type="file"
            accept=".tcx"
            multiple
            onChange={async (e) => {
              const files = Array.from(e.target.files ?? []);
              e.target.value = '';
              if (!files.length) return;
              wait(true);
              warn('');
              info('');
              try {
                const all = new Map(existing.map((r) => [r.id, r]));
                let n = 0;
                for (const file of files) {
                  if (file.size > 5000000) throw Error('File exceeds 5 MB.');
                  for (const run of tcx(await file.text(), today)) {
                    if (!all.has(run.id)) n++;
                    all.set(run.id, run);
                  }
                }
                replace([...all.values()]);
                info(n ? n + ' new runs added.' : 'No new runs from the last four weeks.');
              } catch {
                warn('Use valid TCX files under 5 MB.');
              } finally {
                wait(false);
              }
            }}
          />
        </label>
        {existing.some((r) => r.source === 'TCX') && (
          <button
            className="btn-flat"
            onClick={() => {
              replace(existing.filter((r) => r.source !== 'TCX'));
              info('TCX imports removed.');
            }}
          >
            Remove TCX runs
          </button>
        )}
      </fieldset>
      {android && (
        <fieldset disabled={busy}>
          <h2>AI coach</h2>
          <p>
            Optional. Your own provider may charge for requests. Only Ask coach sends your
            preference and eligible workout summaries. No routes, identity or full activity history.
          </p>
          {s.provider ? (
            <>
              <b>
                {s.provider} · {s.model}
              </b>
              <button className="btn-flat" onClick={() => call('forgetCoach')}>
                Remove coach key
              </button>
            </>
          ) : (
            <>
              <Switch
                items={['OpenAI', 'Gemini']}
                value={provider}
                change={(v) => {
                  pick(v);
                  token('');
                  select('');
                }}
              />
              <label>
                Model ID
                <input
                  value={model}
                  autoCapitalize="none"
                  onChange={(e) => select(e.target.value)}
                />
              </label>
              <label>
                Personal {provider} key
                <input
                  type="password"
                  autoComplete="off"
                  value={secret}
                  onChange={(e) => token(e.target.value)}
                />
              </label>
              <button
                className="btn-flat"
                disabled={!model || !secret}
                onClick={() => call('saveCoach', { model, provider, secret })}
              >
                Save coach on this phone
              </button>
            </>
          )}
        </fieldset>
      )}
      {!android && <p>Open the Android app for Aero sign-in, Intervals.icu and AI coaching.</p>}
      <div className="service-notice" aria-live="polite">
        {error && <p role="alert">{error}</p>}
        {(busy || status) && <p role="status">{busy ? 'Working…' : status}</p>}
      </div>
      <CTA disabled={busy} text="Done" onClick={close} />
    </section>
  );
}

export function Coach({
  options,
  mi,
  provider,
  select,
}: {
  options: { card: Card; label: string }[];
  mi: boolean;
  provider: string;
  select: (id: string) => void;
}) {
  const [preference, prefer] = useState('As planned'),
    [msg, say] = useState(''),
    [busy, wait] = useState(false);
  const [suggestion, suggest] = useState<Card>();
  async function ask() {
    wait(true);
    say('');
    suggest(undefined);
    try {
      const context = JSON.stringify({
        preference,
        options: options.map(({ card }, i) => [i + 1, card.title, total(card, mi), card.focus]),
      });
      const result = await api.action({ action: 'coach', context });
      const card = options[(result.choice ?? -1) - 1]?.card;
      if (result.choice === 0) say('Coach suggests resting today. Your plan is unchanged.');
      else if (card) {
        suggest(card);
        say(card.title + ' · ' + card.detail);
      } else say('No eligible suggestion. Choose locally.');
    } catch {
      say('Coach unavailable. Check the model and key in Connections.');
    } finally {
      wait(false);
    }
  }
  return (
    <details className="panel">
      <summary>AI coach · {provider}</summary>
      <div className="stack">
        <p>
          Send only this preference and today’s workout options to {provider}. Your calendar stays
          unchanged.
        </p>
        <Switch
          value={preference}
          items={['As planned', 'Less time', 'Easier']}
          change={(v) => {
            prefer(v);
            say('');
            suggest(undefined);
          }}
        />
        <button className="btn-flat" disabled={busy} onClick={ask}>
          {busy ? 'Choosing…' : 'Ask coach'}
        </button>
        {msg && <p role="status">{msg}</p>}
        {suggestion && (
          <button className="link" onClick={() => select(suggestion.workout.id)}>
            Use for today
          </button>
        )}
      </div>
    </details>
  );
}
