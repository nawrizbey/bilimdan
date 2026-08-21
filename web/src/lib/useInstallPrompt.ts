import { useEffect, useState } from 'react';
import { appSessionCount } from './appSessionCount';

const DISMISSED_KEY = 'bilimdon_install_dismissed';
const MIN_SESSIONS = 2;

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true;
}

/** No `beforeinstallprompt` event exists on iOS Safari — the only path to
 * "Add to Home Screen" there is the manual Share-sheet flow, so iOS gets
 * instructions instead of a button. */
function isIosSafari(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isSafari = /safari/i.test(ua) && !/crios|fxios|edgios/i.test(ua);
  return isIos && isSafari;
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISSED_KEY) === '1';
  } catch {
    return false;
  }
}

export type InstallPromptKind = 'native' | 'ios' | null;

/** Gates the install banner on session count (never the first session — it
 * reads as spam) and a persisted dismissal, then offers either the real
 * native prompt or iOS instructions depending on what the browser supports. */
export function useInstallPrompt() {
  const [deferredEvent, setDeferredEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(readDismissed);

  useEffect(() => {
    function handler(e: Event) {
      e.preventDefault();
      setDeferredEvent(e as BeforeInstallPromptEvent);
    }
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const eligible = !dismissed && appSessionCount >= MIN_SESSIONS && !isStandalone();
  const kind: InstallPromptKind = !eligible ? null : deferredEvent ? 'native' : isIosSafari() ? 'ios' : null;

  const promptInstall = async () => {
    if (!deferredEvent) return;
    await deferredEvent.prompt();
    await deferredEvent.userChoice;
    setDeferredEvent(null);
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // best-effort
    }
  };

  const dismiss = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISSED_KEY, '1');
    } catch {
      // best-effort — worst case the banner reappears next session
    }
  };

  return { kind, promptInstall, dismiss };
}
