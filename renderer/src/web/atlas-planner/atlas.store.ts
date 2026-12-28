import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { bridge } from '../background/bridge';
import { ConfigService } from '../background/config.service';
import type { SavedAtlasPlan } from '../background/models';
import { I18n } from '../i18n/i18n';
import { cleanName, cleanNotes, cleanStageLabel, fromCode, toCode } from './atlas-codec';
import {
  buildGraph,
  diffStage,
  EMPTY_ALLOC,
  nodesDroppedIfRemoved,
  setChoice,
  shortestPath,
  summarizeBonuses,
  toggleNode,
  totalPointsOf,
  type AtlasGraph,
} from './atlas-engine';
import { ATLAS_PRESETS, instantiatePreset } from './atlas-presets';
import type { AtlasDataset, AtlasPlan, AtlasPresetSpec, AtlasStage, AtlasTreeAlloc, AtlasTreeData, AtlasTreeId } from './atlas-types';

export type AtlasTab = 'build' | 'presets' | 'summary';
export const ATLAS_SAVED_MAX = 30;
const HISTORY_MAX = 50;
const SAVE_MS = 700;
const STAGES_MAX = 12;

function emptyPlan(stageLabel = 'Etapa 1'): AtlasPlan {
  return {
    name: '',
    notes: '',
    activeTree: 'atlas',
    stageIndex: 0,
    stages: [{ id: 's-1', label: stageLabel, trees: {} }],
  };
}

const isSavedPlan = (s: SavedAtlasPlan | null): s is SavedAtlasPlan =>
  typeof s?.id === 'string' && typeof s.name === 'string' && typeof s.code === 'string';

@Injectable({ providedIn: 'root' })
export class AtlasStore {
  private readonly cfg = inject(ConfigService);
  private readonly i18n = inject(I18n);

  readonly tab = signal<AtlasTab>('build');
  readonly dataset = signal<AtlasDataset | null>(null);
  readonly loadError = signal(false);

  readonly plan = signal<AtlasPlan>(emptyPlan());
  readonly openId = signal<string | null>(null);
  readonly selectedNodeId = signal<number | null>(null);
  readonly hoveredNodeId = signal<number | null>(null);
  readonly search = signal('');
  readonly history = signal<readonly AtlasPlan[]>([]);
  readonly toast = signal('');

  readonly treesById = computed(() => {
    const d = this.dataset();
    const map = new Map<AtlasTreeId, AtlasTreeData>();
    if (d) for (const t of d.trees) map.set(t.id, t);
    return map;
  });

  readonly graphsById = computed(() => {
    const map = new Map<AtlasTreeId, AtlasGraph>();
    for (const [id, t] of this.treesById()) map.set(id, buildGraph(t));
    return map;
  });

  readonly activeTreeId = computed(() => this.plan().activeTree);
  readonly activeTree = computed(() => this.treesById().get(this.activeTreeId()) ?? null);
  readonly activeGraph = computed(() => this.graphsById().get(this.activeTreeId()) ?? null);

  readonly currentStage = computed<AtlasStage>(() => {
    const p = this.plan();
    return p.stages[p.stageIndex] ?? p.stages[0];
  });

  readonly prevStage = computed<AtlasStage | null>(() => {
    const p = this.plan();
    return p.stageIndex > 0 ? (p.stages[p.stageIndex - 1] ?? null) : null;
  });

  readonly activeAlloc = computed<AtlasTreeAlloc>(() => this.currentStage().trees[this.activeTreeId()] ?? EMPTY_ALLOC);
  readonly prevAlloc = computed<AtlasTreeAlloc>(() => this.prevStage()?.trees[this.activeTreeId()] ?? EMPTY_ALLOC);

  readonly stageDiff = computed(() => diffStage(this.prevAlloc().nodes, this.activeAlloc().nodes));

  readonly hoverPreview = computed<{ readonly add: readonly number[]; readonly drop: readonly number[] }>(() => {
    const g = this.activeGraph();
    const hid = this.hoveredNodeId();
    if (!g || hid == null) return { add: [], drop: [] };
    const alloc = this.activeAlloc();
    if (alloc.nodes.includes(hid)) return { add: [], drop: nodesDroppedIfRemoved(g, alloc, hid) };
    const path = shortestPath(g, alloc, hid);
    if (!path || alloc.nodes.length + path.length > g.tree.maxPoints) return { add: [], drop: [] };
    return { add: path, drop: [] };
  });

  readonly usePt = computed(() => this.i18n.lang() === 'pt-BR');

  readonly activeBonuses = computed(() =>
    summarizeBonuses(this.treesById(), this.currentStage().trees, this.usePt(), {
      onlyTree: this.activeTreeId(),
      prev: this.prevStage()?.trees ?? null,
    }),
  );

  readonly allBonuses = computed(() =>
    summarizeBonuses(this.treesById(), this.currentStage().trees, this.usePt(), {
      prev: this.prevStage()?.trees ?? null,
    }),
  );

  readonly totalStagePoints = computed(() => totalPointsOf(this.currentStage()));

