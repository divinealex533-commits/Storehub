'use client';

import { useEffect, useState } from 'react';
import { Download, Share, SquarePlus, Smartphone } from 'lucide-react';

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
type W = Window & { __installPrompt?: PromptEvent };

type Mode = 'hidden' | 'android' | 'ios' | 'ios-other-browser' | 'manual';

/**
 * "Add to Home Screen" card on the seller dashboard and admin page.
 * Android/Chrome: one tap. iPhone: the Share → Add to Home Screen steps
 * (needed before phone notifications can be turned on). Hidden once installed.
 */
export default function InstallCard() {
  const [mode, setMode] = useState<Mode>('hidden');
  const [done, setDone] = useState(false);

  useEffect(() => {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;

    const ua = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    if (isIos) {
      setMode(/crios|fxios|edgios|opios/i.test(ua) ? 'ios-other-browser' : 'ios');
      return;
    }

    const ready = () => setMode((window as W).__installPrompt ? 'android' : 'manual');
    const onPrompt = (e: Event) => {
      e.preventDefault();
      (window as W).__installPrompt = e as PromptEvent;
      setMode('android');
    };
    ready();
    window.addEventListener('beforeinstallprompt', onPrompt);
    window.addEventListener('install-prompt-ready', ready);
    const onInstalled = () => setDone(true);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('install-prompt-ready', ready);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const install = async () => {
    const p = (window as W).__installPrompt;
    if (!p) return setMode('manual');
    await p.prompt();
    const { outcome } = await p.userChoice;
    (window as W).__installPrompt = undefined;
    if (outcome === 'accepted') setDone(true);
    else setMode('manual');
  };

  if (mode === 'hidden') return null;

  if (done) {
    return (
      <section className="card flex items-center gap-3 p-4 text-sm text-success">
        <span aria-hidden="true">✅</span> App installed. Open it from your home screen.
      </section>
    );
  }

  return (
    <section className="card flex flex-wrap items-center gap-4 p-4 sm:p-5">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent-text" aria-hidden="true">
        <Smartphone className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-white">Add the app to your Home Screen</p>
        {mode === 'android' && <p className="text-sm text-muted">Opens like a normal app — fast, no app store needed.</p>}
        {mode === 'manual' && (
          <p className="text-sm text-muted">
            In Chrome, tap the <b className="text-white">⋮</b> menu at the top, then <b className="text-white">Add to Home screen</b> or <b className="text-white">Install app</b>.
          </p>
        )}
        {mode === 'ios' && (
          <ol className="mt-1 space-y-1 text-sm text-muted">
            <li>
              1. Tap <Share className="inline h-4 w-4 align-[-3px] text-white" aria-label="Share" /> <b className="text-white">Share</b> at the bottom of Safari
            </li>
            <li>
              2. Scroll and tap <SquarePlus className="inline h-4 w-4 align-[-3px] text-white" aria-hidden="true" /> <b className="text-white">Add to Home Screen</b>, then <b className="text-white">Add</b>
            </li>
            <li>3. Open the app from your Home Screen to turn on notifications</li>
          </ol>
        )}
        {mode === 'ios-other-browser' && (
          <p className="text-sm text-muted">On iPhone, open this page in <b className="text-white">Safari</b> first, then tap Share → <b className="text-white">Add to Home Screen</b>.</p>
        )}
      </div>
      {mode === 'android' && (
        <button type="button" onClick={install} className="btn btn-primary btn-sm">
          <Download className="h-4 w-4" aria-hidden="true" /> Install app
        </button>
      )}
    </section>
  );
}
