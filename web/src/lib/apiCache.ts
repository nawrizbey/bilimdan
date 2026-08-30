// Workbox runtime caches declared in web/vite.config.ts. Each holds a
// per-user API response — the signed-in profile (`/api/auth/me`), that
// student's learn path, and the words of the unit they last opened — and
// Workbox keys them by URL alone, with no `Vary` on `Authorization`. On a
// shared school device that means the next person to sign in can be served
// the previous student's cached profile and progress until the revalidation
// lands. Nothing evicts them on sign-out on its own, so logout does it here.
//
// Keep this list in step with `workbox.runtimeCaching` in vite.config.ts: a
// cache added there that holds anything user-specific belongs here too.
const PER_USER_API_CACHES = ['auth-me-cache', 'learn-path-cache', 'unit-words-cache'];

/** Evicts the per-user API caches. Fire-and-forget on purpose: signing out
 * must never block on, or fail because of, cache eviction, and `caches` is
 * simply absent outside a secure context and in some private-browsing modes. */
export function clearPerUserApiCaches(): void {
  if (typeof caches === 'undefined') return;
  void Promise.all(PER_USER_API_CACHES.map((name) => caches.delete(name))).catch((err) => {
    console.error('Failed to evict cached API responses on logout:', err);
  });
}
