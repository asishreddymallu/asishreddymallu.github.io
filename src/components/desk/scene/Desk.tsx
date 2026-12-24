/**
 * The desk scene: the camera framed for the stage (src/lib/desk/framing.ts),
 * flown to an object's close-up while its panel is open (src/lib/desk/flight.ts),
 * the lights for the theme, at night a focus light on the object it visits
 * (FocusLight.tsx), the desk top, every object from
 * src/lib/desk/layout.ts with a window per project on the laptop screen
 * (ScreenWindows.tsx) and the live numbers on the sticky notes
 * (StickyNotes.tsx), the paper ball that can be thrown into the bin
 * (PaperBall.tsx), their contact shadows and the cursor's glow.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { BoxGeometry, Color, PerspectiveCamera, type Camera } from 'three';
import {
  FLIGHT_BACK_MS,
  FLIGHT_OUT_MS,
  flightPose,
  flyTo,
  landed,
  restingAt,
  stepFlight,
  type Flight,
} from '../../../lib/desk/flight';
import { deskCamera, deskSlab, liftMetres, pointsRect, type CameraPose, type Stage } from '../../../lib/desk/framing';
import { boxCentre, type Box } from '../../../lib/desk/geometry';
import { DESK_OBJECTS, DESK_STOPS, LAPTOP_SCREEN, type DeskObjectId } from '../../../lib/desk/layout';
import { closeUpNotePx, type StageNotes } from '../../../lib/desk/notes';
import { deskLightColour, PALETTE } from '../../../lib/desk/palette';
import { PANEL_IDS, panelCamera, stopOf } from '../../../lib/desk/panels';
import { shelfCamera } from '../../../lib/desk/shelf';
import type { ProjectWindow } from '../../../lib/desk/windows';
import type { Theme } from '../../../lib/theme';
import { CursorGlow } from './CursorGlow';
import { DeskModel } from './DeskModel';
import { DeskShadow } from './DeskShadow';
import { FocusLight } from './FocusLight';
import type { DeskInputStore } from './input';
import { Lights } from './Lights';
import { createMaterials, disposeMaterials, paintMaterials, type DeskMaterials } from './materials';
import { PaperBall, type BallShadow } from './PaperBall';
import type { PaperBallStore } from './paper-ball-store';
import { ScreenWindows } from './ScreenWindows';
import type { DeskMeshes, MaterialMesh } from './shapes';
import { StickyNotes } from './StickyNotes';
import { tuple } from './units';

/** How strong the contact shadows are in each theme. */
const SHADOW_OPACITY: Readonly<Record<Theme, number>> = { light: 0.5, dark: 0.7 };

/** The tour stops each object belongs to, by index in DESK_STOPS. */
const STOPS_OF: ReadonlyMap<DeskObjectId, readonly number[]> = new Map(
  DESK_OBJECTS.map(({ id }) => [
    id,
    DESK_STOPS.flatMap(({ objects }, index) => (objects.includes(id) ? [index] : [])),
  ]),
);
const NO_STOPS: readonly number[] = [];

/** Paints the wall behind the desk. */
function Wall({ colour }: { readonly colour: string }) {
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    scene.background = new Color(colour);
    invalidate();
  }, [scene, colour, invalidate]);
  return null;
}

/** Points `camera` the way `pose` says. */
function aim(camera: Camera, pose: CameraPose): void {
  camera.position.set(...tuple(pose.eye));
  camera.lookAt(...tuple(pose.target));
  if (camera instanceof PerspectiveCamera) {
    camera.fov = pose.fov;
    camera.updateProjectionMatrix();
  }
}

interface CameraRigProps {
  /** Where the camera rests while no panel is open. */
  readonly home: CameraPose;
  /** Where it looks while a panel is open: the object's close-up beside the panel. */
  readonly closeUp: CameraPose | null;
  readonly reducedMotion: boolean;
  /** The flight, kept by the scene so the focus light can tell when it lands. */
  readonly flight: RefObject<Flight | null>;
}

