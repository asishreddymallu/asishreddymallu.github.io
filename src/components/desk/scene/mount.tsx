/**
 * Mounts the desk scene on a root of React Three Fiber's own. `<Canvas>`
 * registers every three.js class, and as an Astro island it would also ship
 * react-dom; this root registers only the classes the scene uses (plan D1).
 * It feeds the scene what happens on the page: the stage's size (the one
 * desk-stops.ts places the buttons for, so both use one framing), the theme,
 * reduced motion, which object is hovered or focused, where the pointer is
 * and which object's panel is open (src/scripts/desk-panel-event.ts), which
 * the camera flies to. The scene draws only when one of these changes (plan: frameloop
 * "demand"), and never while the page is on the shelf (src/scripts/desk-mode-watch.ts);
 * the screen's idle glow plays in CSS over it (src/lib/desk/idle.ts).
 * It starts in short tasks and never waits for the GPU inside one
 * (drawFirstFrame), so the page stays free while it loads, and it never draws
 * more than FRAMES_IN_FLIGHT frames ahead of the GPU (PacedDraw), so the page
 * never waits long for one later either. Once the scene is drawn, the paper
 * ball gets its button (paper-ball-button.ts), whose throw draws frames only
 * while the ball moves.
 */
import {
  addAfterEffect,
  addEffect,
  advance,
  createRoot,
  extend,
  flushSync,
  invalidate,
  useFrame,
  type RenderProps,
  type RootStore,
} from '@react-three/fiber';
import {
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  SpotLight,
  Texture,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import type { Stage } from '../../../lib/desk/framing';
import { checkPrograms, framePacer, gpuCaughtUp, nextTask, type FramePacer } from '../../../lib/desk/gpu';
import { DESK_OBJECTS, type DeskObjectId } from '../../../lib/desk/layout';
import { FOV_DEGREES } from '../../../lib/desk/view';
import { notesRollMs, parseNotes, type StageNotes } from '../../../lib/desk/notes';
import { stillStop } from '../../../lib/desk/shelf';
import { parseWindows, type ProjectWindow } from '../../../lib/desk/windows';
import { parseTheme, type Theme } from '../../../lib/theme';
import { DESK_HOVER_EVENT, readHover, type DeskHover } from '../../../scripts/desk-hover';
import { currentDeskMode, DESK_MODE_EVENT } from '../../../scripts/desk-mode-watch';
import { DESK_PANEL_EVENT, readPanel } from '../../../scripts/desk-panel-event';
import { DESK_SIZE_EVENT, stageSize } from '../../../scripts/desk-stops';
import { DESK_THEME_DRAWN_EVENT } from '../../../scripts/desk-theme-event';
import { Desk } from './Desk';
import { createDeskInput, sameHover, type DeskInputStore } from './input';
import { addThrowButton } from './paper-ball-button';
import { createPaperBallStore } from './paper-ball-store';
import { screenFontsReady } from './ScreenWindows';
import { objectMeshes, type DeskMeshes, type MaterialMesh } from './shapes';
import { notesFontsReady } from './StickyNotes';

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

/** How the root draws: not at all while the desk starts (drawFirstFrame), then each time it is asked to. */
type Frameloop = 'never' | 'demand';

/** After every other frame callback: R3F leaves drawing to a callback with a priority above 0. */
const DRAW_PRIORITY = 1;

/**
 * Draws each frame the root is asked for, unless the GPU is still drawing
 * FRAMES_IN_FLIGHT earlier ones (src/lib/desk/gpu.ts): then it asks for the
 * next frame instead. The flight and the springs keep to the clock, so a
 * skipped frame only shows fewer steps of them, never slower ones.
 */
function PacedDraw({ pacer }: { readonly pacer: FramePacer }) {
  useFrame((state) => {
    const context = webgl2(state.gl);
    if (!pacer.ready(context)) {
      state.invalidate();
      return;
    }
    state.gl.render(state.scene, state.camera);
    pacer.drawn(context);
  }, DRAW_PRIORITY);
  return null;
}

/**
 * The root's whole configuration. R3F resets every option a configure call
 * leaves out to its default (a frame loop that never stops, no pixel ratio
 * cap, tone mapping), so each call passes all of it. GL and CAMERA stay the
 * same objects, so later calls leave the renderer and camera alone.
 */
function configuration(size: Stage, frameloop: Frameloop): RenderProps<HTMLCanvasElement> {
  return {
    frameloop,
    dpr: [1, MAX_DPR],
    size: { width: size.width, height: size.height, top: 0, left: 0 },
    flat: true,
    gl: GL,
    camera: CAMERA,
  };
}

interface View {
  readonly size: Stage;
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  /** The stop whose panel is open, by its index in DESK_STOPS, or null. */
  readonly panel: number | null;
  /** Whether the scene is on show over its poster, so the sticky notes roll to today's numbers. */
  readonly notesLive: boolean;
}

/**
 * The stop the stage is drawn alone for, as a shelf still: the posters'
 * generator names it in data-desk-still (src/lib/desk/shelf.ts). Null on the site.
 */
function readStill(stage: HTMLElement): number | null {
  return stillStop(stage.dataset['deskStill']);
}

function sameSize(a: Stage, b: Stage): boolean {
  return a.width === b.width && a.height === b.height;
}

function pageTheme(): Theme {
  return parseTheme(document.documentElement.dataset['theme']) ?? 'light';
}

/** The published projects the page lists on the stage (DeskStage.astro), for the laptop screen's windows. */
function stageWindows(stage: HTMLElement): ProjectWindow[] {
  const listed = stage.dataset['deskProjects'];
  if (listed === undefined) throw new Error('The desk stage lists no projects for the laptop screen.');
  return parseWindows(JSON.parse(listed));
}

/** The live numbers the page gives the stage (DeskStage.astro) for the sticky notes: the posters', and today's. */
function stageNotes(stage: HTMLElement): StageNotes {
  const given = stage.dataset['deskNotes'];
  if (given === undefined) throw new Error('The desk stage gives no numbers for the sticky notes.');
  return parseNotes(JSON.parse(given));
}

/** How long the scene's fade over its poster may take (--dur-base, and some) before the notes roll anyway. */
const FADE_WAIT_MS = 600;

/**
 * Resolves once the scene is on show: the stage is ready (desk-loader.ts) and
 * the canvas has faded in over its poster, or FADE_WAIT_MS after it began to.
 */
function sceneShown(stage: HTMLElement, canvas: HTMLCanvasElement): Promise<void> {
  return new Promise((resolve) => {
    const fading = () => {
      canvas.addEventListener('transitionend', () => resolve(), { once: true });
      setTimeout(resolve, FADE_WAIT_MS);
    };
    if (stage.dataset['deskState'] === 'ready') {
      fading();
      return;
    }
    const watch = new MutationObserver(() => {
      if (stage.dataset['deskState'] !== 'ready') return;
      watch.disconnect();
      fading();
    });
    watch.observe(stage, { attributes: true, attributeFilter: ['data-desk-state'] });
  });
}

/** Every desk object's meshes, each object's built in a task of its own: together they take too long for one. */
async function buildDeskMeshes(): Promise<DeskMeshes> {
  const meshes: [DeskObjectId, readonly MaterialMesh[]][] = [];
  for (const { id, parts } of DESK_OBJECTS) {
    await nextTask();
    meshes.push([id, objectMeshes(parts)]);
  }
  return new Map(meshes);
}

/**
 * Follows the page's theme. The new lighting is drawn at once, in the task that changed the
 * theme, and told to the page (DESK_THEME_DRAWN_EVENT): a view transition, the lamp's ink wipe,
 * holds animation frames back until its update is done, so waiting for the next one would show
 * the wipe's new colours over the old lighting. `advance` draws one frame and clears the one
 * `show` asked for, so a theme change costs a single draw, with a transition or without, and it is
 * drawn however far behind the GPU is (PacedDraw).
 * While the desk is still starting nothing is drawn (drawFirstFrame): its first frame shows the
 * theme, and the page does not wait for a scene that has no frame yet (theme-toggle.ts).
 */
function followTheme(show: (change: Partial<View>) => void, drawing: () => boolean, pacer: FramePacer): void {
  new MutationObserver(() => {
    show({ theme: pageTheme() });
    if (!drawing()) return;
    pacer.drawNext();
    advance(performance.now());
    document.dispatchEvent(new Event(DESK_THEME_DRAWN_EVENT));
  }).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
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
    const hover = (event as CustomEvent<DeskHover | null>).detail;
    input.update({ hover }, !sameHover(input.read().hover, hover));
  });
}

