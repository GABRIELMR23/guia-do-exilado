// Usage: node dataParser/import-atlas-trees.mjs
// Official PoE 2 1.0 Atlas trees (Main + 6 mechanics) and The Genesis Tree (4 wombs) from PoE2DB, in EN and pt-BR.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const VERSION = '1.0';
const UA = 'GuiaDoExilado-import (dados abertos)';

const ANGLES_16 = [0, 30, 45, 60, 90, 120, 135, 150, 180, 210, 225, 240, 270, 300, 315, 330];
const ANGLES_40 = [
  0, 10, 20, 30, 40, 45, 50, 60, 70, 80, 90, 100, 110, 120, 130, 135, 140, 150, 160, 170, 180, 190, 200, 210, 220, 225, 230, 240, 250, 260,
  270, 280, 290, 300, 310, 315, 320, 330, 340, 350,
];
const DEG = Math.PI / 180;

const ATLAS_DEFS = [
  { id: 'atlas', group: 'atlas', start: 25703, maxPoints: 75 },
  { id: 'breach', group: 'atlas', start: 5477, maxPoints: 32 },
  { id: 'delirium', group: 'atlas', start: 30679, maxPoints: 31 },
  { id: 'expedition', group: 'atlas', start: 25844, maxPoints: 24 },
  { id: 'ritual', group: 'atlas', start: 18887, maxPoints: 36 },
  { id: 'abyss', group: 'atlas', start: 63227, maxPoints: 35 },
  { id: 'incursion', group: 'atlas', start: 14255, maxPoints: 36 },
];

const GENESIS_DEFS = [
  { id: 'genesis-currency', group: 'genesis', start: 36599, maxPoints: 15 },
  { id: 'genesis-amulets', group: 'genesis', start: 57086, maxPoints: 15 },
  { id: 'genesis-rings', group: 'genesis', start: 18050, maxPoints: 15 },
  { id: 'genesis-belts', group: 'genesis', start: 45302, maxPoints: 15 },
];

