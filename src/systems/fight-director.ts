// The fight director is visual only. The follow rig and simulation keep their own
// state. Replays borrow the rendered actors while the game loop is frozen, then
// put their transforms back. They never restore a gameplay tick or re-run a hit.
import * as THREE from 'three';

import type { CameraRaycast } from '../engine/camera';
import { LOOP_CONFIG } from '../engine/loop';

const C = {
  // Combat framing, in metres and seconds.
  shoulder: 0.40,
  targetHeight: 1.18,
  eyeRise: 1.15,
  distance: 3.65,
  distancePerMetre: 0.42,
  focusMax: 4.5,
  verticalFocusMax: 2.4,
  minClearDistance: 2.1,
  padding: 0.35,
  engageDamping: 7,
  releaseDamping: 5,
  focusDamping: 9,
  settled: 0.005,
  // A fixed-tick timestamp belongs to each rendered sample. Older samples are
  // discarded; this is a short replay of the last exchange, not a run recording.
  recordSeconds: 6,
  recordEveryTicks: 2,
  tailSeconds: 0.45,
  minReplaySeconds: 0.35,
  replaySpeed: 0.35,
} as const;

const HZ = LOOP_CONFIG.fixedHz;
const CAMERA = 7; // position + quaternion
const TRANSFORM = 11; // position + quaternion + scale + visibility
const MATERIAL = 5; // colour + opacity + blending
const STROKE = 2; // drawRange start and count, followed by its vertex positions

interface Stroke {
  attribute: THREE.BufferAttribute;
  geometry: THREE.BufferGeometry;
}

interface Track {
  node: THREE.Object3D;
  offset: number;
  material: THREE.MeshBasicMaterial | null;
  stroke: Stroke | null;
}

interface Sample {
  tick: number;
  pose: Float32Array;
}

type Pose = Float32Array | Float64Array;

const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
const mix = THREE.MathUtils.lerp;

function materialOf(node: THREE.Object3D): THREE.MeshBasicMaterial | null {
  return node instanceof THREE.Mesh && node.material instanceof THREE.MeshBasicMaterial ? node.material : null;
}

function strokeOf(node: THREE.Object3D): Stroke | null {
  if (!(node instanceof THREE.Mesh) || (node.name !== 'slash-arc' && node.name !== 'kick-arc')) return null;
  const geometry: THREE.BufferGeometry = node.geometry;
  const attribute = geometry.getAttribute('position');
  return attribute instanceof THREE.BufferAttribute ? { attribute, geometry } : null;
}

export class FightDirector {
  private actors: THREE.Object3D[] = [];
  private tracks: Track[] = [];
  private tracked = new Set<THREE.Object3D>();
  private channels = CAMERA;
  private samples: Sample[] = [];
  private lastFightTick: number | null = null;
  private restore: Float64Array | null = null;
  private replayTick = 0;
  private cursor = 0;
  private share = 0;

  private readonly head = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly focusWant = new THREE.Vector3();
  private readonly follow = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly target = new THREE.Vector3();
  private readonly direction = new THREE.Vector3();
  private readonly ray = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();

  constructor(camera: THREE.PerspectiveCamera, raycast: CameraRaycast) {
    this.camera = camera;
    this.raycast = raycast;
  }

  private readonly camera: THREE.PerspectiveCamera;
  private readonly raycast: CameraRaycast;

  /** Call on level install; a clip can only refer to actors of one scene. */
  setActors(player: THREE.Object3D, enemies: THREE.Object3D | null, flock: THREE.Object3D | null = null): void {
    this.stop();
    this.actors = enemies || flock ? [player] : [];
    if (enemies) this.actors.push(enemies);
    if (flock) this.actors.push(flock);
    this.tracks = [];
    this.tracked.clear();
    this.channels = CAMERA;
    this.samples = [];
    this.lastFightTick = null;
    this.share = 0;
    this.focus.set(0, 0, 0);
  }

