import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { TPipe } from '../i18n/i18n';
import type { AtlasBonusRow } from './atlas-types';

@Component({
  selector: 'app-atlas-bonuses',
  imports: [TPipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (r of rows(); track r.key) {
      <div [class.choice]="r.isChoice" [class.added]="r.isNew || (r.delta && r.delta > 0)">
        <span class="txt">{{ r.text }}</span>
        @if (r.isNew) {
          <em class="tag new">{{ 'atlas.bonus.new' | t }}</em>
        } @else if (r.delta) {
          <em class="tag" [class.down]="r.delta < 0">{{ r.delta > 0 ? '+' : '' }}{{ r.delta }}</em>
        }
        @if (r.isChoice) {
          <em class="tag pick">{{ 'atlas.bonus.choice' | t }}</em>
        }
      </div>
    } @empty {
      <p class="empty">{{ 'atlas.bonuses.none' | t }}</p>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: var(--fs-sm);
    }
    div {
      display: flex;
      align-items: baseline;
      gap: 8px;
      padding: 4px 6px;
      border-radius: 6px;
      border-bottom: 1px solid rgba(255, 220, 180, 0.06);
      background: rgba(255, 255, 255, 0.015);
      &.choice {
        background: rgba(229, 184, 105, 0.07);
        border-color: rgba(229, 184, 105, 0.18);
      }
      &.added {
        background: rgba(74, 222, 128, 0.07);
        border-color: rgba(74, 222, 128, 0.2);
      }
    }
    .txt {
      flex: 1;
      color: var(--text-2);
      line-height: 1.35;
    }
    .tag {
      flex-shrink: 0;
      font-style: normal;
      font-size: var(--fs-xs);
      font-weight: 600;
      padding: 1px 6px;
      border-radius: 999px;
      color: var(--ok);
      background: rgba(74, 222, 128, 0.14);
      &.down {
        color: #ff9d8f;
        background: rgba(255, 157, 143, 0.14);
      }
      &.pick {
        color: #ffd9ae;
        background: rgba(229, 184, 105, 0.16);
      }
    }
    .empty {
      margin: 0;
      color: var(--muted);
      font-size: var(--fs-xs);
    }
  `,
})
export class AtlasBonusesComponent {
  readonly rows = input.required<readonly AtlasBonusRow[]>();
}
