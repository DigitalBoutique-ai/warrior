// Extra poses for the existing skinned figures. Targets are directions in the imported
// rig's frame (+Z forward). Tracks are computed against the rest transforms as in slash.ts.
import * as THREE from 'three';
import type { CharacterAsset } from '../loaders/character';
import { FIGHT, type AttackStyle } from '../systems/fight';

type V3 = readonly [number, number, number];
type Aims = Readonly<Record<string, readonly [child: string, along: V3]>>;
type RestPose = { time: number; aims: Aims; hipDrop?: number };
const LEGS = {
  RightUpLeg: 'RightLeg',
  RightLeg: 'RightFoot',
  LeftUpLeg: 'LeftLeg',
  LeftLeg: 'LeftFoot',
} as const;

function legPose(rightThigh: V3, rightShin: V3, leftThigh: V3, leftShin: V3): Aims {
  return {
    RightUpLeg: [LEGS.RightUpLeg, rightThigh], RightLeg: [LEGS.RightLeg, rightShin],
    LeftUpLeg: [LEGS.LeftUpLeg, leftThigh], LeftLeg: [LEGS.LeftLeg, leftShin],
  };
}

function armPose(rightUpper: V3, rightFore: V3, leftUpper: V3, leftFore: V3): Aims {
  return {
    RightArm: ['RightForeArm', rightUpper], RightForeArm: ['RightHand', rightFore],
    LeftArm: ['LeftForeArm', leftUpper], LeftForeArm: ['LeftHand', leftFore],
  };
}