/**
 * Puts the camera where the framing says, at the desk or at an open panel's
 * close-up, and flies it between the two along an arc (DESIGN.md §5: about
 * 700 ms out, ease-in-out, and 20% faster back). The flight keeps to the
 * clock, not to frames, so slow frames never stretch it. Reduced motion and a
 * new stage size cut straight to the view instead.
 */
function CameraRig({ home, closeUp, reducedMotion, flight }: CameraRigProps) {
  const camera = useThree((state) => state.camera);
  const invalidate = useThree((state) => state.invalidate);
  const framedFor = useRef(home);
  /**
   * When the flight last moved, on performance.now()'s clock: from when it was
   * asked for, so a first frame that comes late does not make it land late.
   */
  const movedAt = useRef(0);

  useLayoutEffect(() => {
    const to = closeUp ?? home;
    const current = flight.current;
    const cut = current === null || reducedMotion || home !== framedFor.current;
    framedFor.current = home;
    flight.current = cut ? restingAt(to) : flyTo(current, to, closeUp ? FLIGHT_OUT_MS : FLIGHT_BACK_MS);
    movedAt.current = performance.now();
    aim(camera, flightPose(flight.current));
    invalidate();
  }, [camera, home, closeUp, reducedMotion, invalidate, flight]);

  useFrame(() => {
    const current = flight.current;
    if (!current || landed(current)) return;
    const now = performance.now();
    flight.current = stepFlight(current, now - movedAt.current);
    movedAt.current = now;
    aim(camera, flightPose(flight.current));
    if (!landed(flight.current)) invalidate();
  });
  return null;
}

