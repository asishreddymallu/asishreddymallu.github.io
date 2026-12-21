/**
 * The cursor's glow (DESIGN.md: "cursor-origin glow"): a small warm light just
 * in front of the hovered object on the line to the pointer, so it lights the
 * part under the cursor, or the object's middle for keyboard focus. It tracks
 * the pointer directly; only its brightness eases in and out. It is always in
 * the scene, at zero when nothing is hovered, so lighting it recompiles no shaders.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import type { PointLight } from 'three';
import type { CameraPose, Stage } from '../../../lib/desk/framing';
import { glowPoint } from '../../../lib/desk/glow';
import { DESK_STOPS } from '../../../lib/desk/layout';
import { deskLightColour } from '../../../lib/desk/palette';
import { atRest, REST, springFrame, type Spring } from '../../../lib/desk/spring';
import type { Theme } from '../../../lib/theme';
import type { DeskInputStore } from './input';

/** Candela at full glow, 12 cm in front of the object (glow.ts). */
const GLOW: Readonly<Record<Theme, number>> = { light: 0.03, dark: 0.01 };
/** Beyond this the glow adds nothing, in metres. */
const GLOW_REACH = 0.5;
const DECAY = 2;

interface CursorGlowProps {
  readonly theme: Theme;
  readonly camera: CameraPose;
  readonly stage: Stage;
  readonly input: DeskInputStore;
  readonly reducedMotion: boolean;
}

export function CursorGlow({ theme, camera, stage, input, reducedMotion }: CursorGlowProps) {
  const light = useRef<PointLight>(null);
  const spring = useRef<Spring>(REST);
  const invalidate = useThree((state) => state.invalidate);

  useFrame((_, seconds) => {
    const glow = light.current;
    if (!glow) return;
    const { hover, pointer } = input.read();
    const stop = hover ? DESK_STOPS[hover.stop] : undefined;
    const target = stop ? 1 : 0;
    if (stop) glow.position.set(...glowPoint(stop, hover?.by === 'pointer' ? pointer : null, camera, stage));
    spring.current = reducedMotion ? { value: target, velocity: 0 } : springFrame(spring.current, target, seconds);
    glow.intensity = GLOW[theme] * spring.current.value;
    if (!atRest(spring.current, target)) invalidate();
  });

  return (
    <pointLight
      ref={light}
      color={deskLightColour(theme, 'cursorGlow')}
      intensity={0}
      distance={GLOW_REACH}
      decay={DECAY}
    />
  );
}
