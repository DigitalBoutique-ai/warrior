// Watchtower Ridge. Both paths share the same world and checkpoints; the replay
// trace follows the railed switchbacks. The alternate path is used by REACHABLE.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const output = new URL('../../levels/07-watchtower-ridge.json', import.meta.url);
const box = (tag, x0, x1, z0, z1, y0, y1) => ({
  asset: 'prim_box',
  pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  scale: [x1 - x0, y1 - y0, z1 - z0],
  tag,
});
const bank = (x0, x1, z0, z1, y, tag = 'trail') => box(tag, x0, x1, z0, z1, -8, y);
const torii = (x, y, z) => ({ asset: 'kit_torii', pos: [x, y, z], tag: 'torii' });
const cedar = (x, y, z, h) => box('cedar', x - 0.27, x + 0.27, z - 0.27, z + 0.27, y, y + h);
const lantern = (x, y, z) => ({ asset: 'lantern', pos: [x, y, z], scale: 1.5, collider: 'none' });
const rock = (x, y, z, width, height, yaw, collider = 'none') => ({
  asset: 'kit_rock_mass', pos: [x, y, z], rot: [0, yaw, 0], scale: [width, height, 1.32], collider,
});

function bridge(tag, axis, a0, a1, u0, u1, top) {
  const run = (part, lo, hi, low, high) => axis === 'x'
    ? box(part, a0, a1, lo, hi, low, high)
    : box(part, lo, hi, a0, a1, low, high);
  const deck = [run(tag, u0, u1, top - 0.42, top)];
  if (tag === 'bridge_timber') {
    deck.push(run('bridge_rail', u0, u0 + 0.24, top, top + 0.9));
    deck.push(run('bridge_rail', u1 - 0.24, u1, top, top + 0.9));
  }
  return deck;
}

const spawn = { pos: [0, 0, 0], facing: -90 };
const fork = [33, 0, 0];
const rejoin = [61.8, 1.5, 3.8];
const exit = [103, 1.5, 3.8];
const w = (pos, note, via = 'ground') => ({ pos, via, note });

const entry = [
  spawn.pos,
  w([9, 0, 0], 'Follow the first timber span toward the watchtower'),
  w([25.8, 0, 0], 'Reach the stone fork landing'),
  w([27.6, 0, 7], 'Follow the switchback around the point'),
  w([33, 0, 7], 'Turn to face the fork marker'),
  w(fork, 'Choose upper timber switchbacks or lower rope shortcut'),
];

const switchback = [
  w([29.5, 0, -3.6], 'Turn left toward the steps and rail'),
  w([30, 0, -9], 'Approach the steps at the lower landing'),
  w([30, 1.5, -15.2], 'Climb five stone steps to the upper path'),
  w([32, 1.5, -17.5], 'Turn along the high railed plank bridge'),
  w([47, 1.5, -17.5], 'Cross the upper span over the ravine'),
  w([62, 1.5, -17.5], 'Reach the rock perch and turn toward the tower'),
  w([62, 1.5, -7], 'Cross the perpendicular span'),
  w([62, 1.5, -0.8], 'Take the last turn onto the arena ledge'),
];

const shortcut = [
  w([37, 0, 4.6], 'Follow the lower rope railing'),
  w([46.9, 0, 4.6], 'Read the missing boards before the break'),
  w([51, 0, 4.6], 'Jump the 2.4 metre break', 'jump'),
  w([54, 0, 4.6], 'Approach the final rise on the lower deck'),
  w([58.3, 1.5, 4.6], 'Jump onto the higher stone shelf', 'jump'),
];

const finish = [
  w([59.2, 1.5, 3.8], 'Both routes meet at the watchtower torii'),
  w(rejoin, 'Take the checkpoint before approaching the guards'),
  w([69, 1.5, 3.8], 'Fight the lookout on the wide ridge'),
  w([76, 1.5, 3.8], 'Pass the tower and defeat the gate guard'),
  w([82, 1.5, 3.8], 'Pass through the opened ridge gate'),
  w([93.8, 1.5, 3.8], 'Cross the last wooden span'),
  w([101.5, 1.5, 3.8], 'Take the cliff exit checkpoint'),
  w(exit, 'Continue to Summit Ridge'),
];

export const paths = {
  switchback: [...entry, ...switchback, ...finish],
  shortcut: [...entry, ...shortcut, ...finish],
};

