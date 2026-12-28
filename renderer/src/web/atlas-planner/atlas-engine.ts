// Pure Atlas & Mechanic Tree engine: shortest-path allocation, orphan pruning, stage diff and live bonus aggregation.
import type { AtlasBonusRow, AtlasNode, AtlasStage, AtlasTreeAlloc, AtlasTreeData, AtlasTreeId } from './atlas-types';

export interface AtlasGraph {
  readonly tree: AtlasTreeData;
  readonly byId: ReadonlyMap<number, AtlasNode>;
  readonly adj: ReadonlyMap<number, readonly number[]>;
}

export const EMPTY_ALLOC: AtlasTreeAlloc = { nodes: [], choices: {} };

export function buildGraph(tree: AtlasTreeData): AtlasGraph {
  const byId = new Map<number, AtlasNode>();
  const adjMut = new Map<number, number[]>();
  for (const n of tree.nodes) {
    byId.set(n.id, n);
    adjMut.set(n.id, []);
  }
  for (const [a, b] of tree.edges) {
    if (byId.has(a) && byId.has(b) && a !== b) {
      adjMut.get(a)!.push(b);
      adjMut.get(b)!.push(a);
    }
  }
  return { tree, byId, adj: adjMut };
}

export function isAllocatable(graph: AtlasGraph, id: number): boolean {
  const n = graph.byId.get(id);
  return !!n && n.kind !== 'start';
}

// Shortest list of unallocated nodes to add to reach `targetId` from the start node or any allocated node.
export function shortestPath(graph: AtlasGraph, alloc: AtlasTreeAlloc, targetId: number): number[] | null {
  if (!isAllocatable(graph, targetId)) return null;
  const taken = new Set(alloc.nodes);
  if (taken.has(targetId)) return [];

  const seeds = new Set<number>([graph.tree.start, ...alloc.nodes.filter((id) => graph.byId.has(id))]);
  const parent = new Map<number, number | null>();
  const queue: number[] = [];
  for (const s of seeds) {
    parent.set(s, null);
    queue.push(s);
  }

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of graph.adj.get(u) ?? []) {
      if (parent.has(v)) continue;
      parent.set(v, u);
      if (v === targetId) {
        found = true;
        break;
      }
      queue.push(v);
    }
    if (found) break;
  }
  if (!found) return null;

  const path: number[] = [];
  let cur: number | null | undefined = targetId;
  while (cur != null && !seeds.has(cur)) {
    path.push(cur);
    cur = parent.get(cur);
  }
  path.reverse();
  return path;
}

// Nodes still connected to start after removing `removeId`.
function reachableFromStart(graph: AtlasGraph, kept: ReadonlySet<number>): Set<number> {
  const seen = new Set<number>([graph.tree.start]);
  const queue = [graph.tree.start];
  let head = 0;
  while (head < queue.length) {
    const u = queue[head++];
    for (const v of graph.adj.get(u) ?? []) {
      if (!seen.has(v) && kept.has(v)) {
        seen.add(v);
        queue.push(v);
      }
    }
  }
  seen.delete(graph.tree.start);
  return seen;
}

export function nodesDroppedIfRemoved(graph: AtlasGraph, alloc: AtlasTreeAlloc, targetId: number): number[] {
  const taken = new Set(alloc.nodes);
  if (!taken.has(targetId)) return [];
  taken.delete(targetId);
  const keep = reachableFromStart(graph, taken);
  return alloc.nodes.filter((id) => !keep.has(id));
}

