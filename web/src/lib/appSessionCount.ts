const SESSION_COUNT_KEY = 'bilimdon_session_count';

function readCount(): number {
  try {
    const raw = localStorage.getItem(SESSION_COUNT_KEY);
    const n = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(n) ? n : 0;
  } catch {
    return 0;
  }
}

/** Counts app boots (page loads), not route navigations. ES modules only run
 * their top-level code once per page load, so incrementing here — rather
 * than in a React effect that could re-fire — gives an exact once-per-boot
 * count. Used to gate first-run nudges (the install prompt) so they never
 * show on a brand new visitor's very first session. */
export const appSessionCount: number = (() => {
  const next = readCount() + 1;
  try {
    localStorage.setItem(SESSION_COUNT_KEY, String(next));
  } catch {
    // storage unavailable — nudges gated on this just stay hidden, harmless
  }
  return next;
})();
