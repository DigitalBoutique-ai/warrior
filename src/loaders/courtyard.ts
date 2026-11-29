// The courtyard of Tim's painting (D-026): what an ink level whose ambience zone is `courtyard` is drawn as.
//
// Chapter 1's look is rock: kit ledges over the boxes, a solid cliff wall, a dry-brushed path. A walled yard has
// none of those, so its boxes are dressed here instead, straight from the level's own placements by their tags:
//
//   causeway, yard, landing   a stone floor: paper on top, stone on its faces (ink pass), and over the top the
//                             painted flagstones (paint layer, as the path's dry-brush is laid in chapter 1)
//   wall                      a plastered wall: a flat fill, paler on the side the light is (ink pass), a painted
//                             wash of stains on its two long faces, and a tiled cap along its top
//   gate_door                 two leaves on hinges in the doorway, swung by the gate's own state (D-026)
//
//   bridge_*                  connected journey decks, planks, rails and roof. The box is the collision bound.
//   trail, cedar, shrine_*    carved ground, cedar silhouettes and the shrine beyond the bridge fork.
//
//   gate_frame (a pair)       the way in: two tall posts, drawn as timber, and a beam across them far overhead
//
// The far gate itself is not drawn here: it is the hero asset `gate` (a painted model, placed by the level as
// any hero asset is), and the boxes tagged gate_post are its posts' collision and nothing more. The way in is
// ink and not that model, because a painted thing may not stand in front of a torii (D-020: paint hides no
// accent), and the checkpoint torii is just inside it.
//
// RENDER ONLY. Not one collider is made or changed here: every box above collides exactly as src/loaders/level.ts
// built it, and is simply drawn as what it stands for. Nothing here translates: a leaf turns about its hinge.
// Every number is in MEASUREMENTS.md "D-026 the courtyard's look".

import * as THREE from 'three';

import { paint, paintMaterial } from '../engine/paint-layer';
import { ramp, type RampName } from '../engine/palette';

type Vec3 = [number, number, number];

export const COURTYARD = {
  /** `lighting.ambienceZone` of a level drawn this way */
  zone: 'courtyard',
  floorTags: ['causeway', 'yard', 'landing'],
  wallTags: ['wall'],
  frameTag: 'gate_frame',
  /** the way in: a beam across its two posts: how far under the post tops it hangs, its depth, how far past them it runs; a tie under it (m) */
  frame: { beamDrop: 0.5, beam: 0.45, past: 0.9, tieDrop: 1.5, tie: 0.3, timber: 'stone-mid' },
  yardTag: 'yard',
  // ramp steps (STYLE §2). A wall is a flat fill (§4 Buildings); the side the light is on is paper.
  floor: { top: 'paper-cream', side: 'wash-mid' },
  // The ink pass is kept to pale, simple forms: the post gate reads the dark edge of a dark form as a drawn line
  // (D-019), so the darks of this place, its tiles, stains and joints, are laid on by the paint layer instead.
  // outer: a side wall's face toward the mist is plaster in the light, the paper's own tone. end: the faces that
  // look back down the way in, and on past the far gate, are a step down, so that the walls stand against the sky.
  wall: { lit: 'paper-cream', shade: 'mist-pale', near: 'paper-cream', outer: 'paper-cream', end: 'mist-pale', top: 'wash-light' },
  /** the tiled cap along a wall: how far it overhangs each face, how high its ridge stands, its eave's depth (m) */
  cap: { overhang: 0.4, rise: 0.75, eave: 0.14, slope: 'wash-light', under: 'wash-mid' },
  // ---- the paint layer (cards from tools/art/courtyard-cards.mjs, in assets/courtyard) ----
  /** flagstones over every floor top: the card covers this many metres before it repeats; how much of its ink is laid */
  flags: { card: 'yard_flags', metres: 16, ink: 0.9 },
  /** stains on a wall's long faces: the card covers this many metres of wall; one card for the lit face, one for the rest */
  plaster: { lit: 'yard_plaster_lit', shade: 'yard_plaster_shade', metres: 12, ink: 0.9 },
  /** tile rows on every roof slope: the card covers this many metres along the roof */
  tiles: { card: 'yard_tiles', metres: 4, ink: 0.85 },
  // What stands beyond the walls: the painting's own mountains and pines, five times round the yard, each on
  // an arc of a cylinder about the yard's centre. bearing: degrees from +x (the way in) toward +z; radius, top y,
  // height: m; arc: degrees; ink; mirrored. The first faces the way in, with the painting's valley behind the gate
  // and its two mountains rising over the far wall to either side of it, as the painting has them.
  far: {
    card: 'yard_far', radius: 70, topY: 21, height: 27, arc: 72, segments: 16,
    arcs: [[0, 0.85, false], [72, 0.7, true], [144, 0.6, false], [216, 0.6, true], [288, 0.7, false]] as [number, number, boolean][],
  },
  // The sky's rose wash, low over the mountains: the same three arcs, farther out.
  sky: { card: 'yard_sky', radius: 300, baseY: 12, height: 62, arc: 120, segments: 16, ink: 1, arcs: [0, 120, 240] },
  /** draw order on the paint layer: the sky before the far ring's own layers (0 up), the mountains after its mist, then the yard's washes */
  order: { sky: -10, far: 90, flags: 110, plaster: 120, tiles: 130 },
  /** a door leaf: thickness (m), the height it reaches (under the gate model's tie beam), how far it swings (degrees), its fill */
  leaf: { thick: 0.14, top: 4.15, openDeg: 100, fill: 'stone-mid', planks: 'yard_tiles', plankMetres: 4, ink: 0.8, order: 140 },
} as const;

