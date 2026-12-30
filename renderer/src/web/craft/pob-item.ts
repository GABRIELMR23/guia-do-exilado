// A Path of Building item in the text the game copies, so the simulator opens it like any other item. Pure.
import { parseItem } from '../../parser/item-parser';
import { dataFor, essenceRow, tierMap, tierOf } from './craft-engine';
import { importItem, type ImportResult } from './craft-import';
import type { CraftBase, CraftClassData, CraftRow } from './craft-types';

const TAGS = /^(?:\{[^}]*\}\s*)+/;
const RANGE = /([+-]?)\((-?\d+(?:\.\d+)?)[-–—](-?\d+(?:\.\d+)?)\)/g;
const NUMBER = /([+-]?)(?:\((-?\d+(?:\.\d+)?)[-–—](-?\d+(?:\.\d+)?)\)|(\d+(?:\.\d+)?))/g;
const FLAG = /^(?:Twice )?Corrupted$|^Mirrored$|^Sanctified$/;
const SIDE_MAX = 3;
// A modifier that matches nothing costs more than any difference in the rolls.
const LOST = 1000;

type Origin = '' | 'Desecrated ' | 'Fractured ' | 'Crafted ';
// Tag PoB writes on the line, word the game writes in the header.
const ORIGIN: readonly (readonly [string, Origin])[] = [
  ['{desecrated}', 'Desecrated '],
  ['{fractured}', 'Fractured '],
  ['{crafted}', 'Crafted '],
];

export interface Opened {
  d: CraftClassData;
  r: ImportResult;
}

interface Line {
  tags: string;
  text: string;
}

interface Known {
  row: CraftRow;
  origin: Origin;
  ranges: (readonly [number, number])[];
}

interface Match {
  lines: Line[];
  known: Known | null;
  values: number[];
  off: number;
}

export const isPobItem = (raw: string): boolean => /^Rarity: /.test(raw);

const linesOf = (raw: string): string[] =>
  raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

const decimals = (n: string): number => n.split('.')[1]?.length ?? 0;

// "{range:1}(170-179)% increased" is the roll at the top of its range, 179.
function readLine(line: string): Line {
  const tags = TAGS.exec(line)?.[0] ?? '';
  const shares = (/\{range:([^}]*)\}/.exec(tags)?.[1] ?? '').split(',').filter(Boolean).map(Number);
  let i = 0;
  const text = line.slice(tags.length).replace(RANGE, (_, sign: string, low: string, high: string) => {
    const share = shares[i++] ?? shares.at(-1) ?? 0.5;
    const value = Number(low) + share * (Number(high) - Number(low));
    return `${sign}${value.toFixed(Math.max(decimals(low), decimals(high)))}`.replace('+-', '-');
  });
  return { tags, text };
}

const keyOf = (text: string): string => text.replace(NUMBER, '#');
const rangesOf = (text: string): (readonly [number, number])[] =>
  [...text.matchAll(NUMBER)].map(([, sign, low, high, fixed]) => {
    const by = sign === '-' ? -1 : 1;
    const ends = fixed === undefined ? [Number(low) * by, Number(high) * by] : [Number(fixed) * by, Number(fixed) * by];
    return [Math.min(...ends), Math.max(...ends)] as const;
  });

// The rows importItem looks at, by their text without the numbers.
function rowsByText(data: CraftClassData): Map<string, Known[]> {
  const out = new Map<string, Known[]>();
  const add = (rows: readonly CraftRow[], origin: Origin): void => {
    for (const row of rows) {
      const key = keyOf(row.en);
      out.set(key, [...(out.get(key) ?? []), { row, origin, ranges: rangesOf(row.en) }]);
    }
  };
  add(data.mods, '');
  add(data.desecrated, 'Desecrated ');
  add(data.essences.map((r) => essenceRow(r, data)), 'Crafted ');
  return out;
}

const distance = (v: number, [low, high]: readonly [number, number]): number => (v < low ? low - v : v > high ? v - high : 0) / Math.max(1, Math.abs(high));

// Every row these lines can be, the closest first; the tags PoB wrote decide the side and the origin.
function matches(lines: Line[], rows: Map<string, Known[]>): Match[] {
  const text = lines.map((l) => l.text).join('\n');
  const values = rangesOf(text).map(([v]) => v);
  const { tags } = lines[0];
  const gen = tags.includes('{prefix}') ? 1 : tags.includes('{suffix}') ? 2 : 0;
  const wanted = ORIGIN.find(([tag]) => tags.includes(tag))?.[1] ?? '';
  return (rows.get(keyOf(text)) ?? [])
    .filter((k) => !gen || k.row.gen === gen)
    .map((known) => ({ lines, known, values, off: known.ranges.reduce((sum, r, i) => sum + distance(values[i], r), 0) + (known.origin === wanted ? 0 : 0.01) }))
    .sort((a, b) => a.off - b.off);
}

