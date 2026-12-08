'use client';

import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

const KEY = 'sh_install_dismissed';
const SNOOZE_DAYS = 7;

/** "Install our app" banner: one tap on Android/Chrome, instructions on iPhone. Main site only. */
export default function InstallApp({ mainDomain, siteName }: { mainDomain: string; siteName: string }) {
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [ios, setIos] = useState(false);
  const [show, setShow] = useState(false);

  useEffect(() => {
    const host = location.hostname.replace(/^www\./, '');
    const main = !mainDomain || host === mainDomain || host.endsWith('.vercel.app') || host === 'localhost';
    if (!main) return; // a seller's own domain: not our app
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});

    // Always keep the install prompt, so the "Add to Home Screen" card on the
    // dashboard/admin can use it even after this banner was closed.
    const keep = (e: Event) => {
      e.preventDefault();
      (window as Window & { __installPrompt?: Event }).__installPrompt = e;
      window.dispatchEvent(new Event('install-prompt-ready'));
    };
    window.addEventListener('beforeinstallprompt', keep);

    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    if (standalone) return;
    let snoozed = false;
    try {
      const at = Number(localStorage.getItem(KEY) ?? 0);
      snoozed = Date.now() - at < SNOOZE_DAYS * 86_400_000;
    } catch {}
    if (snoozed) return;

    const onPrompt = (e: Event) => {
      e.preventDefault();
      setPrompt(e as PromptEvent);
      setShow(true);
    };
    window.addEventListener('beforeinstallprompt', onPrompt);
    const ua = navigator.userAgent;
    const isIos = /iphone|ipad|ipod/i.test(ua) && /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
    let t: ReturnType<typeof setTimeout> | undefined;
    if (isIos) {
      setIos(true);
      t = setTimeout(() => setShow(true), 8000);
    }
    const onInstalled = () => setShow(false);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onPrompt);
      window.removeEventListener('appinstalled', onInstalled);
      if (t) clearTimeout(t);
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
    if (outcome === 'accepted') setShow(false);
    else dismiss();
  };

  if (!show) return null;
  return (
    <div role="dialog" aria-label="Install the app" className="fixed inset-x-3 bottom-20 z-[90] mx-auto max-w-md animate-[sheetUp_.35s_ease-out] rounded-2xl border border-line2 bg-panel/95 p-4 shadow-2xl backdrop-blur sm:bottom-6">
      <div className="flex items-start gap-3">
        <img src="/brand/icon-192.png" alt="" width={48} height={48} className="h-12 w-12 shrink-0 rounded-xl" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-white">Install the {siteName} app</p>
          {ios ? (
            <p className="mt-0.5 text-sm text-soft">
              Tap <Share className="inline h-4 w-4 align-[-2px]" aria-label="Share" /> at the bottom of Safari, then <b className="text-white">Add to Home Screen</b>.
            </p>
          ) : (
            <p className="mt-0.5 text-sm text-soft">Open it from your home screen like any app. Fast, no app store needed.</p>
          )}
        </div>
        <button type="button" onClick={dismiss} aria-label="Not now" className="-mr-1 -mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted hover:bg-line hover:text-white">
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
      {!ios && (
        <button type="button" onClick={install} className="btn btn-primary mt-3 w-full">
          <Download className="h-4 w-4" aria-hidden="true" /> Install app
        </button>
      )}
    </div>
  );
}
