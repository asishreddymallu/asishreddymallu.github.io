/**
 * The desk's lights. By day, soft daylight from a window high on the left and
 * a warm sky. At night the lamp is the light source: a spot from its bulb down
 * its shade, with the laptop screen's teal on the keyboard, a dim fill and a
 * little light from the window, so every object still reads in the dark. Every
 * light stays in the scene in both themes, at zero when unused, so switching
 * themes recompiles no shaders.
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo } from 'react';
import { Object3D } from 'three';
import { add, scale, type Vec3 } from '../../../lib/desk/geometry';
import { LAMP_LIGHT, LAPTOP_SCREEN } from '../../../lib/desk/layout';
import { deskLightColour } from '../../../lib/desk/palette';
import type { Theme } from '../../../lib/theme';
import type { DeskInputStore } from './input';
import type { DeskMaterials } from './materials';
import { tuple } from './units';

interface Lighting {
  /** The hemisphere's fill: sky above, desk below. */
  readonly sky: number;
  /** The window's daylight. */
  readonly sun: number;
  /** The lamp's spot, in candela: it falls off with the square of the distance. */
  readonly lamp: number;
  /** A small light inside the shade, so its inside glows. */
  readonly shade: number;
  /** How brightly the bulb itself glows. */
  readonly bulb: number;
  /** How brightly the laptop screen glows, before its idle flicker. */
  readonly screen: number;
  /** The screen's light on the keyboard and the desk in front of it. */
  readonly screenLight: number;
}

const LIGHTING: Readonly<Record<Theme, Lighting>> = {
  light: { sky: 1.9, sun: 2.2, lamp: 0, shade: 0, bulb: 0, screen: 1.5, screenLight: 0 },
  dark: { sky: 0.75, sun: 0.18, lamp: 0.42, shade: 0.006, bulb: 2.6, screen: 1.2, screenLight: 0.05 },
};

/** The window: high on the left, in front of the desk. */
const SUN: Vec3 = [-1.4, 2.6, 1.8];
/** The spot's half-angle, in radians, and how softly its edge fades. */
const LAMP_CONE = { angle: 0.95, penumbra: 0.8 } as const;
const LAMP_TARGET = add(LAMP_LIGHT.bulb, scale(LAMP_LIGHT.aim, 0.4));
/** Light falls off with the square of the distance, as real light does. */
const DECAY = 2;
const SHADE_REACH = 0.3;
const SCREEN_LIGHT_AT = add(LAPTOP_SCREEN.centre, scale(LAPTOP_SCREEN.normal, 0.12));
const SCREEN_REACH = 0.9;

interface LightsProps {
  readonly theme: Theme;
  readonly materials: DeskMaterials;
  readonly input: DeskInputStore;
}

export function Lights({ theme, materials, input }: LightsProps) {
  const level = LIGHTING[theme];
  const lampLight = deskLightColour(theme, 'lampLight');
  const target = useMemo(() => new Object3D(), []);
  const invalidate = useThree((state) => state.invalidate);

  useLayoutEffect(() => {
    target.position.set(...tuple(LAMP_TARGET));
  }, [target]);

  useLayoutEffect(() => {
    materials.bulb.emissiveIntensity = level.bulb;
    invalidate();
  }, [materials, level, invalidate]);

  useFrame(() => {
    materials.laptopScreen.emissiveIntensity = level.screen * input.read().flicker;
  });

  return (
    <>
      <hemisphereLight
        color={deskLightColour(theme, 'sky')}
        groundColor={deskLightColour(theme, 'ground')}
        intensity={level.sky}
      />
      <directionalLight position={tuple(SUN)} color={deskLightColour(theme, 'sun')} intensity={level.sun} />
      <primitive object={target} />
      <spotLight
        position={tuple(LAMP_LIGHT.bulb)}
        target={target}
        color={lampLight}
        intensity={level.lamp}
        angle={LAMP_CONE.angle}
        penumbra={LAMP_CONE.penumbra}
        decay={DECAY}
      />
      <pointLight
        position={tuple(LAMP_LIGHT.bulb)}
        color={lampLight}
        intensity={level.shade}
        distance={SHADE_REACH}
        decay={DECAY}
      />
      <pointLight
        position={tuple(SCREEN_LIGHT_AT)}
        color={deskLightColour(theme, 'screenLight')}
        intensity={level.screenLight}
        distance={SCREEN_REACH}
        decay={DECAY}
      />
    </>
  );
}