/** A level placement this file dresses: a collision box, by its corners, and its tag. */
export interface YardBox { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number; tag: string }

const col = (name: RampName): THREE.Color => new THREE.Color(ramp(name));

/** Triangles with one flat colour each, gathered into one geometry. */
class Flats {
  private readonly pos: number[] = [];
  private readonly rgb: number[] = [];
  /** A quad a-b-c-d, counter-clockwise seen from its front. */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, c0: THREE.Color): void {
    this.tri(a, b, c, c0);
    this.tri(a, c, d, c0);
  }
  tri(a: Vec3, b: Vec3, c: Vec3, c0: THREE.Color): void {
    this.pos.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) this.rgb.push(c0.r, c0.g, c0.b);
  }
  /** An axis-aligned box; `face` gives each face's colour by its outward normal. */
  box(b: Omit<YardBox, 'tag'>, face: (n: Vec3) => THREE.Color): void {
    const { x0, x1, y0, y1, z0, z1 } = b;
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], face([1, 0, 0]));
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], face([-1, 0, 0]));
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], face([0, 1, 0]));
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], face([0, -1, 0]));
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], face([0, 0, 1]));
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], face([0, 0, -1]));
  }
  /**
   * A roof: a ridge along one axis from `a0` to `a1`, centred at `mid` on the other, `half` wide each side, from
   * `eaveY` up to `ridgeY`, with an eave board `eave` deep. along: 'x' or 'z'.
   */
  roof(along: 'x' | 'z', a0: number, a1: number, mid: number, half: number, eaveY: number, ridgeY: number, eave: number, slope: THREE.Color, under: THREE.Color): void {
    const p = (a: number, u: number, y: number): Vec3 => (along === 'x' ? [a, y, mid + u] : [mid + u, y, a]);
    // for a ridge along z the cross axis is x, and the winding flips with it
    const q = (a: Vec3, b: Vec3, c: Vec3, d: Vec3, c0: THREE.Color): void => (along === 'x' ? this.quad(a, b, c, d, c0) : this.quad(d, c, b, a, c0));
    const t = (a: Vec3, b: Vec3, c: Vec3, c0: THREE.Color): void => (along === 'x' ? this.tri(a, b, c, c0) : this.tri(c, b, a, c0));
    const lo = eaveY - eave;
    q(p(a0, half, eaveY), p(a1, half, eaveY), p(a1, 0, ridgeY), p(a0, 0, ridgeY), slope);     // the +u slope
    q(p(a1, -half, eaveY), p(a0, -half, eaveY), p(a0, 0, ridgeY), p(a1, 0, ridgeY), slope);   // the -u slope
    q(p(a0, half, lo), p(a1, half, lo), p(a1, half, eaveY), p(a0, half, eaveY), slope);       // eave boards: the slope's own value
    q(p(a1, -half, lo), p(a0, -half, lo), p(a0, -half, eaveY), p(a1, -half, eaveY), slope);
    q(p(a0, -half, lo), p(a1, -half, lo), p(a1, half, lo), p(a0, half, lo), under);           // underside
    for (const [a, flip] of [[a0, false], [a1, true]] as const) {                             // the two gable ends
      const A = p(a, -half, lo), B = p(a, half, lo), C = p(a, half, eaveY), D = p(a, 0, ridgeY), E = p(a, -half, eaveY);
      if (flip) { t(A, B, C, under); t(A, C, D, under); t(A, D, E, under); }
      else { t(C, B, A, under); t(D, C, A, under); t(E, D, A, under); }
    }
  }
  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.rgb, 3));
    geo.computeVertexNormals();
    return geo;
  }
}

