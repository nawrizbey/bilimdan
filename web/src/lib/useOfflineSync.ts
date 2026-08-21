import { useEffect, useState } from 'react';
import { flushListenQueue, flushOfflineQueue, flushQuizQueue } from './offlineQueue';

function flushAllQueues() {
  void flushOfflineQueue();
  void flushQuizQueue();
  void flushListenQueue();
}

/** Tracks `navigator.onLine` for the offline banner, and flushes the queued
 * offline answers (learn, quiz, listen) on app start and whenever the
 * browser regains connectivity. */
export function useOfflineSync(): boolean {
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    flushAllQueues();

    function handleOnline() {
      setOnline(true);
      flushAllQueues();
    }
    function handleOffline() {
      setOnline(false);
    }

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  return online;
}
