/**
 * One desk object, drawn from its parts. When one of its tour stops is
 * hovered or focused it lifts LIFT_PX on screen with a critically damped
 * spring (no bounce), and settles back when it is left; with reduced motion
 * it stays put and the glow alone shows the hover.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import type { Group } from 'three';
import type { DeskObject } from '../../../lib/desk/layout';
import { atRest, REST, springFrame, type Spring } from '../../../lib/desk/spring';
import type { DeskInputStore } from './input';
import type { DeskMaterials } from './materials';
import { shapeGeometry } from './shapes';
import { DEGREE, radians, tuple } from './units';

interface DeskModelProps {
  readonly object: DeskObject;
  readonly materials: DeskMaterials;
  /** Metres to rise when hovered: LIFT_PX on this stage. */
  readonly lift: number;
  /** Indexes of the tour stops this object belongs to. */
  readonly stops: readonly number[];
  readonly input: DeskInputStore;
  readonly reducedMotion: boolean;
}

export function DeskModel({ object, materials, lift, stops, input, reducedMotion }: DeskModelProps) {
  const pieces = useMemo(
    () => object.parts.map((part) => ({ part, geometry: shapeGeometry(part.shape) })),
    [object],
  );
  useEffect(
    () => () => {
      for (const { geometry } of pieces) geometry.dispose();
    },
    [pieces],
  );
  const riser = useRef<Group>(null);
  const spring = useRef<Spring>(REST);
  const invalidate = useThree((state) => state.invalidate);

  useFrame((_, seconds) => {
    const { hover } = input.read();
    const target = hover !== null && stops.includes(hover.stop) && !reducedMotion ? 1 : 0;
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
        {pieces.map(({ part, geometry }, index) => (
          <mesh
            key={index}
            geometry={geometry}
            material={materials[part.material]}
            position={tuple(part.at)}
            rotation={radians(part.turn)}
          />
        ))}
      </group>
    </group>
  );
}
