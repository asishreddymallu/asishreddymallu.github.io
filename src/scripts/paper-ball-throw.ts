/**
 * The paper ball's throw (DESIGN.md §1, §5), loaded the first time its button
 * is pointed at or focused (src/components/desk/scene/paper-ball-button.ts).
 * Dragged, the ball follows the pointer directly over the desk; let go, it
 * flies on at the speed it was moving (src/lib/desk/paper-ball.ts), drawn by
 * the scene in each frame until it settles. A click without a drag, or Enter
 * or Space, throws a fixed arc that always lands. In the bin it stays in the
 * pile and the score under the bin counts the throws in a row; a miss shrinks
 * away. Either way a new ball crumples in at home. With reduced motion a
 * throw lands in the bin at once, and the new ball is home in the same frame.
 */
import { PaperBallThrown } from '../components/desk/scene/PaperBallThrown';
import type { LooseBall, PaperBallStore } from '../components/desk/scene/paper-ball-store';
import { deskCamera, deskSlab, pointsRect, type CameraPose, type Stage } from '../lib/desk/framing';
import { add, boxCorners, type Vec3 } from '../lib/desk/geometry';
import {
  advance,
  BIN,
  deskWorld,
  flight,
  held,
  HELD_Y,
  HOME,
  keyboardThrow,
  pointAtHeight,
  release,
  settled,
  type Ball,
  type Sample,
  type World,
} from '../lib/desk/paper-ball';
import { labelDelay, placeLabel, placeScore } from '../lib/desk/paper-ball-label';
import { PILE_SIZE } from '../lib/desk/paper-ball-look';
import { crumpleAt, NO_SPIN, rolled, SHRINK_MS, shrinkAt, spinOf, type Quat } from '../lib/desk/paper-ball-pose';
import { NO_STREAK, scored, streakText, type Outcome, type Streak } from '../lib/desk/paper-ball-score';
import type { TooltipState } from '../lib/desk/tooltip-timing';
import { ROLL_MS, wheels, type Wheel } from '../lib/odometer';
import styles from '../styles/paper-ball.css?inline';
import { DESK_SIZE_EVENT, stageSize } from './desk-stops';

export interface ThrowSetup {
  readonly stage: HTMLElement;
  readonly button: HTMLButtonElement;
  readonly balls: PaperBallStore;
  readonly reducedMotion: () => boolean;
  /** The desk's label's state, kept since the scene was drawn (paper-ball-button.ts). */
  readonly tipState: () => TooltipState;
  /** How the visitor first came to the ball, and when: its label shows as if this code had been there. */
  readonly first: { readonly by: 'pointer' | 'focus'; readonly at: number };
  /** Whether the button was clicked while this code loaded: that is a throw. */
  readonly clicked: boolean;
}

/** A press that moves less than this is a click: a thrown arc, not a drag. */
const DRAG_PX = 4;
/** How far back the held ball's places are kept: more than release() reads. */
const SAMPLES_MS = 200;
/** How long "Missed" stays before the score fades. */
const MISSED_SHOWN_MS = 2000;
/** The site's ease-out (--ease-out in tokens.css; ROLL_EASE in src/lib/odometer.ts), for the Web Animations API. */
const EASE_OUT = 'cubic-bezier(0.23, 1, 0.32, 1)';

/** The stage as the scene draws it now, and the world a throw flies through on it. */
interface View {
  readonly size: Stage;
  readonly camera: CameraPose;
  readonly world: World;
}

type Throw =
  | { readonly kind: 'home' }
  | { readonly kind: 'pressed'; readonly pointer: number; readonly x: number; readonly y: number }
  | {
      readonly kind: 'held';
      readonly pointer: number;
      readonly at: Vec3;
      readonly spin: Quat;
      readonly samples: readonly Sample[];
      readonly view: View;
    }
  | {
      readonly kind: 'flying';
      readonly ball: Ball;
      readonly carry: number;
      readonly spin: Quat;
      readonly world: World;
      readonly counted: boolean;
    }
  | { readonly kind: 'shrinking'; readonly at: Vec3; readonly spin: Quat; readonly since: number }
  | { readonly kind: 'crumpling'; readonly since: number };

const AT_HOME: Throw = { kind: 'home' };

function addStyles(): void {
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
}

/** The ball where the throw has it, whole. */
function whole(at: Vec3, spin: Quat): LooseBall {
  return { at, spin, size: 1, squash: 1, away: true };
}

/** A new ball crumpling in at home, `ms` after it started. */
function crumpling(ms: number): { readonly loose: LooseBall; readonly done: boolean } {
  const { size, squash, twist, done } = crumpleAt(ms);
  return { loose: { at: HOME, spin: spinOf([0, twist, 0]), size, squash, away: false }, done };
}

