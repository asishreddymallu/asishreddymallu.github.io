/**
 * The shelf's stills look around a little (DESIGN.md §6, src/lib/desk/tilt.ts).
 *
 * Tilt: the "Tilt to look around" toggle on the first still is offered only on
 * a touch screen that can report how it is held, and not with reduced motion.
 * Pressed, it asks iOS for permission (and only then: iOS asks once a visitor
 * acts), and from then on every still moves inside its frame with the phone's
 * tilt, smoothed, from however it was held when tilt came on, slowly following
 * a new grip. Refused, or on a phone that cannot tell, it is offered no more.
 *
 * Nudge: a finger dragged sideways across a frame moves its still that way,
 * less and less, and when let go the still springs back, keeping the finger's
 * speed. The drag opens nothing; a tap still opens the frame's panel.
 */
import { releaseVelocity, VELOCITY_WINDOW_MS, type PointerSample } from '../lib/desk/sheet';
import { atRest, springFrame, type Spring } from '../lib/desk/spring';
import { NO_READING_MS, nudgeOffset, stillOffset, towards, upOf, upTowards, type Offset, type Up } from '../lib/desk/tilt';
import { currentDeskMode, DESK_MODE_EVENT } from './desk-mode-watch';

/** Each reading's share of where the stills sit: smooths the sensor's jitter. */
const SMOOTHING = 0.2;
/** Each reading's share of the grip the stills are measured from: a new grip becomes the rest in a few seconds. */
const REST_DRIFT = 0.005;
/** How far a finger moves sideways, in pixels, before it is a drag and not a tap. */
const DRAG_SLOP_PX = 6;
/** The nudge's spring lands once within this many pixels of rest. */
const SETTLED_PX = 0.05;
/** On the shelf while tilt is on. */
const TILTING_KEY = 'tilting';

type AskPermission = () => Promise<PermissionState>;

/** iOS's permission prompt for orientation, where there is one. */
const permissionPrompt = (): AskPermission | null => {
  const ask = (DeviceOrientationEvent as unknown as { requestPermission?: AskPermission }).requestPermission;
  return typeof ask === 'function' ? ask.bind(DeviceOrientationEvent) : null;
};

/** How far the screen is turned, in degrees: screen.orientation's, or window.orientation's on iOS before 16.4, which has no screen.orientation. */
const screenAngle = (): number =>
  (screen as Partial<Screen>).orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;

const px = (value: number) => (Math.round(value * 100) / 100).toString();

function watchTiltToggle(shelf: HTMLElement, button: HTMLButtonElement, reducedMotion: MediaQueryList): void {
  const coarse = matchMedia('(pointer: coarse)');
  let refused = false;
  /** While the browser asks the visitor: more taps change nothing until it has its answer. */
  let asking = false;
  let rest: Up | null = null;
  let shown: Offset = { x: 0, y: 0 };

  const place = ({ x, y }: Offset) => {
    shelf.style.setProperty('--tilt-x', px(x));
    shelf.style.setProperty('--tilt-y', px(y));
  };

  const offered = () => 'DeviceOrientationEvent' in window && coarse.matches && !reducedMotion.matches && !refused;

  /** While tilt waits for its first reading: none in NO_READING_MS, and the phone cannot tell. */
  let waiting: number | undefined;

  const turnOff = () => {
    clearTimeout(waiting);
    removeEventListener('deviceorientation', read);
    delete shelf.dataset[TILTING_KEY];
    button.setAttribute('aria-pressed', 'false');
    rest = null;
    shown = { x: 0, y: 0 };
    shelf.style.removeProperty('--tilt-x');
    shelf.style.removeProperty('--tilt-y');
  };

  const sync = () => {
    const offer = offered();
    // A toggle going while it has focus hands it to its frame's link, below it, rather than drop it.
    if (!offer && document.activeElement === button) {
      button.closest('[data-shelf-frame]')?.querySelector<HTMLElement>('[data-shelf-open]')?.focus({ preventScroll: true });
    }
    button.hidden = !offer;
    if (button.hidden) turnOff();
  };

  /** Tilt is not to be had here: turned off, and offered no more. */
  const refuse = () => {
    refused = true;
    sync();
  };

  function read({ beta, gamma }: DeviceOrientationEvent): void {
    // A phone with no sensor to ask says so with an empty reading.
    if (beta === null || gamma === null) {
      refuse();
      return;
    }
    clearTimeout(waiting);
    const now = upOf({ beta, gamma });
    rest = rest ? upTowards(rest, now, REST_DRIFT) : now;
    const target = stillOffset(now, rest, screenAngle());
    shown = { x: towards(shown.x, target.x, SMOOTHING), y: towards(shown.y, target.y, SMOOTHING) };
    place(shown);
  }

  const turnOn = async () => {
    // Asked at once, inside the tap, as iOS requires. Only a no stops it here: Chrome answers
    // "prompt" where it shows none, and its readings say whether it can tell.
    const ask = permissionPrompt();
    if (ask) {
      asking = true;
      const answer = await ask().catch((): PermissionState => 'denied');
      asking = false;
      if (answer === 'denied') {
        refuse();
        return;
      }
      // The page left the shelf, or motion was reduced, while the visitor answered.
      if (!offered() || currentDeskMode() !== 'shelf') return;
    }
    shelf.dataset[TILTING_KEY] = '';
    button.setAttribute('aria-pressed', 'true');
    addEventListener('deviceorientation', read);
    clearTimeout(waiting);
    waiting = window.setTimeout(refuse, NO_READING_MS);
  };

  button.addEventListener('click', () => {
    if (asking) return;
    if (button.getAttribute('aria-pressed') === 'true') turnOff();
    else void turnOn();
  });
  reducedMotion.addEventListener('change', sync);
  coarse.addEventListener('change', sync);
  // Off the shelf, the stills are hidden: nothing to tilt.
  document.addEventListener(DESK_MODE_EVENT, () => {
    if (currentDeskMode() !== 'shelf') turnOff();
  });
  sync();
}

