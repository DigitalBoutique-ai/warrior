// Render the near cliff in the ink pass using the solid surfaces of its placed
// rock colliders. The distant scenery still uses the painted backdrop.
import * as THREE from 'three';

import { ramp, type RampName } from '../engine/palette';

export const CLIFF_ASSET = 'kit_rock_mass';
export const CLIFF_MESH = 'cliff-wall';

export interface RockMass {
  positions: ArrayLike<number>;
  indices: ArrayLike<number>;
  matrix: THREE.Matrix4;
}

// Scale and palette choices are in MEASUREMENTS.md, "3D cliff walls".
const ROCK = {
  strokeWidth: 0.14, // local units: omit the asset's old floating ink strokes
  walkableHeight: 6,
  up: 0.9,
  light: new THREE.Vector3(-0.65, 0.75, 0.55).normalize(),
  lit: new THREE.Color(ramp('wash-light')),
  ledge: new THREE.Color(ramp('paper-cream')),
  crown: new THREE.Color(ramp('stone-mid')),
  underside: new THREE.Color(ramp('ink-deep')),
  ridge: { corners: 7, heel: 0.6, depth: 3.6, width: 0.58, rings: [0, 0.44, 0.78, 1] },
  seam: new THREE.Color(ramp('ink-grey')),
} as const;

