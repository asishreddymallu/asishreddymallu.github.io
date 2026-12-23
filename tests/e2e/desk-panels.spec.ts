/**
 * The desk's panels (DESIGN.md §5, "Open object" and "Close"): each object but
 * the lamp is a button that opens one dialog, grown from the object while the
 * camera flies to it, holding the object's Quick view sections. Esc, the close
 * button or a click beside it closes it, and focus goes back to the object.
 * A link to a panel's section opens the panel; Back and Forward follow it.
 */
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { deskCamera, stopRect } from '../../src/lib/desk/framing';
import { FLIGHT_BACK_MS, FLIGHT_OUT_MS } from '../../src/lib/desk/flight';
import { FRAMES_IN_FLIGHT } from '../../src/lib/desk/gpu';
import { DESK_STOPS } from '../../src/lib/desk/layout';
import { growOrigin, PANEL_SECTIONS, panelLayout, panelOf } from '../../src/lib/desk/panels';
import { THEMES } from '../../src/lib/theme';
import { caseStudyPath, publishedProjects } from './projects';

const ON_PHONES_A_SHEET = 'Phones open the panel as a sheet over the shelf (desk-sheet.spec.ts)';
/** The two windows the panels were sketched for (plan, Phase 4a). */
const SKETCHED = [
  { width: 1440, height: 900 },
  { width: 1024, height: 768 },
] as const;
/** How long the scene must draw nothing to count as still. */
const STILL_MS = 300;
const LAYOUT_SLACK_PX = 1;
const RESUME_PDF = '/asish_resume.pdf';

/** Each object that opens a panel, with its panel. */
const PANELS = DESK_STOPS.flatMap((stop) => {
  const panel = panelOf(stop);
  return panel ? [{ stop, panel }] : [];
});

interface Frame {
  /** When the animation-frame callback that drew it began, on performance.now()'s clock. */
  readonly began: number;
  /** When it was drawn, on the same clock. */
  readonly drawn: number;
}

interface DeskLog {
  /** Each frame the scene drew. */
  readonly frames: Frame[];
  /** When each key went down, on the same clock. */
  readonly keys: { readonly key: string; readonly at: number }[];
  /** When each click came, on the same clock. */
  readonly clicks: number[];
  /** Every position the page scrolled to. */
  readonly scrolls: number[];
}

type LoggedWindow = Window & { deskLog?: DeskLog };

/** Logs every frame the scene draws, every key press, click and scroll, as an init script. */
function logDesk(): void {
  const log: DeskLog = { frames: [], keys: [], clicks: [], scrolls: [] };
  (window as LoggedWindow).deskLog = log;
  addEventListener('keydown', (event) => log.keys.push({ key: event.key, at: event.timeStamp }), { capture: true });
  addEventListener('click', (event) => log.clicks.push(event.timeStamp), { capture: true });
  addEventListener('scroll', () => log.scrolls.push(scrollY), { capture: true, passive: true });
  // When the animation-frame callback running now began: the scene draws inside one.
  let began = 0;
  const request = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    request((time) => {
      began = performance.now();
      callback(time);
    });
  const clear = WebGL2RenderingContext.prototype.clear;
  WebGL2RenderingContext.prototype.clear = function (this: WebGL2RenderingContext, mask: number) {
    // Each frame clears the screen's framebuffer once.
    if (this.getParameter(this.FRAMEBUFFER_BINDING) === null) log.frames.push({ began, drawn: performance.now() });
    clear.call(this, mask);
  };
}

type HeldWindow = Window & { fencesHeld?: boolean };

/**
 * Lets a test hold every fence the scene sets unpassed, as a GPU that has
 * fallen behind does (software WebGL on a busy machine), as an init script.
 */
function holdFences(): void {
  const status = WebGL2RenderingContext.prototype.getSyncParameter;
  WebGL2RenderingContext.prototype.getSyncParameter = function (
    this: WebGL2RenderingContext,
    sync: WebGLSync,
    name: GLenum,
  ): unknown {
    if ((window as HeldWindow).fencesHeld && name === this.SYNC_STATUS) return this.UNSIGNALED;
    return status.call(this, sync, name);
  };
}

const setFencesHeld = (page: Page, held: boolean): Promise<void> =>
  page.evaluate((value) => {
    (window as HeldWindow).fencesHeld = value;
  }, held);

const logOf = (page: Page): Promise<DeskLog> =>
  page.evaluate(() => (window as LoggedWindow).deskLog ?? { frames: [], keys: [], clicks: [], scrolls: [] });

