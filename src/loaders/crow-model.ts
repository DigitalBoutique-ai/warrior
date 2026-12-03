import * as THREE from 'three';
import { ramp } from '../engine/palette';

export interface CrowRig {
  root: THREE.Group;
  /** Radians about the shoulder, wings above level when positive. Tuck and reach are normalized. */
  pose(flap: number, tuck: number, reach: number): void;
}

type Point = readonly [number, number, number];
type Section = { at: Point; width: number; depth: number };
type Tone = (along: number, across: number, height: number) => number;
type Skin = (x: number) => readonly [number, number, number];

const DARK = new THREE.Color(ramp('ink-black'));
const DEEP = new THREE.Color(ramp('ink-deep'));
const GREY = new THREE.Color(ramp('ink-grey'));
const EDGE = new THREE.Color(ramp('wash-mid'));
const CATCHLIGHT = new THREE.Color(ramp('wash-light'));

const bodyJoint: Skin = () => [0, 0, 0];
const tailJoint: Skin = () => [1, 0, 0];
const leftFootJoint: Skin = () => [2, 0, 0];
const rightFootJoint: Skin = () => [3, 0, 0];

const ARM: Point = [0.062, 0.027, 0.019];
const WRIST: Point = [0.254, 0.027, 0.018];
const TIPS: Point = [0.436, 0.024, -0.013];
const TAIL: Point = [0, -0.008, -0.132];
const FEET: readonly [Point, Point] = [[-0.042, -0.043, -0.042], [0.042, -0.043, -0.042]];

const shade = (color: THREE.Color, value: number): THREE.Color => {
  const ink = THREE.MathUtils.clamp(value, 0, 1);
  if (ink < 0.42) return color.copy(DARK).lerp(DEEP, ink / 0.42);
  if (ink < 0.8) return color.copy(DEEP).lerp(GREY, (ink - 0.42) / 0.38);
  return color.copy(GREY).lerp(EDGE, (ink - 0.8) / 0.2);
};

const section = (at: Point, width: number, depth: number): Section => ({ at, width, depth });
const constant = (value: number): Tone => () => value;

/** Closed section rings with analytic ink values. Small surfaces share one indexed mesh per limb. */
class CrowMesh {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];
  private readonly joints: number[] = [];
  private readonly weights: number[] = [];

  tube(sections: readonly Section[], sides: number, colorAt: Tone, skin: Skin, colorOverride?: THREE.Color): void {
    const origin = this.positions.length / 3;
    const centers = sections.map(({ at }) => new THREE.Vector3(...at));
    const color = new THREE.Color();
    const tangent = new THREE.Vector3();
    const side = new THREE.Vector3();
    const top = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    const fallback = new THREE.Vector3(0, 0, 1);

    sections.forEach(({ width, depth }, i) => {
      const center = centers[i]!;
      tangent.subVectors(centers[Math.min(i + 1, centers.length - 1)]!, centers[Math.max(i - 1, 0)]!).normalize();
      side.crossVectors(Math.abs(tangent.y) > 0.96 ? fallback : up, tangent).normalize();
      top.crossVectors(tangent, side);
      const along = i / (sections.length - 1);
      for (let j = 0; j < sides; j++) {
        const angle = j * Math.PI * 2 / sides;
        const across = Math.cos(angle), height = Math.sin(angle);
        const x = center.x + side.x * across * width + top.x * height * depth;
        const y = center.y + side.y * across * width + top.y * height * depth;
        const z = center.z + side.z * across * width + top.z * height * depth;
        const [a, b, blend] = skin(x);
        const ink = colorOverride ?? shade(color, colorAt(along, across, height));
        this.positions.push(x, y, z);
        this.colors.push(ink.r, ink.g, ink.b);
        this.joints.push(a, b, 0, 0);
        this.weights.push(1 - blend, blend, 0, 0);
        if (i === sections.length - 1) continue;
        const here = origin + i * sides + j;
        const next = origin + i * sides + (j + 1) % sides;
        if (width !== 0 || depth !== 0) this.indices.push(here, next, here + sides);
        const following = sections[i + 1]!;
        if (following.width !== 0 || following.depth !== 0) this.indices.push(next, next + sides, here + sides);
      }
    });
  }

  feather(from: Point, to: Point, width: number, tone: number, skin: Skin, curve = 0.014, sides = 6): void {
    const center = (t: number): Point => [
      THREE.MathUtils.lerp(from[0], to[0], t),
      THREE.MathUtils.lerp(from[1], to[1], t) + Math.sin(Math.PI * t) * curve,
      THREE.MathUtils.lerp(from[2], to[2], t) + Math.sin(Math.PI * t) * curve * 0.38,
    ];
    this.tube([
      section(from, width * 0.09, 0.001),
      section(center(0.18), width * 0.62, 0.004),
      section(center(0.37), width, 0.007),
      section(center(0.61), width * 0.94, 0.0052),
      section(center(0.83), width * 0.68, 0.003),
      section(to, 0, 0),
    ], sides, (along, across, height) => {
      const ridge = (1 - Math.abs(across)) ** 3 * (0.07 + 0.1 * (1 - along));
      const barb = Math.sin(along * 23 + across * 2.1) * 0.033;
      return tone + Math.abs(height) * 0.12 + ridge + barb - along * 0.09 + across * 0.065;
    }, skin);
  }

  geometry(): THREE.BufferGeometry {
    const geometry = new THREE.BufferGeometry();
    geometry.setIndex(this.indices);
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(this.colors, 3));
    geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.joints, 4));
    geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4));
    return geometry;
  }
}

