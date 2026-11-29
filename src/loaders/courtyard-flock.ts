import * as THREE from 'three';
import { ramp } from '../engine/palette';

// Courtyard airspace, above the arena's walls and clear of the bridge and hazard cues.
// The staggered heights and periods keep a bird in the approach view without a linked formation.
export const COURTYARD_FLOCK = {
  x: 23.5,
  radiusX: 9,
  radiusZ: 5.8,
  baseY: 5.1,
  heightStep: 0.54,
  wingPivot: 0.21,
  flights: [
    { phase: 0.04, period: 10, size: 0.74 },
    { phase: 0.18, period: 12, size: 0.6 },
    { phase: 0.82, period: 14, size: 0.68 },
  ],
};

function wingShape(): THREE.ShapeGeometry {
  // The profile lies in X / Z, with +Z pointing along flight. Feather notches
  // read as a wing from a distance and keep the silhouette distinct on a glide.
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.25);
  shape.lineTo(0.45, 0.12);
  shape.lineTo(1.0, -0.28);
  shape.lineTo(0.81, -0.43);
  shape.lineTo(0.70, -0.35);
  shape.lineTo(0.65, -0.46);
  shape.lineTo(0.53, -0.33);
  shape.lineTo(0.43, -0.41);
  shape.lineTo(0, -0.15);
  shape.closePath();
  return new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
}

export function buildCourtyardFlock(makeBody: () => THREE.Mesh): {
  root: THREE.Group;
  render(t: number): void;
  dispose(): void;
} {
  const P = COURTYARD_FLOCK;
  const root = new THREE.Group();
  root.name = 'courtyard-flock';
  root.userData['translates'] = 'flock'; // render-only birds, never a timing cue or hazard
  const wing = wingShape();
  const feather = new THREE.MeshBasicMaterial({ color: ramp('ink-black'), side: THREE.DoubleSide });
  const birds = P.flights.map((f, index) => {
    const bird = new THREE.Group();
    bird.name = `scenic-crow-${index}`;
    bird.scale.setScalar(f.size);
    const body = makeBody();
    body.name = 'body';
    bird.add(body);
    const makeWing = (side: -1 | 1): THREE.Mesh => {
      const m = new THREE.Mesh(wing, feather);
      m.name = side < 0 ? 'wing-left' : 'wing-right';
      m.userData['sharedAsset'] = true; // shared with the other birds, disposed once below
      m.position.x = side * P.wingPivot;
      m.scale.x = side;
      bird.add(m);
      return m;
    };
    const left = makeWing(-1), right = makeWing(1);
    root.add(bird);
    return { ...f, index, bird, left, right };
  });

  const render = (t: number): void => {
    for (const b of birds) {
      const a = (t / b.period + b.phase) * 2 * Math.PI;
      const h = 2 * a + b.index;
      b.bird.position.set(P.x + P.radiusX * Math.cos(a), P.baseY + P.heightStep * b.index + 0.46 * Math.sin(h), P.radiusZ * Math.sin(a));
      // Yaw is tangent to the orbit. A little roll sells the banking on each turn.
      b.bird.rotation.set(0.10 * Math.cos(h), Math.atan2(-P.radiusX * Math.sin(a), P.radiusZ * Math.cos(a)), -0.20);
      const glide = THREE.MathUtils.smoothstep(Math.cos(a * 2), -0.14, 0.30);
      const flap = 0.12 + (1 - glide) * 0.92 * Math.sin((t * 3.6 + b.phase) * 2 * Math.PI);
      b.left.rotation.z = -flap;
      b.right.rotation.z = flap;
    }
  };
  render(0);
  return {
    root,
    render,
    dispose: () => {
      wing.dispose();
      feather.dispose();
    },
  };
}