export function toggleNode(graph: AtlasGraph, alloc: AtlasTreeAlloc, targetId: number): AtlasTreeAlloc {
  if (!isAllocatable(graph, targetId)) return alloc;
  const taken = new Set(alloc.nodes);
  if (taken.has(targetId)) {
    taken.delete(targetId);
    const keep = reachableFromStart(graph, taken);
    const nodes = alloc.nodes.filter((id) => keep.has(id));
    const choices: Record<string, number> = {};
    for (const [k, v] of Object.entries(alloc.choices)) {
      if (keep.has(Number(k))) choices[k] = v;
    }
    return { nodes, choices };
  }

  const add = shortestPath(graph, alloc, targetId);
  if (!add || !add.length) return alloc;
  if (alloc.nodes.length + add.length > graph.tree.maxPoints) return alloc;

  const nodes = [...alloc.nodes, ...add];
  const choices: Record<string, number> = { ...alloc.choices };
  for (const id of add) {
    const node = graph.byId.get(id);
    if (node?.choices?.length && choices[String(id)] === undefined) {
      choices[String(id)] = node.choices[0].id;
    }
  }
  return { nodes, choices };
}

export function setChoice(graph: AtlasGraph, alloc: AtlasTreeAlloc, nodeId: number, choiceId: number): AtlasTreeAlloc {
  const node = graph.byId.get(nodeId);
  if (!node?.choices?.some((c) => c.id === choiceId)) return alloc;
  const base = alloc.nodes.includes(nodeId) ? alloc : toggleNode(graph, alloc, nodeId);
  if (!base.nodes.includes(nodeId)) return alloc;
  return { nodes: base.nodes, choices: { ...base.choices, [String(nodeId)]: choiceId } };
}

// Allocate a list of target nodes sequentially via shortestPath (used by presets and imports).
export function allocateTargets(
  graph: AtlasGraph,
  targets: readonly number[],
  choices: Readonly<Record<string, number>> = {},
  seed: AtlasTreeAlloc = EMPTY_ALLOC,
): AtlasTreeAlloc {
  let cur = seed;
  for (const id of targets) {
    if (!cur.nodes.includes(id)) cur = toggleNode(graph, cur, id);
  }
  const mergedChoices: Record<string, number> = { ...cur.choices };
  for (const [k, v] of Object.entries(choices)) {
    const node = graph.byId.get(Number(k));
    if (cur.nodes.includes(Number(k)) && node?.choices?.some((c) => c.id === v)) {
      mergedChoices[k] = v;
    }
  }
  return { nodes: cur.nodes, choices: mergedChoices };
}

export interface StageDiff {
  readonly kept: ReadonlySet<number>;
  readonly added: ReadonlySet<number>;
  readonly removed: ReadonlySet<number>;
}

export function diffStage(prev: readonly number[], curr: readonly number[]): StageDiff {
  const prevSet = new Set(prev);
  const currSet = new Set(curr);
  const kept = new Set<number>();
  const added = new Set<number>();
  const removed = new Set<number>();
  for (const id of curr) (prevSet.has(id) ? kept : added).add(id);
  for (const id of prev) if (!currSet.has(id)) removed.add(id);
  return { kept, added, removed };
}

export function nodeName(n: AtlasNode, pt: boolean): string {
  return pt && n.namePt ? n.namePt : n.name;
}

export function nodeStats(n: AtlasNode, pt: boolean): readonly string[] {
  return pt && n.statsPt?.length ? n.statsPt : n.stats;
}

export function choiceStats(n: AtlasNode, choiceId: number | undefined, pt: boolean): readonly string[] {
  if (!n.choices?.length) return [];
  const chosen = n.choices.find((c) => c.id === choiceId) ?? n.choices[0];
  return pt && chosen.statsPt?.length ? chosen.statsPt : chosen.stats;
}

// Extract numeric magnitudes while preserving leading '+' or '-' signs in the template.
const NUM_RE = /(\d+(?:\.\d+)?)/g;

interface AggEntry {
  template: string;
  nums: number[] | null;
  count: number;
  isChoice: boolean;
}

