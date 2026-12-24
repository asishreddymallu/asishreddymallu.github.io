/**
 * The paper ball's state, shared by the scene, which draws it (PaperBall.tsx),
 * its button over the ball (paper-ball-button.ts), and the throw's own code,
 * loaded the first time the ball is pointed at or focused
 * (src/scripts/paper-ball-throw.ts). Kept outside React, as the desk's input
 * is (input.ts): the scene reads it in its frame loop, and a change asks for a
 * frame. While the ball is held, flying or crumpling in, the throw's code
 * moves it in each frame (`drive`); at rest nothing is drawn. What only a
 * throw shows, the loose ball, the pile in the bin and the loose ball's
 * shadow, comes with the throw's code too (`addScene`), so a first visit
 * downloads none of it.
 */
import type { ComponentType } from 'react';
import type { Box, Vec3 } from '../../../lib/desk/geometry';
import type { Quat } from '../../../lib/desk/paper-ball-pose';
import type { DeskMaterials } from './materials';
import type { MaterialMesh } from './shapes';

/** The ball while it is not resting at home: held, thrown, or crumpling in. */
export interface LooseBall {
  /** Its middle. */
  readonly at: Vec3;
  readonly spin: Quat;
  /** Its size, as a share of its own. */
  readonly size: number;
  /** How tall it is, as a share of how wide. */
  readonly squash: number;
  /** Whether it has left home: the desk's shadow is then drawn without it. A ball crumpling in at home has not. */
  readonly away: boolean;
}

export interface PaperBallView {
  /** Its button is pointed at or focused: the ball lifts, as hovered objects do. */
  readonly hovered: boolean;
  /** Null while the ball rests at home, drawn as every object is. */
  readonly loose: LooseBall | null;
  /** How many balls lie in the bin, up to PILE_SIZE (src/lib/desk/paper-ball-look.ts). */
  readonly pile: number;
}

/** Moves the ball on by `seconds` in a frame of the scene's: true while it still moves, so the next frame is drawn too. */
export type Drive = (seconds: number) => boolean;

/** What the throw's own part of the scene is drawn with (PaperBall.tsx). */
export interface ThrownSceneProps {
  /** The ball's meshes, its middle a radius above their origin. */
  readonly pieces: readonly MaterialMesh[];
  readonly materials: DeskMaterials;
  readonly balls: PaperBallStore;
  /** The desk top the loose ball's shadow falls on. */
  readonly desk: Box;
  /** The desk's shadow's colour and strength in this theme. */
  readonly shadowColour: string;
  readonly shadowOpacity: number;
}

/** The loose ball, the pile in the bin and the loose ball's shadow (src/components/desk/scene/PaperBallThrown.tsx). */
export type ThrownScene = ComponentType<ThrownSceneProps>;

export interface PaperBallStore {
  readonly read: () => PaperBallView;
  /** Records a change and asks for a frame that shows it. */
  readonly update: (change: Partial<PaperBallView>) => void;
  /** Called in each frame the scene draws. */
  readonly drive: Drive;
  /** The throw's code, once loaded, moves the ball from now on. */
  readonly driveWith: (drive: Drive) => void;
  /** The throw's part of the scene, once its code has loaded; read with `onScene`, as React's useSyncExternalStore does. */
  readonly scene: () => ThrownScene | null;
  readonly onScene: (listener: () => void) => () => void;
  readonly addScene: (scene: ThrownScene) => void;
}

export function createPaperBallStore(requestFrame: () => void): PaperBallStore {
  let current: PaperBallView = { hovered: false, loose: null, pile: 0 };
  let driver: Drive | null = null;
  let scene: ThrownScene | null = null;
  const listeners = new Set<() => void>();
  return {
    read: () => current,
    update: (change) => {
      current = { ...current, ...change };
      requestFrame();
    },
    drive: (seconds) => driver?.(seconds) ?? false,
    driveWith: (drive) => {
      driver = drive;
    },
    scene: () => scene,
    onScene: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    addScene: (added) => {
      scene = added;
      for (const listener of listeners) listener();
    },
  };
}
