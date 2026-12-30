// Usage: npm run test:guide-layout
// How the text of a guide becomes the reading screen: strategies, sections, steps, tips and searches, without losing a word.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, installTsHarness } from './fixtures/test-harness.mjs';

installTsHarness();
const { isEmptyStep, nextStep, pagesOf, partsOf, raisedBlock, searchesOf, sectionsOf, stepNumber, withStep, withoutBlock } = await import('../renderer/src/web/guides/guide-layout.ts');
const { blankPart, followed, movedBlock, unevenChapter, untranslated } = await import('../renderer/src/web/submissions/content-blocks.ts');
const { chaptersOf } = await import('../renderer/src/web/submissions/paste-text.ts');
const p = (text) => ({ t: 'p', text });
const code = (pattern) => ({ t: 'code', label: 'x', pattern });
const kinds = (blocks) => partsOf(blocks).map((x) => x.t);

// Strategies.
assert.deepEqual(pagesOf([{ title: 'Baixo: Tablets' }, { title: 'Baixo: como fazer' }, { title: 'Alto: Tablets' }, { title: 'Alto: como fazer' }]), [
  { title: 'Baixo', items: [{ at: 0, title: 'Tablets' }, { at: 1, title: 'Como fazer' }] },
  { title: 'Alto', items: [{ at: 2, title: 'Tablets' }, { at: 3, title: 'Como fazer' }] },
]);
assert.deepEqual(pagesOf([{ title: 'Filtro: o que é' }, { title: 'Como usar' }]).map((x) => [x.title, x.items[0].title]), [['', 'Filtro: o que é'], ['', 'Como usar']], 'nome usado uma vez só é título');
assert.deepEqual(pagesOf([]), []);

// Steps: as the author writes, as typed by hand and as pasted.
for (const [a, b] of [['**1.** um', '**2.** dois'], ['1. um', '2. dois'], ['1) um', '2) dois']]) assert.deepEqual(partsOf([p(a), p(b)]), [{ t: 'steps', from: 1, items: ['um', 'dois'] }]);
assert.deepEqual(kinds([p('1. um'), p('2. dois'), p('1. outro'), p('2. mais')]), ['steps', 'steps'], 'outro "1." começa outra lista');
assert.deepEqual(kinds([p('1. um'), p('3. tres'), p('3. tres')]), ['p', 'p', 'p'], 'o número escrito não muda');
assert.deepEqual(kinds([p('1. sozinho')]), ['p']);
assert.deepEqual(kinds([p('1.500 de Tribute'), p('2.000 de Tribute')]), ['p', 'p'], 'número não é passo');

// Tips, names and lists.
assert.deepEqual(partsOf([p('**Mais barato:** duas quaisquer.'), p('**Mais fácil**: só duas.')]), [{ t: 'tips', items: [{ name: 'Mais barato', text: 'Duas quaisquer.' }, { name: 'Mais fácil', text: 'Só duas.' }] }]);
assert.deepEqual(partsOf([p('**A**, **B** e **C**.')]), [{ t: 'names', items: ['A', 'B', 'C'] }]);
assert.deepEqual(kinds([p('**A**, **B** e **C** valem muito.')]), ['p'], 'frase continua frase');
assert.deepEqual(kinds([p('**A** ou **B** ou **C**.')]), ['p'], 'escolher um não é a lista inteira');
assert.deepEqual(kinds([p('• um'), p('• dois'), p('fim')]), ['list', 'p']);

// Searches and the button to the Regex screen.
const regex = { t: 'goto', label: 'g', route: '/regex?type=tablet' };
assert.deepEqual(partsOf([code('a'), code('b'), regex, p('x')]).map((x) => [x.t, x.route]), [['search', '/regex?type=tablet'], ['search', '/regex?type=tablet'], ['p', undefined]]);
assert.deepEqual(kinds([code('a'), { ...regex, route: '/filtro' }]), ['search', 'goto']);
assert.deepEqual(kinds([code('a')]), ['search']);
assert.equal(searchesOf([{ blocks: [code('a'), code('b')] }, { blocks: [code('a')] }]).length, 2, 'a mesma busca aparece uma vez');