/**
 * Follows the stage's size each time desk-stops.ts places the links for it.
 * The newest size is applied at the start of the next frame, just before that
 * frame is drawn: resizing clears the canvas, so it is never shown cleared, and
 * however many sizes arrive before that frame, they cost one draw.
 */
function followStage(
  stage: HTMLElement,
  current: () => Stage,
  resize: (size: Stage) => void,
  requestFrame: () => void,
): void {
  let next: Stage | null = null;
  stage.addEventListener(DESK_SIZE_EVENT, (event) => {
    const size = (event as CustomEvent<Stage>).detail;
    if (next) {
      next = size;
      return;
    }
    if (sameSize(size, current())) return;
    next = size;
    const stop = addEffect(() => {
      stop();
      const newest = next;
      next = null;
      if (newest) resize(newest);
    });
    requestFrame();
  });
}

/** The renderer's WebGL 2 context: three.js draws with nothing else. */
function webgl2(gl: WebGLRenderer): WebGL2RenderingContext {
  const context = gl.getContext();
  if (!(context instanceof WebGL2RenderingContext)) throw new Error('The desk draws only with WebGL 2.');
  return context;
}

/** Resolves if the canvas loses its context: three.js's wait for its shaders would never end then. */
function contextLost(canvas: HTMLCanvasElement): Promise<void> {
  return new Promise((resolve) => {
    canvas.addEventListener('webglcontextlost', () => resolve(), { once: true });
  });
}

