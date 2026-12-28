import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  computed,
  effect,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { nodeName, nodeStats, choiceStats } from './atlas-engine';
import { AtlasStore } from './atlas.store';
import type { AtlasNode, AtlasNodeKind } from './atlas-types';

const RADIUS: Readonly<Record<AtlasNodeKind, number>> = {
  small: 44,
  notable: 66,
  keystone: 90,
  start: 76,
};

@Component({
  selector: 'app-atlas-canvas',
  imports: [TPipe, IconComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="stage-wrap">
      <canvas
        #cv
        (pointerdown)="onDown($event)"
        (pointermove)="onMove($event)"
        (pointerup)="onUp($event)"
        (pointerleave)="onLeave()"
        (wheel)="onWheel($event)"
      ></canvas>

      <div class="zoom-bar">
        <button type="button" class="icon-btn" [attr.title]="'atlas.zoomIn' | t" [attr.aria-label]="'atlas.zoomIn' | t" (click)="zoomBy(1.25)">
          <app-icon name="plus" [size]="15" />
        </button>
        <button type="button" class="icon-btn" [attr.title]="'atlas.zoomOut' | t" [attr.aria-label]="'atlas.zoomOut' | t" (click)="zoomBy(0.8)">
          <span class="minus">−</span>
        </button>
        <button type="button" class="btn small" (click)="fitView()">{{ 'atlas.fit' | t }}</button>
      </div>

      <div class="legend">
        <span><i class="dot kept"></i>{{ 'atlas.legend.kept' | t }}</span>
        @if (store.prevStage()) {
          <span><i class="dot added"></i>{{ 'atlas.legend.added' | t }}</span>
        }
        <span><i class="dot choice"></i>{{ 'atlas.legend.choice' | t }}</span>
      </div>

      @if (tooltipNode(); as tn) {
        <div class="tip" [style.left.px]="tipPos().x" [style.top.px]="tipPos().y">
          <div class="tip-head">
            <strong>{{ displayName(tn) }}</strong>
            <span class="kind">{{ 'atlas.kind.' + tn.kind | t }}</span>
          </div>
          @for (s of displayStats(tn); track s) {
            <p>{{ s }}</p>
          }
          @if (tn.choices?.length) {
            <p class="tip-pick">{{ chosenSummary(tn) }}</p>
          }
          @if (hoverHint(); as hint) {
            <p class="tip-hint" [class.drop]="hint.drop">{{ hint.text }}</p>
          }
        </div>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex: 1;
      min-height: 0;
      min-width: 0;
    }
    .stage-wrap {
      position: relative;
      flex: 1;
      min-height: 360px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: radial-gradient(circle at 50% 45%, #1d1822 0%, #100e14 70%, #0b0a0e 100%);
      overflow: hidden;
      user-select: none;
    }
    canvas {
      display: block;
      width: 100%;
      height: 100%;
      cursor: grab;
      &:active {
        cursor: grabbing;
      }
    }
    .zoom-bar {
      position: absolute;
      top: 10px;
      right: 10px;
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 4px;
      border-radius: 8px;
      background: rgba(15, 13, 20, 0.86);
      border: 1px solid var(--border);
    }
    .minus {
      font-size: 16px;
      line-height: 1;
    }
    .legend {
      position: absolute;
      left: 10px;
      bottom: 10px;
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
      padding: 5px 10px;
      border-radius: 8px;
      background: rgba(15, 13, 20, 0.86);
      border: 1px solid var(--border);
      font-size: var(--fs-xs);
      color: var(--text-2);
      span {
        display: inline-flex;
        align-items: center;
        gap: 5px;
      }
      .dot {
        width: 9px;
        height: 9px;
        border-radius: 50%;
        display: inline-block;
        &.kept {
          background: #e5b869;
        }
        &.added {
          background: #4ade80;
        }
        &.choice {
          background: #c084fc;
        }
      }
    }
    .tip {
      position: absolute;
      pointer-events: none;
      max-width: 280px;
      padding: 8px 10px;
      border-radius: 8px;
      background: rgba(13, 11, 18, 0.96);
      border: 1px solid rgba(229, 184, 105, 0.45);
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
      z-index: 5;
      font-size: var(--fs-xs);
      color: var(--text-2);
      p {
        margin: 3px 0 0;
        line-height: 1.35;
      }
    }
    .tip-head {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
      strong {
        color: #ffd9ae;
        font-size: var(--fs-sm);
      }
      .kind {
        color: var(--muted);
        text-transform: uppercase;
        font-size: 10px;
        letter-spacing: 0.04em;
      }
    }
    .tip-pick {
      color: #d8b4fe;
      border-top: 1px solid rgba(255, 255, 255, 0.08);
      padding-top: 4px;
    }
    .tip-hint {
      color: #4ade80;
      font-weight: 600;
      &.drop {
        color: #ff9d8f;
      }
    }
  `,
})
export class AtlasCanvasComponent implements AfterViewInit, OnDestroy {
  protected readonly store = inject(AtlasStore);
  private readonly cvRef = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');

  private cam = { x: 0, y: 0, scale: 0.12 };
  private drag: { startX: number; startY: number; camX: number; camY: number; moved: boolean } | null = null;
  private ro: ResizeObserver | null = null;
  private lastTreeId = '';

  protected readonly tipPos = signal({ x: 16, y: 16 });
  protected readonly tooltipNode = computed<AtlasNode | null>(() => {
    const g = this.store.activeGraph();
    const hid = this.store.hoveredNodeId();
    return g && hid != null ? (g.byId.get(hid) ?? null) : null;
  });

  protected readonly hoverHint = computed<{ text: string; drop: boolean } | null>(() => {
    const pv = this.store.hoverPreview();
    if (pv.add.length) return { text: `+${pv.add.length} pt`, drop: false };
    if (pv.drop.length) return { text: `−${pv.drop.length} pt`, drop: true };
    return null;
  });

  constructor() {
    effect(() => {
      const tree = this.store.activeTree();
      // Read reactive signals so canvas repaints automatically on any change.
      this.store.activeAlloc();
      this.store.stageDiff();
      this.store.hoverPreview();
      this.store.selectedNodeId();
      this.store.hoveredNodeId();
      this.store.search();
      this.store.usePt();
      if (tree && tree.id !== this.lastTreeId) {
        this.lastTreeId = tree.id;
        queueMicrotask(() => this.fitView());
      } else {
        queueMicrotask(() => this.draw());
      }
    });
  }

  ngAfterViewInit(): void {
    const el = this.cvRef().nativeElement;
    this.ro = new ResizeObserver(() => {
      this.resizeCanvas();
      this.draw();
    });
    this.ro.observe(el);
    this.resizeCanvas();
    this.fitView();
  }

  ngOnDestroy(): void {
    this.ro?.disconnect();
  }

  protected displayName(n: AtlasNode): string {
    return nodeName(n, this.store.usePt());
  }

  protected displayStats(n: AtlasNode): readonly string[] {
    return nodeStats(n, this.store.usePt());
  }

  protected chosenSummary(n: AtlasNode): string {
    const cid = this.store.activeAlloc().choices[String(n.id)];
    const stats = choiceStats(n, cid, this.store.usePt());
    return stats.join(' · ');
  }

  private resizeCanvas(): void {
    const cv = this.cvRef().nativeElement;
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.floor(cv.clientWidth * dpr));
    const h = Math.max(1, Math.floor(cv.clientHeight * dpr));
    if (cv.width !== w || cv.height !== h) {
      cv.width = w;
      cv.height = h;
    }
  }

  fitView(): void {
    const tree = this.store.activeTree();
    const cv = this.cvRef().nativeElement;
    if (!tree || !cv.clientWidth || !cv.clientHeight) return;
    const pad = 260;
    const bw = Math.max(400, tree.bounds.maxX - tree.bounds.minX + pad * 2);
    const bh = Math.max(400, tree.bounds.maxY - tree.bounds.minY + pad * 2);
    const scale = Math.min(cv.clientWidth / bw, cv.clientHeight / bh);
    this.cam = {
      x: -(tree.bounds.minX + tree.bounds.maxX) / 2,
      y: -(tree.bounds.minY + tree.bounds.maxY) / 2,
      scale: Math.max(0.04, Math.min(0.45, scale)),
    };
    this.draw();
  }

  zoomBy(factor: number): void {
    this.cam = { ...this.cam, scale: Math.max(0.04, Math.min(0.6, this.cam.scale * factor)) };
    this.draw();
  }

  protected onWheel(ev: WheelEvent): void {
    ev.preventDefault();
    const cv = this.cvRef().nativeElement;
    const rect = cv.getBoundingClientRect();
    const mx = ev.clientX - rect.left - rect.width / 2;
    const my = ev.clientY - rect.top - rect.height / 2;
    const oldScale = this.cam.scale;
    const factor = ev.deltaY < 0 ? 1.15 : 0.87;
    const nextScale = Math.max(0.04, Math.min(0.6, oldScale * factor));
    const wx = mx / oldScale - this.cam.x;
    const wy = my / oldScale - this.cam.y;
    this.cam = {
      x: mx / nextScale - wx,
      y: my / nextScale - wy,
      scale: nextScale,
    };
    this.draw();
  }

  protected onDown(ev: PointerEvent): void {
    if (ev.button !== 0) return;
    const cv = this.cvRef().nativeElement;
    cv.setPointerCapture(ev.pointerId);
    this.drag = { startX: ev.clientX, startY: ev.clientY, camX: this.cam.x, camY: this.cam.y, moved: false };
  }

  protected onMove(ev: PointerEvent): void {
    const cv = this.cvRef().nativeElement;
    const rect = cv.getBoundingClientRect();
    const lx = ev.clientX - rect.left;
    const ly = ev.clientY - rect.top;

    if (this.drag) {
      const dx = ev.clientX - this.drag.startX;
      const dy = ev.clientY - this.drag.startY;
      if (Math.hypot(dx, dy) > 4) this.drag.moved = true;
      if (this.drag.moved) {
        this.cam = { ...this.cam, x: this.drag.camX + dx / this.cam.scale, y: this.drag.camY + dy / this.cam.scale };
        this.draw();
        return;
      }
    }

    const hit = this.hitTest(lx, ly, rect.width, rect.height);
    if (hit !== this.store.hoveredNodeId()) this.store.hoveredNodeId.set(hit);
    if (hit != null) {
      const tx = lx + 18 + 280 > rect.width ? Math.max(8, lx - 295) : lx + 16;
      const ty = ly + 14 + 140 > rect.height ? Math.max(8, ly - 130) : ly + 14;
      this.tipPos.set({ x: tx, y: ty });
    }
  }

  protected onUp(ev: PointerEvent): void {
    const d = this.drag;
    this.drag = null;
    if (!d || d.moved) return;
    const cv = this.cvRef().nativeElement;
    const rect = cv.getBoundingClientRect();
    const hit = this.hitTest(ev.clientX - rect.left, ev.clientY - rect.top, rect.width, rect.height);
    if (hit != null) this.store.clickNode(hit);
    else this.store.selectedNodeId.set(null);
  }

  protected onLeave(): void {
    this.drag = null;
    this.store.hoveredNodeId.set(null);
  }

  private hitTest(lx: number, ly: number, w: number, h: number): number | null {
    const tree = this.store.activeTree();
    if (!tree) return null;
    const wx = (lx - w / 2) / this.cam.scale - this.cam.x;
    const wy = (ly - h / 2) / this.cam.scale - this.cam.y;
    let best: number | null = null;
    let bestD = Infinity;
    for (const n of tree.nodes) {
      const r = RADIUS[n.kind] * 1.25;
      const d = Math.hypot(wx - n.x, wy - n.y);
      if (d <= r && d < bestD) {
        best = n.id;
        bestD = d;
      }
    }
    return best;
  }

  private draw(): void {
    const cv = this.cvRef().nativeElement;
    const ctx = cv.getContext('2d');
    const tree = this.store.activeTree();
    const g = this.store.activeGraph();
    if (!ctx || !tree || !g) return;

    const dpr = window.devicePixelRatio || 1;
    const w = cv.width / dpr;
    const h = cv.height / dpr;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    ctx.translate(w / 2, h / 2);
    ctx.scale(this.cam.scale, this.cam.scale);
    ctx.translate(this.cam.x, this.cam.y);

    const alloc = this.store.activeAlloc();
    const taken = new Set(alloc.nodes);
    const diff = this.store.stageDiff();
    const hasPrev = !!this.store.prevStage();
    const pv = this.store.hoverPreview();
    const addSet = new Set(pv.add);
    const dropSet = new Set(pv.drop);
    const sel = this.store.selectedNodeId();
    const hov = this.store.hoveredNodeId();
    const q = this.store.search().trim().toLowerCase();
    const pt = this.store.usePt();

    const isTakenOrStart = (id: number) => id === tree.start || taken.has(id);

    // 1. Edges
    for (const [a, b] of tree.edges) {
      const na = g.byId.get(a);
      const nb = g.byId.get(b);
      if (!na || !nb) continue;
      const bothActive = isTakenOrStart(a) && isTakenOrStart(b);
      const isPreviewAdd = (addSet.has(a) || addSet.has(b)) && (isTakenOrStart(a) || addSet.has(a)) && (isTakenOrStart(b) || addSet.has(b));
      const isPreviewDrop = bothActive && (dropSet.has(a) || dropSet.has(b));
      const isStageNew = hasPrev && bothActive && (diff.added.has(a) || diff.added.has(b));

      ctx.beginPath();
      ctx.moveTo(na.x, na.y);
      ctx.lineTo(nb.x, nb.y);
      ctx.setLineDash(isPreviewAdd ? [24, 16] : []);
      if (isPreviewDrop) {
        ctx.strokeStyle = 'rgba(248, 113, 113, 0.85)';
        ctx.lineWidth = 18;
      } else if (isStageNew) {
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 20;
      } else if (bothActive) {
        ctx.strokeStyle = '#e5b869';
        ctx.lineWidth = 18;
      } else if (isPreviewAdd) {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 16;
      } else {
        ctx.strokeStyle = 'rgba(180, 168, 200, 0.22)';
        ctx.lineWidth = 11;
      }
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // 2. Nodes
    for (const n of tree.nodes) {
      const r = RADIUS[n.kind];
      const active = isTakenOrStart(n.id);
      const isNew = hasPrev && diff.added.has(n.id);
      const isAdd = addSet.has(n.id);
      const isDrop = dropSet.has(n.id);
      const hasChoices = !!n.choices?.length;
      const matches =
        q.length >= 2 &&
        (nodeName(n, pt).toLowerCase().includes(q) ||
          n.name.toLowerCase().includes(q) ||
          nodeStats(n, pt).some((s) => s.toLowerCase().includes(q)));

      // Search halo
      if (matches) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 32, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.24)';
        ctx.fill();
        ctx.lineWidth = 10;
        ctx.strokeStyle = '#38bdf8';
        ctx.stroke();
      }

      // Node fill & stroke
      ctx.beginPath();
      if (n.kind === 'start') {
        ctx.moveTo(n.x, n.y - r);
        ctx.lineTo(n.x + r, n.y);
        ctx.lineTo(n.x, n.y + r);
        ctx.lineTo(n.x - r, n.y);
        ctx.closePath();
      } else if (n.kind === 'keystone') {
        for (let i = 0; i < 8; i++) {
          const ang = (Math.PI / 4) * i + Math.PI / 8;
          const px = n.x + Math.cos(ang) * r;
          const py = n.y + Math.sin(ang) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      } else {
        ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      }

      if (n.kind === 'start') {
        ctx.fillStyle = '#3b2c1a';
        ctx.strokeStyle = '#f5d08a';
        ctx.lineWidth = 14;
      } else if (isDrop) {
        ctx.fillStyle = '#4c1d24';
        ctx.strokeStyle = '#f87171';
        ctx.lineWidth = 14;
      } else if (isNew) {
        ctx.fillStyle = '#143825';
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 16;
      } else if (active) {
        ctx.fillStyle = hasChoices ? '#341f46' : '#3a2b17';
        ctx.strokeStyle = hasChoices ? '#d8b4fe' : '#e5b869';
        ctx.lineWidth = 14;
      } else if (isAdd) {
        ctx.fillStyle = '#312714';
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 13;
      } else {
        ctx.fillStyle = n.kind === 'small' ? '#1a1722' : '#211c2b';
        ctx.strokeStyle = hasChoices ? 'rgba(192, 132, 252, 0.55)' : n.kind === 'notable' ? 'rgba(229, 184, 105, 0.45)' : 'rgba(180, 168, 200, 0.35)';
        ctx.lineWidth = n.kind === 'small' ? 9 : 11;
      }
      ctx.fill();
      ctx.stroke();

      // Selected / hovered highlight ring
      if (n.id === sel || n.id === hov) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, r + 18, 0, Math.PI * 2);
        ctx.strokeStyle = n.id === sel ? '#ffffff' : 'rgba(255, 217, 174, 0.8)';
        ctx.lineWidth = 8;
        ctx.stroke();
      }

      // Multi-choice index badge on allocated keystones
      if (hasChoices && active && n.choices) {
        const chosenId = alloc.choices[String(n.id)];
        const idx = Math.max(0, n.choices.findIndex((c) => c.id === chosenId)) + 1;
        ctx.fillStyle = '#f5e1ff';
        ctx.font = `700 ${Math.round(r * 0.85)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(idx), n.x, n.y + 3);
      }

      // Draw readable labels for notables/keystones when zoomed in enough
      if (n.kind !== 'small' && n.kind !== 'start' && this.cam.scale >= 0.14) {
        const label = nodeName(n, pt);
        ctx.font = `600 ${Math.round(13 / this.cam.scale)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillStyle = active ? '#ffe8c2' : 'rgba(220, 214, 232, 0.72)';
        ctx.fillText(label.length > 26 ? label.slice(0, 25) + '…' : label, n.x, n.y + r + 14);
      }
    }

    ctx.restore();
  }
}