assert.deepEqual(sectionsOf([p('x'), { t: 'h', text: 'T' }, p('y')]).map((s) => [s.title, s.parts.length]), [['', 1], ['T', 1]]);
assert.deepEqual(sectionsOf([{ t: 'h', text: 'T' }]), [{ title: 'T', parts: [] }]);

assert.equal(searchesOf([{ blocks: [code('a')] }, { blocks: [{ ...code('a'), note: 'outra' }] }]).length, 2, 'nota diferente é outra busca');
assert.deepEqual(searchesOf([{ blocks: [code('a')] }, { blocks: [code('a'), regex] }]).map((s) => s.route), ['/regex?type=tablet'], 'o botão não se perde');

// Editor: moved and deleted steps.
const texts = (l) => l.map((b) => b.text);
const four = [p('1. a'), p('2. b'), p('meio'), p('**3.** c'), p('4. d')];
assert.deepEqual(texts(withoutBlock(four, 0)), ['1. b', 'meio', '**3.** c', '4. d']);
assert.deepEqual(texts(withoutBlock(four, 2)), ['1. a', '2. b', '**3.** c', '4. d'], 'lista continuada não muda');
assert.deepEqual(texts(withoutBlock(four, 3)), ['1. a', '2. b', 'meio', '3. d']);
assert.deepEqual(texts(raisedBlock(four, 1)), ['1. b', '2. a', 'meio', '**3.** c', '4. d']);
assert.deepEqual(texts(raisedBlock(four, 2)), ['1. a', 'meio', '2. b', '**3.** c', '4. d']);
assert.deepEqual([p('3. '), p('**2.**'), p('1.500 de x'), undefined].map(stepNumber), [3, 2, 0, 0], 'passo ainda vazio');

assert.deepEqual(texts(raisedBlock([p('1. a'), p('2. b'), p('meio'), p('1. c'), p('2. d')], 3)), ['1. a', '2. b', '3. c', 'meio', '1. d'], 'o começo de uma lista entra na de cima');

assert.deepEqual(texts(withStep([p('1. a'), p('2. b'), p('')])), ['1. a', '2. b', '3. '], 'o texto vazio dá lugar ao passo sem recomeçar a conta');
assert.deepEqual(texts(withStep([p('')])), ['1. ']);

// The translated language loses the same step and is numbered again.
const chap = (blocks) => ({ title: '', desc: '', about: [], chapters: [{ title: 'x', intro: '', blocks }] });
const [um, dois, tres] = [p('1. um'), p('2. dois'), p('3. tres')];
const other = followed(chap([p('1. um'), p('2. two'), p('3. three')]), chap([um, dois, tres]), chap(withoutBlock([um, dois, tres], 0)));
assert.deepEqual(texts(other.chapters[0].blocks), ['1. two', '2. three']);

// An image or a notice in the middle does not end a list; a text or a subtitle does.
const pic = { t: 'image', src: 'a' };
assert.deepEqual([[p('1. a'), p('2. b'), pic], [p('1. a'), p('x')], [p('1. a'), { t: 'h', text: 'T' }], [pic], []].map(nextStep), [3, 1, 1, 1, 1]);
assert.deepEqual(partsOf([p('1. a'), pic, p('2. b')]).map((x) => [x.t, x.from]), [['steps', 1], ['image', undefined], ['steps', 2]]);
assert.deepEqual(withoutBlock([p('1. a'), p('2. b'), pic, p('3. c')], 0).map((b) => b.text ?? b.t), ['1. b', 'image', '2. c']);