function aimedClip(asset: CharacterAsset, name: string, frames: readonly RestPose[], scene: THREE.Object3D = asset.scene): THREE.AnimationClip {
  const rest = asset.clips.get('rest');
  if (!rest) throw new Error(`[${name}] ${asset.name} has no rest pose`);
  const tracks = new Map(rest.tracks.map(t => [t.name, t.values]));
  const transforms = new Map<THREE.Object3D, THREE.Matrix4>();
  const matrixOf = (o: THREE.Object3D): THREE.Matrix4 => {
    if (o === scene) return new THREE.Matrix4();
    const cached = transforms.get(o);
    if (cached) return cached;
    const bone = (o as THREE.Bone).isBone;
    const track = (property: string) => bone ? tracks.get(`${o.name}.${property}`) : undefined;
    const [p, q, s] = [track('position'), track('quaternion'), track('scale')];
    const local = new THREE.Matrix4().compose(
      p ? new THREE.Vector3().fromArray(p) : o.position,
      q ? new THREE.Quaternion().fromArray(q) : o.quaternion,
      s ? new THREE.Vector3().fromArray(s) : o.scale,
    );
    const m = matrixOf(o.parent!).clone().multiply(local);
    transforms.set(o, m);
    return m;
  };
  const bone = (id: string): THREE.Object3D => {
    const o = scene.getObjectByName(id);
    if (!o) throw new Error(`[${name}] no "${id}" on ${asset.name}`);
    return o;
  };
  const rotationMatrix = new THREE.Matrix4();
  const restRotation = (o: THREE.Object3D) => new THREE.Quaternion().setFromRotationMatrix(rotationMatrix.extractRotation(matrixOf(o)));
  const at = (id: string) => new THREE.Vector3().setFromMatrixPosition(matrixOf(bone(id)));
  const times = frames.map(f => f.time);
  const bones = Object.keys(frames[0]!.aims);
  const samples = frames.map(({ aims }) => {
    const world = new Map<THREE.Object3D, THREE.Quaternion>();
    for (const id of bones) {
      const [child, aim] = aims[id]!;
      const b = bone(id), from = at(child).sub(at(id)).normalize();
      world.set(b, new THREE.Quaternion().setFromUnitVectors(from, new THREE.Vector3(...aim).normalize()).multiply(restRotation(b)));
    }
    return bones.map(id => {
      const b = bone(id), parent = b.parent!;
      return (world.get(parent) ?? restRotation(parent)).clone().invert().multiply(world.get(b)!);
    });
  });
  const out: THREE.KeyframeTrack[] = bones.map((id, i) => {
    const values: number[] = [];
    let previous: THREE.Quaternion | undefined;
    for (const f of samples) {
      const q = f[i]!;
      if (previous && previous.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      values.push(...q.toArray());
      previous = q;
    }
    return new THREE.QuaternionKeyframeTrack(`${id}.quaternion`, times, values);
  });
  if (frames.some(f => f.hipDrop !== undefined)) {
    const hip = at('Hips'), shin = (at('LeftFoot').y + at('RightFoot').y) * 0.5;
    const inverse = matrixOf(bone('Hips').parent!).clone().invert();
    const values = frames.flatMap(f => hip.clone().addScaledVector(new THREE.Vector3(0, -1, 0), (f.hipDrop ?? 0) * (hip.y - shin)).applyMatrix4(inverse).toArray());
    out.push(new THREE.VectorKeyframeTrack('Hips.position', times, values));
  }
  return new THREE.AnimationClip(name, times[times.length - 1]!, out);
}

export function kneelClip(asset: CharacterAsset): THREE.AnimationClip {
  // Right knee low, left foot forward and planted. Upper body and sword remain available.
  const aims = legPose([-0.05, -0.97, -0.24], [0, -0.07, -1], [0.08, -0.25, 0.97], [0, -0.99, 0.08]);
  return aimedClip(asset, 'kneel', [{ time: 0, aims, hipDrop: 0.41 }]);
}

export function kickClip(asset: CharacterAsset): THREE.AnimationClip {
  const tuck = { ...legPose([-0.09, -0.46, 0.88], [0, -0.98, -0.19], [0.18, -0.78, -0.59], [0.06, 0.19, -0.98]),
    ...armPose([-0.5, -0.52, -0.7], [-0.58, -0.31, 0.76], [0.6, -0.2, 0.77], [-0.37, 0.64, 0.66]) };
  const extend = { ...legPose([-0.08, -0.07, 0.99], [0, 0.12, 0.99], [0.13, -0.85, -0.5], [0.03, 0.17, -0.98]),
    ...armPose([-0.73, -0.36, -0.57], [-0.34, -0.4, 0.85], [0.78, -0.13, 0.61], [-0.23, 0.51, 0.83]) };
  const K = FIGHT.kick;
  return aimedClip(asset, 'jump-kick', [
    { time: 0, aims: tuck }, { time: K.hitFrom, aims: extend },
    { time: K.hitTo, aims: extend }, { time: K.seconds, aims: tuck },
  ]);
}

/** Both opponent tells have a held silhouette before the damaging frame. */
export function enemyAttackClip(asset: CharacterAsset, scene: THREE.Object3D, style: AttackStyle): THREE.AnimationClip {
  const high = style === 'down';
  const otherUpper: V3 = [0.48, -0.62, 0.6], otherFore: V3 = [-0.57, 0.27, 0.78];
  const aims = (upper: V3, fore: V3) => armPose(upper, fore, otherUpper, otherFore);
  const held = high ? aims([-0.39, 0.80, -0.45], [0.35, 0.84, -0.4]) : aims([-0.88, 0.12, -0.46], [-0.62, 0.03, 0.78]);
  const through = high ? aims([-0.25, 0.34, 0.91], [0, -0.15, 0.99]) : aims([-0.25, 0.05, 0.97], [0.13, 0.07, 0.99]);
  const end = high ? aims([-0.2, -0.65, 0.73], [0.16, -0.8, 0.57]) : aims([0.63, 0.01, 0.77], [0.77, -0.06, 0.63]);
  return aimedClip(asset, style, [
    { time: 0, aims: held }, { time: 1, aims: held }, { time: 1.5, aims: through }, { time: 2, aims: end },
  ], scene);
}