interface PointerHands {
  readonly state: () => Throw;
  readonly set: (next: Throw) => void;
  readonly view: () => View | null;
  readonly letFly: (at: Vec3, velocity: Vec3, spin: Quat, world: World) => void;
  readonly throwArc: () => void;
  readonly crumpleIn: () => void;
  readonly show: (loose: LooseBall) => void;
}

/** Moves the ball from pointer to bin, and tells `counted` how each throw ended. */
function createThrower({ stage, button, balls, reducedMotion }: ThrowSetup, counted: (outcome: Outcome) => void) {
  let state: Throw = AT_HOME;

  const view = (): View | null => {
    const size = stageSize(stage);
    if (!size) return null;
    const camera = deskCamera(size);
    return { size, camera, world: deskWorld(deskSlab(size, camera), balls.read().pile) };
  };
  const pileOneMore = () => Math.min(balls.read().pile + 1, PILE_SIZE);

  const crumpleIn = () => {
    state = { kind: 'crumpling', since: performance.now() };
    balls.update({ loose: crumpling(0).loose });
  };

  const letFly = (at: Vec3, velocity: Vec3, spin: Quat, world: World) => {
    if (reducedMotion()) {
      // In the bin, and the new ball at home, in one frame.
      state = AT_HOME;
      counted('in');
      balls.update({ loose: null, pile: pileOneMore() });
      return;
    }
    state = { kind: 'flying', ball: flight(at, velocity), carry: 0, spin, world, counted: false };
    balls.update({ loose: whole(at, spin) });
  };

  const throwArc = () => {
    const now = view();
    if (state.kind === 'home' && now) letFly(HOME, keyboardThrow(), NO_SPIN, now.world);
  };

  const flyOn = (current: Extract<Throw, { kind: 'flying' }>, seconds: number): boolean => {
    const { ball, carry } = advance(current.ball, seconds, current.world, current.carry);
    const spin = rolled(current.spin, current.ball.at, ball.at);
    const landed = ball.phase === 'in' && !current.counted;
    if (landed) counted('in');
    if (!settled(ball)) {
      state = { ...current, ball, carry, spin, counted: current.counted || landed };
      balls.update({ loose: whole(ball.at, spin) });
    } else if (ball.phase === 'in') {
      balls.update({ pile: pileOneMore() });
      crumpleIn();
    } else {
      counted('missed');
      state = { kind: 'shrinking', at: ball.at, spin, since: performance.now() };
    }
    return true;
  };

  const shrinkOn = ({ at, spin, since }: Extract<Throw, { kind: 'shrinking' }>): boolean => {
    const ms = performance.now() - since;
    if (ms >= SHRINK_MS) crumpleIn();
    else balls.update({ loose: { ...whole(at, spin), size: shrinkAt(ms) } });
    return true;
  };

  const crumpleOn = ({ since }: Extract<Throw, { kind: 'crumpling' }>): boolean => {
    const { loose, done } = crumpling(performance.now() - since);
    if (done) state = AT_HOME;
    balls.update({ loose: done ? null : loose });
    return !done;
  };

  /** The scene's frame: moves the ball on, and says whether it still moves. */
  const drive = (seconds: number): boolean => {
    if (state.kind === 'flying') return flyOn(state, seconds);
    if (state.kind === 'shrinking') return shrinkOn(state);
    if (state.kind === 'crumpling') return crumpleOn(state);
    return false;
  };

  followPointer(button, stage, {
    state: () => state,
    set: (next) => {
      state = next;
    },
    view,
    letFly,
    throwArc,
    crumpleIn,
    show: (loose) => balls.update({ loose }),
  });
  button.addEventListener('click', (event) => {
    // Enter and Space click with no pointer; a pointer's click was thrown as it let go.
    if (event.detail === 0) throwArc();
  });

  return { drive, throwArc, busy: () => state.kind !== 'home' && state.kind !== 'crumpling' };
}

/** Carries the held ball to where the pointer's moves since the last event put it. */
function carried(current: Extract<Throw, { kind: 'held' }>, event: PointerEvent, stage: HTMLElement): Extract<Throw, { kind: 'held' }> {
  const box = stage.getBoundingClientRect();
  const moves = event.getCoalescedEvents?.() ?? [];
  let { at, spin, samples } = current;
  for (const move of moves.length > 0 ? moves : [event]) {
    const { camera, size, world } = current.view;
    const point = pointAtHeight(move.clientX - box.left, move.clientY - box.top, HELD_Y, camera, size);
    // Above the desk's horizon the ball stays where it was.
    const next = point ? held(point, world) : at;
    spin = rolled(spin, at, next);
    at = next;
    samples = [...samples.filter(({ ms }) => move.timeStamp - ms <= SAMPLES_MS), { at, ms: move.timeStamp }];
  }
  return { ...current, at, spin, samples };
}

