/**
 * Soft contact shadows under the objects: drawn once from just above the desk
 * top looking up, blurred, and laid on the desk in a deep shade of its own
 * colour (DESIGN.md: shadows are tinted with the colour beneath them). After
 * drei's ContactShadows (MIT), reworked so the colour is applied when drawn
 * (a theme change needs no new shadow), the nearest surface wins, and the GPU
 * buffers are freed when the desk changes size. The paper ball is the one
 * object that moves: the first time it leaves home a second shadow is drawn
 * without it, and laid on the desk while home is empty (PaperBall.tsx).
 */
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import {
  Color,
  Mesh,
  MeshDepthMaterial,
  OrthographicCamera,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  WebGLRenderTarget,
  type MeshBasicMaterial,
  type Object3D,
  type Scene,
  type Texture,
  type WebGLRenderer,
} from 'three';
import type { Box } from '../../../lib/desk/geometry';
import type { BallShadow } from './PaperBall';

/** Texels across the shadow map. */
const RESOLUTION = 1024;
/** How far above the desk top an object still casts a shadow, in metres. */
const REACH = 0.3;
/** The shadow lies this far above the desk top, clear of its surface. */
const LIFT = 0.0008;
/** Texels per blur step: a wide pass, then a finer one to smooth it. */
const BLURS = [2.6, 1] as const;

const BLUR_VERTEX = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

/** A 9-tap Gaussian along `direction`, read between texels (five reads). */
const BLUR_FRAGMENT = /* glsl */ `
uniform sampler2D map;
uniform vec2 direction;
varying vec2 vUv;
void main() {
  vec4 sum = texture2D(map, vUv) * 0.2270270270;
  sum += texture2D(map, vUv + direction * 1.3846153846) * 0.3162162162;
  sum += texture2D(map, vUv - direction * 1.3846153846) * 0.3162162162;
  sum += texture2D(map, vUv + direction * 3.2307692308) * 0.0702702703;
  sum += texture2D(map, vUv - direction * 3.2307692308) * 0.0702702703;
  gl_FragColor = sum;
}`;

interface ShadowKit {
  readonly camera: OrthographicCamera;
  readonly map: WebGLRenderTarget;
  /** The shadow drawn without the paper ball, for while it is away from home. */
  readonly bare: WebGLRenderTarget;
  readonly spare: WebGLRenderTarget;
  readonly depth: MeshDepthMaterial;
  readonly uniforms: { map: { value: Texture | null }; direction: { value: Vector2 } };
  readonly blur: ShaderMaterial;
  readonly quad: Mesh;
  readonly plane: PlaneGeometry;
}

/** A shadow map, laid on the desk mirrored: seen from below, the desk's right is the image's left. */
function shadowTarget(): WebGLRenderTarget {
  const target = new WebGLRenderTarget(RESOLUTION, RESOLUTION);
  target.texture.generateMipmaps = false;
  target.texture.repeat.set(-1, 1);
  target.texture.offset.set(1, 0);
  return target;
}

function createKit(width: number, depth: number, x: number, z: number): ShadowKit {
  // GPU memory is taken only once a target is drawn into: the bare one's, the first time the ball leaves home.
  const map = shadowTarget();
  const bare = shadowTarget();
  const spare = new WebGLRenderTarget(RESOLUTION, RESOLUTION);
  spare.texture.generateMipmaps = false;
  const camera = new OrthographicCamera(-width / 2, width / 2, depth / 2, -depth / 2, 0, REACH);
  camera.position.set(x, LIFT, z);
  camera.up.set(0, 0, -1);
  camera.lookAt(x, 1, z);
  camera.updateMatrixWorld();
  const depthMaterial = new MeshDepthMaterial();
  depthMaterial.onBeforeCompile = (shader) => {
    // White, with the shadow's strength in alpha: strongest where an object meets the desk.
    shader.fragmentShader = shader.fragmentShader.replace(
      'vec4( vec3( 1.0 - fragCoordZ ), opacity )',
      'vec4( vec3( 1.0 ), 1.0 - fragCoordZ )',
    );
  };
  const uniforms = { map: { value: null as Texture | null }, direction: { value: new Vector2() } };
  const blur = new ShaderMaterial({
    vertexShader: BLUR_VERTEX,
    fragmentShader: BLUR_FRAGMENT,
    uniforms,
    depthTest: false,
    depthWrite: false,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), blur);
  quad.frustumCulled = false;
  return { camera, map, bare, spare, depth: depthMaterial, uniforms, blur, quad, plane: new PlaneGeometry(width, depth) };
}

function disposeKit({ map, bare, spare, depth, blur, quad, plane }: ShadowKit): void {
  map.dispose();
  bare.dispose();
  spare.dispose();
  depth.dispose();
  blur.dispose();
  quad.geometry.dispose();
  plane.dispose();
}

