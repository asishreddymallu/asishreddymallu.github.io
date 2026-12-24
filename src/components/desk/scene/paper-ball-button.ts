/**
 * The paper ball's one control (DESIGN.md §1): a button over the ball, "Throw
 * a paper ball", made once the scene is drawn and put last in the desk's Tab
 * order, after the tour's pill. It is placed over the ball each time the stops
 * are (DESK_SIZE_EVENT), under the stops' layer, so where the two overlap the
 * stop wins, and hidden while a panel or the tour covers the desk, while the
 * scene is not on show, and off the desk. Pointing at it or focusing it lifts
 * the ball, as the stops lift their objects; the first time, the throw's own
 * code loads (src/scripts/paper-ball-throw.ts), so a visit that never comes
 * near the ball never downloads it. Styled inline: a stylesheet imported here
 * would join the scene's code, which the page's own script preloads.
 */
import { deskCamera, project, type Stage } from '../../../lib/desk/framing';
import { boxCentre, type Vec3 } from '../../../lib/desk/geometry';
import { deskObject } from '../../../lib/desk/layout';
import type { TooltipState } from '../../../lib/desk/tooltip-timing';
import { currentDeskMode, DESK_MODE_EVENT } from '../../../scripts/desk-mode-watch';
import { DESK_PANEL_EVENT, readPanel } from '../../../scripts/desk-panel-event';
import { DESK_SIZE_EVENT, stageSize } from '../../../scripts/desk-stops';
import type { ThrowSetup } from '../../../scripts/paper-ball-throw';
import type { PaperBallStore } from './paper-ball-store';

const LABEL = 'Throw a paper ball';
/**
 * The ball's middle, resting at home, and a point a radius to its side, from
 * its box on the desk: a sphere's box is exact (parts.ts). Its radius is not
 * imported (paper-ball-look.ts): that module comes with the throw's code.
 */
const BALL = deskObject('paper-ball').bounds;
const CENTRE = boxCentre(BALL);
const SIDE: Vec3 = [BALL.max[0], CENTRE[1], CENTRE[2]];
/** Under the stops' layer (z-index 3, DeskStage.astro), over the hero's band (2, earlier on the page). */
const LAYER = '2';
/** The smallest the button is, however small the ball is drawn: a comfortable target (framing.ts MIN_HIT_PX). */
const MIN_HIT = '44px';

/** A round button the ball's size, centred on it. */
function place(button: HTMLElement, size: Stage): void {
  const camera = deskCamera(size);
  const middle = project(CENTRE, camera, size);
  const across = 2 * Math.abs(project(SIDE, camera, size).x - middle.x);
  Object.assign(button.style, {
    left: `${middle.x}px`,
    top: `${middle.y}px`,
    width: `${across}px`,
    height: `${across}px`,
  });
}

function createButton(): HTMLButtonElement {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset['paperBall'] = '';
  const label = document.createElement('span');
  label.className = 'visually-hidden';
  label.textContent = LABEL;
  button.append(label);
  Object.assign(button.style, {
    position: 'absolute',
    zIndex: LAYER,
    translate: '-50% -50%',
    minWidth: MIN_HIT,
    minHeight: MIN_HIT,
    padding: '0',
    border: '0',
    borderRadius: '50%',
    background: 'none',
    cursor: 'grab',
    // A drag throws the ball; it never scrolls the page.
    touchAction: 'none',
  });
  return button;
}

/** Shown only on the live desk, with nothing over it. */
function followShown(stage: HTMLElement, button: HTMLElement): void {
  const update = () => {
    button.hidden = currentDeskMode() !== 'desk' || readPanel(stage) !== null || stage.dataset['deskState'] !== 'ready';
  };
  stage.addEventListener(DESK_PANEL_EVENT, update);
  document.addEventListener(DESK_MODE_EVENT, update);
  new MutationObserver(update).observe(stage, { attributes: true, attributeFilter: ['data-desk-state'] });
  update();
}

/** Lifts the ball while the button is pointed at, or focused from the keyboard, as the stops do (desk-hover.ts). */
function followHover(button: HTMLElement, balls: PaperBallStore): void {
  let pointed = false;
  let focused = false;
  const show = () => {
    if (balls.read().hovered !== (pointed || focused)) balls.update({ hovered: pointed || focused });
  };
  button.addEventListener('pointerenter', () => {
    pointed = true;
    show();
  });
  button.addEventListener('pointerleave', () => {
    pointed = false;
    show();
  });
  button.addEventListener('focus', () => {
    focused = button.matches(':focus-visible');
    show();
  });
  button.addEventListener('blur', () => {
    focused = false;
    show();
  });
}

/**
 * The desk's label's state, kept from now on: a label that just closed over
 * another object makes the ball's show at once, as the stops' do.
 */
function followTip(tip: HTMLElement | null): () => TooltipState {
  let state: TooltipState = tip && 'open' in tip.dataset ? { kind: 'open' } : { kind: 'cold' };
  if (tip) {
    new MutationObserver(() => {
      const open = 'open' in tip.dataset;
      if (open === (state.kind === 'open')) return;
      state = open ? { kind: 'open' } : { kind: 'closed', at: performance.now() };
    }).observe(tip, { attributes: true, attributeFilter: ['data-open'] });
  }
  return () => state;
}

/** Loads the throw's code the first time the button is pointed at or focused, and starts it. */
function loadThrowOnce(setup: Omit<ThrowSetup, 'first' | 'clicked'>): void {
  const { button } = setup;
  const triggers = ['pointerenter', 'focus'] as const;
  const load = (event: Event) => {
    for (const type of triggers) button.removeEventListener(type, load);
    // A click while the code loads is a throw once it has.
    let clicked = false;
    const early = () => {
      clicked = true;
    };
    button.addEventListener('click', early);
    const first = { by: event.type === 'focus' ? 'focus' : 'pointer', at: event.timeStamp } as const;
    import('../../../scripts/paper-ball-throw')
      .then(({ startThrows }) => {
        button.removeEventListener('click', early);
        startThrows({ ...setup, first, clicked });
      })
      .catch((error: unknown) => {
        // The ball stays on the desk, as it was before it could be thrown, and settles back: its
        // button goes from under the pointer or focus with no pointerleave or blur. The console keeps the cause.
        setup.balls.update({ hovered: false });
        button.remove();
        reportError(error);
      });
  };
  for (const type of triggers) button.addEventListener(type, load);
}

/** Adds the ball's button to the desk, once the scene is drawn. */
export function addThrowButton(stage: HTMLElement, balls: PaperBallStore, reducedMotion: () => boolean): void {
  const after = stage.querySelector('[data-desk-tour-start]');
  if (!after) return;
  const button = createButton();
  after.after(button);
  const size = stageSize(stage);
  if (size) place(button, size);
  stage.addEventListener(DESK_SIZE_EVENT, (event) => place(button, (event as CustomEvent<Stage>).detail));
  followShown(stage, button);
  followHover(button, balls);
  const tipState = followTip(stage.querySelector<HTMLElement>('[data-desk-tip]'));
  loadThrowOnce({ stage, button, balls, reducedMotion, tipState });
}
