/**
 * The desk's one idle motion (plan D6): the laptop screen's glow drifts a
 * little, as a screen does. DESIGN.md section 5: "Very slow ambient motion
 * only ... Nothing loops fast." It plays in CSS, on the compositor, as one
 * slow wave per dimming layer over the drawn screen (DeskStage.astro), so an
 * idle desk draws no frames and runs no script (Phase 4a). Reduced motion
 * stops it there.
 */

/** The screen's light drifts down by at most this share... */
const LIGHT_DRIFT = 0.06;
/** ...which the display shows through its gamma, as a smaller change in what is drawn. */
const DISPLAY_GAMMA = 2.2;
/** The most the glow darkens the drawn screen, as a share of its brightness. */
export const SCREEN_DIM = 1 - (1 - LIGHT_DRIFT) ** (1 / DISPLAY_GAMMA);

/** Three slow waves that never line up, so the drift does not visibly repeat (radians a second). */
const WAVES = [
  { speed: 0.9, phase: 0, weight: 1 },
  { speed: 2.3, phase: 1.3, weight: 0.5 },
  { speed: 0.37, phase: 4.1, weight: 0.8 },
] as const;
const WEIGHT = WAVES.reduce((sum, { weight }) => sum + weight, 0);

/** One wave, as a CSS animation: a dimming layer that eases between clear and `darkest`. */
export interface GlowWave {
  /** A whole wave, there and back, in seconds. */
  readonly periodS: number;
  /** Where the wave starts, as a negative animation delay within one period, in seconds. */
  readonly delayS: number;
  /** The layer's opacity at the wave's darkest. */
  readonly darkest: number;
}

/**
 * Each wave rises as 0.5 + 0.5 sin(speed t + phase). A CSS animation that
 * eases there and back over half a period draws 0.5 - 0.5 cos(2π (t - delay) / period),
 * the same curve once the delay takes up the phase and the quarter turn between sine and cosine.
 */
export const GLOW_WAVES: readonly GlowWave[] = WAVES.map(({ speed, phase, weight }) => {
  const periodS = (2 * Math.PI) / speed;
  return {
    periodS,
    delayS: -(((phase + Math.PI / 2) / speed) % periodS),
    darkest: (SCREEN_DIM * weight) / WEIGHT,
  };
});

/** How much the layers darken the screen `seconds` into the visit, as a share of its brightness. */
export function glowDim(seconds: number): number {
  return WAVES.reduce(
    (sum, { speed, phase, weight }) => sum + ((SCREEN_DIM * weight) / WEIGHT) * (0.5 + 0.5 * Math.sin(seconds * speed + phase)),
    0,
  );
}