/** Resolves after the root's next frame. */
function frameDrawn(): Promise<void> {
  return new Promise((resolve) => {
    const stop = addAfterEffect(() => {
      stop();
      resolve();
    });
  });
}

/** Every texture the scene's materials use. */
function sceneTextures(scene: Object3D): Texture[] {
  const found = new Set<Texture>();
  scene.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    for (const material of [object.material].flat()) {
      for (const value of Object.values(material as object)) if (value instanceof Texture) found.add(value);
    }
  });
  return [...found];
}

/**
 * Draws the first frame without the page ever waiting for the GPU. Every
 * shader is compiled and checked first, and the frame is drawn only once the
 * GPU has built them, so drawing never stops for one. `draw` starts the frame
 * loop, which draws that frame at once and later ones when asked. The canvas
 * stays hidden under its poster until the GPU has drawn the frame too: where
 * the browser copies each frame it shows back from the GPU (software
 * compositing, as in headless Chrome), a canvas on show makes the page wait
 * for the GPU in every frame.
 */
async function drawFirstFrame(
  store: RootStore,
  canvas: HTMLCanvasElement,
  draw: () => Promise<void>,
): Promise<void> {
  // The scene was built in the last task; its shaders are compiled in this one.
  await nextTask();
  const { gl, scene, camera } = store.getState();
  const context = webgl2(gl);
  await Promise.race([gl.compileAsync(scene, camera), contextLost(canvas)]);
  await gpuCaughtUp(context);
  await checkPrograms(gl.info.programs ?? []);
  // The textures (the laptop screen's windows) go to the GPU in a task of their own, not in the first frame's.
  await nextTask();
  for (const texture of sceneTextures(scene)) gl.initTexture(texture);
  await gpuCaughtUp(context);
  const drawn = frameDrawn();
  await draw();
  await drawn;
  await gpuCaughtUp(context);
}

