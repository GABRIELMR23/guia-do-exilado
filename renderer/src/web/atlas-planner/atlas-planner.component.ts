import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { ModalComponent } from '../ui/modal.component';
import { SlideIndicatorDirective } from '../ui/slide-indicator.directive';
import { AtlasBonusesComponent } from './atlas-bonuses.component';
import { AtlasCanvasComponent } from './atlas-canvas.component';
import { NAME_MAX, STAGE_LABEL_MAX } from './atlas-codec';
import { choiceStats, diffStage, nodeName, nodeStats, totalPointsOf } from './atlas-engine';
import { ATLAS_SAVED_MAX, AtlasStore, type AtlasTab } from './atlas.store';
import type { AtlasNode, AtlasStage, AtlasTreeId } from './atlas-types';

const TABS: readonly { readonly id: AtlasTab; readonly icon: string }[] = [
  { id: 'build', icon: 'branch' },
  { id: 'presets', icon: 'layers' },
  { id: 'summary', icon: 'list' },
];

const ATLAS_TREES: readonly AtlasTreeId[] = ['atlas', 'breach', 'delirium', 'expedition', 'ritual', 'abyss', 'incursion'];
const GENESIS_TREES: readonly AtlasTreeId[] = ['genesis-currency', 'genesis-amulets', 'genesis-rings', 'genesis-belts'];

@Component({
  selector: 'app-atlas-planner',
  imports: [TPipe, IconComponent, ModalComponent, SlideIndicatorDirective, AtlasCanvasComponent, AtlasBonusesComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './atlas-planner.component.html',
  styleUrl: './atlas-planner.component.scss',
})
export class AtlasPlannerComponent {
  protected readonly store = inject(AtlasStore);
  protected readonly tabs = TABS;
  protected readonly atlasTrees = ATLAS_TREES;
  protected readonly genesisTrees = GENESIS_TREES;
  protected readonly nameMax = NAME_MAX;
  protected readonly stageLabelMax = STAGE_LABEL_MAX;
  protected readonly savedMax = ATLAS_SAVED_MAX;

  protected readonly dialog = signal<'save' | 'import' | null>(null);
  protected readonly nameInput = signal('');
  protected readonly importInput = signal('');
  protected readonly badImport = signal(false);

  protected readonly stageSummaries = computed(() => {
    const plan = this.store.plan();
    const byId = this.store.treesById();
    const pt = this.store.usePt();
    return plan.stages.map((st, idx) => {
      const prev = idx > 0 ? plan.stages[idx - 1] : null;
      const entries: { treeId: AtlasTreeId; added: { name: string; kind: string; choice?: string }[] }[] = [];
      for (const tid of [...ATLAS_TREES, ...GENESIS_TREES]) {
        const currNodes = st.trees[tid]?.nodes ?? [];
        const prevNodes = prev?.trees[tid]?.nodes ?? [];
        if (!currNodes.length) continue;
        const diff = diffStage(prevNodes, currNodes);
        const tree = byId.get(tid);
        if (!tree) continue;
        const nodeMap = new Map(tree.nodes.map((n) => [n.id, n]));
        const added = [...diff.added]
          .map((id) => nodeMap.get(id))
          .filter((n): n is AtlasNode => !!n && n.kind !== 'small')
          .map((n) => ({
            name: nodeName(n, pt),
            kind: n.kind,
            ...(n.choices?.length ? { choice: choiceStats(n, st.trees[tid]?.choices[String(n.id)], pt).join(' · ') } : {}),
          }));
        if (added.length || diff.added.size) entries.push({ treeId: tid, added });
      }
      return { stage: st, index: idx, points: totalPointsOf(st), entries };
    });
  });

  protected stagePoints(st: AtlasStage): number {
    return totalPointsOf(st);
  }

  protected nodeTitle(n: AtlasNode): string {
    return nodeName(n, this.store.usePt());
  }

  protected nodeLines(n: AtlasNode): readonly string[] {
    return nodeStats(n, this.store.usePt());
  }

  protected choiceLine(n: AtlasNode, choiceId: number): string {
    return choiceStats(n, choiceId, this.store.usePt()).join(' · ');
  }

  protected isAllocated(id: number): boolean {
    return this.store.activeAlloc().nodes.includes(id);
  }

  protected selectedChoiceOf(n: AtlasNode): number | null {
    const cid = this.store.activeAlloc().choices[String(n.id)];
    return cid ?? n.choices?.[0]?.id ?? null;
  }

  protected maxPointsOf(tid: AtlasTreeId): number {
    return this.store.treesById().get(tid)?.maxPoints ?? 0;
  }

  protected openSave(): void {
    this.nameInput.set(this.store.openSaved()?.name ?? this.store.plan().name);
    this.dialog.set('save');
  }

  protected save(asNew: boolean): void {
    if (this.store.save(this.nameInput(), asNew)) this.dialog.set(null);
  }

  protected openImport(): void {
    this.importInput.set('');
    this.badImport.set(false);
    this.dialog.set('import');
  }

  protected doImport(): void {
    if (this.store.importCode(this.importInput())) this.dialog.set(null);
    else this.badImport.set(true);
  }

  protected typed(ev: Event): string {
    return (ev.target as HTMLInputElement | HTMLTextAreaElement).value;
  }
}