const wingSkin: Skin = (x) => {
  const smooth = THREE.MathUtils.smoothstep;
  return x < 0.35 ? [1, 2, smooth(x, 0.205, 0.3)] : [2, 3, smooth(x, 0.385, 0.49)];
};

function wingGeometry(): THREE.BufferGeometry {
  const wing = new CrowMesh();
  // Rounded leading edge. The feather layers below close its tapered rear edge.
  wing.tube([
    section([0.057, 0.021, 0.005], 0, 0),
    section([0.095, 0.028, 0.008], 0.044, 0.020),
    section([0.159, 0.031, 0.018], 0.066, 0.021),
    section([0.223, 0.031, 0.029], 0.063, 0.019),
    section([0.274, 0.029, 0.036], 0.052, 0.017),
    section([0.339, 0.027, 0.054], 0.036, 0.013),
    section([0.421, 0.025, 0.059], 0.027, 0.011),
    section([0.505, 0.022, 0.048], 0.016, 0.007),
    section([0.571, 0.02, 0.025], 0, 0),
  ], 12, (_, across, height) => 0.27 + height * 0.16 + across * 0.065, wingSkin);

  // The primaries form separated finger tips. Roots overlap under two rows of coverts.
  const primaries: readonly { root: Point; tip: Point; width: number }[] = [
    { root: [0.390, 0.023, 0.037], tip: [0.599, 0.011, 0.021], width: 0.017 },
    { root: [0.366, 0.024, 0.018], tip: [0.646, 0.017, -0.025], width: 0.021 },
    { root: [0.342, 0.024, 0.001], tip: [0.657, 0.022, -0.078], width: 0.025 },
    { root: [0.317, 0.023, -0.015], tip: [0.639, 0.021, -0.136], width: 0.027 },
    { root: [0.298, 0.024, -0.031], tip: [0.601, 0.019, -0.188], width: 0.027 },
    { root: [0.281, 0.021, -0.041], tip: [0.550, 0.016, -0.222], width: 0.031 },
    { root: [0.263, 0.020, -0.049], tip: [0.486, 0.008, -0.242], width: 0.035 },
  ];
  primaries.forEach(({ root, tip, width }, i) => {
    wing.feather(root, tip, width, 0.155 + (i % 3) * 0.057, wingSkin, -0.006, 8);
    wing.feather([root[0] - 0.02, root[1] + 0.009, root[2] + 0.016], [
      THREE.MathUtils.lerp(root[0], tip[0], 0.45), tip[1] + 0.016, THREE.MathUtils.lerp(root[2], tip[2], 0.54),
    ], width * 0.88, 0.29 + (i % 2) * 0.088, wingSkin, 0.004);
  });

  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = THREE.MathUtils.lerp(0.075, 0.281, t);
    const z = THREE.MathUtils.lerp(-0.033, -0.048, t);
    const endX = x + THREE.MathUtils.lerp(0.035, 0.142, t);
    const endZ = THREE.MathUtils.lerp(-0.146, -0.23, t);
    wing.feather([x, 0.02, z], [endX, 0.014, endZ], 0.023 + t * 0.008, 0.22 + (i % 3) * 0.062, wingSkin);
    wing.feather([x - 0.006, 0.032, z + 0.035], [endX - 0.027, 0.033, endZ + 0.059], 0.021, 0.32 + (i % 3) * 0.071, wingSkin);
    wing.feather([x - 0.003, 0.044, z + 0.065], [x + 0.038, 0.037, z - 0.039], 0.019, 0.38 + (i % 3) * 0.078, wingSkin);
    wing.feather([x + 0.010, 0.008, z + 0.041], [endX - 0.02, 0.012, endZ + 0.034], 0.022, 0.12 + (i % 2) * 0.11, wingSkin, -0.014);
  }
  return wing.geometry();
}