// Moved in both languages, translated or not.
const both = { kind: 'guide', lang: 'pt-BR', ...chap([um, dois, tres]), other: chap([p('1. one'), p('2. dois'), p('3. three')]) };
for (const lang of ['pt-BR', 'en']) {
  const now = movedBlock(both, lang, 0, 2);
  assert.deepEqual([texts(now.chapters[0].blocks), texts(now.other.chapters[0].blocks)], [['1. um', '2. tres', '3. dois'], ['1. one', '2. three', '3. dois']]);
}
const uneven = { ...both, other: chap([p('1. one'), p('2. two')]) };
assert.deepEqual(Object.keys(movedBlock(uneven, 'pt-BR', 0, 1)), ['chapters'], 'sem par, só o idioma da tela');
assert.deepEqual([unevenChapter(both), unevenChapter(uneven), unevenChapter({ ...both, other: undefined })], [0, 1, 0]);

// Left empty, and names that are the same in both languages.
assert.deepEqual(['2. ', '**2.**', '2. a', '1.500'].map((x) => isEmptyStep(p(x))), [true, true, false, false]);
assert.equal(blankPart({ ...both, other: chap([um, p('2. '), tres]) }), 'other:block:1:2');
assert.equal(blankPart({ ...both, other: undefined, ...chap([um, { t: 'table', head: ['', ''], rows: [['', ' ']] }]) }), 'block:1:2');
assert.equal(blankPart(both), '');
const items = p('**Abyss Tablet**, **Breach Tablet**, **Ritual Tablet**');
assert.equal(untranslated({ ...both, ...chap([items]), desc: 'a', other: { ...chap([items]), desc: 'b' } }), '');

// Nothing is lost in the guides that exist.
const words = (v) => (typeof v === 'string' ? v.toLowerCase().match(/[\p{L}\p{N}%#]+/gu) ?? [] : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (['t', 'route'].includes(k) ? [] : words(x))) : []);
// Only the number of a step and the word joining names leave the text.
const shownText = (b) => (b.t !== 'p' ? b : { ...b, text: b.text.replace(/^(\*\*)?\d{1,2}\.\s*/, '$1').replace(/(\*\*,?) (?:e|and) (?=\*\*[^*]+\*\*\.?$)/, partsOf([b])[0]?.t === 'names' ? '$1 ' : '$&') });
const dir = path.join(ROOT, 'content', 'guides');
for (const id of fs.readdirSync(dir)) {
  for (const lang of ['pt', 'en']) {
    const g = JSON.parse(fs.readFileSync(path.join(dir, id, `${lang}.json`), 'utf8'));
    assert.deepEqual(pagesOf(g.chapters).flatMap((x) => x.items.map((i) => i.at)), g.chapters.map((_, i) => i), id);
    for (const c of g.chapters) {
      const had = c.blocks.filter((b, i) => !(b.t === 'goto' && b.route.startsWith('/regex') && c.blocks[i - 1]?.t === 'code')).map(shownText).flatMap(words);
      assert.deepEqual(sectionsOf(c.blocks).flatMap(words).sort(), had.sort(), `${id}/${lang}: ${c.title}`);
    }
  }
}

// A guide written elsewhere and pasted in the editor comes out in the same shape.
const pasted = chaptersOf(`# Farm de Teste

## Barato: Tablets

### Tablets

| Tablet | O que procurar |
|---|---|
| **Ritual Tablet** | Omens |

## Barato: como fazer

1. Entre no mapa.
2. Mate o chefe.
3. Pegue o loot.

**Dica:** leve um portal.

## Caro: Tablets

- Uma
- Duas

## Caro: como fazer

1) Entre.
2) Saia.
`);
assert.deepEqual(pagesOf(pasted.chapters).map((x) => [x.title, x.items.map((i) => i.title)]), [['Barato', ['Tablets', 'Como fazer']], ['Caro', ['Tablets', 'Como fazer']]]);
assert.deepEqual(pasted.chapters.map((c) => sectionsOf(c.blocks).flatMap((s) => s.parts.map((x) => x.t))), [['table'], ['steps', 'tips'], ['list'], ['steps']]);
assert.deepEqual(chaptersOf('# A\n\n**Mais barato:** duas\nquaisquer.\n**Mais rápido:** três.').chapters[0].blocks.map((b) => b.text), ['**Mais barato:** duas quaisquer.', '**Mais rápido:** três.']);
console.log('guide-layout: OK');