export const level = {
  id: '07-watchtower-ridge',
  title: 'Watchtower Ridge',
  chapter: 7,
  palette: 'ink',
  spawn,
  goal: { type: 'reach', pos: exit, radius: 1.4, once_clear: true },
  bounds: { min: [-17, -15, -33], max: [114, 42, 24] },
  lighting: { preset: 'ink', ambienceZone: 'courtyard' },
  difficulty: 3,
  moves_allowed: ['ground', 'jump', 'wall', 'double', 'climb', 'platform', 'dash', 'dashjump'],
  hazards: [{ type: 'fall', y: -10 }],
  enemies: [
    { id: 'ridge-lookout', type: 'swordsman', pos: [67.4, 1.5, 3.4], facing: 90 },
    { id: 'tower-guard', type: 'swordsman', pos: [76, 1.5, 4.8], facing: 90 },
  ],
  checkpoints: [
    { pos: fork, facing: 0 },
    { pos: rejoin, facing: -90 },
    { pos: [101.5, 1.5, 3.8], facing: -90 },
  ],
  critical_path: paths.switchback,
  geometry: [
    bank(-7, 11, -7, 7, 0),
    cedar(4.5, 0, -5.3, 6.7),
    cedar(7.2, 0, 5.4, 8),
    ...bridge('bridge_timber', 'x', 11, 24, -3.25, 3.25, 0),

    bank(24, 39, -10, 10, 0),
    torii(38, 0, -4.6),
    cedar(25.8, 0, -5.8, 8.2),
    cedar(36.9, 0, -7.1, 8.6),
    lantern(28.2, 0, -2.7),
    lantern(37.9, 0, 2.4),
    box('shrine_post', 32.15, 32.32, -3.1, -2.93, 0, 1.86),
    box('shrine_post', 33.68, 33.85, -3.1, -2.93, 0, 1.86),
    box('fork_sign', 31.86, 34.14, -3.14, -2.89, 1.18, 1.94),

    // Stone risers do not exceed the measured 0.34 metre autostep.
    ...Array.from({ length: 5 }, (_, i) => box('shrine_step', 26.9, 33.1,
      -10 - (i + 1) * 0.7, -10 - i * 0.7, -8, (i + 1) * 0.3)),
    bank(25, 40, -23, -13.5, 1.5),
    cedar(27, 1.5, -21, 6.1),
    cedar(37.2, 1.5, -21.8, 7.3),
    ...bridge('bridge_timber', 'x', 40, 56, -20.9, -14.1, 1.5),
    bank(56, 69, -23, -10.85, 1.5),
    cedar(67.3, 1.5, -19.8, 8.8),
    cedar(58.4, 1.5, -21.6, 6),
    ...bridge('bridge_timber', 'z', -10.85, -3, 58.4, 65.6, 1.5),

    ...bridge('bridge_rope_weathered', 'x', 39, 47.5, 2.9, 6.3, 0),
    ...bridge('bridge_rope_weathered', 'x', 49.9, 56, 2.9, 6.3, 0),

    // Preserve a single raised box for the open combat floor. Lightweight dressing
    // leaves space between the arena path and its edges for the fight camera.
    bank(56, 84, -3, 15, 1.5, 'yard'),
    torii(64.3, 1.5, 3.8),
    lantern(62.4, 1.5, 8.7),
    cedar(65.1, 1.5, 12.8, 7.2),
    lantern(76, 1.5, 9.4),

    // Timber watchtower against the north rim: balcony, tall posts and tiered roof.
    box('shrine_step', 71.7, 77.8, -2.9, -0.9, 1.5, 2.1),
    box('shrine_step', 71.8, 77.7, -3, -0.75, 5.42, 5.65),
    ...[72.3, 77.2].flatMap((x) => [-2.69, -1.13].map((z) =>
      box('shrine_post', x - 0.24, x + 0.24, z - 0.22, z + 0.22, 2.1, 8.4))),
    box('shrine_back', 72.3, 77.2, -2.78, -2.47, 5.65, 8.4),
    box('shrine_roof', 70.9, 78.6, -3.85, -0.24, 8.3, 8.45),

    // The door is the only way out of the arena. Guards are a full approach apart.
    bank(81.8, 82.8, -3, 1.6, 6.3, 'wall'),
    bank(81.8, 82.8, 6, 15, 6.3, 'wall'),
    box('gate_door', 81.8, 82.8, 1.6, 6, 1.5, 6.3),
    { asset: 'gate', pos: [83.5, 1.5, 3.8], rot: [0, 90, 0], scale: [8, 6.6, 8], collider: 'none', tag: 'gate' },
    ...[82.3, 84.7].flatMap((x) => [-1, 1].map((side) => {
      const z = 3.8 + side * 2.6;
      return box('gate_post', x - 0.4, x + 0.4, z - 0.4, z + 0.4, 1.5, 6.3);
    })),
    ...bridge('bridge_timber', 'x', 84, 99, 0.2, 7.4, 1.5),
    bank(99, 107, -2.4, 12.5, 1.5),
    torii(99.7, 1.5, 8.5),

    // The backs of the banks rise into weathered cliff faces. Their jagged
    // silhouettes screen the horizon without crossing the bridges or arena.
    rock(1.5, -4.7, -8.5, 1.36, 0.75, -14, 'trimesh'),
    rock(72.8, -4.9, -6.7, 1.72, 0.64, 4, 'trimesh'),
    rock(94.8, -5.2, -5.1, 0.73, 0.61, 17, 'trimesh'),

    // Opaque, weathered rock at the banks' feet. Every crown stays below
    // the floor so a rock can read as part of the ravine without acting as a step.
    rock(-3.5, -11.5, 7.4, 0.94, 0.43, 20),
    rock(2.6, -11.7, 7.7, 1.06, 0.48, -24),
    rock(9.5, -11.9, 6.9, 0.9, 0.46, 37),
    rock(25.5, -7.7, 10.1, 1.12, 0.31, 28),
    rock(32.4, -7.35, 10.8, 1.18, 0.3, -23),
    rock(38.3, -11.5, 8.8, 1, 0.42, 42),
    rock(37.8, -10.7, -21.2, 1.08, 0.43, 31),
    rock(57.8, -10.7, -17.3, 1.1, 0.46, 26),
    rock(58.9, -10.6, 14.8, 1.2, 0.48, 26),
    rock(67.3, -5.85, 15.7, 1.1, 0.3, -28),
    rock(75.1, -6.2, 15.8, 1.24, 0.31, 16),
    rock(83, -10.8, 14.6, 1, 0.47, -28),
    rock(103.2, -10.6, 12.8, 1.13, 0.49, -23),
  ],
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = JSON.stringify(level, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(output, 'utf8') !== text) throw new Error('Regenerate levels/07-watchtower-ridge.json with tools/levelgen/watchtower-ridge-07.mjs');
  } else writeFileSync(output, text);
}