function bodyGeometry(): THREE.BufferGeometry {
  const bird = new CrowMesh();
  bird.tube([
    section([0, -0.014, -0.192], 0, 0),
    section([0, -0.006, -0.153], 0.037, 0.040),
    section([0, -0.006, -0.106], 0.060, 0.055),
    section([0, 0.001, -0.052], 0.076, 0.068),
    section([0, 0.003, 0.004], 0.078, 0.077),
    section([0, 0.011, 0.058], 0.073, 0.075),
    section([0, 0.026, 0.100], 0.057, 0.063),
    section([0, 0.046, 0.135], 0.044, 0.044),
    section([0, 0.057, 0.170], 0, 0),
  ], 20, (along, across, height) => 0.23 + 0.17 * height + 0.085 * across * across + 0.106 * Math.sin(along * Math.PI), bodyJoint);
  bird.tube([
    section([0, 0.035, 0.049], 0, 0),
    section([0, 0.058, 0.086], 0.034, 0.052),
    section([0, 0.067, 0.122], 0.047, 0.049),
    section([0, 0.069, 0.151], 0.049, 0.043),
    section([0, 0.068, 0.180], 0.040, 0.033),
    section([0, 0.063, 0.205], 0.024, 0.024),
    section([0, 0.055, 0.215], 0, 0),
  ], 20, (along, across, height) => 0.23 + 0.18 * height + 0.085 * across * across + along * 0.045, bodyJoint);

  // Upper bill dips at its pointed end. The two separate contours leave a narrow dark seam.
  bird.tube([
    section([0, 0.059, 0.167], 0, 0),
    section([0, 0.065, 0.190], 0.025, 0.024),
    section([0, 0.065, 0.216], 0.021, 0.022),
    section([0, 0.060, 0.242], 0.017, 0.018),
    section([0, 0.052, 0.269], 0.012, 0.012),
    section([0, 0.039, 0.300], 0, 0),
  ], 12, (along, across, height) => 0.16 + Math.max(0, height) * 0.58 + across * across * 0.12 - along * 0.11, bodyJoint);
  bird.tube([
    section([0, 0.040, 0.174], 0, 0),
    section([0, 0.034, 0.196], 0.022, 0.009),
    section([0, 0.034, 0.220], 0.018, 0.008),
    section([0, 0.038, 0.251], 0.013, 0.005),
    section([0, 0.040, 0.292], 0, 0),
  ], 10, (_, across, height) => 0.19 + across * across * 0.15 - height * 0.06, bodyJoint);

  for (const side of [-1, 1]) {
    bird.tube([
      section([0.041 * side, 0.080, 0.155], 0, 0),
      section([0.047 * side, 0.080, 0.157], 0.0098, 0.0088),
      section([0.051 * side, 0.080, 0.158], 0.008, 0.0065),
      section([0.054 * side, 0.080, 0.159], 0, 0),
    ], 12, (_, across, height) => 0.1 + across * across * 0.27 + height * 0.15, bodyJoint);
    bird.tube([
      section([0.0503 * side, 0.080, 0.160], 0.0056, 0.0056),
      section([0.052 * side, 0.080, 0.160], 0.0051, 0.0044),
      section([0.055 * side, 0.080, 0.160], 0, 0),
    ], 10, constant(0.015), bodyJoint);
    bird.tube([
      section([0.053 * side, 0.082, 0.162], 0.0018, 0.0018),
      section([0.055 * side, 0.082, 0.162], 0.0016, 0.0014),
      section([0.056 * side, 0.082, 0.162], 0, 0),
    ], 6, constant(1), bodyJoint, CATCHLIGHT);
    bird.tube([
      section([0.0196 * side, 0.068, 0.217], 0.0025, 0.0040),
      section([0.0218 * side, 0.068, 0.217], 0.0020, 0.0034),
      section([0.022 * side, 0.068, 0.217], 0, 0),
    ], 6, constant(0.01), bodyJoint);

    // Short underbill feathers overlap down the throat into the breast.
    for (let i = 0; i < 4; i++) {
      const x = 0.009 + i * 0.012;
      bird.feather([side * x, 0.022 + i * 0.007, 0.162 - i * 0.012], [
        side * (x + 0.009), -0.047 + i * 0.008, 0.106 - i * 0.013,
      ], 0.013, 0.21 + (i % 2) * 0.13, bodyJoint, -0.004);
    }

    for (let i = 0; i < 6; i++) {
      const t = i / 5, z = 0.065 - i * 0.017;
      bird.feather(
        [side * (0.027 + t * 0.035), 0.077 - t * 0.02, z],
        [side * (0.060 - t * 0.016), 0.058 - t * 0.028, z - 0.075],
        0.0135,
        0.31 + (i % 3) * 0.082,
        bodyJoint,
        0.006,
      );
      bird.feather(
        [side * (0.049 + t * 0.010), 0.026 - t * 0.031, z + 0.073],
        [side * (0.072 - t * 0.012), 0.004 - t * 0.038, z + 0.008],
        0.011,
        0.18 + (i % 3) * 0.067,
        bodyJoint,
        0.009,
      );
    }
  }

  // Corvid tail with an overlapping fan and a gently rounded end.
  for (let i = 0; i < 10; i++) {
    const spread = (i - 4.5) / 4.5;
    const outside = Math.abs(spread);
    bird.feather([spread * 0.025, -0.008 + outside * 0.004, -0.142], [
      spread * 0.104, -0.019 - outside * 0.016, -0.389 + outside * 0.035,
    ], 0.021, 0.20 + (i % 3) * 0.057, tailJoint, 0.014);
  }

  FEET.forEach((base, i) => {
    const [x, y, z] = base;
    const skin = i === 0 ? leftFootJoint : rightFootJoint;
    bird.tube([
      section(base, 0.016, 0.017),
      section([x, y - 0.026, z - 0.024], 0.014, 0.014),
      section([x, y - 0.058, z - 0.032], 0.009, 0.009),
      section([x, y - 0.079, z - 0.012], 0.006, 0.006),
      section([x, y - 0.111, z + 0.010], 0.007, 0.007),
      section([x, y - 0.119, z + 0.021], 0.005, 0.004),
    ], 10, (along, across) => 0.28 + across * across * 0.26 - along * 0.09, skin);
    for (const toe of [-1, 0, 1, 2]) {
      const back = toe === 2;
      const dx = back ? -0.012 : toe * 0.021;
      const dz = back ? -0.044 : 0.044 - Math.abs(toe) * 0.006;
      const footY = y - 0.114;
      const footZ = z + 0.016;
      bird.tube([
        section([x, footY, footZ], 0.0043, 0.0043),
        section([x + dx * 0.44, footY - 0.010, footZ + dz * 0.53], 0.0040, 0.0035),
        section([x + dx * 0.8, footY - 0.011, footZ + dz * 0.86], 0.0033, 0.0031),
        section([x + dx, footY - 0.015, footZ + dz], 0.0026, 0.0022),
        section([x + dx * 1.04, footY - 0.024, footZ + dz * 1.08], 0, 0),
      ], 8, (along, across, height) => along > 0.73 ? 0.07 + height * 0.11 : 0.27 + 0.13 * across * across, skin);
    }
  });
  return bird.geometry();
}