interface Nudge {
  readonly pointer: number;
  readonly still: HTMLElement;
  readonly fromX: number;
  readonly fromY: number;
  /** Whether it has moved far enough sideways to be a drag. */
  readonly dragging: boolean;
  /** Where the still has sat lately, for its speed as it is let go. */
  readonly samples: readonly PointerSample[];
}

function watchNudges(shelf: HTMLElement, reducedMotion: MediaQueryList): void {
  let nudge: Nudge | null = null;
  /** A drag just ended: the click it makes is not a tap. */
  let swallowClick = false;
  const springs = new Map<HTMLElement, number>();

  const place = (still: HTMLElement, x: number) => {
    if (x === 0) still.style.removeProperty('--nudge-x');
    else still.style.setProperty('--nudge-x', px(x));
  };

  const stopSpring = (still: HTMLElement) => {
    const frame = springs.get(still);
    if (frame !== undefined) cancelAnimationFrame(frame);
    springs.delete(still);
  };

  const springBack = (still: HTMLElement, from: number, velocity: number) => {
    stopSpring(still);
    if (reducedMotion.matches) {
      place(still, 0);
      return;
    }
    let spring: Spring = { value: from, velocity };
    let last = performance.now();
    const step = (time: number) => {
      spring = springFrame(spring, 0, (time - last) / 1000, SETTLED_PX);
      last = time;
      place(still, spring.value);
      if (atRest(spring, 0)) springs.delete(still);
      else springs.set(still, requestAnimationFrame(step));
    };
    springs.set(still, requestAnimationFrame(step));
  };

  shelf.addEventListener('pointerdown', (event) => {
    swallowClick = false;
    if (!event.isPrimary || event.button !== 0) return;
    const frame = event.target instanceof Element ? event.target.closest('[data-shelf-frame]') : null;
    const still = frame?.querySelector<HTMLElement>('[data-shelf-still]');
    if (!still || (event.target instanceof Element && event.target.closest('button, [data-shelf-skip]'))) return;
    stopSpring(still);
    nudge = { pointer: event.pointerId, still, fromX: event.clientX, fromY: event.clientY, dragging: false, samples: [] };
  });

  shelf.addEventListener('pointermove', (event) => {
    if (!nudge || event.pointerId !== nudge.pointer) return;
    const dx = event.clientX - nudge.fromX;
    if (!nudge.dragging) {
      // Up and down is the page's to scroll; only a sideways drag nudges.
      if (Math.abs(dx) < DRAG_SLOP_PX || Math.abs(dx) < Math.abs(event.clientY - nudge.fromY)) return;
      nudge = { ...nudge, dragging: true };
    }
    const x = reducedMotion.matches ? 0 : nudgeOffset(dx);
    place(nudge.still, x);
    const now: PointerSample = { position: x, at: event.timeStamp };
    nudge = { ...nudge, samples: [...nudge.samples.filter(({ at }) => now.at - at <= VELOCITY_WINDOW_MS), now] };
  });

  const release = (event: PointerEvent, cancelled: boolean) => {
    if (!nudge || event.pointerId !== nudge.pointer) return;
    const { still, dragging, samples } = nudge;
    nudge = null;
    if (!dragging) return;
    // The click a drag makes comes straight after it lets go, if at all: forget it once past.
    swallowClick = !cancelled;
    setTimeout(() => {
      swallowClick = false;
    }, 0);
    const last = samples.at(-1);
    springBack(still, last?.position ?? 0, cancelled ? 0 : releaseVelocity([...samples, { position: last?.position ?? 0, at: event.timeStamp }]));
  };

  shelf.addEventListener('pointerup', (event) => release(event, false));
  shelf.addEventListener('pointercancel', (event) => release(event, true));

  // Before the panel's own click handler, on the document: a drag's click opens nothing.
  shelf.addEventListener(
    'click',
    (event) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
    },
    { capture: true },
  );
}

export function watchTilt(shelf: HTMLElement): void {
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const button = shelf.querySelector<HTMLButtonElement>('[data-shelf-tilt]');
  if (button) watchTiltToggle(shelf, button, reducedMotion);
  watchNudges(shelf, reducedMotion);
}
