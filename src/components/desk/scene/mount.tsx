/**
 * Mounts the desk scene on a root of React Three Fiber's own. `<Canvas>`
 * registers every three.js class, and as an Astro island it would also ship
 * react-dom; this root registers only the classes the scene uses (plan D1).
 * It feeds the scene what happens on the page: the stage's size, the theme,
 * reduced motion, which object is hovered or focused, where the pointer is,
 * and the screen's idle flicker while the desk can be seen. The scene draws
 * only when one of these changes (plan: frameloop "demand").
 */
import { addAfterEffect, createRoot, extend, invalidate, type RenderProps, type Size } from '@react-three/fiber';
import { DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PointLight, SpotLight } from 'three';
import { IDLE_FPS, idleRuns, screenFlicker } from '../../../lib/desk/idle';
import { FOV_DEGREES } from '../../../lib/desk/view';
import { parseTheme, type Theme } from '../../../lib/theme';
import { DESK_HOVER_EVENT, readHover, type DeskHover } from '../../../scripts/desk-hover';
import { Desk } from './Desk';
import { createDeskInput, type DeskInputStore } from './input';

extend({ DirectionalLight, Group, HemisphereLight, Mesh, MeshBasicMaterial, PointLight, SpotLight });

/** Highest pixel ratio the canvas renders at. */
const MAX_DPR = 1.5;
/** The camera's clip range, in metres: the whole desk sits well inside it. */
const NEAR = 0.05;
const FAR = 10;
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';
/** The wall is the scene's background, so the canvas needs no transparency. */
const GL = { alpha: false, antialias: true } as const;
const CAMERA = { fov: FOV_DEGREES, near: NEAR, far: FAR } as const;

/**
 * The root's whole configuration. R3F resets every option a configure call
 * leaves out to its default (a frame loop that never stops, no pixel ratio
 * cap, tone mapping), so each call passes all of it. GL and CAMERA stay the
 * same objects, so later calls leave the renderer and camera alone.
 */
function configuration(canvas: HTMLCanvasElement): RenderProps<HTMLCanvasElement> {
  return {
    frameloop: 'demand',
    dpr: [1, MAX_DPR],
    size: sizeOf(canvas),
    flat: true,
    gl: GL,
    camera: CAMERA,
  };
}

interface View {
  readonly size: Size;
  readonly theme: Theme;
  readonly reducedMotion: boolean;
}

function sizeOf(canvas: HTMLCanvasElement): Size {
  return { width: canvas.clientWidth, height: canvas.clientHeight, top: 0, left: 0 };
}

function pageTheme(): Theme {
  return parseTheme(document.documentElement.dataset['theme']) ?? 'light';
}

/** Where the pointer is on the stage. Only a pointer hover moves the glow, so only then is a frame drawn. */
function followPointer(stage: HTMLElement, input: DeskInputStore): void {
  stage.addEventListener('pointermove', (event) => {
    const box = stage.getBoundingClientRect();
    const pointer = { x: event.clientX - box.left, y: event.clientY - box.top };
    input.update({ pointer }, input.read().hover?.by === 'pointer');
  });
  stage.addEventListener('pointerleave', () => input.update({ pointer: null }, false));
  stage.addEventListener(DESK_HOVER_EVENT, (event) => {
    input.update({ hover: (event as CustomEvent<DeskHover | null>).detail });
  });
}

/** The screen's idle flicker ticks only while the desk can be seen, and never with reduced motion. */
function runIdle(stage: HTMLElement, input: DeskInputStore, motion: MediaQueryList): void {
  let onScreen = false;
  let ticker = 0;
  const sync = () => {
    const pageVisible = document.visibilityState === 'visible';
    const runs = idleRuns({ reducedMotion: motion.matches, pageVisible, onScreen });
    if (runs && ticker === 0) {
      const tick = () => input.update({ flicker: screenFlicker(performance.now() / 1000) });
      ticker = window.setInterval(tick, 1000 / IDLE_FPS);
    }
    if (!runs && ticker !== 0) {
      window.clearInterval(ticker);
      ticker = 0;
      input.update({ flicker: 1 }, onScreen);
    }
  };
  new IntersectionObserver(([entry]) => {
    onScreen = entry?.isIntersecting ?? false;
    sync();
  }).observe(stage);
  document.addEventListener('visibilitychange', sync);
  motion.addEventListener('change', sync);
}

/** Resolves once the first frame is on the canvas. */
export async function mountDesk(stage: HTMLElement, canvas: HTMLCanvasElement): Promise<void> {
  const root = createRoot(canvas);
  await root.configure(configuration(canvas));
  const motion = matchMedia(REDUCED_MOTION);
  const input = createDeskInput(() => invalidate(), { hover: readHover(stage) });
  let view: View = { size: sizeOf(canvas), theme: pageTheme(), reducedMotion: motion.matches };
  const show = (change: Partial<View>) => {
    view = { ...view, ...change };
    root.render(<Desk stage={view.size} theme={view.theme} reducedMotion={view.reducedMotion} input={input} />);
  };
  const firstFrame = new Promise<void>((resolve) => {
    const stop = addAfterEffect(() => {
      stop();
      resolve();
    });
  });
  show({});
  new ResizeObserver(() => {
    void root.configure(configuration(canvas));
    show({ size: sizeOf(canvas) });
  }).observe(canvas);
  new MutationObserver(() => show({ theme: pageTheme() })).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme'],
  });
  motion.addEventListener('change', () => show({ reducedMotion: motion.matches }));
  followPointer(stage, input);
  runIdle(stage, input, motion);
  await firstFrame;
}