  readonly saved = computed(() => (this.cfg.config().atlas?.saved ?? []).filter(isSavedPlan));
  readonly full = computed(() => this.saved().length >= ATLAS_SAVED_MAX);
  readonly openSaved = computed(() => this.saved().find((s) => s.id === this.openId()) ?? null);

  readonly inspectedNode = computed(() => {
    const g = this.activeGraph();
    if (!g) return null;
    const id = this.selectedNodeId() ?? this.hoveredNodeId();
    return id != null ? (g.byId.get(id) ?? null) : null;
  });

  private ready = false;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    void this.loadData();
    effect(() => {
      if (!this.cfg.loaded() || !this.dataset() || this.ready) return;
      untracked(() => this.restore());
      this.ready = true;
    });
    effect(() => {
      const p = this.plan();
      const oid = this.openId();
      if (!this.ready || !this.dataset()) return;
      this.saveSoon(p, oid);
    });
  }

  private async loadData(): Promise<void> {
    try {
      const res = await fetch('data/atlas-trees.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as AtlasDataset;
      this.dataset.set(data);
    } catch {
      this.loadError.set(true);
    }
  }

  private restore(): void {
    const data = this.dataset();
    const saved = this.cfg.config().atlas?.current;
    if (!data || !saved?.code) return;
    const parsed = fromCode(saved.code, data);
    if (!parsed) return;
    this.plan.set(parsed);
    this.openId.set(saved.id || null);
  }

  private saveSoon(plan: AtlasPlan, openId: string | null): void {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => {
      const current: SavedAtlasPlan = { id: openId ?? '', name: plan.name, code: toCode(plan) };
      const prev = this.cfg.config().atlas?.current;
      if (prev?.code === current.code && prev?.id === current.id) return;
      void this.cfg.update((x) => ({ ...x, atlas: { ...(x.atlas ?? { current: null, saved: [] }), current } }));
    }, SAVE_MS);
  }

  private pushHistory(): void {
    const now = this.plan();
    this.history.update((h) => [...h.slice(1 - HISTORY_MAX), now]);
  }

  private showToast(msg: string): void {
    this.toast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(''), 2600);
  }

  pointsIn(tid: AtlasTreeId): number {
    return this.currentStage().trees[tid]?.nodes.length ?? 0;
  }

  selectTree(tid: AtlasTreeId): void {
    if (tid === this.plan().activeTree) return;
    this.plan.update((p) => ({ ...p, activeTree: tid }));
    this.selectedNodeId.set(null);
    this.hoveredNodeId.set(null);
  }

  selectStage(idx: number): void {
    const p = this.plan();
    if (idx < 0 || idx >= p.stages.length || idx === p.stageIndex) return;
    this.plan.set({ ...p, stageIndex: idx });
    this.selectedNodeId.set(null);
  }

  addStage(): void {
    const p = this.plan();
    if (p.stages.length >= STAGES_MAX) return;
    this.pushHistory();
    const base = this.currentStage();
    const nextIdx = p.stages.length;
    const label = this.i18n.t('atlas.stage.default', { n: nextIdx + 1 });
    const cloneTrees: Partial<Record<AtlasTreeId, AtlasTreeAlloc>> = {};
    for (const [k, v] of Object.entries(base.trees)) {
      if (v) cloneTrees[k as AtlasTreeId] = { nodes: [...v.nodes], choices: { ...v.choices } };
    }
    const nextStage: AtlasStage = { id: `s-${Date.now().toString(36)}`, label, trees: cloneTrees };
    const stages = [...p.stages, nextStage];
    this.plan.set({ ...p, stages, stageIndex: stages.length - 1 });
  }

  renameStage(idx: number, label: string): void {
    const p = this.plan();
    if (idx < 0 || idx >= p.stages.length) return;
    const clean = cleanStageLabel(label, this.i18n.t('atlas.stage.default', { n: idx + 1 }));
    if (clean === p.stages[idx].label) return;
    const stages = p.stages.map((s, i) => (i === idx ? { ...s, label: clean } : s));
    this.plan.set({ ...p, stages });
  }

  removeStage(idx: number): void {
    const p = this.plan();
    if (p.stages.length <= 1 || idx < 0 || idx >= p.stages.length) return;
    this.pushHistory();
    const stages = p.stages.filter((_, i) => i !== idx);
    const stageIndex = Math.min(p.stageIndex, stages.length - 1);
    this.plan.set({ ...p, stages, stageIndex });
  }

  clickNode(nodeId: number): void {
    const g = this.activeGraph();
    if (!g) return;
    const node = g.byId.get(nodeId);
    if (!node || node.kind === 'start') return;

    const alloc = this.activeAlloc();
    const wasAllocated = alloc.nodes.includes(nodeId);
    const next = toggleNode(g, alloc, nodeId);

    // If clicking an already-allocated multi-choice Keystone without wanting to remove it, select it first so user can switch options.
    if (wasAllocated && node.choices?.length && this.selectedNodeId() !== nodeId) {
      this.selectedNodeId.set(nodeId);
      return;
    }

    if (next === alloc) {
      if (!wasAllocated) this.showToast(this.i18n.t('atlas.limitReached', { n: g.tree.maxPoints }));
      return;
    }

    this.pushHistory();
    this.updateActiveAlloc(next);
    this.selectedNodeId.set(next.nodes.includes(nodeId) ? nodeId : null);
  }

  pickChoice(nodeId: number, choiceId: number): void {
    const g = this.activeGraph();
    if (!g) return;
    const alloc = this.activeAlloc();
    const next = setChoice(g, alloc, nodeId, choiceId);
    if (next === alloc) {
      this.showToast(this.i18n.t('atlas.limitReached', { n: g.tree.maxPoints }));
      return;
    }
    this.pushHistory();
    this.updateActiveAlloc(next);
    this.selectedNodeId.set(nodeId);
  }

  private updateActiveAlloc(alloc: AtlasTreeAlloc): void {
    const p = this.plan();
    const tid = p.activeTree;
    const stages = p.stages.map((s, i) => {
      if (i !== p.stageIndex) return s;
      const trees = { ...s.trees };
      if (alloc.nodes.length) trees[tid] = alloc;
      else delete trees[tid];
      return { ...s, trees };
    });
    this.plan.set({ ...p, stages });
  }

  clearActiveTree(): void {
    if (!this.activeAlloc().nodes.length) return;
    this.pushHistory();
    this.updateActiveAlloc(EMPTY_ALLOC);
    this.selectedNodeId.set(null);
  }

  clearAll(): void {
    this.pushHistory();
    this.plan.set(emptyPlan(this.i18n.t('atlas.stage.default', { n: 1 })));
    this.openId.set(null);
    this.selectedNodeId.set(null);
  }

  undo(): void {
    const prev = this.history().at(-1);
    if (!prev) return;
    this.history.update((h) => h.slice(0, -1));
    this.plan.set(prev);
    this.selectedNodeId.set(null);
  }

  setNotes(notes: string): void {
    this.plan.update((p) => ({ ...p, notes: cleanNotes(notes) }));
  }

  loadPreset(spec: AtlasPresetSpec): void {
    const data = this.dataset();
    if (!data) return;
    this.pushHistory();
    const title = this.i18n.t(`atlas.preset.${spec.id}.title`);
    const desc = this.i18n.t(`atlas.preset.${spec.id}.desc`);
    const built = instantiatePreset(spec, data, this.usePt(), title, desc);
    this.plan.set(built);
    this.openId.set(null);
    this.selectedNodeId.set(null);
    this.tab.set('build');
    this.showToast(this.i18n.t('atlas.loaded', { name: title }));
  }

  async copyCode(): Promise<void> {
    const code = toCode(this.plan());
    await bridge.clipboard.write(code);
    this.showToast(this.i18n.t('atlas.copied'));
  }

  importCode(raw: string): boolean {
    const data = this.dataset();
    if (!data) return false;
    const parsed = fromCode(raw, data);
    if (!parsed) return false;
    this.pushHistory();
    this.plan.set(parsed);
    this.openId.set(null);
    this.selectedNodeId.set(null);
    this.tab.set('build');
    this.showToast(this.i18n.t('atlas.imported'));
    return true;
  }

  save(rawName: string, asNew: boolean): boolean {
    const name = cleanName(rawName);
    if (!name) return false;
    const list = this.saved();
    const editing = !asNew ? this.openSaved() : null;
    if (!editing && list.length >= ATLAS_SAVED_MAX) return false;

    const id = editing ? editing.id : `ap-${Date.now().toString(36)}`;
    const nextPlan: AtlasPlan = { ...this.plan(), name };
    const entry: SavedAtlasPlan = { id, name, code: toCode(nextPlan) };
    const nextList = editing ? list.map((x) => (x.id === id ? entry : x)) : [entry, ...list];

    this.plan.set(nextPlan);
    this.openId.set(id);
    void this.cfg.update((x) => ({
      ...x,
      atlas: { ...(x.atlas ?? { current: null, saved: [] }), current: entry, saved: nextList },
    }));
    this.showToast(this.i18n.t('atlas.savedToast', { name }));
    return true;
  }

  openSavedPlan(entry: SavedAtlasPlan): void {
    const data = this.dataset();
    if (!data) return;
    const parsed = fromCode(entry.code, data);
    if (!parsed) return;
    this.pushHistory();
    this.plan.set({ ...parsed, name: entry.name });
    this.openId.set(entry.id);
    this.selectedNodeId.set(null);
    this.tab.set('build');
  }

  deleteSavedPlan(id: string): void {
    const nextList = this.saved().filter((x) => x.id !== id);
    if (this.openId() === id) this.openId.set(null);
    void this.cfg.update((x) => ({
      ...x,
      atlas: { ...(x.atlas ?? { current: null, saved: [] }), saved: nextList },
    }));
  }

  presetSpecs(): readonly AtlasPresetSpec[] {
    return ATLAS_PRESETS;
  }
}
