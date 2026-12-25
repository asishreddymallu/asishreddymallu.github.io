/**
 * GoatCounter, the site's privacy-friendly analytics (CLAUDE.md launch checklist): it sets no cookie
 * and keeps nothing on the visitor's device, so there is no banner to show. Off while
 * src/data/analytics.ts has no site code: then the pages carry no tag and no bytes for it.
 *
 * Set, each page carries a beacon of a few hundred bytes, written inline so it costs no request of its
 * own and loads no script. Once the page has loaded and the browser is idle, it asks GoatCounter's
 * /count for a 1 by 1 image naming the page (p), its title (t), where the visitor came from (r) and
 * the screen (s), as GoatCounter's own script does, with a cache-buster (rnd). It counts nothing off
 * the site's own host, in a browser driven by tests or a bot, or for a visitor who asks not to be
 * tracked (Do Not Track or Global Privacy Control).
 */

/** A GoatCounter site code is the subdomain of its dashboard: lowercase letters, digits, inner dashes. */
const SITE_CODE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
/** The longest subdomain a host name allows. */
const MOST_CODE_CHARS = 63;
/** How long the beacon lets a busy browser put it off once the page has loaded. */
const IDLE_TIMEOUT_MS = 5000;

/** Where a site's visits are counted. Throws on a code that is not a site code, so the build stops. */
export function goatCounterEndpoint(code: string): string {
  if (code.length > MOST_CODE_CHARS || !SITE_CODE.test(code)) {
    throw new Error(
      `GOATCOUNTER_CODE ${JSON.stringify(code)} is not a GoatCounter site code: lowercase letters, digits and inner dashes.`,
    );
  }
  return `https://${code}.goatcounter.com/count`;
}

/**
 * The beacon, as it runs in the page. analyticsBeacon writes its source into the page, so it may use
 * only its arguments and the browser's globals. Safari has no idle callbacks, so there it counts on
 * the next task after load.
 */
export function countVisit(endpoint: string, host: string, idleTimeout: number): void {
  const send = (): void => {
    const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
    if (location.hostname !== host || nav.webdriver || nav.doNotTrack === '1' || nav.globalPrivacyControl) return;
    const query = new URLSearchParams({
      p: location.pathname,
      t: document.title,
      r: document.referrer,
      s: `${screen.width},${screen.height},${devicePixelRatio}`,
      rnd: Math.random().toString(36).slice(2, 7),
    });
    new Image().src = `${endpoint}?${query}`;
  };
  const whenIdle = (): void => {
    if (typeof requestIdleCallback === 'function') requestIdleCallback(send, { timeout: idleTimeout });
    else setTimeout(send);
  };
  if (document.readyState === 'complete') whenIdle();
  else addEventListener('load', whenIdle, { once: true });
}

/**
 * The inline script that counts a page's visits, or null while there is no site code. countedHost is
 * the site's own host name, from astro.config's `site`; visits anywhere else are not counted.
 */
export function analyticsBeacon(code: string | null, countedHost: string): string | null {
  if (code === null) return null;
  const settings = [goatCounterEndpoint(code), countedHost, IDLE_TIMEOUT_MS].map((value) => JSON.stringify(value));
  return `(${countVisit.toString()})(${settings.join(',')})`;
}