export function cleanText(raw) {
  return String(raw ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2')
    .replace(/\[([^\]]+)\]/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanStats(list) {
  if (!Array.isArray(list)) return [];
  return list.flatMap((line) => String(line).split(/\r?\n/)).map(cleanText).filter(Boolean);
}

function orbitAngle(skillsPerOrbit, index) {
  if (skillsPerOrbit === 16) return (ANGLES_16[index] ?? 0) * DEG;
  if (skillsPerOrbit === 40) return (ANGLES_40[index] ?? 0) * DEG;
  return skillsPerOrbit > 0 ? ((2 * Math.PI) / skillsPerOrbit) * index : 0;
}

function nodePos(raw, n) {
  const g = raw.groups[String(n.group)];
  if (!g) return { x: 0, y: 0 };
  const r = raw.constants.orbitRadii[n.orbit] ?? 0;
  const a = orbitAngle(raw.constants.skillsPerOrbit[n.orbit] ?? 0, n.orbitIndex ?? 0);
  return { x: Math.round((g.x + Math.sin(a) * r) * 10) / 10, y: Math.round((g.y - Math.cos(a) * r) * 10) / 10 };
}

function extractSubtree(def, us, pt) {
  const adj = new Map();
  const linkOrbit = new Map();
  const addEdge = (a, b, orbit) => {
    if (a === b || a === 'root' || b === 'root' || !us.nodes[a] || !us.nodes[b]) return;
    if (!adj.has(a)) adj.set(a, new Set());
    if (!adj.has(b)) adj.set(b, new Set());
    adj.get(a).add(b);
    adj.get(b).add(a);
    const key = Number(a) < Number(b) ? `${a}:${b}` : `${b}:${a}`;
    if (!linkOrbit.has(key) || orbit !== 0) linkOrbit.set(key, orbit || 0);
  };

  for (const [k, n] of Object.entries(us.nodes)) {
    if (k === 'root') continue;
    for (const c of n.connections ?? []) addEdge(k, String(c.id), c.orbit ?? 0);
    for (const cid of n.out ?? []) addEdge(k, String(cid), 0);
  }

  const startKey = String(def.start);
  if (!us.nodes[startKey]) throw new Error(`Nó inicial ${startKey} ausente para ${def.id}`);
  const seen = new Set([startKey]);
  const q = [startKey];
  while (q.length) {
    const u = q.shift();
    for (const v of adj.get(u) ?? []) {
      if (!seen.has(v)) {
        seen.add(v);
        q.push(v);
      }
    }
  }

  const nodes = [];
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (const k of [...seen].sort((a, b) => Number(a) - Number(b))) {
    const nu = us.nodes[k];
    const np = pt.nodes[k] ?? nu;
    const pos = nodePos(us, nu);
    if (pos.x < minX) minX = pos.x;
    if (pos.y < minY) minY = pos.y;
    if (pos.x > maxX) maxX = pos.x;
    if (pos.y > maxY) maxY = pos.y;

    const kind = k === startKey ? 'start' : nu.isKeystone ? 'keystone' : nu.isNotable ? 'notable' : 'small';
    const name = cleanText(nu.name);
    const namePt = cleanText(np.name) || name;
    const stats = cleanStats(nu.stats);
    const statsPt = cleanStats(np.stats);

    const choices = Array.isArray(nu.variantEffects) && nu.variantEffects.length
      ? nu.variantEffects.map((ve, idx) => {
          const vp = np.variantEffects?.[idx] ?? ve;
          return {
            id: Number(ve.effect),
            stats: cleanStats(ve.stats),
            statsPt: cleanStats(vp.stats),
          };
        })
      : undefined;

    nodes.push({
      id: Number(k),
      kind,
      x: pos.x,
      y: pos.y,
      name,
      ...(namePt !== name ? { namePt } : {}),
      stats,
      ...(statsPt.length && statsPt.join('|') !== stats.join('|') ? { statsPt } : {}),
      ...(choices ? { choices } : {}),
    });
  }

  // Normalize coordinates around (0, 0) so each tree starts cleanly centered.
  const cx = Math.round(((minX + maxX) / 2) * 10) / 10;
  const cy = Math.round(((minY + maxY) / 2) * 10) / 10;
  for (const n of nodes) {
    n.x = Math.round((n.x - cx) * 10) / 10;
    n.y = Math.round((n.y - cy) * 10) / 10;
  }

  const edges = [];
  const emitted = new Set();
  for (const u of seen) {
    for (const v of adj.get(u) ?? []) {
      if (!seen.has(v)) continue;
      const a = Number(u);
      const b = Number(v);
      const lo = Math.min(a, b);
      const hi = Math.max(a, b);
      const key = `${lo}:${hi}`;
      if (emitted.has(key)) continue;
      emitted.add(key);
      edges.push([lo, hi]);
    }
  }
  edges.sort((x, y) => x[0] - y[0] || x[1] - y[1]);

  return {
    id: def.id,
    group: def.group,
    start: def.start,
    maxPoints: def.maxPoints,
    bounds: {
      minX: Math.round((minX - cx) * 10) / 10,
      minY: Math.round((minY - cy) * 10) / 10,
      maxX: Math.round((maxX - cx) * 10) / 10,
      maxY: Math.round((maxY - cy) * 10) / 10,
    },
    nodes,
    edges,
  };
}

async function fetchJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  return res.json();
}

export function buildAtlasTrees(atlasUs, atlasPt, genesisUs, genesisPt) {
  const trees = [
    ...ATLAS_DEFS.map((d) => extractSubtree(d, atlasUs, atlasPt)),
    ...GENESIS_DEFS.map((d) => extractSubtree(d, genesisUs, genesisPt)),
  ];
  return { version: VERSION, trees };
}

async function main() {
  const [atlasUs, atlasPt, genesisUs, genesisPt] = await Promise.all([
    fetchJson(`https://poe2db.tw/data/atlas-skill-tree/${VERSION}/data_us.json`),
    fetchJson(`https://poe2db.tw/data/atlas-skill-tree/${VERSION}/data_pt.json`),
    fetchJson(`https://poe2db.tw/data/the-genesis-tree/${VERSION}/data_us.json`),
    fetchJson(`https://poe2db.tw/data/the-genesis-tree/${VERSION}/data_pt.json`),
  ]);
  const out = buildAtlasTrees(atlasUs, atlasPt, genesisUs, genesisPt);
  const root = path.resolve(import.meta.dirname, '..');
  const dest = path.join(root, 'renderer/public/data/atlas-trees.json');
  fs.writeFileSync(dest, JSON.stringify(out) + '\n');
  for (const t of out.trees) {
    const choices = t.nodes.filter((n) => n.choices?.length).length;
    console.log(`${t.id.padEnd(18)} nodes=${String(t.nodes.length).padStart(3)} edges=${String(t.edges.length).padStart(3)} max=${t.maxPoints} choices=${choices}`);
  }
  console.log(`Salvo em ${path.relative(root, dest)} (${Math.round(fs.statSync(dest).size / 1024)} KB)`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
