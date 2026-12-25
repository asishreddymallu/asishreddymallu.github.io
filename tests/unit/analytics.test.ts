import { afterEach, describe, expect, it, vi } from 'vitest';
import { GOATCOUNTER_CODE } from '../../src/data/analytics';
import { analyticsBeacon, countVisit, goatCounterEndpoint } from '../../src/lib/analytics';

const HOST = 'asishreddymallu.github.io';
const CODE = 'asish';
const ENDPOINT = 'https://asish.goatcounter.com/count';
/** The inline beacon's most bytes as written; GitHub Pages compresses the page, where it adds about 0.4 KB. */
const MOST_BEACON_BYTES = 900;

describe('goatCounterEndpoint', () => {
  it("points at the site code's own /count", () => {
    expect(goatCounterEndpoint(CODE)).toBe(ENDPOINT);
    expect(goatCounterEndpoint('asish-reddy-2')).toBe('https://asish-reddy-2.goatcounter.com/count');
  });

  it.each(['', 'Asish', 'asish.example.com', 'a/b', 'a"b', '-asish', 'asish-', 'a'.repeat(64), 'asish</script>'])(
    'refuses %j, which is not a site code',
    (code) => {
      expect(() => goatCounterEndpoint(code)).toThrow(/not a GoatCounter site code/);
    },
  );
});

describe('analyticsBeacon', () => {
  it('writes nothing into the page while there is no site code', () => {
    expect(analyticsBeacon(null, HOST)).toBeNull();
  });

  it('refuses a code that is not a site code, so a bad one fails the build', () => {
    expect(() => analyticsBeacon('Not a code', HOST)).toThrow(/not a GoatCounter site code/);
  });

  it(`stays small: under ${MOST_BEACON_BYTES} bytes of inline script`, () => {
    expect(Buffer.byteLength(analyticsBeacon(CODE, HOST) ?? '')).toBeLessThan(MOST_BEACON_BYTES);
  });

  it("takes the site's own code, while one is set, as a site code", () => {
    expect(() => analyticsBeacon(GOATCOUNTER_CODE, HOST)).not.toThrow();
  });
});

interface PageOptions {
  readonly readyState?: DocumentReadyState;
  readonly idleCallbacks?: boolean;
  readonly host?: string;
  readonly webdriver?: boolean;
  readonly doNotTrack?: string | null;
  readonly globalPrivacyControl?: boolean;
}

/** How long the module's beacon is told it may wait for idle, when a test calls it itself. */
const IDLE_TIMEOUT_MS = 5000;
/**
 * The two ways the beacon runs: as the inline script a page carries, which must work on its own, and
 * as the module's function it is written from, so coverage can see its lines.
 */
const STARTS: readonly [string, () => void][] = [
  ['as the inline script', () => new Function(analyticsBeacon(CODE, HOST) ?? '')()],
  ["as the module's function", () => countVisit(ENDPOINT, HOST, IDLE_TIMEOUT_MS)],
];

/**
 * Starts the beacon as a page would, with only the browser globals it reads.
 * Nothing it waits for (load, idle, a timer) runs until the test steps it along.
 */
function openPage(
  start: () => void,
  {
    readyState = 'loading',
    idleCallbacks = true,
    host = HOST,
    webdriver = false,
    doNotTrack = null,
    globalPrivacyControl,
  }: PageOptions = {},
) {
  const sent: string[] = [];
  const waiting: (() => void)[] = [];
  const idleTimeouts: number[] = [];
  vi.stubGlobal('location', { hostname: host, pathname: '/quick/' });
  vi.stubGlobal('document', { title: 'Quick view & contact', referrer: 'https://www.google.com/', readyState });
  vi.stubGlobal('navigator', { webdriver, doNotTrack, globalPrivacyControl });
  vi.stubGlobal('screen', { width: 390, height: 844 });
  vi.stubGlobal('devicePixelRatio', 3);
  vi.stubGlobal(
    'Image',
    class {
      set src(url: string) {
        sent.push(url);
      }
    },
  );
  vi.stubGlobal('addEventListener', (type: string, listener: () => void) => {
    if (type === 'load') waiting.push(listener);
  });
  vi.stubGlobal(
    'requestIdleCallback',
    idleCallbacks
      ? (run: () => void, options: { timeout: number }) => {
          idleTimeouts.push(options.timeout);
          waiting.push(run);
        }
      : undefined,
  );
  vi.stubGlobal('setTimeout', (run: () => void) => waiting.push(run));
  start();
  const runAll = (): void => {
    while (waiting.length > 0) waiting.shift()?.();
  };
  return { sent, waiting, idleTimeouts, runAll };
}

describe.each(STARTS)('the beacon in the page, %s', (_, start) => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('counts once, after load and only when the browser is idle', () => {
    const page = openPage(start);
    expect(page.sent).toEqual([]);
    page.waiting.shift()?.();
    expect(page.sent, 'counted before the browser was idle').toEqual([]);
    expect(page.idleTimeouts).toHaveLength(1);
    expect(page.idleTimeouts[0]).toBeGreaterThan(0);
    page.runAll();
    expect(page.sent).toHaveLength(1);
  });

  it('names the page, its title, where the visitor came from, the screen and a cache-buster, and nothing else', () => {
    const page = openPage(start);
    page.runAll();
    const url = new URL(page.sent[0] ?? '');
    expect(`${url.origin}${url.pathname}`).toBe(ENDPOINT);
    const { rnd, ...visit } = Object.fromEntries(url.searchParams);
    expect(visit).toEqual({
      p: '/quick/',
      t: 'Quick view & contact',
      r: 'https://www.google.com/',
      s: '390,844,3',
    });
    expect(rnd).toMatch(/^[a-z0-9]+$/);
  });

  it('on a page that has already loaded, waits only for the browser to be idle', () => {
    const page = openPage(start, { readyState: 'complete' });
    expect(page.idleTimeouts).toHaveLength(1);
    page.runAll();
    expect(page.sent).toHaveLength(1);
  });

  it('without idle callbacks, as in Safari, counts on the next task after load', () => {
    const page = openPage(start, { idleCallbacks: false });
    page.runAll();
    expect(page.idleTimeouts).toEqual([]);
    expect(page.sent).toHaveLength(1);
  });

  it.each<[string, PageOptions]>([
    ['on localhost', { host: 'localhost' }],
    ["on someone else's copy of the site", { host: 'someone-else.github.io' }],
    ['in an automated browser, such as the tests', { webdriver: true }],
    ['with Do Not Track', { doNotTrack: '1' }],
    ['with Global Privacy Control', { globalPrivacyControl: true }],
  ])('counts nothing %s', (_, options) => {
    const page = openPage(start, options);
    page.runAll();
    expect(page.sent).toEqual([]);
  });
});
