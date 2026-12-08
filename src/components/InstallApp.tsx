'use client';

import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = 'sh_install_dismissed';
const SNOOZE_DAYS = 2;

type Kind = 'prompt' | 'ios' | 'ios-other' | 'manual' | 'in-app';

/**
 * "Install our app" pop-up on the main site (not on sellers' own domains).
 * Android/Chrome with the install box ready: one tap. iPhone Safari: Share →
 * Add to Home Screen. Other browsers / in-app browsers: what to do instead.
 * Hidden when already opened as the app; "Not now" hides it for 2 days.
 */
export default function InstallApp({ mainDomain, siteName }: { mainDomain: string; siteName: string }) {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [kind, setKind] = useState<Kind>('manual');
  const [show, setShow] = useState(false);

  useEffect(() => {
    const host = location.hostname.replace(/^www\./, '');
    const main = !mainDomain || host === mainDomain || host.endsWith('.vercel.app') || host === 'localhost';
    if (!main) return; // a seller's own domain: not our app
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

    // Always keep the install prompt, so the "Add to Home Screen" card on the
    // dashboard/admin can use it even after this pop-up was closed.
    const keep = (e: Event) => {
      e.preventDefault();
      (window as Window & { __installPrompt?: Event }).__installPrompt = e;
      setPrompt(e as PromptEvent);
      setKind('prompt');
      window.dispatchEvent(new Event('install-prompt-ready'));
    };
    window.addEventListener('beforeinstallprompt', keep);
    const existing = (window as Window & { __installPrompt?: Event }).__installPrompt;
    if (existing) {
      setPrompt(existing as PromptEvent);
      setKind('prompt');
    }

    const onInstalled = () => setShow(false);
    window.addEventListener('appinstalled', onInstalled);
    const cleanup = () => {
      window.removeEventListener('beforeinstallprompt', keep);
      window.removeEventListener('appinstalled', onInstalled);
    };

    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return cleanup;
    let snoozed = false;
    try {
      const at = Number(localStorage.getItem(KEY) ?? 0);
      snoozed = Date.now() - at < SNOOZE_DAYS * 86_400_000;
    } catch {}
    if (snoozed) return cleanup;

    const ua = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
    const inApp = /FBAN|FBAV|Instagram|Line\/|Snapchat|TikTok|Twitter/i.test(ua);
    if (!existing) {
      if (inApp) setKind('in-app');
      else if (isIos) setKind(/crios|fxios|edgios|opios/i.test(ua) ? 'ios-other' : 'ios');
    }
    // Give the page a moment, then show (Android's install box may arrive in the meantime).
    const t = setTimeout(() => setShow(true), 3500);
    return () => {
      cleanup();
      clearTimeout(t);
    };
  }, [mainDomain]);

  const dismiss = () => {
    setShow(false);
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {}
  };

  const install = async () => {
    if (!prompt) return;
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    (window as Window & { __installPrompt?: Event }).__installPrompt = undefined;
    if (outcome === 'accepted') setShow(false);
    else dismiss();
  };

  if (!show) return null;
  return (
    <div role="dialog" aria-label="Install the app" className="fixed inset-x-3 bottom-20 z-[90] mx-auto max-w-md animate-[sheetUp_.35s_ease-out] rounded-2xl border border-line2 bg-panel/95 p-4 shadow-2xl backdrop-blur sm:bottom-6">
      <div className="flex items-start gap-3">
        <img src="/brand/icon-192.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">Add {siteName} to your Home Screen</p>
          {kind === 'prompt' && <p className="mt-0.5 text-sm text-soft">Open it from your home screen like any app. Fast, no app store needed.</p>}
          {kind === 'ios' && (
            <p className="mt-0.5 text-sm text-soft">
              Tap <Share className="inline h-4 w-4 align-[-2px]" aria-label="Share" /> at the bottom of Safari, then <b className="text-white">Add to Home Screen</b> → <b className="text-white">Add</b>.
            </p>
          )}
          {kind === 'ios-other' && (
            <p className="mt-0.5 text-sm text-soft">
              Open this site in <b className="text-white">Safari</b>, tap <Share className="inline h-4 w-4 align-[-2px]" aria-label="Share" />, then <b className="text-white">Add to Home Screen</b>.
            </p>
          )}
          {kind === 'in-app' && (
            <p className="mt-0.5 text-sm text-soft">
              Tap <b className="text-white">⋯</b> and choose <b className="text-white">Open in browser</b>, then add the site to your Home Screen from there.
            </p>
          )}
          {kind === 'manual' && (
            <p className="mt-0.5 text-sm text-soft">
              Tap the <b className="text-white">⋮</b> menu of your browser, then <b className="text-white">Add to Home screen</b> or <b className="text-white">Install app</b>.
            </p>
          )}
        </div>
        <button type="button" onClick={dismiss} aria-label="Not now" className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-line hover:text-white">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {kind === 'prompt' && prompt && (
        <button type="button" onClick={install} className="btn btn-primary mt-3 w-full">
          <Download className="h-4 w-4" aria-hidden="true" /> Install app
        </button>
      )}
    </div>
  );
}
