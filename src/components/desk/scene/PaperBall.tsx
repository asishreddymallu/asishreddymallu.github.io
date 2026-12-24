/**
 * The paper ball, the desk's easter egg (DESIGN.md §1). At home it is drawn
 * as every object is (DeskModel.tsx), and lifts while its button is pointed
 * at or focused. What only a throw shows, the loose ball, its shadow and the
 * pile in the bin, comes with the throw's code (PaperBallThrown.tsx, through
 * paper-ball-store.ts) and is drawn here, next to the ball at home. In each
 * frame the throw's code moves the ball on; while home is empty the desk's
 * baked shadow is the one drawn without the ball (DeskShadow.tsx).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore, type RefObject } from 'react';
import type { Group } from 'three';
import type { Box } from '../../../lib/desk/geometry';
import type { DeskObject } from '../../../lib/desk/layout';
import { DeskModel } from './DeskModel';
import type { DeskInputStore } from './input';
import type { DeskMaterials } from './materials';
import type { PaperBallStore } from './paper-ball-store';
import type { MaterialMesh } from './shapes';

/** What the desk's baked shadow needs of the ball (DeskShadow.tsx). */
export interface BallShadow {
  /** Whether home is empty now: the desk's shadow is then the one drawn without the ball. */
  readonly away: () => boolean;
  /**
   * Runs `draw` with the ball at home shown, or with no ball at all when
   * `home` is false, and the throw's other pieces hidden; then shows again
   * what was shown.
   */
  readonly posed: (home: boolean, draw: () => void) => void;
}

const NO_STOPS: readonly number[] = [];

interface PaperBallProps {
  readonly object: DeskObject;
  readonly pieces: readonly MaterialMesh[];
  readonly materials: DeskMaterials;
  /** Metres to rise when its button is hovered: LIFT_PX on this stage. */
  readonly lift: number;
  readonly input: DeskInputStore;
  readonly reducedMotion: boolean;
  readonly balls: PaperBallStore;
  /** The desk top the shadows fall on. */
  readonly desk: Box;
  /** The desk's shadow's colour and strength in this theme. */
  readonly shadowColour: string;
  readonly shadowOpacity: number;
  /** Filled with what the desk's baked shadow needs of the ball. */
  readonly shadow: RefObject<BallShadow | null>;
}

export function PaperBall({
  object,
  pieces,
  materials,
  lift,
  input,
  reducedMotion,
  balls,
  desk,
  shadowColour,
  shadowOpacity,
  shadow,
}: PaperBallProps) {
  const invalidate = useThree((state) => state.invalidate);
  const home = useRef<Group>(null);
  const thrown = useRef<Group>(null);
  const Thrown = useSyncExternalStore(balls.onScene, balls.scene);
  // Lifted only while at home: away, it settles out of sight, so a new ball crumpled in under
  // the pointer or focus rises from the desk as any hovered object does, rather than popping up.
  const lifted = useCallback(() => {
    const { hovered, loose } = balls.read();
    return hovered && loose === null;
  }, [balls]);

  useLayoutEffect(() => {
    shadow.current = {
      away: () => balls.read().loose?.away ?? false,
      posed: (atHome, draw) => {
        const parts = [home.current, thrown.current];
        const shown = parts.map((part) => part?.visible ?? false);
        if (home.current) home.current.visible = atHome;
        if (thrown.current) thrown.current.visible = false;
        draw();
        parts.forEach((part, index) => {
          if (part) part.visible = shown[index] ?? false;
        });
      },
    };
    return () => {
      shadow.current = null;
    };
  }, [shadow, balls]);

  // Before the throw's own frame callback (PaperBallThrown.tsx), which shows where this one has moved the ball.
  useFrame((_, seconds) => {
    if (balls.drive(seconds)) invalidate();
    if (home.current) home.current.visible = balls.read().loose === null || Thrown === null;
  });

  return (
    <>
      <group ref={home}>
        <DeskModel
          object={object}
          pieces={pieces}
          materials={materials}
          lift={lift}
          stops={NO_STOPS}
          lifted={lifted}
          input={input}
          reducedMotion={reducedMotion}
        />
      </group>
      <group ref={thrown}>
        {Thrown && (
          <Thrown
            pieces={pieces}
            materials={materials}
            balls={balls}
            desk={desk}
            shadowColour={shadowColour}
            shadowOpacity={shadowOpacity}
          />
        )}
      </group>
    </>
  );
}
