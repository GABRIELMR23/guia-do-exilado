// The first tree is all new.
import { attrMap, type AttrLists } from './tree-attr';

export interface TreeAllocation extends AttrLists {
  nodes: readonly number[];
  set1?: readonly number[];
  set2?: readonly number[];
}

// Compare retained points separately so changing an attribute or weapon set does not inflate the number of new points.
export function changedAllocations(current: TreeAllocation, previous: TreeAllocation | null): Set<number> {
  if (!previous) return new Set();
  const prevNodes = new Set(previous.nodes);
  const curAttr = attrMap(current);
  const prevAttr = attrMap(previous);
  const curSet1 = new Set(current.set1);
  const curSet2 = new Set(current.set2);
  const prevSet1 = new Set(previous.set1);
  const prevSet2 = new Set(previous.set2);
  return new Set(current.nodes.filter((id) => {
    if (!prevNodes.has(id)) return false;
    // An omitted attribute is unknown in some import formats.
    const attr = curAttr.get(id);
    const oldAttr = prevAttr.get(id);
    return (attr != null && oldAttr != null && attr !== oldAttr)
      || curSet1.has(id) !== prevSet1.has(id)
      || curSet2.has(id) !== prevSet2.has(id);
  }));
}

export type NodeState = 'added' | 'kept' | 'removed';

export interface TreeDiff {
  added: number[];
  kept: number[];
  removed: number[];
}

export function diffSpecs(current: readonly number[], previous: readonly number[] | null): TreeDiff {
  const cur = new Set(current);
  const prev = new Set(previous ?? []);
  const added: number[] = [];
  const kept: number[] = [];
  for (const id of cur) (prev.has(id) ? kept : added).push(id);
  const removed = [...prev].filter((id) => !cur.has(id));
  return { added, kept, removed };
}

export function stateMap(diff: TreeDiff): Map<number, NodeState> {
  const m = new Map<number, NodeState>();
  for (const id of diff.kept) m.set(id, 'kept');
  for (const id of diff.added) m.set(id, 'added');
  for (const id of diff.removed) m.set(id, 'removed');
  return m;
}

// Kept when both ends were taken, new when both are taken and one is new, removed when one end is no longer taken.
export function edgeState(a: NodeState, b: NodeState): NodeState {
  if (a === 'removed' || b === 'removed') return 'removed';
  return a === 'kept' && b === 'kept' ? 'kept' : 'added';
}

export interface SpecLike {
  title: string;
  active: boolean;
  nodes: readonly number[];
}

export function startIndex(specs: readonly SpecLike[]): number {
  const i = specs.findIndex((s) => s.active);
  return i >= 0 ? i : Math.max(0, specs.length - 1);
}

// Stops at the ends (no wrap).
export function stepIndex(index: number, step: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(count - 1, index + step));
}

// classId = class integerId, ascendClassId = 1-based index.
export interface ClassLike {
  id: number;
  startNode: number | null;
  ascendancies: readonly { id: string; name: string }[];
}

export function classOf(classes: readonly ClassLike[], classId: number): ClassLike | null {
  return classes.find((c) => c.id === classId) ?? null;
}

export function ascendancyOf(classes: readonly ClassLike[], classId: number, ascendClassId: number): string | null {
  const c = classOf(classes, classId);
  if (!c || !(ascendClassId >= 1)) return null;
  return c.ascendancies[ascendClassId - 1]?.id ?? null;
}
