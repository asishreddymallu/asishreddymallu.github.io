/**
 * The desk's one idle motion (plan D6): the laptop screen's glow drifts a
 * little, as a screen does. DESIGN.md section 5: "Very slow ambient motion
 * only ... Nothing loops fast." It ticks at most 10 times a second, and only
 * while someone can see it and has not asked for reduced motion.
 */
export const IDLE_FPS = 10;
/** The glow dims by at most this share of its brightness. */
export const SCREEN_FLICKER = 0.06;

/** Three slow waves that never line up, so the drift does not visibly repeat. */
const WAVES = [
  { speed: 0.9, phase: 0, weight: 1 },
  { speed: 2.3, phase: 1.3, weight: 0.5 },
  { speed: 0.37, phase: 4.1, weight: 0.8 },
] as const;
const WEIGHT = WAVES.reduce((sum, { weight }) => sum + weight, 0);

/** The screen's brightness `seconds` into the visit, as a share of full. */
export function screenFlicker(seconds: number): number {
  const drift = WAVES.reduce((sum, { speed, phase, weight }) => sum + weight * Math.sin(seconds * speed + phase), 0) / WEIGHT;
  return 1 - SCREEN_FLICKER * (0.5 + 0.5 * drift);
}

export interface IdleConditions {
  readonly reducedMotion: boolean;
  readonly pageVisible: boolean;
  readonly onScreen: boolean;
}

export function idleRuns({ reducedMotion, pageVisible, onScreen }: IdleConditions): boolean {
  return !reducedMotion && pageVisible && onScreen;
}