  /** Apply over the spring-arm pose. Its own arm, yaw and traversal state are untouched. */
  updateShot(dt: number, feet: THREE.Vector3, opponent: THREE.Vector3 | null): void {
    if (this.playing) return;
    const alpha = damp(opponent ? C.engageDamping : C.releaseDamping, dt);
    this.share = mix(this.share, opponent ? 1 : 0, alpha);
    if (this.share < C.settled) {
      this.share = 0;
      this.focus.set(0, 0, 0);
      return;
    }

    // Blend which opponent is framed as well as the view itself. Clamp the
    // lead so a jump or a retreat cannot yank the view. The midpoint also keeps
    // the standing guard in frame when a kick goes over his head.
    if (opponent) {
      const rise = THREE.MathUtils.clamp(opponent.y - feet.y, -C.verticalFocusMax, C.verticalFocusMax);
      this.focusWant.copy(opponent).sub(feet).setY(0).clampLength(0, C.focusMax).setY(rise);
      this.focus.lerp(this.focusWant, damp(C.focusDamping, dt));
    }
    this.head.copy(feet).y += C.targetHeight;
    this.follow.copy(this.camera.position);
    this.direction.copy(this.follow).sub(this.head).setY(0);
    if (this.direction.lengthSq() < 1e-6) return;
    this.direction.normalize();

    // Keep the player's chosen orbit, but put the fighters slightly beside
    // each other in the frame. The shot never takes over mouse yaw or pitch.
    const dx = this.direction.x, dz = this.direction.z;
    this.direction.set(dx + C.shoulder * dz, 0, dz - C.shoulder * dx).normalize();
    const arm = C.distance + this.focus.length() * C.distancePerMetre;
    this.eye.copy(this.head).addScaledVector(this.focus, 0.5).addScaledVector(this.direction, arm);
    this.eye.y += C.eyeRise;

    // Find a point on the current optical axis alongside the warrior. Blending
    // back to it preserves the exact spring-arm view as the close-up releases.
    this.camera.getWorldDirection(this.direction);
    const depth = Math.max(0, this.ray.copy(this.head).sub(this.follow).dot(this.direction));
    this.target.copy(this.follow).addScaledVector(this.direction, depth).lerp(
      this.focusWant.copy(this.head).addScaledVector(this.focus, 0.5),
      this.share,
    );
    this.clearSegment(this.head, this.target);
    this.eye.lerp(this.follow, 1 - this.share);
    this.clearSegment(this.target, this.eye);
    // If a column or a wall leaves no useful shot, keep the collision-safe
    // traversal view rather than framing from inside an actor.
    if (this.eye.distanceToSquared(this.target) < C.minClearDistance ** 2) return;

    this.camera.position.copy(this.eye);
    this.camera.lookAt(this.target);
  }

  private clearSegment(start: THREE.Vector3, end: THREE.Vector3): void {
    this.ray.subVectors(end, start);
    const distance = this.ray.length();
    if (distance < 1e-6) return;
    this.ray.divideScalar(distance);
    const hit = this.raycast(start, this.ray, distance + C.padding);
    if (hit !== null) end.copy(start).addScaledVector(this.ray, Math.max(0, hit - C.padding));
  }

  /** Call after the live actor animations, ink strokes and camera are placed. */
  capture(tick: number, fighting: boolean): void {
    if (this.playing || !this.actors.length) return;
    const tail = C.tailSeconds * HZ;
    const recently = this.lastFightTick !== null && tick - this.lastFightTick <= tail;
    if (fighting) {
      if (!recently) this.samples = [];
      this.lastFightTick = tick;
    } else if (!recently) return;

    const previous = this.samples.at(-1);
    if (previous && tick - previous.tick < C.recordEveryTicks) return;
    this.samples.push({ tick, pose: this.snapshot() });
    while (this.samples.length > 1 && tick - this.samples[0]!.tick > C.recordSeconds * HZ) this.samples.shift();
  }

  get available(): boolean {
    return this.samples.length > 1 && this.samples.at(-1)!.tick - this.samples[0]!.tick >= C.minReplaySeconds * HZ;
  }

  get playing(): boolean { return this.restore !== null; }

  get replayProgress(): number {
    if (!this.playing) return 0;
    const from = this.samples[0]!.tick, to = this.samples.at(-1)!.tick;
    return Math.min(1, (this.replayTick - from) / (to - from));
  }

  /** The caller freezes simulation before the next fixed tick and owns UI/audio. */
  start(): boolean {
    if (this.playing || !this.available) return false;
    this.registerTree();
    this.restore = new Float64Array(this.channels);
    this.snapshotInto(this.restore);
    this.cursor = 0;
    const from = this.samples[0]!;
    this.replayTick = from.tick;
    this.apply(from.pose, from.pose, 0);
    return true;
  }

