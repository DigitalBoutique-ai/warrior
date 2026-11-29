// The courtyard flock and its one active dive are sampled from the simulation clock.
// The aim is chosen once during the warning and is shared by the visible bird and its strike.
export const CROW_SWOOP = {
  firstDelaySec: 3.2,
  warningSec: 1.05,
  diveSec: 0.55,
  recoverySec: 0.9,
  cooldownSec: 4.6,
  interruptionSec: 0.28,
  contactRadius: 0.76,
  contactHeight: 1.18,
  launchHeight: 4.6,
  takeoffHeight: 3.7,
  approachDistance: 5.5,
  retreatDistance: 4.8,
  bounds: { minX: 10.8, maxX: 31.4, halfZ: 7.1 },
  orbit: {
    x: 23.5,
    radiusX: 9,
    radiusZ: 5.8,
    baseY: 5.1,
    heightStep: 0.54,
    flights: [
      { phase: 0.04, period: 10, scale: 1.20 },
      { phase: 0.18, period: 12, scale: 1.08 },
      { phase: 0.82, period: 14, scale: 1.13 },
    ],
  },
} as const;

const S = CROW_SWOOP;
const TURN = 2 * Math.PI;
const EPS = 1e-8;

type XYZ = [number, number, number];
export type CrowSwoopPhase = 'quiet' | 'warning' | 'dive' | 'recover';
export type CrowSwoopResult = 'hit' | 'dodged';

export interface CrowPlayer {
  x: number;
  y: number;
  z: number;
  facing: number;
  grounded: boolean;
  kneeling: boolean;
}

interface FlightPose {
  position: XYZ;
  yaw: number;
  pitch: number;
  bank: number;
  flap: number;
  tuck: number;
  reach: number;
}

interface Dive {
  bird: number;
  starts: number;
  target: XYZ;
  launch: XYZ;
  exit: XYZ;
  checked: boolean;
  cancelled: { starts: number; pose: FlightPose } | null;
}

export interface CrowSwoopSnapshot {
  phase: CrowSwoopPhase;
  bird: number | null;
  target: XYZ | null;
  position: XYZ | null;
  result: CrowSwoopResult | null;
}

const mix = (from: number, to: number, u: number): number => from + (to - from) * u;
const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));
const unit = (n: number): number => clamp(n, 0, 1);
const smooth = (u: number): number => u * u * (3 - 2 * u);
const turn = (from: number, to: number, u: number): number => from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * u;

function mixPosition(from: XYZ, to: XYZ, u: number): XYZ {
  return [mix(from[0], to[0], u), mix(from[1], to[1], u), mix(from[2], to[2], u)];
}

function mixPose(from: FlightPose, to: FlightPose, u: number): FlightPose {
  return {
    position: mixPosition(from.position, to.position, u),
    yaw: turn(from.yaw, to.yaw, u),
    pitch: mix(from.pitch, to.pitch, u),
    bank: mix(from.bank, to.bank, u),
    flap: mix(from.flap, to.flap, u),
    tuck: mix(from.tuck, to.tuck, u),
    reach: mix(from.reach, to.reach, u),
  };
}

function orbit(t: number, index: number): FlightPose {
  const P = S.orbit, f = P.flights[index]!;
  const a = (t / f.period + f.phase) * TURN, h = 2 * a + index;
  const flap = 0.12 + (1 - smooth(unit((Math.cos(a * 2) + 0.14) / 0.44))) * 0.92 * Math.sin((t * 3.6 + f.phase) * TURN);
  return {
    position: [P.x + P.radiusX * Math.cos(a), P.baseY + P.heightStep * index + 0.46 * Math.sin(h), P.radiusZ * Math.sin(a)],
    yaw: Math.atan2(-P.radiusX * Math.sin(a), P.radiusZ * Math.cos(a)),
    pitch: -0.10 * Math.cos(h), bank: -0.20, flap, tuck: 0, reach: 0,
  };
}

function insideCourtyard(player: CrowPlayer): boolean {
  const b = S.bounds;
  return player.x >= b.minX && player.x <= b.maxX && Math.abs(player.z) <= b.halfZ && player.y >= -0.5 && player.y <= 3;
}

function approach(player: CrowPlayer, sign: number): Pick<Dive, 'target' | 'launch' | 'exit'> {
  const target: XYZ = [player.x, player.y + S.contactHeight, player.z];
  const b = S.bounds;
  const exit = (x: number, z: number): XYZ => [
    clamp(target[0] - x, b.minX, b.maxX),
    player.y + S.takeoffHeight,
    clamp(target[2] - z, -b.halfZ, b.halfZ),
  ];
  // Try a visible approach first, then rotate inward when the warrior is near a wall.
  const headings = [sign * 0.34, -sign * 0.34, sign * 1.16, -sign * 1.16, Math.PI];
  for (const offset of headings) {
    const yaw = player.facing + offset;
    const x = -Math.sin(yaw), z = -Math.cos(yaw);
    const launch: XYZ = [target[0] + x * S.approachDistance, player.y + S.launchHeight, target[2] + z * S.approachDistance];
    if (launch[0] < b.minX || launch[0] > b.maxX || Math.abs(launch[2]) > b.halfZ) continue;
    return { target, launch, exit: exit(x * S.retreatDistance, z * S.retreatDistance) };
  }
  const offX = S.orbit.x - target[0], offZ = -target[2];
  const scale = S.approachDistance / Math.max(S.approachDistance, Math.hypot(offX, offZ));
  return {
    target,
    launch: [target[0] + offX * scale, player.y + S.launchHeight, target[2] + offZ * scale],
    exit: exit(offX * scale, offZ * scale),
  };
}