// PoB splits a modifier of two lines and older codes do not say the side: tries the ways to read the item and keeps the closest one.
function readMods(lines: readonly Line[], data: CraftClassData): Match[] {
  const rows = rowsByText(data);
  let best: Match[] = [];
  let bestCost = Infinity;
  const search = (left: readonly Line[], done: Match[], cost: number): void => {
    if (cost >= bestCost) return;
    const [first, ...rest] = left;
    if (!first) {
      best = done;
      bestCost = cost;
      return;
    }
    const fits = (m: Match): boolean => {
      const row = m.known!.row;
      return !done.some((d) => d.known?.row.fam === row.fam) && done.filter((d) => d.known?.row.gen === row.gen).length < SIDE_MAX;
    };
    const next = (options: Match[], after: readonly Line[]): void => {
      // Rows of the same family and side only differ in the tier: the closest one stands for them.
      const seen = new Set<string>();
      for (const m of options) {
        const id = `${m.known!.row.fam}|${m.known!.row.gen}`;
        if (seen.has(id) || !fits(m)) continue;
        seen.add(id);
        search(after, [...done, m], cost + m.off);
      }
    };
    next(matches([first], rows), rest);
    rest.forEach((other, i) => {
      const after = rest.filter((_, j) => j !== i);
      next(matches([first, other], rows), after);
      next(matches([other, first], rows), after);
    });
    search(rest, [...done, { lines: [first], known: null, values: [], off: LOST }], cost + LOST);
  };
  search(lines, [], 0);
  return best;
}

function modText({ lines, known, values }: Match, tiers: Map<string, number>): string {
  const { tags, text } = lines[0];
  const origin = ORIGIN.find(([tag]) => tags.includes(tag))?.[1] ?? known?.origin ?? '';
  const side = known ? known.row.gen === 1 : !tags.includes('{suffix}');
  let i = 0;
  // Written on the row's own text, so its range (and the tier) comes along.
  const shown = known
    ? known.row.en.replace(NUMBER, (whole, sign: string, low?: string, high?: string) => {
        const at = i++;
        if (low === undefined || high === undefined) return whole;
        const [min, max] = known.ranges[at];
        const value = Math.max(min, Math.min(max, values[at]));
        return `${sign === '+' && value >= 0 ? '+' : ''}${value}(${min}-${max})`;
      })
    : text;
  // A row of fixed numbers is only told apart by its tier.
  const tier = known ? ` (Tier: ${tierOf(tiers, known.row)})` : '';
  return `{ ${origin}${side ? 'Prefix' : 'Suffix'} Modifier ""${tier} }\n${shown}`;
}

function baseOf([rarity, name = '', base = '']: readonly string[], data: CraftClassData): CraftBase | undefined {
  if (/RARE/i.test(rarity)) return data.bases.find((b) => b.name === base);
  // A magic item has its base inside its name; the longest that fits, as "Ring" is in many.
  return data.bases.filter((b) => ` ${name} `.includes(` ${b.name} `)).sort((a, b) => b.name.length - a.name.length)[0];
}

// '' when this class does not have the item's base.
function pobToGameText(raw: string, data: CraftClassData): string {
  const lines = linesOf(raw);
  const base = baseOf(lines, data);
  if (!base) return '';
  const rarity = /^Rarity: (\w+)/.exec(lines[0])?.[1].toLowerCase() ?? 'normal';
  const field = (name: string): string => lines.find((l) => l.startsWith(`${name}: `))?.slice(name.length + 2) ?? '';
  const at = lines.findIndex((l) => /^Implicits: \d/.test(l));
  const count = at < 0 ? 0 : Number(/\d+/.exec(lines[at])![0]);
  const after = at < 0 ? [] : lines.slice(at + 1);
  const implicits = after.slice(0, count).map(readLine).filter((l) => !/\{(?:rune|enchant)\}/.test(l.tags));
  const tiers = tierMap(dataFor(data, base));
  const mods = readMods(after.slice(count).filter((l) => !FLAG.test(l)).map(readLine), data);
  const sections = [
    [`Item Class: ${data.title.en}`, `Rarity: ${rarity[0].toUpperCase()}${rarity.slice(1)}`, ...(rarity === 'rare' ? [lines[1]] : []), base.name].join('\n'),
    field('Sockets') && `Sockets: ${field('Sockets')}`,
    `Item Level: ${field('Item Level') || 82}`,
    implicits.map((l) => `{ Implicit Modifier }\n${l.text}`).join('\n'),
    mods.map((m) => modText(m, tiers)).join('\n'),
    ...lines.filter((l) => FLAG.test(l)),
  ];
  return sections.filter(Boolean).join('\n--------\n');
}

// The class with the item's base; of several, the longest base name (magic items) and then the one that keeps the most modifiers.
export function openPobItem(raw: string, classes: readonly CraftClassData[]): Opened | null {
  const found = classes.flatMap((d) => {
    const p = parseItem(pobToGameText(raw, d));
    const r = p && importItem(p, d);
    return r ? [{ d, r }] : [];
  });
  return found.sort((a, b) => b.r.item.base.name.length - a.r.item.base.name.length || a.r.missed - b.r.missed || a.r.off - b.r.off)[0] ?? null;
}
