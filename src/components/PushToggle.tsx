'use client';

import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';

type State = 'loading' | 'unsupported' | 'ios-install' | 'blocked' | 'off' | 'on' | 'busy';

function toBytes(b64u: string) {
  const s = atob(b64u.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64u.length % 4)) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

async function registration() {
  return (await navigator.serviceWorker.getRegistration('/')) ?? navigator.serviceWorker.register('/sw.js');
}

/** "Turn on notifications" card for sellers, the admin and (with api="/api/push/customer") store customers. */
export default function PushToggle({ what, api = '/api/push', extra = {} }: { what: string; api?: string; extra?: Record<string, string> }) {
  const json = (body: object) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, ...extra }) });
  const [state, setState] = useState<State>('loading');
  const [error, setError] = useState('');
  const [test, setTest] = useState('');

  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
      if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
        setState(ios && !standalone ? 'ios-install' : 'unsupported');
        return;
      }
      if (Notification.permission === 'denied') return setState('blocked');
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      setState(sub && Notification.permission === 'granted' ? 'on' : 'off');
    })().catch(() => setState('unsupported'));
  }, []);

  const turnOn = async () => {
    setError('');
    setState('busy');
    try {
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') return setState(perm === 'denied' ? 'blocked' : 'off');
      const { publicKey } = (await (await fetch(`${api}?${new URLSearchParams(extra)}`)).json()) as { publicKey: string };
      const reg = await registration();
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toBytes(publicKey) }));
      const res = await fetch(api, json(sub.toJSON()));
      if (!res.ok) throw new Error();
      setState('on');
    } catch {
      setError('Couldn’t turn on notifications on this phone. Try again.');
      setState('off');
    }
  };

  const turnOff = async () => {
    setState('busy');
    try {
      const reg = await registration();
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch(api, { ...json({ endpoint: sub.endpoint }), method: 'DELETE' });
        await sub.unsubscribe();
      }
    } finally {
      setState('off');
    }
  };

  if (state === 'loading' || state === 'unsupported') return null;
  return (
    <section className="card flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${state === 'on' ? 'bg-[#0F3B2C] text-success' : 'bg-accent/15 text-accent-text'}`} aria-hidden="true">
        {state === 'on' ? <Bell className="h-5 w-5" /> : <BellOff className="h-5 w-5" />}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-white">{state === 'on' ? 'Notifications are on for this phone' : 'Get notified on your phone'}</p>
        <p className="text-sm text-muted">
          {state === 'ios-install'
            ? 'On iPhone: first add this site to your Home Screen (Share → Add to Home Screen), open it from there, then turn notifications on.'
            : state === 'blocked'
              ? 'Notifications are blocked for this site. Allow them in your browser’s site settings, then come back.'
              : what}
        </p>
        {error && <p className="mt-1 text-sm text-danger">{error}</p>}
      </div>
      {(state === 'off' || state === 'busy') && (
        <button type="button" onClick={turnOn} disabled={state === 'busy'} className="btn btn-primary btn-sm">
          {state === 'busy' ? 'Turning on…' : 'Turn on'}
        </button>
      )}
      {state === 'on' && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={async () => {
              setTest('Sending…');
              try {
                const r = (await (await fetch(`${api}/test`, json({}))).json()) as { sent?: number; codes?: unknown[] };
                setTest(r.sent ? 'Sent! Check your phone.' : `Couldn’t reach this phone (${(r.codes ?? []).join(', ') || 'not registered'}). Turn off, then on again.`);
              } catch {
                setTest('Couldn’t send. Try again.');
              }
            }}
            className="btn btn-primary btn-sm"
          >
            Send test
          </button>
          <button type="button" onClick={turnOff} className="btn btn-ghost btn-sm">Turn off</button>
        </div>
      )}
      {test && <p className="w-full text-sm text-soft">{test}</p>}
    </section>
  );
}