  /** Apply the next historical pose; false means live visuals have been restored. */
  playFrame(dt: number): boolean {
    if (!this.playing) return false;
    this.replayTick += Math.max(0, dt) * HZ * C.replaySpeed;
    if (this.replayTick >= this.samples.at(-1)!.tick) {
      this.stop();
      return false;
    }
    while (this.samples[this.cursor + 1]!.tick < this.replayTick) this.cursor++;
    const a = this.samples[this.cursor]!, b = this.samples[this.cursor + 1]!;
    this.apply(a.pose, b.pose, (this.replayTick - a.tick) / (b.tick - a.tick));
    return true;
  }

  stop(): void {
    if (!this.restore) return;
    this.apply(this.restore, this.restore, 0);
    this.restore = null;
  }

  private register(node: THREE.Object3D): void {
    // Characters retain their node tree, except ink effects are attached on the
    // first swing or hit. Append them once; an earlier sample hides these nodes.
    if (this.tracked.has(node)) return;
    this.tracked.add(node);
    const material = materialOf(node), stroke = strokeOf(node);
    this.tracks.push({ node, offset: this.channels, material, stroke });
    this.channels += TRANSFORM + (material ? MATERIAL : 0) + (stroke ? STROKE + stroke.attribute.array.length : 0);
  }

  private snapshot(): Float32Array {
    this.registerTree();
    const pose = new Float32Array(this.channels);
    this.snapshotInto(pose);
    return pose;
  }

  private registerTree(): void {
    for (const actor of this.actors) actor.traverse((node) => this.register(node));
  }

  private snapshotInto(pose: Pose): void {
    this.camera.position.toArray(pose, 0);
    this.camera.quaternion.toArray(pose, 3);
    for (const { node, offset, material, stroke } of this.tracks) {
      node.position.toArray(pose, offset);
      node.quaternion.toArray(pose, offset + 3);
      node.scale.toArray(pose, offset + 7);
      pose[offset + 10] = node.visible ? 1 : 0;
      let k = offset + TRANSFORM;
      if (material) {
        material.color.toArray(pose, k);
        pose[k + 3] = material.opacity;
        pose[k + 4] = material.blending;
        k += MATERIAL;
      }
      if (stroke) {
        pose[k] = stroke.geometry.drawRange.start;
        pose[k + 1] = stroke.geometry.drawRange.count;
        pose.set(stroke.attribute.array, k + STROKE);
      }
    }
  }

  private transform(a: Pose, b: Pose, t: number, k: number, o: THREE.Object3D): void {
    o.position.set(mix(a[k]!, b[k]!, t), mix(a[k + 1]!, b[k + 1]!, t), mix(a[k + 2]!, b[k + 2]!, t));
    o.quaternion.fromArray(a, k + 3).slerp(this.q.fromArray(b, k + 3), t);
  }

  private apply(a: Pose, b: Pose, t: number): void {
    this.transform(a, b, t, 0, this.camera);
    for (const { node, offset, material, stroke } of this.tracks) {
      if (offset >= a.length) {
        node.visible = false;
        continue;
      }
      const discrete = t < 0.5 ? a : b;
      this.transform(a, b, t, offset, node);
      let k = offset + 7;
      node.scale.set(mix(a[k]!, b[k]!, t), mix(a[k + 1]!, b[k + 1]!, t), mix(a[k + 2]!, b[k + 2]!, t));
      node.visible = discrete[k + 3] === 1;
      k += TRANSFORM - 7;
      if (material) {
        material.color.setRGB(mix(a[k]!, b[k]!, t), mix(a[k + 1]!, b[k + 1]!, t), mix(a[k + 2]!, b[k + 2]!, t));
        material.opacity = mix(a[k + 3]!, b[k + 3]!, t);
        material.blending = discrete[k + 4]! as THREE.Blending;
        k += MATERIAL;
      }
      // The polyline moves with the real camera, so keep its rendered vertices
      // rather than drawing a live, mismatched arc on the historical bones.
      if (stroke && node.visible) {
        stroke.geometry.setDrawRange(discrete[k]!, discrete[k + 1]!);
        const n = stroke.attribute.array.length;
        for (let i = 0; i < n; i++) stroke.attribute.array[i] = mix(a[k + STROKE + i]!, b[k + STROKE + i]!, t);
        stroke.attribute.needsUpdate = true;
      }
    }
  }
}
