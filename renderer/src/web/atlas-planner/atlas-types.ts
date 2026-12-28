export type AtlasTreeId =
  | 'atlas'
  | 'breach'
  | 'delirium'
  | 'expedition'
  | 'ritual'
  | 'abyss'
  | 'incursion'
  | 'genesis-currency'
  | 'genesis-amulets'
  | 'genesis-rings'
  | 'genesis-belts';

export type AtlasTreeGroup = 'atlas' | 'genesis';
export type AtlasNodeKind = 'start' | 'small' | 'notable' | 'keystone';

export interface AtlasChoice {
  readonly id: number;
  readonly stats: readonly string[];
  readonly statsPt?: readonly string[];
}

export interface AtlasNode {
  readonly id: number;
  readonly kind: AtlasNodeKind;
  readonly x: number;
  readonly y: number;
  readonly name: string;
  readonly namePt?: string;
  readonly stats: readonly string[];
  readonly statsPt?: readonly string[];
  readonly choices?: readonly AtlasChoice[];
}

export interface AtlasBounds {
  readonly minX: number;
  readonly minY: number;
  readonly maxX: number;
  readonly maxY: number;
}

export interface AtlasTreeData {
  readonly id: AtlasTreeId;
  readonly group: AtlasTreeGroup;
  readonly start: number;
  readonly maxPoints: number;
  readonly bounds: AtlasBounds;
  readonly nodes: readonly AtlasNode[];
  readonly edges: readonly (readonly [number, number])[];
}

export interface AtlasDataset {
  readonly version: string;
  readonly trees: readonly AtlasTreeData[];
}

export interface AtlasTreeAlloc {
  // Ordered allocated node IDs (excluding the free start node).
  readonly nodes: readonly number[];
  // Keystone/multi-choice node ID (string) -> selected choice effect ID.
  readonly choices: Readonly<Record<string, number>>;
}

export interface AtlasStage {
  readonly id: string;
  readonly label: string;
  readonly trees: Readonly<Partial<Record<AtlasTreeId, AtlasTreeAlloc>>>;
}

export interface AtlasPlan {
  readonly name: string;
  readonly notes: string;
  readonly activeTree: AtlasTreeId;
  readonly stageIndex: number;
  readonly stages: readonly AtlasStage[];
}

export interface AtlasBonusRow {
  readonly key: string;
  readonly text: string;
  readonly isChoice: boolean;
  readonly count: number;
  readonly isNew?: boolean;
  readonly delta?: number | null;
}

export interface AtlasPresetSpec {
  readonly id: string;
  readonly tree: AtlasTreeId;
  readonly accent: string;
  readonly regex?: string;
  readonly stages: readonly {
    readonly labelPt: string;
    readonly labelEn: string;
    readonly targets: Readonly<Partial<Record<AtlasTreeId, { readonly nodes: readonly number[]; readonly choices?: Readonly<Record<string, number>> }>>>;
  }[];
}
