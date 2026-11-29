// First connected journey. Keep the courtyard gate and fight from 05, then author
// the landscape outside its exit. Rendered wood and collision share these tagged boxes.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LEVEL = new URL('../../levels/06-cedar-shrine.json', import.meta.url);
const courtyard = JSON.parse(readFileSync(new URL('../../levels/05-courtyard.json', import.meta.url), 'utf8'));

const box = (tag, x0, x1, z0, z1, y0, y1, collider) => ({
  asset: 'prim_box',
  pos: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2],
  scale: [x1 - x0, y1 - y0, z1 - z0],
  tag,
  ...(collider ? { collider } : {}),
});
const bank = (x0, x1, z0, z1, top = 0) => box('trail', x0, x1, z0, z1, -8, top);
const bridge = (tag, along, a0, a1, side0, side1) => {
  const run = (name, u0, u1, y0, y1) => along === 'x'
    ? box(name, a0, a1, u0, u1, y0, y1)
    : box(name, u0, u1, a0, a1, y0, y1);
  const members = [run(tag, side0, side1, -0.42, 0)];
  if (tag !== 'bridge_rope') {
    const rail = 0.24;
    members.push(run('bridge_rail', side0, side0 + rail, 0, 0.9), run('bridge_rail', side1 - rail, side1, 0, 0.9));
  }
  if (tag === 'bridge_covered') {
    members.push(run('bridge_roof', side0 - 0.45, side1 + 0.45, 4.05, 4.29));
    const low = a0 + 0.65, high = a1 - 0.65, count = Math.ceil((high - low) / 2.35);
    for (let i = 0; i <= count; i++) {
      const a = low + (high - low) * i / count;
      for (const u of [side0 + 0.12, side1 - 0.12]) {
        members.push(along === 'x'
          ? box('bridge_post', a - 0.1, a + 0.1, u - 0.1, u + 0.1, 0.9, 4.05)
          : box('bridge_post', u - 0.1, u + 0.1, a - 0.1, a + 0.1, 0.9, 4.05));
      }
    }
  }
  return members;
};
const cedar = (x, z, h) => box('cedar', x - 0.27, x + 0.27, z - 0.27, z + 0.27, 0, h);
const lantern = (x, z) => ({ asset: 'lantern', pos: [x, 0, z], scale: 1.5, collider: 'none' });
const torii = (x, z, rot = 0) => ({
  asset: 'kit_torii', pos: [x, 0, z], tag: 'torii', ...(rot ? { rot: [0, rot, 0] } : {}),
});

const spawn = { pos: [14, 0, 0], facing: -90 };
const junction = [75, 0, -19];
const shrineGate = [72, 0, -56];
const goal = { type: 'reach', pos: [72, 1.2, -64], radius: 1.45, once_clear: true };
const w = (pos, note, via = 'ground') => ({ pos, via, note });
const entryPath = [
  spawn.pos,
  w([21, 0, 0], 'Clear the courtyard guards'),
  w([31, 0, 0], 'Go through the gate as it opens'),
  w([48.7, 0, 0], 'Torii at the first timber crossing'),
  w([61, 0, 0], 'Cross the timber bridge into the cedar grove'),
  w([68, 0, 0], 'Turn into the grove'),
  w([68, 0, -13], 'Follow the cedars around the bend'),
  w(junction, 'Choose the covered route or the rope shortcut'),
];

const covered = [
  w([67, 0, -20], 'Take the wide covered crossing'),
  w([67, 0, -34], 'Follow the rail to the rock perch'),
  w([67, 0, -38.5], 'Reach the perch'),
  w([61.5, 0, -38.5], 'Walk around the rock spur'),
  w([61.5, 0, -54], 'Cross the second railed timber span'),
];
const rope = [
  w([80.5, 0, -20], 'Take the narrow rope crossing'),
  w([80.5, 0, -32.5], 'Approach the ends of the missing boards'),
  w([80.5, 0, -36.6], 'Jump the broken span', 'jump'),
  w([80.5, 0, -54], 'Leave the exposed rope bridge'),
];
const shrinePath = [
  w(shrineGate, 'The routes meet at the shrine torii'),
  w([72, 0, -57.7], 'Reach the stone steps'),
  w(goal.pos, 'Enter the cedar shrine'),
];

