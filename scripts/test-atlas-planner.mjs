// Usage: npm run test:atlas
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, collector, installTsHarness, provide } from './fixtures/test-harness.mjs';

const bridge = { clipboard: { write: async () => true } };
class ConfigService {}
class I18n {}
installTsHarness({
  virtual: {
    '../background/bridge': { bridge },
    '../background/config.service': { ConfigService },
    '../i18n/i18n': { I18n },
  },
});

const { ok, same, done } = collector('atlas');
const E = await import('../renderer/src/web/atlas-planner/atlas-engine.ts');
const codec = await import('../renderer/src/web/atlas-planner/atlas-codec.ts');
const { ATLAS_PRESETS, instantiatePreset } = await import('../renderer/src/web/atlas-planner/atlas-presets.ts');

const dataset = JSON.parse(fs.readFileSync(path.join(ROOT, 'renderer/public/data/atlas-trees.json'), 'utf8'));
const treesById = new Map(dataset.trees.map((t) => [t.id, t]));
const graphsById = new Map(dataset.trees.map((t) => [t.id, E.buildGraph(t)]));

// --- 1. Dataset integrity: all 11 PoE 2 1.0 trees present, connected, bilingual.
same(dataset.version, '1.0', 'versão 1.0');
same(
  dataset.trees.map((t) => t.id),
  ['atlas', 'breach', 'delirium', 'expedition', 'ritual', 'abyss', 'incursion', 'genesis-currency', 'genesis-amulets', 'genesis-rings', 'genesis-belts'],
  'todas as 11 árvores presentes',
);
for (const tree of dataset.trees) {
  const g = graphsById.get(tree.id);
  ok(g.byId.has(tree.start), `${tree.id}: nó inicial ${tree.start} existe`);
  ok(tree.nodes.length >= 25, `${tree.id}: ${tree.nodes.length} nós`);
  for (const n of tree.nodes) {
    if (n.kind === 'start') continue;
    const p = E.shortestPath(g, E.EMPTY_ALLOC, n.id);
    ok(Array.isArray(p) && p.length > 0 && p.at(-1) === n.id, `${tree.id}: nó ${n.id} (${n.name}) alcançável do início`);
  }
}

// --- 2. Allocation, shortest path, orphan pruning, Keystone choices and point cap.
{
  const g = graphsById.get('delirium');
  // Allocate "Recurring Nightmares" (21420) directly -> allocates shortest path from start (4 pts).
  const a1 = E.toggleNode(g, E.EMPTY_ALLOC, 21420);
  ok(a1.nodes.includes(21420), 'delirium: aloca caminho mais curto até Recurring Nightmares');
  ok(a1.nodes.length === 4, `delirium: caminho mínimo até Recurring Nightmares tem 4 nós (veio ${a1.nodes.length})`);
  ok(a1.choices['21420'] === 15891 || a1.choices['21420'] === 14911, 'delirium: seleciona escolha padrão na Pedra-chave');

  // Switch Keystone choice to Always the Same (+4 additional Maps, 14911).
  const a2 = E.setChoice(g, a1, 21420, 14911);
  same(a2.choices['21420'], 14911, 'delirium: troca a opção da Pedra-chave');

  // Remove the first small node off root -> prunes all disconnected descendants!
  const firstNode = a2.nodes[0];
  const dropped = E.nodesDroppedIfRemoved(g, a2, firstNode);
  same(dropped.length, a2.nodes.length, 'delirium: remover nó da raiz desconecta toda a cadeia');
  const a3 = E.toggleNode(g, a2, firstNode);
  same(a3.nodes, [], 'delirium: poda nós órfãos ao remover');
  same(a3.choices, {}, 'delirium: limpa escolhas dos nós removidos');
}

// --- 3. Live bonus simulator: sums numeric stats, includes Keystone choices, computes stage diffs in EN and PT-BR.
{
  const g = graphsById.get('delirium');
  const st1 = E.allocateTargets(g, [55251, 21420], { '21420': 14911 });
  const st2 = E.allocateTargets(g, [2311], {}, st1);

  const bEn = E.summarizeBonuses(treesById, { delirium: st1 }, false);
  ok(bEn.some((r) => /30% slower/i.test(r.text)), 'bônus EN: névoa 30% mais lenta');
  ok(bEn.some((r) => /\+4 additional Maps/i.test(r.text) && r.isChoice), 'bônus EN: escolha +4 mapas de Recurring Nightmares');
  // 2 small Grand Mirror Chance nodes (5% each) -> summed to 10%!
  ok(bEn.some((r) => /^10% increased chance for a Grand Mirror/i.test(r.text) && r.count === 2), 'bônus EN: soma nós pequenos idênticos (5% + 5% = 10%)');

  const bPt = E.summarizeBonuses(treesById, { delirium: st1 }, true);
  ok(bPt.some((r) => r.isChoice && /\+4/.test(r.text)), 'bônus PT-BR: traduz escolha da Pedra-chave');

  const bDiff = E.summarizeBonuses(treesById, { delirium: st2 }, false, { prev: { delirium: st1 } });
  ok(bDiff.some((r) => r.isNew && /10 seconds/i.test(r.text)), 'diff entre etapas: marca novo bônus de Come on! Face me!');
  ok(bDiff.some((r) => r.delta === 5 && /Grand Mirror/i.test(r.text)), 'diff entre etapas: mostra +5 no bônus somado');
}

