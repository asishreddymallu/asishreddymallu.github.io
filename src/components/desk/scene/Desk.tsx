/**
 * The desk scene: the camera framed for the stage (src/lib/desk/framing.ts),
 * the lights for the theme, the desk top, every object from
 * src/lib/desk/layout.ts, their contact shadows and the cursor's glow.
 */
import { useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo } from 'react';
import { BoxGeometry, Color, PerspectiveCamera } from 'three';
import { deskCamera, deskSlab, liftMetres, type CameraPose, type Stage } from '../../../lib/desk/framing';
import { boxCentre, type Box } from '../../../lib/desk/geometry';
import { DESK_OBJECTS, DESK_STOPS, type DeskObjectId } from '../../../lib/desk/layout';
import { deskLightColour, PALETTE } from '../../../lib/desk/palette';
import type { Theme } from '../../../lib/theme';
import { CursorGlow } from './CursorGlow';
import { DeskModel } from './DeskModel';
import { DeskShadow } from './DeskShadow';
import type { DeskInputStore } from './input';
import { Lights } from './Lights';
import { createMaterials, disposeMaterials, paintMaterials, type DeskMaterials } from './materials';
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

/** Puts the camera where the framing says, and paints the wall behind the desk. */
function Viewpoint({ pose, wall }: { readonly pose: CameraPose; readonly wall: string }) {
  const camera = useThree((state) => state.camera);
  const scene = useThree((state) => state.scene);
  const invalidate = useThree((state) => state.invalidate);
  useLayoutEffect(() => {
    camera.position.set(...tuple(pose.eye));
    camera.lookAt(...tuple(pose.target));
    if (camera instanceof PerspectiveCamera) {
      camera.fov = pose.fov;
      camera.updateProjectionMatrix();
    }
    invalidate();
  }, [camera, pose, invalidate]);
  useLayoutEffect(() => {
    scene.background = new Color(wall);
    invalidate();
  }, [scene, wall, invalidate]);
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
  readonly input: DeskInputStore;
}

export function Desk({ stage, theme, reducedMotion, input }: DeskProps) {
  const { width, height } = stage;
  const size = useMemo(() => ({ width, height }), [width, height]);
  const camera = useMemo(() => deskCamera(size), [size]);
  const slab = useMemo(() => deskSlab(size, camera), [size, camera]);
  const materials = useMemo(createMaterials, []);
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => () => disposeMaterials(materials), [materials]);
  useLayoutEffect(() => {
    paintMaterials(materials, theme);
    invalidate();
  }, [materials, theme, invalidate]);

  return (
    <>
      <Viewpoint pose={camera} wall={PALETTE[theme].bg} />
      <Lights theme={theme} materials={materials} input={input} />
      <DeskTop slab={slab} materials={materials} />
      {DESK_OBJECTS.map((object) => (
        <DeskModel
          key={object.id}
          object={object}
          materials={materials}
          lift={liftMetres(object.id, camera, size)}
          stops={STOPS_OF.get(object.id) ?? NO_STOPS}
          input={input}
          reducedMotion={reducedMotion}
        />
      ))}
      <DeskShadow slab={slab} colour={deskLightColour(theme, 'shadow')} opacity={SHADOW_OPACITY[theme]} />
      <CursorGlow theme={theme} camera={camera} stage={size} input={input} reducedMotion={reducedMotion} />
    </>
  );
}
