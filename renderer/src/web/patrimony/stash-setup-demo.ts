// Browser test data for #/stash-setup-card?demo=1: the same steps, with Ritual never found at first.
import type { StashSetupAction, StashSetupCard } from '../../../../ipc/types';

const NAMES = ['Abyss', 'Breach', 'Currency', 'Delirium', 'Essence', 'Expedition', 'Fragment', 'Ritual', 'Runes', 'Gems'];
const BAD = 7;
const CHECK_MS = 2500;

export function demoSetup(send: (card: StashSetupCard) => void): (action: StashSetupAction) => void {
  let card: StashSetupCard = { phase: 'step', index: 0, copied: false, problem: null, stashes: NAMES.map((name, i) => ({ name, code: `~price 99 waystone-${i + 1}`, status: '' })) };
  let fixed = false;
  const set = (patch: Partial<StashSetupCard>): void => send((card = { ...card, copied: false, ...patch }));
  const leave = (status: '' | 'skipped'): void => {
    const stashes = card.stashes.map((s, i) => (i === card.index ? { ...s, status } : s));
    set(card.index < NAMES.length - 1 ? { stashes, index: card.index + 1 } : { stashes, phase: 'travel' });
  };
  setTimeout(() => set({}), 0);
  return (action) => {
    if (action === 'copy') set({ copied: true });
    else if (action === 'next') leave('');
    else if (action === 'skip') leave('skipped');
    else if (action === 'prev') set(card.phase === 'step' ? { index: Math.max(0, card.index - 1) } : { phase: 'step' });
    else if (action === 'fix') set({ phase: 'step', index: BAD });
    else if (action === 'check') {
      set({ phase: 'check' });
      setTimeout(() => {
        if (card.phase === 'check') set({ phase: 'result', stashes: card.stashes.map((s, i) => (s.status === 'skipped' || (i === BAD && !fixed) ? s : { ...s, status: 'found' })) });
        fixed = true;
      }, CHECK_MS);
    } else set({ phase: 'step', index: 0 });
  };
}