/** Picks the ball up once a press moves, carries it with the pointer, and lets it go on release. */
function followPointer(button: HTMLButtonElement, stage: HTMLElement, hands: PointerHands): void {
  const carry = (current: Extract<Throw, { kind: 'held' }>, event: PointerEvent) => {
    const next = carried(current, event, stage);
    hands.set(next);
    hands.show(whole(next.at, next.spin));
  };
  button.addEventListener('pointerdown', (event) => {
    if (event.button !== 0 || !event.isPrimary || hands.state().kind !== 'home') return;
    button.setPointerCapture(event.pointerId);
    hands.set({ kind: 'pressed', pointer: event.pointerId, x: event.clientX, y: event.clientY });
  });
  button.addEventListener('pointermove', (event) => {
    const current = hands.state();
    if (current.kind === 'held' && current.pointer === event.pointerId) carry(current, event);
    if (current.kind !== 'pressed' || current.pointer !== event.pointerId) return;
    const view = hands.view();
    if (!view || Math.hypot(event.clientX - current.x, event.clientY - current.y) < DRAG_PX) return;
    button.style.cursor = 'grabbing';
    carry({ kind: 'held', pointer: event.pointerId, at: HOME, spin: NO_SPIN, samples: [], view }, event);
  });
  button.addEventListener('pointerup', (event) => {
    const current = hands.state();
    button.style.cursor = 'grab';
    if (current.kind === 'pressed' && current.pointer === event.pointerId) {
      hands.set(AT_HOME);
      hands.throwArc();
    } else if (current.kind === 'held' && current.pointer === event.pointerId) {
      hands.letFly(current.at, release(current.samples), current.spin, current.view.world);
    }
  });
  // The browser took the pointer, or the button lost its hold on it with no pointerup: the ball
  // is put back, and nothing is counted. A hold also ends just after every pointerup, which has
  // already thrown the ball: then this finds it in the air and leaves it there.
  const putBack = (event: PointerEvent) => {
    const current = hands.state();
    button.style.cursor = 'grab';
    if ((current.kind !== 'pressed' && current.kind !== 'held') || current.pointer !== event.pointerId) return;
    if (current.kind === 'held') hands.crumpleIn();
    else hands.set(AT_HOME);
  };
  button.addEventListener('pointercancel', putBack);
  button.addEventListener('lostpointercapture', putBack);
}

/** The stage rectangle `element` covers. */
function rectOn(stage: HTMLElement, element: Element) {
  const box = stage.getBoundingClientRect();
  const { left, top, right, bottom } = element.getBoundingClientRect();
  return { left: left - box.left, top: top - box.top, right: right - box.left, bottom: bottom - box.top };
}

/**
 * Shows "Throw a paper ball" in the desk's label, as the stops show theirs
 * (desk-hover.ts): after a moment the first time, at once just after another
 * label or for keyboard focus, and never while the ball is in the air.
 * Escape closes it, as it closes theirs (desk-hover.ts listens for it).
 */
function followLabel({ stage, button, tipState, first }: ThrowSetup, busy: () => boolean): void {
  const tip = stage.querySelector<HTMLElement>('[data-desk-tip]');
  if (!tip) return;
  const text = (button.textContent ?? '').trim();
  let wait = 0;
  const placeBeside = () => {
    const stageBox = stage.getBoundingClientRect();
    const place = placeLabel(rectOn(stage, button), { width: tip.offsetWidth, height: tip.offsetHeight }, stageBox);
    tip.style.left = `${place.left}px`;
    tip.style.top = `${place.top}px`;
    tip.style.setProperty('--origin-x', `${place.originX}px`);
    tip.dataset['side'] = place.side;
  };
  const show = () => {
    if (busy()) return;
    tip.textContent = text;
    placeBeside();
    tip.dataset['open'] = '';
  };
  // The stage changed size and the ball's button moved: its open label goes with it.
  stage.addEventListener(DESK_SIZE_EVENT, () => {
    if ('open' in tip.dataset && tip.textContent === text) placeBeside();
  });
  const hide = () => {
    window.clearTimeout(wait);
    // Only the ball's own label: a stop's may be open by now.
    if (tip.textContent === text) delete tip.dataset['open'];
  };
  const enter = (since: number) => {
    window.clearTimeout(wait);
    const delay = labelDelay(tipState(), since) - (performance.now() - since);
    if (delay <= 0) show();
    else wait = window.setTimeout(show, delay);
  };
  button.addEventListener('pointerenter', (event) => enter(event.timeStamp));
  button.addEventListener('pointerleave', (event) => {
    // Moving onto the label keeps it open (WCAG 1.4.13).
    if (event.relatedTarget !== tip) hide();
  });
  button.addEventListener('focus', () => {
    if (!button.matches(':focus-visible')) return;
    window.clearTimeout(wait);
    show();
  });
  button.addEventListener('blur', hide);
  button.addEventListener('pointerdown', hide);
  button.addEventListener('click', hide);
  if (first.by === 'focus' && button.matches(':focus-visible')) show();
  else if (first.by === 'pointer' && button.matches(':hover')) enter(first.at);
}