function collectStats(
  treesById: ReadonlyMap<AtlasTreeId, AtlasTreeData>,
  allocs: Readonly<Partial<Record<AtlasTreeId, AtlasTreeAlloc>>>,
  pt: boolean,
  onlyTree?: AtlasTreeId,
): Map<string, AggEntry> {
  const out = new Map<string, AggEntry>();
  const ids = onlyTree ? [onlyTree] : (Object.keys(allocs) as AtlasTreeId[]);

  const pushLine = (line: string, isChoice: boolean) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const nums: number[] = [];
    const template = trimmed.replace(NUM_RE, (m) => {
      nums.push(Number(m));
      return '#';
    });
    const key = template.toLowerCase();
    const prev = out.get(key);
    if (!prev) {
      out.set(key, { template, nums: nums.length ? nums : null, count: 1, isChoice });
      return;
    }
    prev.count += 1;
    prev.isChoice = prev.isChoice || isChoice;
    if (prev.nums && nums.length === prev.nums.length) {
      for (let i = 0; i < nums.length; i++) {
        prev.nums[i] = Math.round((prev.nums[i] + nums[i]) * 100) / 100;
      }
    } else {
      prev.nums = null;
    }
  };

  for (const tid of ids) {
    const tree = treesById.get(tid);
    const alloc = allocs[tid];
    if (!tree || !alloc?.nodes.length) continue;
    const byId = new Map(tree.nodes.map((n) => [n.id, n]));
    for (const nid of alloc.nodes) {
      const node = byId.get(nid);
      if (!node || node.kind === 'start') continue;
      if (node.choices?.length) {
        const chosen = choiceStats(node, alloc.choices[String(nid)], pt);
        for (const s of chosen) pushLine(s, true);
        // Include base stats only if they are not just "Select ..." prompt lines.
        for (const s of nodeStats(node, pt)) {
          if (!/^(Select|Seleciona|Escolha|Choose)\b/i.test(s)) pushLine(s, false);
        }
      } else {
        for (const s of nodeStats(node, pt)) pushLine(s, false);
      }
    }
  }
  return out;
}

function formatEntry(e: AggEntry): string {
  if (!e.nums) return e.count > 1 ? `${e.template} (×${e.count})` : e.template;
  let i = 0;
  return e.template.replace(/#/g, () => {
    const v = e.nums![i++];
    return Number.isInteger(v) ? String(v) : v.toFixed(1);
  });
}

export function summarizeBonuses(
  treesById: ReadonlyMap<AtlasTreeId, AtlasTreeData>,
  curr: Readonly<Partial<Record<AtlasTreeId, AtlasTreeAlloc>>>,
  pt: boolean,
  opts?: { onlyTree?: AtlasTreeId; prev?: Readonly<Partial<Record<AtlasTreeId, AtlasTreeAlloc>>> | null },
): AtlasBonusRow[] {
  const now = collectStats(treesById, curr, pt, opts?.onlyTree);
  const old = opts?.prev ? collectStats(treesById, opts.prev, pt, opts?.onlyTree) : null;

  const rows: AtlasBonusRow[] = [];
  for (const [key, e] of now) {
    const prevE = old?.get(key);
    let delta: number | null = null;
    let isNew = false;
    if (old) {
      if (!prevE) {
        isNew = true;
        delta = e.nums ? e.nums[0] : null;
      } else if (e.nums && prevE.nums && e.nums.length === prevE.nums.length) {
        const d = Math.round((e.nums[0] - prevE.nums[0]) * 100) / 100;
        if (d !== 0) delta = d;
      }
    }
    rows.push({ key, text: formatEntry(e), isChoice: e.isChoice, count: e.count, ...(isNew ? { isNew } : {}), ...(delta !== null ? { delta } : {}) });
  }

  rows.sort((a, b) => {
    const rank = (r: AtlasBonusRow) => (r.isNew || r.delta ? 0 : r.isChoice ? 1 : 2);
    const d = rank(a) - rank(b);
    if (d !== 0) return d;
    return b.count - a.count || a.text.localeCompare(b.text);
  });
  return rows;
}

export function totalPointsOf(stage: AtlasStage): number {
  let sum = 0;
  for (const alloc of Object.values(stage.trees)) {
    if (alloc) sum += alloc.nodes.length;
  }
  return sum;
}
