/**
 * One desk object, drawn from its meshes: one per material, its parts already
 * in place, built before the scene (mount.tsx). When one of its tour stops is
 * hovered or focused it lifts LIFT_PX on screen with a critically damped
 * spring (no bounce), and settles back when it is left; with reduced motion
 * it stays put and the glow alone shows the hover.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import type { Group } from 'three';
import type { DeskObject } from '../../../lib/desk/layout';
import { atRest, REST, springFrame, type Spring } from '../../../lib/desk/spring';
import type { DeskInputStore } from './input';
import type { DeskMaterials } from './materials';
import type { MaterialMesh } from './shapes';
import { DEGREE, tuple } from './units';

interface DeskModelProps {
  readonly object: DeskObject;
  /** The object's meshes: a few draw calls per object. */
  readonly pieces: readonly MaterialMesh[];
  readonly materials: DeskMaterials;
  /** Metres to rise when hovered: LIFT_PX on this stage. */
  readonly lift: number;
  /** Indexes of the tour stops this object belongs to. */
  readonly stops: readonly number[];
  /** Whether it is hovered, for an object with a button of its own rather than a stop (PaperBall.tsx). */
  readonly lifted?: () => boolean;
  readonly input: DeskInputStore;
  readonly reducedMotion: boolean;
}

export function DeskModel({ object, pieces, materials, lift, stops, lifted, input, reducedMotion }: DeskModelProps) {
  const riser = useRef<Group>(null);
  const spring = useRef<Spring>(REST);
  const invalidate = useThree((state) => state.invalidate);

  useFrame((_, seconds) => {
    const { hover } = input.read();
    const hovered = lifted ? lifted() : hover !== null && stops.includes(hover.stop);
    const target = hovered && !reducedMotion ? 1 : 0;
    if (!atRest(spring.current, target)) {
      // Reduced motion turned on mid-lift drops the object at once, with no spring.
      spring.current = reducedMotion ? { value: target, velocity: 0 } : springFrame(spring.current, target, seconds);
      if (!atRest(spring.current, target)) invalidate();
    }
    // Set every frame, so a lifted object follows a new lift height when the stage is resized.
    if (riser.current) riser.current.position.y = spring.current.value * lift;
  });

  return (
    <group position={tuple(object.at)} rotation-y={object.yaw * DEGREE}>
      <group ref={riser}>
        {pieces.map(({ material, geometry }) => (
          <mesh key={material} geometry={geometry} material={materials[material]} />
        ))}
      </group>
    </group>
  );
}