/** Resolves once the first frame is drawn, ready to be shown. */
export async function mountDesk(stage: HTMLElement, canvas: HTMLCanvasElement): Promise<void> {
  // The 3D code was just evaluated; the renderer is made in a task of its own, then the meshes and the scene.
  await nextTask();
  const size = stageSize(stage);
  if (!size) throw new Error('The desk stage has no size to draw at.');
  const windows = stageWindows(stage);
  const notes = stageNotes(stage);
  // The laptop screen's windows and the sticky notes are drawn as the scene is built, in the site's fonts.
  const fonts = Promise.all([screenFontsReady(), notesFontsReady()]);
  const root = createRoot(canvas);
  // Nothing is drawn before the first frame, and that frame shows every change made meanwhile.
  let frameloop: Frameloop = 'never';
  const requestFrame = () => {
    if (frameloop === 'demand') invalidate();
  };
  await root.configure(configuration(size, frameloop));
  // The objects' meshes are built while the fonts load, and the scene from them in a task of its own.
  const [meshes] = await Promise.all([buildDeskMeshes(), fonts]);
  await nextTask();
  const motion = matchMedia(REDUCED_MOTION);
  const input = createDeskInput(requestFrame, { hover: readHover(stage) });
  const balls = createPaperBallStore(requestFrame);
  // A panel open as the scene mounts (a link opened it) starts the camera at its close-up.
  let view: View = { size, theme: pageTheme(), reducedMotion: motion.matches, panel: readPanel(stage), notesLive: false };
  // The sticky notes roll only if this build's numbers differ from the poster's, and not with reduced
  // motion, where the first frame already shows this build's (StickyNotes.tsx); otherwise the scene is left alone.
  const notesRoll = !view.reducedMotion && notesRollMs(notes.poster, notes.now) > 0;
  const still = readStill(stage);
  const pacer = framePacer();
  const render = () =>
    root.render(
      <>
        <Desk
          stage={view.size}
          theme={view.theme}
          reducedMotion={view.reducedMotion}
          panel={view.panel}
          still={still}
          input={input}
          balls={balls}
          windows={windows}
          notes={notes}
          notesLive={view.notesLive}
          meshes={meshes}
        />
        <PacedDraw pacer={pacer} />
      </>,
    );
  // R3F builds the scene for its first render at once, before render returns.
  const store = render();
  // Each change is in the scene before show returns (flushSync), so the next frame drawn shows it.
  const show = (change: Partial<View>) => {
    view = { ...view, ...change };
    flushSync(render);
  };
  followStage(
    stage,
    () => view.size,
    (next) => {
      void root.configure(configuration(next, frameloop));
      show({ size: next });
      // The new size cleared the canvas: this frame is drawn, so it never shows cleared.
      pacer.drawNext();
    },
    requestFrame,
  );
  followTheme(show, () => frameloop === 'demand', pacer);
  motion.addEventListener('change', () => show({ reducedMotion: motion.matches }));
  stage.addEventListener(DESK_PANEL_EVENT, (event) => show({ panel: (event as CustomEvent<number | null>).detail }));
  followPointer(stage, input);
  await drawFirstFrame(store, canvas, async () => {
    frameloop = 'demand';
    // R3F draws a frame whenever its configuration changes, so this draws the first one.
    await root.configure(configuration(view.size, frameloop));
  });
  // A shelf still is the posters' generator's: it has no ball to throw.
  if (still === null) addThrowButton(stage, balls, () => motion.matches);
  // The first frame shows the poster's numbers on the sticky notes; once it has faded in over the poster, they roll to today's.
  if (notesRoll) void sceneShown(stage, canvas).then(() => show({ notesLive: true }));
  // On the shelf the canvas is hidden and nothing is drawn; back on the desk, one frame shows every change made meanwhile.
  const followMode = () => {
    const next: Frameloop = currentDeskMode() === 'desk' ? 'demand' : 'never';
    if (next === frameloop) return;
    frameloop = next;
    void root.configure(configuration(view.size, frameloop));
  };
  document.addEventListener(DESK_MODE_EVENT, followMode);
  followMode();
}