/** One digit's wheel of the count, rolling up from its old digit to its new one (src/lib/odometer.ts). */
function wheelOf({ from, steps, delayMs }: Wheel, still: boolean): HTMLElement {
  const turns = still ? 0 : Math.max(steps, 0);
  const digits = turns === 0 ? [(from + steps + 10) % 10] : Array.from({ length: turns + 1 }, (_, step) => (from + step) % 10);
  const strip = document.createElement('span');
  strip.className = 'paper-ball-strip';
  for (const digit of digits) {
    const cell = document.createElement('span');
    cell.textContent = String(digit);
    strip.append(cell);
  }
  if (turns > 0) {
    strip.animate([{ transform: 'translateY(0)' }, { transform: `translateY(${(-100 * turns) / (turns + 1)}%)` }], {
      duration: ROLL_MS,
      delay: delayMs,
      easing: EASE_OUT,
      fill: 'both',
    });
  }
  const wheel = document.createElement('span');
  wheel.className = 'paper-ball-wheel';
  wheel.append(strip);
  return wheel;
}

/** The chip's words, its count bold and rolling up from the count it showed before. */
function faceOf(text: string, count: string | null, before: string | null, still: boolean): Node[] {
  if (count === null) return [document.createTextNode(text)];
  const number = document.createElement('b');
  const turning = before === null ? null : wheels(before, count);
  if (turning) number.append(...turning.map((wheel) => wheelOf(wheel, still)));
  else number.textContent = count;
  return [number, document.createTextNode(text.slice(count.length))];
}

/** The bin's box on the desk, rim and all: the score is placed by it. */
const BIN_REACH = BIN.rimRadius + BIN.rimTube;
const BIN_BOX = {
  min: add(BIN.at, [-BIN_REACH, 0, -BIN_REACH]),
  max: add(BIN.at, [BIN_REACH, BIN.rimTop, BIN_REACH]),
};

/** The score under the bin: what each throw's end makes of the streak, said in words. */
function createScore(stage: HTMLElement, after: Element, reducedMotion: () => boolean): (streak: Streak) => void {
  const chip = document.createElement('p');
  chip.className = 'paper-ball-score';
  chip.setAttribute('role', 'status');
  const spoken = document.createElement('span');
  spoken.className = 'visually-hidden';
  const face = document.createElement('span');
  face.setAttribute('aria-hidden', 'true');
  chip.append(spoken, face);
  after.after(chip);
  let shown: string | null = null;
  let fade = 0;

  const place = () => {
    const size = stageSize(stage);
    if (!size) return;
    const bin = pointsRect(boxCorners(BIN_BOX), deskCamera(size), size);
    const where = placeScore(bin, { width: chip.offsetWidth, height: chip.offsetHeight }, size);
    chip.style.left = `${where.left}px`;
    chip.style.top = `${where.top}px`;
    chip.style.setProperty('--origin-x', `${where.originX}px`);
    chip.dataset['side'] = where.side;
  };
  stage.addEventListener(DESK_SIZE_EVENT, place);

  return (streak) => {
    const { text, count } = streakText(streak);
    spoken.textContent = text;
    face.replaceChildren(...faceOf(text, count, shown, reducedMotion()));
    shown = count;
    place();
    chip.dataset['shown'] = '';
    window.clearTimeout(fade);
    if (streak.last === 'missed') fade = window.setTimeout(() => delete chip.dataset['shown'], MISSED_SHOWN_MS);
  };
}

/** Starts the throw: from now on the ball's button picks it up, and the scene's frames move it. */
export function startThrows(setup: ThrowSetup): void {
  addStyles();
  // The scene draws the loose ball and the pile from now on, before anything can be thrown.
  setup.balls.addScene(PaperBallThrown);
  const showScore = createScore(setup.stage, setup.button, setup.reducedMotion);
  let streak = NO_STREAK;
  const thrower = createThrower(setup, (outcome) => {
    streak = scored(streak, outcome);
    showScore(streak);
  });
  followLabel(setup, thrower.busy);
  setup.balls.driveWith(thrower.drive);
  if (setup.clicked) thrower.throwArc();
}