const deskNav = (page: Page) => page.getByRole('navigation', { name: 'Desk' });
const objectButton = (page: Page, label: string) => deskNav(page).getByRole('button', { name: label, exact: true });
const dialog = (page: Page) => page.getByRole('dialog');
const closeButton = (page: Page) => dialog(page).getByRole('button', { name: 'Close' });
const stage = (page: Page) => page.locator('[data-desk]');

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error(`${locator} has no box`);
  return box;
}

/** The pixel lengths in a computed CSS value, in order. */
function pixelsIn(value: string): number[] {
  return [...value.matchAll(/-?[\d.]+(?:e-?\d+)?px/g)].map(([length]) => Number.parseFloat(length));
}

/** The desk drawn and faded in over its poster. */
async function openDesk(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await expect(stage(page)).toHaveAttribute('data-desk-state', 'ready');
  await expect(page.locator('[data-desk] canvas')).toHaveCSS('opacity', '1');
}

/** Waits until the scene has drawn nothing for STILL_MS. */
async function still(page: Page): Promise<void> {
  await expect
    .poll(() => page.evaluate(() => performance.now() - ((window as LoggedWindow).deskLog?.frames.at(-1)?.drawn ?? 0)))
    .toBeGreaterThan(STILL_MS);
}

interface Flight {
  /** How long after the press the scene drew its last frame, the one the camera landed on. */
  readonly landed: number;
  /** How far into the flight, from its first frame, the frame before that one began. */
  readonly stillFlying: number;
}

/**
 * The camera's flight that a click or key press at `since` (on performance.now()'s
 * clock) set off, as the scene drew it. The flight's clock starts in the press's
 * own handler, so every frame after the press begins after the flight set off:
 * a flight that lands on its first frame once its time is up has the frame
 * before that one begin less than its time into it, however slowly frames come.
 */
function flightAfter({ frames }: DeskLog, since: number): Flight {
  const after = frames.filter(({ drawn }) => drawn >= since);
  if (after.some(({ began }) => began < since)) throw new Error('A frame after the press began before it');
  const [first] = after;
  const last = after.at(-1);
  const before = after.at(-2);
  return {
    landed: (last?.drawn ?? since) - since,
    stillFlying: first && before ? before.began - first.began : 0,
  };
}

/** When `key` last went down, on performance.now()'s clock. */
const lastPress = ({ keys }: DeskLog, key: string): number => keys.findLast((press) => press.key === key)?.at ?? Number.NaN;