function cliffMaterial(): THREE.MeshBasicMaterial {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.cliffSeam = { value: ROCK.seam };
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `
      #include <common>
      varying vec3 rockPoint;
    `).replace('#include <begin_vertex>', `
      #include <begin_vertex>
      rockPoint = (modelMatrix * vec4(position, 1.0)).xyz;
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `
      #include <common>
      varying vec3 rockPoint;
      uniform vec3 cliffSeam;
      // World space keeps the detail continuous between faces and still during play.
      float rockGrain(vec3 p) {
        vec3 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        vec4 h = vec4(0.0, 1.0, 17.0, 18.0) + dot(i, vec3(1.0, 17.0, 59.0));
        vec4 a = fract(sin(h) * 43758.5453);
        vec4 b = fract(sin(h + 59.0) * 43758.5453);
        vec4 n = mix(a, b, f.z);
        return mix(mix(n.x, n.y, f.x), mix(n.z, n.w, f.x), f.y);
      }
    `).replace('#include <color_fragment>', `
      #include <color_fragment>
      vec3 n = normalize(cross(dFdx(rockPoint), dFdy(rockPoint)));
      // Keep ledges clean. Soften fine bedding as it falls below pixel scale.
      float face = 1.0 - smoothstep(0.6, 0.9, abs(n.y));
      float grain = rockGrain(rockPoint * vec3(1.8, 0.55, 1.8));
      float fleck = rockGrain(rockPoint * 3.2);
      float strata = rockPoint.y * 0.75 + 0.85 * grain + 0.22 * fleck;
      float width = max(fwidth(strata), 0.001);
      float seam = 1.0 - smoothstep(0.07, 0.07 + width,
        abs(fract(strata + 0.5) - 0.5));
      seam *= 1.0 - smoothstep(0.12, 0.36, width);
      float cleft = smoothstep(0.52, 0.84, grain);
      float weathering = face * max(seam * 0.38, cleft * 0.82 + fleck * 0.18);
      diffuseColor.rgb = mix(diffuseColor.rgb, cliffSeam, weathering);
    `);
  };
  return mat;
}

/**
 * A deeper rock ridge, behind the colliding faces. Each crown has a different
 * height, lean and perimeter. Its bounds come from a placed mass so it follows
 * the shape of the level rather than creating a second wall across the route.
 */
function appendRidge(bounds: THREE.Box3, seed: number, lowSkyline: boolean,
  emit: (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => void): void {
  const R = ROCK.ridge;
  const size = bounds.getSize(new THREE.Vector3()), center = bounds.getCenter(new THREE.Vector3());
  const variation = (i: number): number => THREE.MathUtils.euclideanModulo(Math.sin(seed * 19.19 + i * 7.13) * 43758.5453, 1);
  const height = size.y * (lowSkyline ? 0.86 + variation(0) * 0.34 : 1.05 + variation(0) * 0.85);
  const radius = size.x * R.width * (0.68 + variation(1) * 0.44);
  const lean = (variation(2) - 0.5) * radius;
  const back = bounds.min.z - R.depth - R.heel;
  const ring = R.rings.map((t, j) => Array.from({ length: R.corners }, (_, i) => {
    const angle = (i + variation(3) * 0.5) * (2 * Math.PI / R.corners);
    const taper = 1 - t * (0.48 + 0.25 * variation(4 + i));
    const rough = 0.82 + 0.28 * variation(j * R.corners + i + 12);
    return new THREE.Vector3(
      center.x + t * lean + Math.cos(angle) * radius * taper * rough,
      bounds.min.y + height * (t + (j ? (variation(i + 40) - 0.5) * 0.1 : 0)),
      back + Math.sin(angle) * R.depth * taper * rough,
    );
  }));
  for (let j = 1; j < ring.length; j++) {
    const bottom = ring[j - 1]!, top = ring[j]!;
    for (let i = 0; i < R.corners; i++) {
      const next = (i + 1) % R.corners;
      emit(bottom[next]!, bottom[i]!, top[i]!);
      emit(bottom[next]!, top[i]!, top[next]!);
    }
  }
  const cap = ring[ring.length - 1]!;
  const foot = ring[0]!;
  for (let i = 1; i < R.corners - 1; i++) {
    emit(cap[0]!, cap[i + 1]!, cap[i]!);
    emit(foot[0]!, foot[i]!, foot[i + 1]!);
  }
}

/** One opaque batch for the cliff and its deeper skyline. */
export function buildCliffWall(
  masses: RockMass[],
  lowSkyline: boolean,
  sideShadow: RampName = 'wash-mid',
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  const pos: number[] = [], rgb: number[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const ab = new THREE.Vector3(), ac = new THREE.Vector3(), n = new THREE.Vector3();
  const colour = new THREE.Color(), shade = new THREE.Color(ramp(sideShadow));
  const across = (u: THREE.Vector3, v: THREE.Vector3): number => Math.hypot(u.x - v.x, u.z - v.z);
  const emit = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, ledge: boolean): void => {
    n.crossVectors(ab.subVectors(q, p), ac.subVectors(r, p)).normalize();
    if (n.y >= ROCK.up) {
      colour.copy(ledge ? ROCK.ledge : ROCK.crown);
    } else if (n.y <= -ROCK.up) {
      colour.copy(ROCK.underside);
    } else {
      colour.copy(shade).lerp(ROCK.lit, Math.max(0, n.dot(ROCK.light)));
    }
    pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z);
    for (let k = 0; k < 3; k++) rgb.push(colour.r, colour.g, colour.b);
  };
  for (const { positions, indices, matrix } of masses) {
    const bounds = new THREE.Box3();
    const ledgeCeiling = matrix.elements[13]! + ROCK.walkableHeight;
    for (let i = 0; i < indices.length; i += 3) {
      a.fromArray(positions, indices[i]! * 3);
      b.fromArray(positions, indices[i + 1]! * 3);
      c.fromArray(positions, indices[i + 2]! * 3);
      if (Math.max(across(a, b), across(b, c), across(c, a)) < ROCK.strokeWidth) continue;
      a.applyMatrix4(matrix); b.applyMatrix4(matrix); c.applyMatrix4(matrix);
      bounds.expandByPoint(a).expandByPoint(b).expandByPoint(c);
      emit(a, b, c, Math.max(a.y, b.y, c.y) <= ledgeCeiling);
    }
    if (!bounds.isEmpty()) {
      appendRidge(bounds, bounds.min.x, lowSkyline, (p, q, r) => emit(p, q, r, false));
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(rgb, 3));
  const mesh = new THREE.Mesh(geometry, cliffMaterial());
  mesh.name = CLIFF_MESH;
  return mesh;
}
