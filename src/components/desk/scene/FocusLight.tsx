/**
 * The night's focus light (src/lib/desk/focus-light.ts): a soft light on the
 * object whose panel is open, or the tour's step, once the camera has landed
 * there, at night only. It is in the scene from the start at zero, in both
 * themes, so lighting an object recompiles no shaders. It draws frames only
 * while it fades; a theme switch, a new stage size and reduced motion cut it,
 * so the lamp's wipe still draws its new lighting once (mount.tsx).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { Object3D, type SpotLight } from 'three';
import { landed, type Flight } from '../../../lib/desk/flight';
import {
  aimFocus,
  FOCUS_CANDELA,
  FOCUS_OFF,
  FOCUS_PENUMBRA,
  focusAim,
  focusLevel,
  focusSettled,
  stepFocus,
  type FocusFade,
} from '../../../lib/desk/focus-light';
import type { CameraPose } from '../../../lib/desk/framing';
import { DESK_STOPS } from '../../../lib/desk/layout';
import { deskLightColour } from '../../../lib/desk/palette';
import type { Theme } from '../../../lib/theme';
import { tuple } from './units';

/** Light falls off with the square of the distance, as the lamp's does. */
const DECAY = 2;

interface FocusLightProps {
  readonly theme: Theme;
  /** The stop whose panel is open, or the tour's, by its index in DESK_STOPS, or null. */
  readonly panel: number | null;
  /** The camera's resting view: a new one is a new stage size, which cuts the view and the light. */
  readonly home: CameraPose;
  readonly reducedMotion: boolean;
  /** The camera's flight (CameraRig), to light the object only once it has landed. */
  readonly flight: RefObject<Flight | null>;
}

interface Cut {
  readonly theme: Theme;
  readonly home: CameraPose;
}

export function FocusLight({ theme, panel, home, reducedMotion, flight }: FocusLightProps) {
  const invalidate = useThree((state) => state.invalidate);
  const spot = useRef<SpotLight>(null);
  const target = useMemo(() => new Object3D(), []);
  const fade = useRef<FocusFade>(FOCUS_OFF);
  /** When the fade last moved, on performance.now()'s clock. */
  const steppedAt = useRef(0);
  const cutFor = useRef<Cut | null>(null);

  /** The stop to light now: the one the camera has landed at, at night. */
  const wanted = (): number | null => {
    const current = flight.current;
    return theme === 'dark' && panel !== null && current !== null && landed(current) ? panel : null;
  };

  const show = (next: FocusFade) => {
    const light = spot.current;
    if (!light) return;
    const stop = next.stop === null ? undefined : DESK_STOPS[next.stop];
    if (next.stop !== fade.current.stop && stop) {
      const aim = focusAim(stop);
      light.position.set(...tuple(aim.position));
      target.position.set(...tuple(aim.target));
      target.updateMatrixWorld();
      light.angle = aim.angle;
    }
    light.intensity = FOCUS_CANDELA * focusLevel(next);
    fade.current = next;
  };

  // After CameraRig's own effect (it comes first in the scene), so the flight is already the new one.
  useLayoutEffect(() => {
    const before = cutFor.current;
    const cut = reducedMotion || before === null || before.theme !== theme || before.home !== home;
    cutFor.current = { theme, home };
    show(aimFocus(fade.current, wanted(), cut));
    steppedAt.current = performance.now();
    if (!focusSettled(fade.current)) invalidate();
    // `show` and `wanted` read only these and refs.
  }, [theme, panel, home, reducedMotion, invalidate]);

  useFrame(() => {
    const now = performance.now();
    const stepped = stepFocus(fade.current, now - steppedAt.current);
    steppedAt.current = now;
    show(aimFocus(stepped, wanted(), reducedMotion));
    if (!focusSettled(fade.current)) invalidate();
  });

  return (
    <>
      <primitive object={target} />
      <spotLight
        ref={spot}
        target={target}
        color={deskLightColour(theme, 'lampLight')}
        intensity={0}
        penumbra={FOCUS_PENUMBRA}
        decay={DECAY}
      />
    </>
  );
}
