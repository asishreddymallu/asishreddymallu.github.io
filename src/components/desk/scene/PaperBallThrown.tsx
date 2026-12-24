/**
 * What only a throw of the paper ball shows (DESIGN.md §1): the loose ball,
 * where the throw's code puts it (paper-ball-store.ts), a small soft shadow
 * under it while it is away from home, and the balls already thrown, piled in
 * the bin. It comes with the throw's code (src/scripts/paper-ball-throw.ts),
 * the first time the ball is pointed at or focused, and is drawn inside the
 * ball's own part of the scene (PaperBall.tsx), which hides all of it while
 * the desk's shadow is baked. Every piece is drawn with the ball's own meshes
 * and materials, and the shadow with the same kind of material as the desk's
 * shadow (DeskShadow.tsx), so a throw compiles no shader.
 */
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { DataTexture, LinearFilter, PlaneGeometry, type Group, type Mesh, type MeshBasicMaterial } from 'three';
import { BALL_RADIUS, blobShadow, PILE_SIZE, pileSlot } from '../../../lib/desk/paper-ball-look';
import type { DeskMaterials } from './materials';
import type { ThrownSceneProps } from './paper-ball-store';
import type { MaterialMesh } from './shapes';
import { tuple } from './units';

/** The ball's meshes have its middle a radius above their origin, on the desk under it. */
const TO_ORIGIN: readonly [number, number, number] = [0, -BALL_RADIUS, 0];
/** How each piled ball lies, in radians: turned every way, as screwed-up paper falls. */
const PILE_TURNS: readonly (readonly [number, number, number])[] = [
  [0.4, 1.2, 0],
  [-0.7, 2.6, 0.5],
  [1.1, 4.1, -0.3],
];
/** Texels across the ball's shadow: a soft round spot, so a few suffice. */
const SHADOW_TEXELS = 32;
/** How dark the ball's shadow is under a ball on the desk, as a share of the desk's shadow's strength. */
const SHADOW_DARKNESS = 0.8;

/** A soft round spot, white, its strength in alpha, as the desk's shadow map is (DeskShadow.tsx). */
function spotTexture(): DataTexture {
  const texels = new Uint8Array(SHADOW_TEXELS * SHADOW_TEXELS * 4);
  for (let row = 0; row < SHADOW_TEXELS; row += 1) {
    for (let column = 0; column < SHADOW_TEXELS; column += 1) {
      const x = ((column + 0.5) / SHADOW_TEXELS) * 2 - 1;
      const y = ((row + 0.5) / SHADOW_TEXELS) * 2 - 1;
      const reach = Math.min(x * x + y * y, 1);
      texels.set([255, 255, 255, Math.round(255 * Math.exp(-3 * reach) * (1 - reach))], (row * SHADOW_TEXELS + column) * 4);
    }
  }
  const texture = new DataTexture(texels, SHADOW_TEXELS, SHADOW_TEXELS);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

interface BallProps {
  readonly pieces: readonly MaterialMesh[];
  readonly materials: DeskMaterials;
}

/** The ball's meshes, its middle at the group's origin. */
function BallMeshes({ pieces, materials }: BallProps) {
  return (
    <group position={TO_ORIGIN}>
      {pieces.map(({ material, geometry }) => (
        <mesh key={material} geometry={geometry} material={materials[material]} />
      ))}
    </group>
  );
}

export function PaperBallThrown({ pieces, materials, balls, desk, shadowColour, shadowOpacity }: ThrownSceneProps) {
  const loose = useRef<Group>(null);
  const piled = useRef<(Group | null)[]>([]);
  const spot = useRef<Mesh>(null);
  const spotMaterial = useRef<MeshBasicMaterial>(null);
  const spotMap = useMemo(spotTexture, []);
  const spotPlane = useMemo(() => new PlaneGeometry(1, 1), []);
  useEffect(
    () => () => {
      spotMap.dispose();
      spotPlane.dispose();
    },
    [spotMap, spotPlane],
  );

  // After the ball's own frame callback (PaperBall.tsx), which moves it on: each frame shows where it is now.
  useFrame(() => {
    const { loose: ball, pile } = balls.read();
    piled.current.forEach((group, index) => {
      if (group) group.visible = index < pile;
    });
    const group = loose.current;
    if (group) {
      group.visible = ball !== null;
      if (ball) {
        group.position.set(...tuple(ball.at));
        group.quaternion.set(...ball.spin);
        group.scale.set(ball.size, ball.size * ball.squash, ball.size);
      }
    }
    const under = ball?.away ? blobShadow(ball.at, desk) : null;
    if (spot.current) {
      spot.current.visible = under !== null;
      if (under) {
        spot.current.position.set(...tuple(under.at));
        spot.current.scale.set(under.width, under.width, 1);
      }
    }
    if (spotMaterial.current && under) spotMaterial.current.opacity = shadowOpacity * SHADOW_DARKNESS * under.strength;
  });

  return (
    <>
      <group ref={loose} visible={false}>
        <BallMeshes pieces={pieces} materials={materials} />
      </group>
      {Array.from({ length: PILE_SIZE }, (_, index) => (
        <group
          key={index}
          ref={(group) => {
            piled.current[index] = group;
          }}
          position={tuple(pileSlot(index))}
          rotation={PILE_TURNS[index] ?? [0, 0, 0]}
          visible={false}
        >
          <BallMeshes pieces={pieces} materials={materials} />
        </group>
      ))}
      <mesh ref={spot} geometry={spotPlane} rotation-x={-Math.PI / 2} visible={false}>
        <meshBasicMaterial
          ref={spotMaterial}
          map={spotMap}
          color={shadowColour}
          transparent
          opacity={shadowOpacity}
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