/** As in desk.spec.ts: axe at rest, with motion stopped. */
async function axeViolations(page: Page): Promise<string[]> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'])
    .analyze();
  return results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`);
}

test.describe('on a desktop', () => {
  test.skip(({ isMobile }) => isMobile, ON_PHONES_A_SHEET);

  test('makes each object but the lamp a button that opens the panel', async ({ page }) => {
    await page.goto('/');
    // The panel's dialog: the tour's card is a dialog of its own (desk-tour.spec.ts).
    const panelId = await page.locator('dialog[data-desk-dialog]').getAttribute('id');
    expect(panelId).toBeTruthy();
    for (const stop of DESK_STOPS) {
      const button = objectButton(page, stop.label);
      if (panelOf(stop) === null) {
        await expect(button).toHaveAttribute('aria-pressed', /^(true|false)$/);
        await expect(button).not.toHaveAttribute('aria-haspopup');
      } else {
        await expect(button).toHaveAttribute('aria-haspopup', 'dialog');
        await expect(button).toHaveAttribute('aria-controls', panelId ?? '');
      }
    }
  });

  test("opens each object's panel with its Quick view sections, and puts them back when it closes", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    const sections = page.locator('main > section');
    const before = await sections.evaluateAll((all) => all.map(({ id }) => id));
    for (const { stop, panel } of PANELS) {
      await objectButton(page, stop.label).click();
      await expect(dialog(page)).toHaveAccessibleName(stop.label);
      await expect(page).toHaveURL(new RegExp(`/#${panel}$`));
      for (const id of PANEL_SECTIONS[panel]) await expect(dialog(page).locator(`#${id}`)).toBeVisible();
      await closeButton(page).click();
      await expect(dialog(page)).toBeHidden();
      await expect(page).toHaveURL(/\/$/);
      await expect(objectButton(page, stop.label)).toBeFocused();
    }
    expect(await sections.evaluateAll((all) => all.map(({ id }) => id))).toEqual(before);
  });

  test('opens a panel with Enter, its close button focused, and closes it with Esc', async ({ page }) => {
    await page.goto('/');
    await objectButton(page, 'Contact').focus();
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveAccessibleName('Contact');
    await expect(closeButton(page)).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(objectButton(page, 'Contact')).toBeFocused();
  });

  test('closes the panel with a click beside it, giving focus back to the object', async ({ page }) => {
    await page.goto('/');
    await objectButton(page, 'Projects').click();
    await expect(dialog(page)).toBeVisible();
    // The laptop's panel docks on the right, so the left of the stage is free.
    const box = await boxOf(dialog(page));
    await page.mouse.click(box.x / 2, box.y + box.height / 2);
    await expect(dialog(page)).toBeHidden();
    await expect(objectButton(page, 'Projects')).toBeFocused();
  });

  test('keeps one copy of every id while a panel is open', async ({ page }) => {
    await page.goto('/');
    await objectButton(page, 'About').click();
    await expect(dialog(page)).toBeVisible();
    const ids = await page.locator('[id]').evaluateAll((all) => all.map(({ id }) => id));
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
    for (const id of PANEL_SECTIONS.about) await expect(dialog(page).locator(`#${id}`)).toHaveCount(1);
  });

  test('opens the panel a link names without moving the page, and gives focus to its object on close', async ({
    page,
  }) => {
    await page.addInitScript(logDesk);
    await page.goto('/#projects');
    await expect(dialog(page)).toHaveAccessibleName('Projects');
    await expect(page).toHaveURL(/\/#projects$/);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    expect((await logOf(page)).scrolls.filter((y) => y !== 0)).toEqual([]);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await expect(objectButton(page, 'Projects')).toBeFocused();
  });

  test('opens About at its questions from #qa', async ({ page }) => {
    await page.goto('/#qa');
    await expect(dialog(page)).toHaveAccessibleName('About');
    await expect(dialog(page).getByRole('heading', { level: 2, name: 'Q&A' })).toBeInViewport();
    await expect(page).toHaveURL(/\/#qa$/);
  });

  test('closes the panel on Back and opens it again on Forward', async ({ page }) => {
    await page.goto('/');
    await objectButton(page, 'Skills').click();
    await expect(dialog(page)).toHaveAccessibleName('Skills');
    await expect(page).toHaveURL(/\/#skills$/);
    await page.goBack();
    await expect(dialog(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
    await page.goForward();
    await expect(dialog(page)).toHaveAccessibleName('Skills');
    await closeButton(page).click();
    await expect(dialog(page)).toBeHidden();
    await expect(page).toHaveURL(/\/$/);
  });

  test('opens the Contact panel from Get in touch, and gives focus back to the link', async ({ page }) => {
    await page.goto('/');
    const link = page.getByRole('region', { name: 'Asish Reddy Mallu' }).getByRole('link', { name: 'Get in touch' });
    await link.click();
    await expect(dialog(page)).toHaveAccessibleName('Contact');
    await expect(page).toHaveURL(/\/#contact$/);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await expect(link).toBeFocused();
  });

  test('follows a case-study link from the Projects panel, and Back opens the panel again', async ({ page }) => {
    const [project] = publishedProjects;
    if (!project) throw new Error('No published project to follow');
    await page.goto('/');
    await objectButton(page, 'Projects').click();
    await dialog(page).getByRole('link', { name: `Read the case study: ${project.title}` }).click();
    await expect(page).toHaveURL(new RegExp(`${caseStudyPath(project.id)}$`));
    await page.goBack();
    await expect(dialog(page)).toHaveAccessibleName('Projects');
    await expect(page).toHaveURL(/\/#projects$/);
  });

  test('shows the résumé as a page, with the PDF to download or to open in a new tab', async ({ page, request }) => {
    await page.goto('/');
    await objectButton(page, 'Résumé').click();
    await expect(dialog(page)).toHaveAccessibleName('Résumé');
    const preview = dialog(page).getByRole('img', { name: /résumé/i });
    await expect(preview).toBeVisible();
    await expect.poll(() => preview.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
    const download = dialog(page).getByRole('link', { name: 'Download PDF' });
    await expect(download).toHaveAttribute('href', RESUME_PDF);
    await expect(download).toHaveAttribute('download');
    const open = dialog(page).getByRole('link', { name: 'Open in new tab' });
    await expect(open).toHaveAttribute('href', RESUME_PDF);
    await expect(open).toHaveAttribute('target', '_blank');
    const response = await request.get(RESUME_PDF);
    expect(response.ok()).toBe(true);
    expect(response.headers()['content-type']).toContain('pdf');
  });

  for (const screen of SKETCHED) {
    test(`docks each panel away from its object and grows it from there, at ${screen.width} by ${screen.height}`, async ({
      page,
    }) => {
      await page.setViewportSize(screen);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.goto('/');
      const stageBox = await boxOf(stage(page));
      const size = { width: stageBox.width, height: stageBox.height };
      const camera = deskCamera(size);
      for (const { stop } of PANELS) {
        const object = stopRect(stop, camera, size);
        const { panel } = panelLayout(object, size);
        const grow = growOrigin(object, panel);
        await objectButton(page, stop.label).click();
        const box = await boxOf(dialog(page));
        const origin = pixelsIn(await dialog(page).evaluate((element) => getComputedStyle(element).transformOrigin));
        const at = `${stop.label} at ${screen.width} by ${screen.height}`;
        expect(Math.abs(box.x - stageBox.x - panel.left), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.y - stageBox.y - panel.top), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.width - (panel.right - panel.left)), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs(box.height - (panel.bottom - panel.top)), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs((origin[0] ?? Number.NaN) - grow.x), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        expect(Math.abs((origin[1] ?? Number.NaN) - grow.y), at).toBeLessThanOrEqual(LAYOUT_SLACK_PX);
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toBeHidden();
      }
    });
  }

  test('flies the camera to the object in 700 ms, and back home 20% faster', async ({ page }) => {
    await page.addInitScript(logDesk);
    await openDesk(page);
    // Nothing on the desk lifts, so only the camera moves the scene and the last frame is the one
    // it lands on: focus last moved by the mouse (pressed on the top bar's switch, let go off it,
    // so nothing switches), focus that comes back to the object then shows no ring, and the
    // pointer stays off the stage.
    const toggle = await boxOf(page.getByRole('banner').getByRole('button'));
    await page.mouse.move(toggle.x + toggle.width / 2, toggle.y + toggle.height / 2);
    await page.mouse.down();
    await page.mouse.move(1, 1);
    await page.mouse.up();
    await still(page);
    await objectButton(page, 'Projects').dispatchEvent('click');
    await expect(dialog(page)).toBeVisible();
    await page.waitForTimeout(FLIGHT_OUT_MS);
    await still(page);
    const opened = await logOf(page);
    const out = flightAfter(opened, opened.clicks.at(-1) ?? Number.NaN);
    await closeButton(page).dispatchEvent('click');
    await expect(dialog(page)).toBeHidden();
    await expect(objectButton(page, 'Projects')).toBeFocused();
    await expect(stage(page)).not.toHaveAttribute('data-desk-hover');
    await page.waitForTimeout(FLIGHT_BACK_MS);
    await still(page);
    const closed = await logOf(page);
    const back = flightAfter(closed, closed.clicks.at(-1) ?? Number.NaN);
    const ms = (value: number) => `${Math.round(value)} ms`;
    test.info().annotations.push({
      type: 'flight',
      description:
        `out: landed ${ms(out.landed)} after the click, the frame before began ${ms(out.stillFlying)} into the flight; ` +
        `back: landed ${ms(back.landed)}, the frame before began ${ms(back.stillFlying)} into it`,
    });
    // Each flight lands on its first frame once its time is up: never sooner, and never a frame later.
    expect(out.landed).toBeGreaterThanOrEqual(FLIGHT_OUT_MS);
    expect(out.stillFlying).toBeLessThan(FLIGHT_OUT_MS);
    expect(back.landed).toBeGreaterThanOrEqual(FLIGHT_BACK_MS);
    expect(back.stillFlying).toBeLessThan(FLIGHT_BACK_MS);
  });

  test('cuts the camera with reduced motion: one frame to open a panel and one to close it', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(logDesk);
    await openDesk(page);
    await objectButton(page, 'Projects').focus();
    await still(page);
    const before = (await logOf(page)).frames.length;
    await page.keyboard.press('Enter');
    await expect(dialog(page)).toBeVisible();
    await still(page);
    expect((await logOf(page)).frames.length - before).toBe(1);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await still(page);
    expect((await logOf(page)).frames.length - before).toBe(2);
  });

  test('starts the scene at the close-up after a link opens a panel, so closing flies it home', async ({ page }) => {
    await page.addInitScript(logDesk);
    await openDesk(page, '/#projects');
    await expect(dialog(page)).toHaveAccessibleName('Projects');
    await still(page);
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toBeHidden();
    await page.waitForTimeout(FLIGHT_BACK_MS);
    await still(page);
    const log = await logOf(page);
    expect(flightAfter(log, lastPress(log, 'Escape')).landed).toBeGreaterThanOrEqual(FLIGHT_BACK_MS);
  });

  test(`draws at most ${FRAMES_IN_FLIGHT} frames ahead of a GPU that has fallen behind, then catches up`, async ({
    page,
  }) => {
    await page.addInitScript(logDesk);
    await page.addInitScript(holdFences);
    await openDesk(page);
    await still(page);
    await setFencesHeld(page, true);
    const before = (await logOf(page)).frames.length;
    await objectButton(page, 'Projects').dispatchEvent('click');
    await expect(dialog(page)).toBeVisible();
    // The flight asks for a frame at every refresh; queued past what the GPU has drawn, they would all be
    // waited for at once when the page next shows the canvas (software compositing copies it back).
    await page.waitForTimeout(FLIGHT_OUT_MS);
    const held = (await logOf(page)).frames.length - before;
    expect(held).toBeLessThanOrEqual(FRAMES_IN_FLIGHT);
    await setFencesHeld(page, false);
    await expect.poll(async () => (await logOf(page)).frames.length - before).toBeGreaterThan(held);
  });

  test('draws a theme change and a new stage size at once, even while the GPU is behind', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addInitScript(logDesk);
    await page.addInitScript(holdFences);
    await openDesk(page);
    await still(page);
    await setFencesHeld(page, true);
    // Enough frames for the scene to have FRAMES_IN_FLIGHT of its own on the GPU.
    for (let frame = 0; frame < FRAMES_IN_FLIGHT; frame += 1) {
      await objectButton(page, 'Projects').focus();
      await objectButton(page, 'Skills').focus();
    }
    await still(page);
    const before = (await logOf(page)).frames.length;
    // The lamp's wipe shows the new lighting in the task that changed the theme.
    await page.getByRole('banner').getByRole('button').click();
    await expect.poll(async () => (await logOf(page)).frames.length).toBeGreaterThan(before);
    await still(page);
    const themed = (await logOf(page)).frames.length;
    // A new size clears the canvas, so the frame it is applied in is drawn, never shown cleared.
    const viewport = page.viewportSize();
    if (!viewport) throw new Error('The desktop project sets a viewport');
    await page.setViewportSize({ width: viewport.width - 120, height: viewport.height });
    await expect.poll(async () => (await logOf(page)).frames.length).toBeGreaterThan(themed);
  });

  for (const theme of THEMES) {
    test(`gives the panel a thin scrollbar in its ink, faint, over the paper, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto('/');
      await objectButton(page, 'Projects').click();
      await expect(dialog(page)).toBeVisible();
      const scrollbar = await dialog(page).evaluate((panel) => {
        /** A colour as it paints, red, green, blue and alpha from 0 to 255, whatever syntax it is written in. */
        const painted = (colour: string) => {
          const context = document.createElement('canvas').getContext('2d');
          if (!context) throw new Error('No 2D canvas');
          context.fillStyle = colour;
          context.fillRect(0, 0, 1, 1);
          return [...context.getImageData(0, 0, 1, 1).data];
        };
        const style = getComputedStyle(panel);
        const [thumb = '', track = ''] = style.scrollbarColor.split(/(?<=\))\s+/);
        return {
          width: style.scrollbarWidth,
          thumb: painted(thumb),
          track: painted(track),
          ink: painted(getComputedStyle(document.documentElement).getPropertyValue('--text')),
        };
      });
      expect(scrollbar.width).toBe('thin');
      const [red, green, blue, alpha = 0] = scrollbar.thumb;
      const [inkRed, inkGreen, inkBlue] = scrollbar.ink;
      // The thumb is the page's ink, faint: its alpha comes out of the canvas premultiplied and rounded.
      expect(Math.abs((red ?? 0) - (inkRed ?? 0))).toBeLessThanOrEqual(3);
      expect(Math.abs((green ?? 0) - (inkGreen ?? 0))).toBeLessThanOrEqual(3);
      expect(Math.abs((blue ?? 0) - (inkBlue ?? 0))).toBeLessThanOrEqual(3);
      expect(alpha).toBeGreaterThan(0);
      expect(alpha).toBeLessThan(255 / 2);
      expect(scrollbar.track[3], 'the track lets the paper show').toBe(0);
    });

    test(`has no axe violations with each panel open, ${theme}`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
      await page.goto('/');
      for (const { stop } of PANELS) {
        await objectButton(page, stop.label).click();
        await expect(dialog(page)).toBeVisible();
        expect(await axeViolations(page), stop.label).toEqual([]);
        await page.keyboard.press('Escape');
        await expect(dialog(page)).toBeHidden();
      }
    });
  }
});