function DeskTop({ slab, materials }: { readonly slab: Box; readonly materials: DeskMaterials }) {
  const width = slab.max[0] - slab.min[0];
  const height = slab.max[1] - slab.min[1];
  const depth = slab.max[2] - slab.min[2];
  const geometry = useMemo(() => new BoxGeometry(width, height, depth), [width, height, depth]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  // BoxGeometry's faces in order: +x, -x, +y (the top), -y, +z (the front edge), -z.
  const faces = useMemo(() => {
    const { deskTop, deskEdge } = materials;
    return [deskEdge, deskEdge, deskTop, deskEdge, deskEdge, deskEdge];
  }, [materials]);
  return <mesh geometry={geometry} material={faces} position={tuple(boxCentre(slab))} />;
}

interface DeskProps {
  readonly stage: Stage;
  readonly theme: Theme;
  readonly reducedMotion: boolean;
  /** The stop whose panel is open, by its index in DESK_STOPS, or null. */
  readonly panel: number | null;
  /**
   * The stop drawn alone as a shelf still (src/lib/desk/shelf.ts), by its
   * index in DESK_STOPS: the camera rests at its still's view, lit as an open
   * panel's object is. Only the posters' generator asks for one; null on the site.
   */
  readonly still: number | null;
  readonly input: DeskInputStore;
  /** The paper ball's state: where its throw has it, and how many balls lie in the bin (PaperBall.tsx). */
  readonly balls: PaperBallStore;
  /** The published projects, a window each on the laptop screen. */
  readonly windows: readonly ProjectWindow[];
  /** The live numbers on the sticky notes: the posters', and today's (StickyNotes.tsx). */
  readonly notes: StageNotes;
  /** Whether the scene is on show over its poster, so the notes roll to today's numbers. */
  readonly notesLive: boolean;
  /** Every object's meshes, built before the scene. */
  readonly meshes: DeskMeshes;
}

/** `id`'s meshes: every object's are built before the scene is. */
function piecesOf(meshes: DeskMeshes, id: DeskObjectId): readonly MaterialMesh[] {
  const pieces = meshes.get(id);
  if (!pieces) throw new Error(`The desk's ${id} has no meshes.`);
  return pieces;
}

/** The Projects panel's stop, by its index in DESK_STOPS: its close-up decides how much each window shows. */
const PROJECTS_STOP = DESK_STOPS.indexOf(stopOf('projects'));

export function Desk({ stage, theme, reducedMotion, panel, still, input, balls, windows, notes, notesLive, meshes }: DeskProps) {
  const { width, height } = stage;
  const size = useMemo(() => ({ width, height }), [width, height]);
  const camera = useMemo(() => deskCamera(size), [size]);
  const stillCamera = useMemo(() => {
    const stop = still === null ? undefined : DESK_STOPS[still];
    return stop ? shelfCamera(stop) : null;
  }, [still]);
  /** Each panel's close-up on this stage, by its stop's index in DESK_STOPS. */
  const closeUps = useMemo(
    () =>
      new Map(
        PANEL_IDS.map((id) => {
          const stop = stopOf(id);
          return [DESK_STOPS.indexOf(stop), panelCamera(stop, camera, size)] as const;
        }),
      ),
    [camera, size],
  );
  // The desk top runs out of every view the camera flies to; the shadows fall only on the desk the objects stand on.
  const slab = useMemo(
    () => deskSlab(size, camera, [...closeUps.values(), ...(stillCamera ? [stillCamera] : [])]),
    [size, camera, closeUps, stillCamera],
  );
  const shadowSlab = useMemo(() => deskSlab(size, camera), [size, camera]);
  /** How tall the laptop screen is drawn in the Projects close-up, in CSS pixels. */
  const screenPx = useMemo(() => {
    const closeUp = closeUps.get(PROJECTS_STOP) ?? camera;
    const { top, bottom } = pointsRect(LAPTOP_SCREEN.corners, closeUp, size);
    return bottom - top;
  }, [closeUps, camera, size]);
  const materials = useMemo(createMaterials, []);
  const invalidate = useThree((state) => state.invalidate);
  const flight = useRef<Flight | null>(null);
  const ballShadow = useRef<BallShadow | null>(null);
  const shadowColour = deskLightColour(theme, 'shadow');
  useEffect(() => () => disposeMaterials(materials), [materials]);
  useLayoutEffect(() => {
    paintMaterials(materials, theme);
    invalidate();
  }, [materials, theme, invalidate]);

  return (
    <>
      <Wall colour={PALETTE[theme].bg} />
      <CameraRig
        home={camera}
        closeUp={stillCamera ?? (panel === null ? null : (closeUps.get(panel) ?? null))}
        reducedMotion={reducedMotion}
        flight={flight}
      />
      <FocusLight
        theme={theme}
        panel={still ?? panel}
        home={camera}
        reducedMotion={reducedMotion}
        flight={flight}
      />
      <Lights theme={theme} materials={materials} />
      <ScreenWindows windows={windows} theme={theme} screenPx={screenPx} material={materials.laptopScreen} />
      <StickyNotes
        notes={notes}
        live={notesLive}
        theme={theme}
        reducedMotion={reducedMotion}
        notePx={closeUpNotePx(screenPx)}
        material={materials.stickyNote}
      />
      <DeskTop slab={slab} materials={materials} />
      {DESK_OBJECTS.map((object) =>
        object.id === 'paper-ball' ? (
          <PaperBall
            key={object.id}
            object={object}
            pieces={piecesOf(meshes, object.id)}
            materials={materials}
            lift={liftMetres(object.id, camera, size)}
            input={input}
            reducedMotion={reducedMotion}
            balls={balls}
            desk={shadowSlab}
            shadowColour={shadowColour}
            shadowOpacity={SHADOW_OPACITY[theme]}
            shadow={ballShadow}
          />
        ) : (
          <DeskModel
            key={object.id}
            object={object}
            pieces={piecesOf(meshes, object.id)}
            materials={materials}
            lift={liftMetres(object.id, camera, size)}
            stops={STOPS_OF.get(object.id) ?? NO_STOPS}
            input={input}
            reducedMotion={reducedMotion}
          />
        ),
      )}
      <DeskShadow slab={shadowSlab} colour={shadowColour} opacity={SHADOW_OPACITY[theme]} ball={ballShadow} />
      <CursorGlow theme={theme} camera={camera} stage={size} input={input} reducedMotion={reducedMotion} />
    </>
  );
}
