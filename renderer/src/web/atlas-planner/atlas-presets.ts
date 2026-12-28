// Curated PoE 2 1.0 (Conquerors of Wraeclast) farm presets with progressive stages ("subida") and Keystone choices.
import { allocateTargets, buildGraph, EMPTY_ALLOC } from './atlas-engine';
import type { AtlasDataset, AtlasPlan, AtlasPresetSpec, AtlasStage, AtlasTreeAlloc, AtlasTreeId } from './atlas-types';

export const ATLAS_PRESETS: readonly AtlasPresetSpec[] = [
  {
    id: 'atlas-progression',
    tree: 'atlas',
    accent: '#e5b869',
    stages: [
      {
        labelPt: 'Início (Shrines · 3 pts)',
        labelEn: 'Start (Shrines · 3 pts)',
        targets: {
          atlas: {
            nodes: [43159, 56321, 35678],
            choices: { '35678': 53792 }, // Divined Blessing -> 15% increased Experience from Shrines
          },
        },
      },
      {
        labelPt: 'Santuários & Chefes (9 pts)',
        labelEn: 'Shrines & Bosses (9 pts)',
        targets: {
          atlas: {
            nodes: [43159, 56321, 35678, 23851, 16895, 59620, 52474, 41094, 14472],
            choices: { '35678': 53792, '52474': 11757, '14472': 2758 },
          },
        },
      },
      {
        labelPt: 'Raridade & Essências (20 pts)',
        labelEn: 'Rarity & Essences (20 pts)',
        targets: {
          atlas: {
            nodes: [43159, 56321, 35678, 23851, 16895, 59620, 52474, 41094, 14472, 36527, 55675, 52081, 35272, 26077, 47355, 1621, 9735, 21512, 16758, 64838],
            choices: { '35678': 53792, '52474': 11757, '14472': 2758, '36527': 44336, '55675': 25603, '35272': 24057, '16758': 56435, '64838': 54703 },
          },
        },
      },
      {
        labelPt: 'Endgame T15 (30 pts)',
        labelEn: 'Endgame T15 (30 pts)',
        targets: {
          atlas: {
            nodes: [43159, 56321, 35678, 23851, 16895, 59620, 52474, 41094, 14472, 36527, 55675, 52081, 35272, 26077, 47355, 1621, 9735, 21512, 16758, 64838, 9153, 58856, 17096, 10745, 46509, 53605, 35292, 32649, 13897, 62587],
            choices: { '35678': 20403, '52474': 11757, '14472': 2758, '36527': 44336, '55675': 25603, '35272': 24057, '16758': 56435, '64838': 54703, '32649': 10577, '62587': 48130 },
          },
        },
      },
    ],
  },
  {
    id: 'breach-catalysts',
    tree: 'breach',
    accent: '#c084fc',
    stages: [
      {
        labelPt: 'Base Breach (Lavish + Rift)',
        labelEn: 'Breach Core (Lavish + Rift)',
        targets: {
          breach: {
            nodes: [4871, 63846],
            choices: {
              '4871': 52600, // Breeding Program -> Lavish Wombgifts
              '63846': 22696, // Tear Open the Rift -> Add a Modifier to one revealed Map (no extra Breachstone)
            },
          },
          'genesis-currency': {
            nodes: [22316, 23188, 26189], // Complete Refinement + Additional Duplicate Catalyst Chance x2
          },
        },
      },
      {
        labelPt: 'Raros & Tempo (Unstable)',
        labelEn: 'Rares & Timer (Unstable)',
        targets: {
          breach: {
            nodes: [4871, 63846, 57514, 53394, 63809],
            choices: {
              '4871': 52600,
              '63846': 22696,
              '57514': 62701, // Shape the Chains -> 30% increased Effectiveness of Rare Breach Monsters
            },
          },
          'genesis-currency': {
            nodes: [22316, 23188, 26189, 34992, 51219, 30078],
          },
        },
      },
      {
        labelPt: 'Farm Completo (Hiveblood + Genesis)',
        labelEn: 'Full Farm (Hiveblood + Genesis)',
        targets: {
          breach: {
            nodes: [4871, 63846, 57514, 53394, 63809, 29245, 21252, 36793],
            choices: {
              '4871': 52600,
              '63846': 22696,
              '57514': 62701,
            },
          },
          'genesis-currency': {
            nodes: [22316, 23188, 26189, 34992, 51219, 30078, 45210, 59271],
          },
        },
      },
    ],
  },
  {
    id: 'delirium-fog',
    tree: 'delirium',
    accent: '#94a3b8',
    stages: [
      {
        labelPt: 'Névoa Lenta + Espalhar (5 pts)',
        labelEn: 'Slower Fog + Spread (5 pts)',
        targets: {
          delirium: {
            nodes: [55251, 21420],
            choices: {
              '21420': 14911, // Recurring Nightmares -> Always the Same (+4 additional Maps)
            },
          },
        },
      },
      {
        labelPt: 'Chefes & Liquid Emotions (13 pts)',
        labelEn: 'Bosses & Liquid Emotions (13 pts)',
        targets: {
          delirium: {
            nodes: [55251, 21420, 2311, 39508, 25235, 35968],
            choices: {
              '21420': 14911,
            },
          },
        },
      },
      {
        labelPt: 'Simulacrum & Espelhos (Full)',
        labelEn: 'Simulacrum & Mirrors (Full)',
        targets: {
          delirium: {
            nodes: [55251, 21420, 2311, 39508, 25235, 35968, 11083, 43672, 58666],
            choices: {
              '21420': 14911,
            },
          },
        },
      },
    ],
  },
  {
    id: 'expedition-remnants',
    tree: 'expedition',
    accent: '#38bdf8',
    stages: [
      {
        labelPt: 'Explosivos & Território',
        labelEn: 'Explosives & Territory',
        targets: {
          expedition: {
            nodes: [182, 12090, 52933],
            choices: {
              '182': 46697, // Runic Monsters spawn with an additional...
              '12090': 31342, // 25% increased chance of Expedition
              '52933': 40119, // Explosive
            },
          },
        },
      },
      {
        labelPt: 'Logbooks & Verisium (Full)',
        labelEn: 'Logbooks & Verisium (Full)',
        targets: {
          expedition: {
            nodes: [182, 12090, 52933, 42673, 51877, 16035, 33248],
            choices: {
              '182': 46697,
              '12090': 31342,
              '52933': 40119,
              '42673': 12321,
              '51877': 41172,
            },
          },
        },
      },
    ],
  },
  {
    id: 'ritual-tribute',
    tree: 'ritual',
    accent: '#f87171',
    stages: [
      {
        labelPt: 'Tributo & Rerolls Grátis',
        labelEn: 'Tribute & Free Rerolls',
        targets: {
          ritual: {
            nodes: [50899, 62548, 27588],
          },
        },
      },
      {
        labelPt: 'Oferendas & Altares (Full)',
        labelEn: 'Omens & Altars (Full)',
        targets: {
          ritual: {
            nodes: [50899, 62548, 27588, 50796, 17452, 20223, 57558],
            choices: {
              '20223': 51939,
            },
          },
        },
      },
    ],
  },
];

export function instantiatePreset(spec: AtlasPresetSpec, dataset: AtlasDataset, pt: boolean, title: string, notes: string): AtlasPlan {
  const graphs = new Map(dataset.trees.map((t) => [t.id, buildGraph(t)]));
  const stages: AtlasStage[] = [];
  let prevTrees: Partial<Record<AtlasTreeId, AtlasTreeAlloc>> = {};

  for (let i = 0; i < spec.stages.length; i++) {
    const st = spec.stages[i];
    const trees: Partial<Record<AtlasTreeId, AtlasTreeAlloc>> = {};
    for (const [tid, cfg] of Object.entries(st.targets)) {
      const g = graphs.get(tid as AtlasTreeId);
      if (!g || !cfg) continue;
      const seed = prevTrees[tid as AtlasTreeId] ?? EMPTY_ALLOC;
      trees[tid as AtlasTreeId] = allocateTargets(g, cfg.nodes, cfg.choices ?? {}, seed);
    }
    prevTrees = trees;
    stages.push({
      id: `p-${i + 1}`,
      label: pt ? st.labelPt : st.labelEn,
      trees,
    });
  }

  return {
    name: title,
    notes,
    activeTree: spec.tree,
    stageIndex: 0,
    stages,
  };
}