// --- 4. All 5 curated PoE 2 1.0 presets instantiate cleanly within maxPoints.
for (const spec of ATLAS_PRESETS) {
  const plan = instantiatePreset(spec, dataset, true, spec.id, 'desc');
  ok(plan.stages.length === spec.stages.length, `preset ${spec.id}: etapas criadas`);
  for (const st of plan.stages) {
    ok(E.totalPointsOf(st) > 0, `preset ${spec.id} / ${st.label}: tem pontos alocados`);
    for (const [tid, alloc] of Object.entries(st.trees)) {
      const tree = treesById.get(tid);
      ok(alloc.nodes.length <= tree.maxPoints, `preset ${spec.id}/${tid}: ${alloc.nodes.length} <= ${tree.maxPoints}`);
    }
  }
}

// --- 5. Codec: native round-trip, PoE2DB URL decoding, text/name import, bad code rejection.
{
  const plan = instantiatePreset(ATLAS_PRESETS[1], dataset, true, '  Meu Breach  ', 'Notas de teste');
  const code = codec.toCode(plan);
  const back = codec.fromCode(code, dataset);
  ok(!!back, 'codec: ida e volta válida');
  same(back.name, 'Meu Breach', 'codec: preserva nome');
  same(back.stages.length, plan.stages.length, 'codec: preserva etapas');
  same(back.stages[0].trees.breach?.choices, plan.stages[0].trees.breach?.choices, 'codec: preserva escolhas de Keystones');

  // PoE2DB URL decoding (6-byte header + uint16 big-endian node IDs: 55251 and 21420)
  const buf = Buffer.alloc(10);
  buf.writeUInt16BE(55251, 6);
  buf.writeUInt16BE(21420, 8);
  const poe2dbUrl = `https://poe2db.tw/us/atlas-skill-tree/${buf.toString('base64url')}`;
  const fromUrl = codec.fromCode(poe2dbUrl, dataset);
  ok(!!fromUrl && fromUrl.stages[0].trees.delirium?.nodes.includes(55251) && fromUrl.stages[0].trees.delirium?.nodes.includes(21420), 'codec: decodifica URL do PoE2DB');

  // Name/list import
  const fromText = codec.fromCode('Breeding Program, Shape the Chains, Moment of Risk', dataset);
  ok(!!fromText && fromText.stages[0].trees.breach?.nodes.includes(4871) && fromText.stages[0].trees.breach?.nodes.includes(57514), 'codec: importa lista de nomes de notáveis/keystones');

  for (const bad of ['', '   ', '{}', '{"app":"outro"}', 'x'.repeat(70000), 'texto sem nenhum nó']) {
    same(codec.fromCode(bad, dataset), null, `codec: recusa entrada inválida (${bad.slice(0, 16)})`);
  }
}

// --- 6. AtlasStore reactive flows (without real fetch: inject dataset directly).
{
  let config = { atlas: { current: null, saved: [] } };
  provide(ConfigService, { config: () => config, loaded: () => false, update: async (fn) => ((config = fn(config)), true) });
  provide(I18n, { lang: () => 'pt-BR', t: (k, p) => (p ? `${k}:${JSON.stringify(p)}` : k) });
  globalThis.fetch = async () => ({ ok: true, json: async () => dataset });

  const { AtlasStore } = await import('../renderer/src/web/atlas-planner/atlas.store.ts');
  const store = new AtlasStore();
  store.dataset.set(dataset);
  store.selectTree('delirium');
  store.clickNode(55251);
  store.clickNode(21420);
  same(store.pointsIn('delirium'), 4, 'store: clickNode aloca caminho até Recurring Nightmares');
  store.pickChoice(21420, 14911);
  same(store.activeAlloc().choices['21420'], 14911, 'store: pickChoice altera opção da Pedra-chave');
  store.addStage();
  same(store.plan().stages.length, 2, 'store: addStage cria nova etapa clonando anterior');
  store.clickNode(2311);
  ok(store.stageDiff().added.has(2311), 'store: stageDiff destaca nó novo na etapa 2');
  store.undo();
  ok(!store.stageDiff().added.has(2311), 'store: undo reverte última alteração');
  ok(store.save('Meu Farm Delirium', false), 'store: salva plano na lista');
  same(store.saved().length, 1, 'store: plano salvo aparece em saved()');
  store.deleteSavedPlan(store.saved()[0].id);
  same(store.saved().length, 0, 'store: apaga plano salvo');
}

done();