// Cedar Shrine bridge dimensions and dressing are recorded with levelgen/cedar-shrine-06.mjs.
const DECK = { plankWidth: 0.58, plankSeam: 0.022, plankDepth: 0.105, postPitch: 2.35, ropeRadius: 0.04 };
const inside = (lo: number, hi: number, fn: (a: number) => void): void => {
  const count = Math.max(1, Math.ceil((hi - lo) / DECK.postPitch));
  for (let i = 0; i <= count; i++) fn(lo + (hi - lo) * i / count);
};

/** A six-sided cable segment, combined into the bridge batch. */
function cable(f: Flats, a: Vec3, b: Vec3, tint: THREE.Color, radius: number): void {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b);
  const z = new THREE.Vector3().subVectors(to, from).normalize();
  const x = new THREE.Vector3().crossVectors(z, Math.abs(z.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize();
  const y = new THREE.Vector3().crossVectors(z, x);
  const ring = Array.from({ length: 6 }, (_, i) => {
    const angle = i * Math.PI / 3;
    return new THREE.Vector3().addScaledVector(x, radius * Math.cos(angle)).addScaledVector(y, radius * Math.sin(angle));
  });
  for (let i = 0; i < ring.length; i++) {
    const u = ring[i]!, v = ring[(i + 1) % ring.length]!;
    f.quad(u.clone().add(from).toArray(), v.clone().add(from).toArray(), v.clone().add(to).toArray(), u.clone().add(to).toArray(), tint);
  }
}

/** Place individual timber boards over a continuous collider. The seams are shallow and visual only. */
function woodDeck(f: Flats, deck: YardBox): void {
  const alongX = deck.x1 - deck.x0 >= deck.z1 - deck.z0;
  const [a0, a1, u0, u1] = alongX ? [deck.x0, deck.x1, deck.z0, deck.z1] : [deck.z0, deck.z1, deck.x0, deck.x1];
  const weathered = deck.tag === 'bridge_rope_weathered';
  const darkPlanks = deck.tag === 'bridge_rope';
  const exposed = darkPlanks || weathered;
  const timber = col('stone-mid'), side = col(weathered ? 'ink-deep' : 'wash-mid');
  const soft = col(darkPlanks ? 'wash-light' : 'mist-pale');
  const boardShade = darkPlanks ? timber : col('paper-cream');
  const p = (a: number, u: number, y: number): Vec3 => alongX ? [a, y, u] : [u, y, a];
  const member = (lo: number, hi: number, crossLo: number, crossHi: number, bottom: number, top: number, topTint: THREE.Color): void => {
    f.box(alongX
      ? { x0: lo, x1: hi, y0: bottom, y1: top, z0: crossLo, z1: crossHi }
      : { x0: crossLo, x1: crossHi, y0: bottom, y1: top, z0: lo, z1: hi }, (n) => n[1] > 0 ? topTint : side);
  };
  member(a0, a1, u0, u1, deck.y0, deck.y1 - DECK.plankDepth, side);
  const count = Math.ceil((a1 - a0) / DECK.plankWidth), width = (a1 - a0) / count;
  for (let i = 0; i < count; i++) {
    const lo = a0 + i * width + DECK.plankSeam / 2, hi = lo + width - DECK.plankSeam;
    const tint = soft.clone().lerp(boardShade, ((i * 7 + 3) % 11) / 18);
    member(lo, hi, u0, u1, deck.y1 - DECK.plankDepth, deck.y1, tint);
    // Short parallel cuts across each board suggest grain without a new texture.
    const grainY = deck.y1 + 0.002;
    for (let j = 0; j < 2; j++) {
      const a = lo + width * (0.3 + 0.34 * j);
      const u = u0 + (u1 - u0) * (0.2 + ((i + 3 * j) % 8) * 0.065);
      const end = Math.min(u1 - 0.12, u + (u1 - u0) * 0.22);
      const points = [p(a, u, grainY), p(a + 0.014, u, grainY), p(a + 0.014, end, grainY), p(a, end, grainY)] as const;
      const [A, B, C, D] = points;
      if (alongX) f.quad(D, C, B, A, side);
      else f.quad(A, B, C, D, side);
    }
  }
  // The timber understructure is below the deck, so it never forms an invisible obstacle.
  if (!exposed) {
    inside(a0 + 0.45, a1 - 0.45, (a) => member(a - 0.13, a + 0.13, u0 - 0.2, u1 + 0.2, deck.y0 - 0.24, deck.y0, timber));
    for (const u of [u0 + 0.12, u1 - 0.12]) {
      inside(a0 + 0.65, a1 - 0.65, (a) => {
        member(a - 0.1, a + 0.1, u - 0.1, u + 0.1, deck.y0 - 2.35, deck.y1 + 0.9, timber);
      });
    }
    return;
  }
  const radius = weathered ? 0.06 : DECK.ropeRadius;
  const endHeight = deck.y1 + 1.53, lowHeight = deck.y1 + 0.72;
  const ropeY = (a: number): number => lowHeight + (endHeight - lowHeight) * (2 * (a - a0) / (a1 - a0) - 1) ** 2;
  for (const u of [u0 - 0.07, u1 + 0.07]) {
    for (const a of [a0 + 0.12, a1 - 0.12]) {
      member(a - 0.12, a + 0.12, u - 0.1, u + 0.1, deck.y0 - 0.15, endHeight + 0.1, timber);
    }
    let last: Vec3 | undefined;
    inside(a0 + 0.12, a1 - 0.12, (a) => {
      const next = p(a, u, ropeY(a));
      if (last) cable(f, last, next, side, radius);
      cable(f, p(a, u, deck.y0), next, side, radius * 0.65);
      last = next;
    });
  }
}

function cedarTree(f: Flats, box: YardBox): void {
  const x = (box.x0 + box.x1) / 2, z = (box.z0 + box.z1) / 2, h = box.y1 - box.y0;
  const bark = col('wash-mid'), lit = col('wash-mid'), shade = col('ink-grey');
  f.box(box, (n) => n[0] > 0 || n[2] > 0 ? col('stone-mid') : bark);
  for (const [tier, spread] of [[0.48, 0.26], [0.65, 0.2], [0.81, 0.135]] as const) {
    const base = box.y0 + h * tier;
    const apex: Vec3 = [x + h * 0.033, base + h * 0.28, z - h * 0.022];
    const width = h * spread;
    const ring = Array.from({ length: 7 }, (_, i): Vec3 => {
      const angle = i * 2 * Math.PI / 7;
      const waist = 0.88 + 0.13 * ((i * 3 + 1) % 5) / 4;
      return [x + width * Math.cos(angle) * waist, base + h * 0.036 * (i % 2), z + width * Math.sin(angle) * waist];
    });
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!, tint = i < 3 ? shade : lit;
      f.tri(b, a, apex, tint);
      f.tri(a, b, [x, base + 0.1, z], shade);
    }
  }
}

