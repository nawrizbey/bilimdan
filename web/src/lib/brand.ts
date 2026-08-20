// Single source of truth for the product name. Everything user-visible — the
// browser tab, the login hero, the sidebar, the installed PWA — reads from
// here, so a rename is one env var, not a grep-and-pray across the codebase.
//
// Override at build time: VITE_APP_NAME=... npm run build
// The PWA manifest and index.html <title> are patched from the same env var in
// vite.config.ts, which cannot import this file (it runs before the app bundle).
// If you change the default below, change DEFAULT_APP_NAME there too.

export const APP_NAME = import.meta.env.VITE_APP_NAME ?? 'Bilimdan';

/** Domain the app is served from, for display in marketing copy and footers. */
export const APP_DOMAIN = import.meta.env.VITE_APP_DOMAIN ?? 'bilimdan.uz';

/**
 * Contact for school-partnership enquiries, surfaced on the public landing
 * page. Unset by default — the landing page must hide the CTA rather than
 * render a placeholder a stranger might actually try to use.
 */
export const CONTACT_TELEGRAM: string | undefined = import.meta.env.VITE_CONTACT_TELEGRAM;
