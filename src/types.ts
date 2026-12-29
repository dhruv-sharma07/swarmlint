export type Severity = "critical" | "high" | "medium" | "low";

export type FindingCategory =
  | "entity_drift"
  | "numeric_conflict"
  | "threshold_proximity"
  | "citation_gap"
  | "attribute_gap"
  | "hygiene";

export type EntryType =
  | "observation"
  | "analysis"
  | "calculation"
  | "strategy"
  | "gap";

export interface NormalizedSource {
  document: string;
  section: string;
  evidence: string;
}

export interface NormalizedEntry {
  id: string;
  type: EntryType;
  label: string;
  content: string;
  source: NormalizedSource | null;
  confidence: number;
  status: string;
  verified: boolean | null;
  tags: string[];
  workerId: string;
  iteration: number;
  supports: string[];
  contradicts: string[];
  supersedes: string[];
  addressesSignals: string[];
}

export interface NormalizedSignal {
  id: string;
  type: string;
  content: string;
  originEntry: string;
  priority: "low" | "medium" | "high" | "critical";
  status: "open" | "addressed" | "expired";
  addressedBy: string | null;
  iterationCreated: number;
}

export interface NormalizedDocument {
  id: string;
  name: string;
  readStatus: "unread" | "partially_read" | "fully_read";
  sectionsRead: string[];
  sectionsUnread: string[];
  keyEntities: string[];
  documentType: string;
}

export type SourceFormat = "blackboard-mcp" | "stateful-swarms";

export interface NormalizedBlackboard {
  id: string;
  format: SourceFormat;
  task: string;
  iteration: number;
  entries: NormalizedEntry[];
  signals: NormalizedSignal[];
  documents: NormalizedDocument[];
  tokensUsed?: number;
  tokenBudget?: number;
}

export interface FindingEvidence {
  entryId?: string;
  document?: string;
  section?: string;
  snippet: string;
  highlight?: string;
}

export interface AuditFinding {
  id: string;
  category: FindingCategory;
  severity: Severity;
  title: string;
  summary: string;
  recommendation: string;
  confidence: number;
  ruleId: string;
  evidence: FindingEvidence[];
  entryIds: string[];
  documents: string[];
  patchEntry: {
    type: "gap" | "analysis";
    label: string;
    content: string;
    confidence: number;
    tags: string[];
    supports_entries: string[];
    opens_questions: string[];
  };
}

export interface EntityCluster {
  canonical: string;
  normalizedKey: string;
  variants: Array<{
    name: string;
    count: number;
    documents: string[];
    entryIds: string[];
  }>;
  driftType: "legal_suffix" | "token_stem" | "punctuation" | "similar_name";
  severity: Severity;
}

export interface CategoryScore {
  category: FindingCategory;
  label: string;
  score: number;
  findings: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
}

export interface AuditReport {
  toolVersion: string;
  generatedAt: string;
  blackboard: {
    id: string;
    format: SourceFormat;
    task: string;
    iteration: number;
    totalEntries: number;
    activeEntries: number;
    entryTypes: Record<string, number>;
    totalSignals: number;
    openSignals: number;
    criticalSignals: number;
    addressedSignals: number;
    expiredSignals: number;
    totalDocuments: number;
    fullyReadDocuments: number;
    provenanceRate: number;
    evidenceQuoteRate: number;
    verifiedRate: number;
    tokensUsed?: number;
  };
  readinessScore: number;
  grade: "A" | "B" | "C" | "D" | "F";
  gateStatus: "PASS" | "WARN" | "BLOCK";
  categoryScores: CategoryScore[];
  summaryCounts: {
    total: number;
    critical: number;
    high: number;
    medium: number;
    low: number;
  };
  entityClusters: EntityCluster[];
  findings: AuditFinding[];
}

export interface BbPatchFile {
  schema: "swarmlint-bb-patch/v1";
  target_tool: "@iqidis/blackboard-mcp:bb_write";
  generated_at: string;
  blackboard_id: string;
  source_format: SourceFormat;
  findings_included: number;
  entries: Array<{
    type: "gap" | "analysis";
    label: string;
    content: string;
    confidence: number;
    tags: string[];
    supports_entries: string[];
    opens_questions: string[];
  }>;
  signals: Array<{
    type: "question" | "convergence_gap" | "contradiction_resolution";
    priority: "high" | "critical" | "medium";
    content: string;
    finding_id: string;
  }>;
}

export interface SnapshotDiff {
  beforeIteration: number;
  afterIteration: number;
  entryDelta: number;
  signalDelta: number;
  addressedDelta: number;
  findingDelta: number;
  scoreDelta: number;
  resolvedFindingRules: string[];
  newFindingRules: string[];
}