function joint(parent: THREE.Object3D, name: string, at: Point, origin: Point = [0, 0, 0]): THREE.Bone {
  const bone = new THREE.Bone();
  bone.name = name;
  bone.position.set(at[0] - origin[0], at[1] - origin[1], at[2] - origin[2]);
  parent.add(bone);
  return bone;
}

export function createCourtyardCrowModels(): { create(): CrowRig; dispose(): void } {
  const body = bodyGeometry();
  const wing = wingGeometry();
  const material = new THREE.MeshBasicMaterial({ vertexColors: true });
  const skeletons = new Set<THREE.Skeleton>();

  const mesh = (name: string, geometry: THREE.BufferGeometry): THREE.SkinnedMesh => {
    const m = new THREE.SkinnedMesh(geometry, material);
    m.name = name;
    // The authored bind spread and the extended feet stay inside this animation envelope.
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.73);
    return m;
  };

  const bind = (m: THREE.SkinnedMesh, bones: THREE.Bone[]): void => {
    const skeleton = new THREE.Skeleton(bones);
    skeletons.add(skeleton);
    m.bind(skeleton);
  };

  return {
    create() {
      const root = new THREE.Group();
      root.name = 'crow';
      const torso = mesh('body', body);
      const trunk = joint(torso, 'Body', [0, 0, 0]);
      const tail = joint(trunk, 'Tail', TAIL);
      const feet = FEET.map((at) => joint(trunk, 'Foot', at));
      bind(torso, [trunk, tail, ...feet]);
      root.add(torso);

      const wings = [-1, 1].map((side) => {
        const m = mesh(side < 0 ? 'left-wing' : 'right-wing', wing);
        const wingRoot = joint(m, 'Wing socket', [0, 0, 0]);
        const arm = joint(wingRoot, 'Shoulder', ARM);
        const wrist = joint(arm, 'Wrist', WRIST, ARM);
        const tips = joint(wrist, 'Primary tips', TIPS, WRIST);
        bind(m, [wingRoot, arm, wrist, tips]);
        m.scale.x = side;
        root.add(m);
        return { arm, wrist, tips };
      });

      return {
        root,
        pose(flap, tuck, reach) {
          for (const { arm, wrist, tips } of wings) {
            arm.rotation.set(0, tuck * 0.39, flap * (1 - tuck * 0.80) + tuck * 0.08);
            wrist.rotation.set(0, tuck * 1.03 + flap * 0.08, -flap * 0.36 - tuck * 0.23);
            tips.rotation.set(flap * 0.10, tuck * 0.19, -flap * 0.28);
          }
          tail.rotation.x = flap * -0.052 + tuck * 0.18;
          tail.scale.x = 1 + reach * 0.16 - tuck * 0.30;
          for (const foot of feet) {
            foot.rotation.x = (1 - reach) * 1.61 + tuck * 0.12;
            foot.scale.y = 0.73 + reach * 0.27;
          }
        },
      };
    },
    dispose() {
      for (const skeleton of skeletons) skeleton.dispose();
      skeletons.clear();
      body.dispose();
      wing.dispose();
      material.dispose();
    },
  };
}