function blurInto(gl: WebGLRenderer, kit: ShadowKit, from: WebGLRenderTarget, to: WebGLRenderTarget, step: Vector2): void {
  kit.uniforms.map.value = from.texture;
  kit.uniforms.direction.value.copy(step);
  gl.setRenderTarget(to);
  gl.render(kit.quad, kit.camera);
}

/**
 * Compiles the shadow's shaders for the buffers they draw into, as soon as it
 * is made, so the GPU builds them before the shadow is first drawn and drawing
 * never waits for them (mount.tsx). The depth pass draws every object with one
 * material, lit as the scene is, so one stand-in object compiles it.
 */
function compileKit(gl: WebGLRenderer, scene: Scene, kit: ShadowKit): void {
  const target = gl.getRenderTarget();
  gl.setRenderTarget(kit.map);
  gl.compile(new Mesh(kit.plane, kit.depth), kit.camera, scene);
  gl.compile(kit.quad, kit.camera);
  gl.setRenderTarget(target);
}

/** Renders a shadow map into `target`: every object shown but the shadow itself, then two blurs. */
function drawShadow(gl: WebGLRenderer, scene: Scene, kit: ShadowKit, target: WebGLRenderTarget, shadow: Object3D): void {
  const { background, overrideMaterial } = scene;
  const clearColour = gl.getClearColor(new Color());
  const clearAlpha = gl.getClearAlpha();
  shadow.visible = false;
  scene.background = null;
  scene.overrideMaterial = kit.depth;
  gl.setClearColor(0xffffff, 0);
  gl.setRenderTarget(target);
  gl.render(scene, kit.camera);
  scene.overrideMaterial = overrideMaterial;
  scene.background = background;
  for (const texels of BLURS) {
    blurInto(gl, kit, target, kit.spare, new Vector2(texels / RESOLUTION, 0));
    blurInto(gl, kit, kit.spare, target, new Vector2(0, texels / RESOLUTION));
  }
  gl.setRenderTarget(null);
  gl.setClearColor(clearColour, clearAlpha);
  shadow.visible = true;
}

interface DeskShadowProps {
  /** The desk top the shadows fall on. */
  readonly slab: Box;
  readonly colour: string;
  readonly opacity: number;
  /** The paper ball, the one object that leaves its place (PaperBall.tsx). */
  readonly ball: RefObject<BallShadow | null>;
}

/** With no paper ball to pose, a shadow is drawn of the scene as it is. */
const AS_IT_IS: BallShadow['posed'] = (_, draw) => draw();

export function DeskShadow({ slab, colour, opacity, ball }: DeskShadowProps) {
  const gl = useThree((state) => state.gl);
  const scene = useThree((state) => state.scene);
  const width = slab.max[0] - slab.min[0];
  const depth = slab.max[2] - slab.min[2];
  const x = (slab.min[0] + slab.max[0]) / 2;
  const z = (slab.min[2] + slab.max[2]) / 2;
  const kit = useMemo(() => createKit(width, depth, x, z), [width, depth, x, z]);
  useEffect(() => () => disposeKit(kit), [kit]);
  // Once the scene is put together, lights and all, before any frame is drawn.
  useLayoutEffect(() => compileKit(gl, scene, kit), [gl, scene, kit]);
  const shadow = useRef<Mesh>(null);
  const material = useRef<MeshBasicMaterial>(null);
  const drawn = useRef<ShadowKit | null>(null);
  const drawnBare = useRef<ShadowKit | null>(null);

  // Once per desk size, before that frame is drawn: the objects never move but to lift, and the ball's
  // shadow without it, once per size too, the first time it leaves home. Swapping one map for the other
  // compiles nothing.
  useFrame(() => {
    const mesh = shadow.current;
    if (!mesh) return;
    const posed = ball.current?.posed ?? AS_IT_IS;
    if (drawn.current !== kit) {
      posed(true, () => drawShadow(gl, scene, kit, kit.map, mesh));
      drawn.current = kit;
    }
    const away = ball.current?.away() ?? false;
    if (away && drawnBare.current !== kit) {
      posed(false, () => drawShadow(gl, scene, kit, kit.bare, mesh));
      drawnBare.current = kit;
    }
    if (material.current) material.current.map = (away ? kit.bare : kit.map).texture;
  });

  return (
    <mesh ref={shadow} geometry={kit.plane} position={[x, LIFT, z]} rotation-x={-Math.PI / 2}>
      <meshBasicMaterial
        ref={material}
        map={kit.map.texture}
        color={colour}
        transparent
        opacity={opacity}
        depthWrite={false}
      />
    </mesh>
  );
}