const URLS = import.meta.glob<string>('../../assets/courtyard/*.png', { query: '?url', import: 'default', eager: true });
const textures = new Map<string, THREE.Texture>();
const REPEATS = new Set<string>([COURTYARD.flags.card, COURTYARD.plaster.lit, COURTYARD.plaster.shade, COURTYARD.tiles.card]);

/** Decode the courtyard's cards. Awaited by prepareLevel for a courtyard level only: no other level loads them. */
export async function preloadCourtyard(): Promise<void> {
  const loader = new THREE.TextureLoader();
  await Promise.all(Object.entries(URLS).map(async ([file, url]) => {
    const name = file.slice(file.lastIndexOf('/') + 1, -'.png'.length);
    if (textures.has(name)) return;
    const t = await loader.loadAsync(url);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = REPEATS.has(name) ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    textures.set(name, t);
  }));
}
function texture(name: string): THREE.Texture {
  const t = textures.get(name);
  if (!t) throw new Error(`[courtyard] "${name}" was not preloaded: prepareLevel must await preloadCourtyard()`);
  return t;
}

/** Painted quads that share one card, gathered into one mesh. */
class Washes {
  private readonly pos: number[] = [];
  private readonly uv: number[] = [];
  private readonly idx: number[] = [];
  /** a-b-c-d counter-clockwise seen from its front, with a texture coordinate at each corner */
  quad(a: Vec3, b: Vec3, c: Vec3, d: Vec3, ua: [number, number], ub: [number, number], uc: [number, number], ud: [number, number]): void {
    const i = this.pos.length / 3;
    this.pos.push(...a, ...b, ...c, ...d);
    this.uv.push(...ua, ...ub, ...uc, ...ud);
    this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  get empty(): boolean { return this.idx.length === 0; }
  geometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    geo.setIndex(this.idx);
    geo.computeVertexNormals();
    return geo;
  }
}