export const paths = {
  covered: [...entryPath, ...covered, ...shrinePath],
  rope: [...entryPath, ...rope, ...shrinePath],
};

export const level = {
  ...courtyard,
  id: '06-cedar-shrine',
  title: 'The Cedar Shrine',
  chapter: 6,
  spawn,
  goal,
  bounds: { min: [-20, -15, -82], max: [100, 40, 18] },
  checkpoints: [{ pos: [48.7, 0, 0], facing: -90 }, { pos: junction, facing: 0 }, { pos: shrineGate, facing: 0 }],
  critical_path: paths.covered,
  geometry: [
    ...courtyard.geometry.map((g) => {
      if (g.tag === 'landing') return box('landing', 32, 42, -3.5, 3.5, -8, 0);
      // Keep the entrance gate behind the opening camera. The fight begins inside the square.
      if (g.tag === 'torii') return torii(5.5, 0);
      return g;
    }),
    torii(47.3, 0),
    ...bridge('bridge_timber', 'x', 42, 62, -3.25, 3.25),
    bank(62, 85, -22, 4),
    cedar(64, 2.8, 6.8),
    cedar(73.5, 2.6, 8.4),
    cedar(77, 0.7, 6.7),
    cedar(64, -7, 8.9),
    cedar(73, -6, 8),
    cedar(76, -10.5, 7.4),
    cedar(82, -9, 9.1),
    cedar(62.8, -17.7, 7.7),
    cedar(83.6, -17.1, 8.8),
    lantern(69.9, -19),
    lantern(78.3, -19.5),
    box('shrine_post', 74.1, 74.27, -21.16, -20.98, 0, 1.86),
    box('shrine_post', 75.73, 75.9, -21.16, -20.98, 0, 1.86),
    box('fork_sign', 73.86, 76.14, -21.19, -20.95, 1.18, 1.94),
    ...bridge('bridge_covered', 'z', -36, -22, 63.1, 70.9),
    bank(58.5, 71, -41, -36),
    cedar(59.6, -36.8, 6.4),
    cedar(69.1, -40.12, 5.5),
    ...bridge('bridge_timber', 'z', -52, -41, 58.5, 64.5),
    ...bridge('bridge_rope', 'z', -33, -22, 79, 82),
    ...bridge('bridge_rope', 'z', -52, -35.4, 79, 82),
    bank(58, 85, -68, -52),
    torii(72, -54.9, 90),
    cedar(60.5, -61, 9.5),
    cedar(63.8, -66.5, 8),
    cedar(80.5, -64.8, 10.2),
    lantern(67, -57.5),
    lantern(77, -57.5),
    box('shrine_step', 67.5, 76.5, -58.65, -58, 0, 0.3),
    box('shrine_step', 67.5, 76.5, -59.3, -58.65, 0, 0.6),
    box('shrine_step', 67.5, 76.5, -59.95, -59.3, 0, 0.9),
    box('shrine_step', 66.5, 77.5, -66.5, -59.95, 0, 1.2),
    ...[67.2, 76.8].flatMap((x) => [-60.55, -65.7].map((z) =>
      box('shrine_post', x - 0.28, x + 0.28, z - 0.28, z + 0.28, 1.2, 5.1))),
    box('shrine_back', 67, 77, -66.03, -65.7, 1.2, 5.1),
    box('shrine_roof', 65.5, 78.5, -67, -59.3, 5, 5.1),
  ],
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const text = JSON.stringify(level, null, 2) + '\n';
  if (process.argv.includes('--check')) {
    if (readFileSync(LEVEL, 'utf8') !== text) throw new Error('Regenerate levels/06-cedar-shrine.json with tools/levelgen/cedar-shrine-06.mjs');
  } else writeFileSync(LEVEL, text);
}
