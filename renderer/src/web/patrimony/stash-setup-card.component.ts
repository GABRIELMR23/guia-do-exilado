import { AfterViewInit, ChangeDetectionStrategy, Component, ElementRef, OnDestroy, computed, inject, signal } from '@angular/core';
import type { StashSetupAction, StashSetupCard } from '../../../../ipc/types';
import { bridge } from '../background/bridge';
import { I18n, TPipe } from '../i18n/i18n';
import { IconComponent } from '../ui/icon.component';
import { OverlayHeroComponent } from '../ui/overlay-hero.component';

// One picture per stash, in the order of the card.
const PICS = ['abyss-preserved-cranium', 'breach-breachstone', 'currency-divine', 'fragments-simulacrum', 'essences-perfect-essence-of-the-body', 'expedition-expedition-logbook', 'fragments-kulemaks-invitation', 'ritual-omen-of-light', 'runes-greater-desert-rune', 'lineagesupportgems-kulemaks-dominion'];

// Card over the game that sets up the stashes, one at a time. It never takes focus. Browser test: #/stash-setup-card?demo=1.
@Component({
  selector: 'app-stash-setup-card',
  imports: [TPipe, IconComponent, OverlayHeroComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './stash-setup-card.component.html',
  styleUrl: './stash-setup-card.component.scss',
})
export class StashSetupCardComponent implements AfterViewInit, OnDestroy {
  private host = inject<ElementRef<HTMLElement>>(ElementRef);
  private i18n = inject(I18n);

  protected readonly card = signal<StashSetupCard | null>(null);
  protected readonly rows = computed(() => (this.card()?.stashes ?? []).map((s, i) => ({ ...s, pic: `icons/ninja/${PICS[i]}.png` })));
  protected readonly cur = computed(() => this.rows()[this.card()?.index ?? 0] ?? null);
  protected readonly missing = computed(() => this.rows().some((s) => !s.status));
  protected readonly problem = computed(() => {
    const p = this.card()?.problem;
    if (!p) return '';
    if (p.code === 'wait') return this.i18n.t('setup.wait', { s: p.retry });
    return this.i18n.t(p.code === 'login' ? 'setup.login' : 'setup.failed');
  });

  private readonly off = bridge.stashSetup.onCard((c) => this.card.set(c));
  private ro: ResizeObserver | null = null;

  constructor() {
    document.body.classList.add('hud-mode');
  }

  ngAfterViewInit(): void {
    this.ro = new ResizeObserver(() => {
      const r = (this.host.nativeElement.querySelector('.setup-card') ?? this.host.nativeElement).getBoundingClientRect();
      bridge.stashSetup.size(Math.ceil(r.width) + 8, Math.ceil(r.height) + 8);
    });
    this.ro.observe(this.host.nativeElement);
  }

  ngOnDestroy(): void {
    this.off();
    this.ro?.disconnect();
  }

  protected act(action: StashSetupAction): void {
    bridge.stashSetup.act(action);
  }

  protected dragStart(): void {
    bridge.stashSetup.dragStart();
  }

  protected dragEnd(): void {
    bridge.stashSetup.dragEnd();
  }
}