export interface Courtyard {
  root: THREE.Group;
  /** The gate as it is drawn: 0 shut to 1 open (the leaves' swing is eased here; the rule is src/systems/fight.ts). */
  setGate(share: number): void;
  dispose(): void;
}

/**
 * Dress a courtyard level's boxes. `boxes`: every tagged collision box of the level; `doors`: the gate_door ones.
 * Static but for the leaves, which turn about their hinges.
 */
export function buildCourtyard(boxes: YardBox[], doors: YardBox[]): Courtyard {
  const C = COURTYARD;
  const root = new THREE.Group();
  root.name = 'courtyard';
  const yard = boxes.find((b) => b.tag === C.yardTag);
  if (!yard) throw new Error(`[courtyard] the level has no box tagged "${C.yardTag}": the walls are lit by which side of it they stand on`);
  const cx = (yard.x0 + yard.x1) / 2, cz = (yard.z0 + yard.z1) / 2;
  const geos: THREE.BufferGeometry[] = [];
  const mats: THREE.Material[] = [];
  const inkMat = new THREE.MeshBasicMaterial({ vertexColors: true }); // D-018: unlit, flat, ramp steps only
  mats.push(inkMat);
  const addInk = (name: string, f: Flats): THREE.Mesh => {
    const geo = f.geometry();
    geos.push(geo);
    const mesh = new THREE.Mesh(geo, inkMat);
    mesh.name = name;
    root.add(mesh);
    return mesh;
  };

  const flagW = new Washes(), litW = new Washes(), shadeW = new Washes(), tileW = new Washes();

  // ---- floors ----
  const floors = new Flats();
  const fTop = col(C.floor.top), fSide = col(C.floor.side);
  for (const b of boxes) {
    if (!(C.floorTags as readonly string[]).includes(b.tag)) continue;
    floors.box(b, (n) => (n[1] > 0 ? fTop : fSide));
    const m = C.flags.metres; // the flags lie in the world, not on a box: they run on unbroken from one floor to the next
    flagW.quad([b.x0, b.y1, b.z1], [b.x1, b.y1, b.z1], [b.x1, b.y1, b.z0], [b.x0, b.y1, b.z0], [b.x0 / m, b.z1 / m], [b.x1 / m, b.z1 / m], [b.x1 / m, b.z0 / m], [b.x0 / m, b.z0 / m]);
  }
  addInk('courtyard:floor', floors);
  /** Tile rows on a roof's two slopes (the same roof Flats.roof draws). */
  const tileRoof = (along: 'x' | 'z', a0: number, a1: number, mid: number, half: number, eaveY: number, ridgeY: number): void => {
    const p = (a: number, u: number, y: number): Vec3 => (along === 'x' ? [a, y, mid + u] : [mid + u, y, a]);
    const m = C.tiles.metres, u0 = a0 / m, u1 = a1 / m;
    for (const s of [1, -1]) {
      const A = p(a0, s * half, eaveY), B = p(a1, s * half, eaveY), R1 = p(a1, 0, ridgeY), R0 = p(a0, 0, ridgeY);
      // wound so that each slope faces up and out, whichever way the roof runs
      if ((s > 0) === (along === 'x')) tileW.quad(A, B, R1, R0, [u0, 0], [u1, 0], [u1, 1], [u0, 1]);
      else tileW.quad(B, A, R0, R1, [u1, 0], [u0, 0], [u0, 1], [u1, 1]);
    }
  };

  // Bridge boxes also define their decks. The chip marks, posts and cable are
  // dressing; each safe bridge has separate drawn collision rails.
  const terrain = boxes.filter((b) => b.tag === 'trail');
  if (terrain.length) {
    const trail = new Flats(), deck = new Flats(), cedars = new Flats(), shrine = new Flats();
    const stone = col('stone-mid'), light = col('wash-light'), dark = col('wash-mid'), pale = col('mist-pale');
    for (const b of boxes) {
      if (b.tag === 'trail') trail.box(b, (n) => n[1] > 0 ? col('mist-pale') : n[0] > 0 || n[2] > 0 ? stone : dark);
      else if (b.tag === 'cedar') cedarTree(cedars, b);
      else if (b.tag === 'bridge_timber' || b.tag === 'bridge_covered' || b.tag === 'bridge_rope' || b.tag === 'bridge_rope_weathered') woodDeck(deck, b);
      else if (b.tag === 'bridge_rail' || b.tag === 'bridge_post') deck.box(b, (n) => n[1] > 0 ? light : stone);
      else if (b.tag === 'fork_sign') {
        shrine.box(b, (n) => n[2] > 0 ? col('mist-pale') : stone);
        const mid = (b.x0 + b.x1) / 2, y = (b.y0 + b.y1) / 2, z = b.z1 + 0.003;
        for (const side of [-1, 1]) {
          const base = mid + side * 0.2, neck = mid + side * 0.58, tip = mid + side * 0.89;
          const shape: [Vec3, Vec3, Vec3] = [[neck, y - 0.21, z], [tip, y, z], [neck, y + 0.21, z]];
          shrine.tri(...(side > 0 ? shape : [shape[2], shape[1], shape[0]] as const), dark);
          const lo = Math.min(base, neck), hi = Math.max(base, neck);
          shrine.quad([lo, y - 0.065, z], [hi, y - 0.065, z], [hi, y + 0.065, z], [lo, y + 0.065, z], dark);
        }
      } else if (b.tag === 'bridge_roof') {
        const along = b.x1 - b.x0 >= b.z1 - b.z0 ? 'x' : 'z';
        const [a0, a1, u0, u1] = along === 'x' ? [b.x0, b.x1, b.z0, b.z1] : [b.z0, b.z1, b.x0, b.x1];
        deck.roof(along, a0, a1, (u0 + u1) / 2, (u1 - u0) / 2, b.y1, b.y1 + 0.95, b.y1 - b.y0, pale, stone);
        tileRoof(along, a0, a1, (u0 + u1) / 2, (u1 - u0) / 2, b.y1, b.y1 + 0.95);
      } else if (b.tag === 'shrine_step') shrine.box(b, (n) => n[1] > 0 ? col('mist-pale') : stone);
      else if (b.tag === 'shrine_post') shrine.box(b, (n) => n[0] > 0 || n[2] > 0 ? pale : stone);
      else if (b.tag === 'shrine_back') shrine.box(b, () => dark);
      else if (b.tag === 'shrine_roof') {
        const mid = (b.z0 + b.z1) / 2, half = (b.z1 - b.z0) / 2;
        shrine.roof('x', b.x0, b.x1, mid, half, b.y1, b.y1 + 1.85, b.y1 - b.y0, pale, stone);
        tileRoof('x', b.x0, b.x1, mid, half, b.y1, b.y1 + 1.85);
        shrine.roof('x', b.x0 + 1.2, b.x1 - 1.2, mid, half * 0.62, b.y1 + 1.36, b.y1 + 2.55, 0.18, pale, dark);
        tileRoof('x', b.x0 + 1.2, b.x1 - 1.2, mid, half * 0.62, b.y1 + 1.36, b.y1 + 2.55);
        shrine.box({ x0: b.x0 + 0.65, x1: b.x1 - 0.65, y0: b.y0 - 0.35, y1: b.y1, z0: b.z1 - 1.1, z1: b.z1 - 0.8 }, () => dark);
      }
    }
    addInk('courtyard:trail', trail);
    addInk('courtyard:wood-bridges', deck);
    addInk('courtyard:cedars', cedars);
    addInk('courtyard:shrine', shrine);
  }

  // ---- walls and their caps ----
  const walls = new Flats(), caps = new Flats();
  const W = C.wall, K = C.cap;
  const lit = col(W.lit), shade = col(W.shade), near = col(W.near), outer = col(W.outer), end = col(W.end), wTop = col(W.top);
  const slope = col(K.slope), under = col(K.under);
  for (const b of boxes) {
    if (!(C.wallTags as readonly string[]).includes(b.tag)) continue;
    const wx = (b.x0 + b.x1) / 2, wz = (b.z0 + b.z1) / 2;
    walls.box(b, (n) => {
      if (n[1] > 0) return wTop;
      if (n[2] > 0) return wz < yard.z0 ? lit : outer;      // the far-left wall's inner face takes the light
      if (n[2] < 0) return wz > yard.z1 ? shade : outer;
      if (n[0] < 0) return wx > yard.x1 ? shade : end;
      if (n[0] > 0) return wx < yard.x0 ? near : end;
      return outer;
    });
    // the stains: on both long faces, from the ground to the cap. The lit face (it looks toward +z) has its own card.
    const alongX = b.x1 - b.x0 >= b.z1 - b.z0, y0 = Math.max(b.y0, 0), pm = C.plaster.metres;
    if (alongX) {
      (wz < yard.z0 ? litW : shadeW).quad([b.x0, y0, b.z1], [b.x1, y0, b.z1], [b.x1, b.y1, b.z1], [b.x0, b.y1, b.z1], [b.x0 / pm, 0], [b.x1 / pm, 0], [b.x1 / pm, 1], [b.x0 / pm, 1]);
      shadeW.quad([b.x1, y0, b.z0], [b.x0, y0, b.z0], [b.x0, b.y1, b.z0], [b.x1, b.y1, b.z0], [b.x1 / pm, 0], [b.x0 / pm, 0], [b.x0 / pm, 1], [b.x1 / pm, 1]);
    } else {
      shadeW.quad([b.x1, y0, b.z1], [b.x1, y0, b.z0], [b.x1, b.y1, b.z0], [b.x1, b.y1, b.z1], [b.z1 / pm, 0], [b.z0 / pm, 0], [b.z0 / pm, 1], [b.z1 / pm, 1]);
      shadeW.quad([b.x0, y0, b.z0], [b.x0, y0, b.z1], [b.x0, b.y1, b.z1], [b.x0, b.y1, b.z0], [b.z0 / pm, 0], [b.z1 / pm, 0], [b.z1 / pm, 1], [b.z0 / pm, 1]);
    }
    const a0 = alongX ? b.x0 : b.z0, a1 = alongX ? b.x1 : b.z1;
    const mid = alongX ? wz : wx, half = (alongX ? b.z1 - b.z0 : b.x1 - b.x0) / 2 + K.overhang;
    caps.roof(alongX ? 'x' : 'z', a0 - K.overhang, a1 + K.overhang, mid, half, b.y1, b.y1 + K.rise, K.eave, slope, under);
    tileRoof(alongX ? 'x' : 'z', a0 - K.overhang, a1 + K.overhang, mid, half, b.y1, b.y1 + K.rise);
  }
  addInk('courtyard:wall', walls);
  addInk('courtyard:cap', caps);


  // ---- the way in: each pair of frame posts on one wall line, and the beam across them ----
  const E = C.frame, eTimber = col(E.timber);
  const posts = boxes.filter((b) => b.tag === C.frameTag);
  const postLines = new Map<number, YardBox[]>();
  for (const s of posts) {
    const x = (s.x0 + s.x1) / 2;
    postLines.set(x, [...(postLines.get(x) ?? []), s]);
  }
  const frames = new Flats();
  for (const [x, pair] of postLines) {
    if (pair.length !== 2) throw new Error(`[courtyard] a way in is two "${C.frameTag}" boxes on one wall line: found ${pair.length} at x ${x}`);
    const [a, b] = pair[0]!.z0 < pair[1]!.z0 ? [pair[0]!, pair[1]!] : [pair[1]!, pair[0]!];
    for (const s of [a, b]) frames.box({ ...s, y0: Math.max(s.y0, 0) }, () => eTimber);
    const top = Math.min(a.y1, b.y1);
    frames.box({ x0: x - E.beam / 2, x1: x + E.beam / 2, y0: top - E.beamDrop - E.beam, y1: top - E.beamDrop, z0: a.z0 - E.past, z1: b.z1 + E.past }, () => eTimber);
    frames.box({ x0: x - E.tie / 2, x1: x + E.tie / 2, y0: top - E.tieDrop - E.tie, y1: top - E.tieDrop, z0: a.z0, z1: b.z1 }, () => eTimber);
  }
  if (posts.length) addInk('courtyard:frame', frames);

  // ---- the doors: two leaves to a doorway, each turning about its own hinge ----
  const L = C.leaf, fill = col(L.fill);
  const leaves: { mesh: THREE.Mesh; sign: number }[] = [];
  for (const d of doors) {
    const x = (d.x0 + d.x1) / 2, zm = (d.z0 + d.z1) / 2, t = L.thick / 2;
    for (const [hinge, sign] of [[d.z0, 1], [d.z1, -1]] as const) {
      const f = new Flats();
      // modelled from its hinge: it reaches from 0 to the middle of the doorway along +z or -z
      const reach = (zm - hinge);
      f.box({ x0: -t, x1: t, y0: 0, y1: L.top - d.y0, z0: Math.min(0, reach), z1: Math.max(0, reach) }, () => fill);
      const mesh = addInk('courtyard:leaf', f);
      mesh.position.set(x, d.y0, hinge); // the hinge: this never changes, the leaf only turns
      leaves.push({ mesh, sign });
      // its planks and rails, painted on both faces: a child of the leaf, so it turns with it about the same hinge
      const w = new Washes(), h = L.top - d.y0, z0 = Math.min(0, reach), z1 = Math.max(0, reach), e = t + 0.004, m = L.plankMetres;
      w.quad([e, 0, z1], [e, 0, z0], [e, h, z0], [e, h, z1], [z1 / m, 0], [z0 / m, 0], [z0 / m, 1], [z1 / m, 1]);
      w.quad([-e, 0, z0], [-e, 0, z1], [-e, h, z1], [-e, h, z0], [z0 / m, 0], [z1 / m, 0], [z1 / m, 1], [z0 / m, 1]);
      const pg = w.geometry();
      geos.push(pg);
      const pm = paintMaterial({ map: texture(L.planks), opacity: L.ink, wash: true });
      pm.polygonOffset = true;
      pm.polygonOffsetFactor = -1;
      pm.polygonOffsetUnits = -1;
      mats.push(pm);
      const planks = paint(new THREE.Mesh(pg, pm));
      planks.name = 'courtyard:planks';
      planks.renderOrder = L.order;
      mesh.add(planks);
    }
  }

  // ---- the paint layer: the yard's washes, and what stands beyond the walls ----
  const painted = new THREE.Group();
  painted.name = 'courtyard:paint';
  const addWash = (name: string, w: Washes, card: string, ink: number, order: number): void => {
    if (w.empty) return;
    const geo = w.geometry();
    geos.push(geo);
    const mat = paintMaterial({ map: texture(card), opacity: ink, wash: true });
    mat.polygonOffset = true; // it lies ON an ink surface: drawn a hair nearer, as the path's wash is (path-wash.ts)
    mat.polygonOffsetFactor = -1;
    mat.polygonOffsetUnits = -1;
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.renderOrder = order;
    painted.add(mesh);
  };
  addWash('courtyard:flags', flagW, C.flags.card, C.flags.ink, C.order.flags);
  addWash('courtyard:plaster', litW, C.plaster.lit, C.plaster.ink, C.order.plaster);
  addWash('courtyard:plaster', shadeW, C.plaster.shade, C.plaster.ink, C.order.plaster);
  addWash('courtyard:tiles', tileW, C.tiles.card, C.tiles.ink, C.order.tiles);
  /** A card on an arc of a cylinder about the yard's centre, seen from inside it. */
  const arcCard = (name: string, card: string, bearing: number, arc: number, radius: number, baseY: number, height: number, segments: number, ink: number, mirror: boolean, order: number): void => {
    // CylinderGeometry's angle runs from +z toward +x; a bearing is from +x toward +z
    const mid = Math.PI / 2 - (bearing * Math.PI) / 180, len = (arc * Math.PI) / 180;
    const geo = new THREE.CylinderGeometry(radius, radius, height, segments, 1, true, mid - len / 2, len);
    // seen from inside, the angle runs right to left: the card is turned so its left is the viewer's left
    const uv = geo.getAttribute('uv');
    if (!mirror) for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i));
    geos.push(geo);
    const mat = paintMaterial({ map: texture(card), opacity: ink, wash: true, side: THREE.BackSide });
    mats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    mesh.position.set(cx, baseY + height / 2, cz);
    mesh.renderOrder = order;
    painted.add(mesh);
  };
  for (const bearing of C.sky.arcs) arcCard('backdrop:yard-sky', C.sky.card, bearing, C.sky.arc, C.sky.radius, C.sky.baseY, C.sky.height, C.sky.segments, C.sky.ink, false, C.order.sky);
  for (const [bearing, ink, mirror] of C.far.arcs) arcCard('backdrop:yard-far', C.far.card, bearing, C.far.arc, terrain.length ? 120 : C.far.radius, C.far.topY - C.far.height, C.far.height, C.far.segments, ink, mirror, C.order.far);
  root.add(paint(painted));

  return {
    root,
    setGate(share) {
      const u = share * share * (3 - 2 * share); // eased: it starts and stops gently
      for (const l of leaves) l.mesh.rotation.y = l.sign * u * C.leaf.openDeg * (Math.PI / 180);
    },
    dispose() {
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
    },
  };
}