function divePose(a: Dive, t: number): FlightPose {
  const ambient = orbit(t, a.bird);
  if (a.cancelled) {
    const u = unit((t - a.cancelled.starts) / S.recoverySec);
    const lift = smooth(unit(u * 2));
    const from = a.cancelled.pose;
    const [x, y, z] = from.position;
    const departing: FlightPose = {
      ...from,
      position: [x, mix(y, Math.max(y, S.takeoffHeight), lift), z],
      pitch: mix(from.pitch, -0.34, lift),
      reach: from.reach * (1 - lift),
    };
    return mixPose(departing, ambient, smooth(unit(u * 2 - 1)));
  }
  const age = t - a.starts;
  const yaw = Math.atan2(a.target[0] - a.launch[0], a.target[2] - a.launch[2]);
  const warning: FlightPose = {
    position: a.launch,
    yaw, pitch: 0.24, bank: 0.08 * (a.bird % 2 ? -1 : 1),
    flap: 0.24 + 0.65 * Math.sin(t * 5.3 * TURN), tuck: 0.18, reach: 0,
  };
  if (age < 0) return ambient;
  if (age < S.warningSec) return mixPose(ambient, warning, smooth(unit(age / S.warningSec)));
  const flight = age - S.warningSec;
  if (flight < S.diveSec) {
    const u = unit(flight / S.diveSec);
    const position = mixPosition(a.launch, a.target, u);
    position[1] = mix(a.target[1], a.launch[1], (1 - u) ** 1.65);
    return {
      position, yaw, pitch: 0.52 * (1 - u), bank: warning.bank * (1 - u),
      flap: mix(warning.flap, -0.28, smooth(u)), tuck: 0.18 + 0.68 * Math.sin(Math.PI * u), reach: smooth(u),
    };
  }
  const u = unit((flight - S.diveSec) / S.recoverySec);
  const climb = smooth(unit(u * 2));
  const position = mixPosition(a.target, a.exit, unit(u * 2));
  position[1] = mix(a.target[1], a.exit[1], climb);
  const departing: FlightPose = {
    position, yaw, pitch: -0.51 * Math.sin(Math.PI * climb), bank: -warning.bank,
    flap: mix(-0.28, 0.19 + 0.79 * Math.sin(t * 4.5 * TURN), climb), tuck: 0.18 * (1 - climb), reach: 1 - climb,
  };
  // Stay on the bounded path until the bird has climbed clear of the walls.
  return mixPose(departing, ambient, smooth(unit(u * 2 - 1)));
}

export class CrowSwoop {
  private next: number = S.firstDelaySec;
  private time = 0;
  private cursor = 0;
  private dive: Dive | null = null;
  private result: CrowSwoopResult | null = null;

  reset(time = 0): void {
    this.next = time + S.firstDelaySec;
    this.time = time;
    this.cursor = 0;
    this.dive = null;
    this.result = null;
  }

  step(time: number, player: CrowPlayer | null): CrowSwoopResult | null {
    this.time = time;
    if (this.dive) {
      const a = this.dive;
      const contact = a.starts + S.warningSec + S.diveSec;
      if (!a.cancelled && (!player || !insideCourtyard(player))) {
        a.cancelled = { starts: time, pose: divePose(a, time) };
      }
      const ends = (a.cancelled?.starts ?? contact) + S.recoverySec;
      if (time + EPS >= ends) {
        this.dive = null;
        this.next = time + S.cooldownSec;
      } else if (!a.cancelled && !a.checked && time + EPS >= contact) {
        a.checked = true;
        const target = a.target;
        const hit = player && !player.kneeling && target[1] >= player.y + 0.38 && target[1] <= player.y + 1.75 &&
          (player.x - target[0]) ** 2 + (player.z - target[2]) ** 2 <= S.contactRadius ** 2;
        this.result = hit ? 'hit' : 'dodged';
        return this.result;
      }
    } else if (player && player.grounded && insideCourtyard(player) && time + EPS >= this.next) {
      const sign = this.cursor % 2 === 0 ? 1 : -1;
      const path = approach(player, sign);
      const candidates = S.orbit.flights.map((_, bird) => {
        const [x, y, z] = orbit(time, bird).position;
        return { bird, distance: (x - path.launch[0]) ** 2 + (y - path.launch[1]) ** 2 + (z - path.launch[2]) ** 2 };
      });
      candidates.sort((a, b) => a.distance - b.distance);
      this.dive = { ...path, bird: candidates[0]!.bird, starts: time, checked: false, cancelled: null };
      this.cursor++;
      this.result = null;
    }
    return null;
  }

  pose(time: number, index: number): FlightPose {
    return this.dive?.bird === index ? divePose(this.dive, time) : orbit(time, index);
  }

  get phase(): CrowSwoopPhase {
    const a = this.dive;
    if (!a) return 'quiet';
    if (a.cancelled || a.checked) return 'recover';
    return this.time - a.starts + EPS < S.warningSec ? 'warning' : 'dive';
  }

  get lastResult(): CrowSwoopResult | null {
    return this.result;
  }

  snapshot(): CrowSwoopSnapshot {
    const a = this.dive;
    if (!a) return { phase: 'quiet', bird: null, target: null, position: null, result: this.result };
    return { phase: this.phase, bird: a.bird, target: [...a.target], position: this.pose(this.time, a.bird).position, result: this.result };
  }
}
