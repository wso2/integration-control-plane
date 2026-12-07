/**
 * Copyright (c) 2026, WSO2 LLC. (https://www.wso2.com).
 *
 * WSO2 LLC. licenses this file to you under the Apache License,
 * Version 2.0 (the "License"); you may not use this file except
 * in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing,
 * software distributed under the License is distributed on an
 * "AS IS" BASIS, WITHOUT WARRANTIES OR CONDITIONS OF ANY
 * KIND, either express or implied. See the License for the
 * specific language governing permissions and limitations
 * under the License.
 */

/**
 * Domain model for Context Engines — the org-level feature that builds a
 * governed context graph from chosen sources and lets selected roles query it
 * in natural language, over REST, or over MCP.
 *
 * A Context Engine is backed by one *context space* on the Devant Context
 * Engine service. The public engine vocabulary (space, source, evidence, job,
 * grant) is kept here; the product name shown to users is "Context Engine".
 */

import type { EmbeddingConfig } from './ragIngestion';

// ── Engine ──────────────────────────────────────────────────────────────────

/** `ready` is the BFF's `running`; `unknown` is an engine whose state the BFF could not read. */
export type ContextEngineState = 'provisioning' | 'starting' | 'ready' | 'failed' | 'deleting' | 'unknown';

/** Tabs on the engine detail page; the active one is a URL segment. */
export type ContextEngineTabKey = 'overview' | 'playground' | 'graph' | 'logs' | 'api' | 'mcp' | 'access';

/** At-a-glance facts for the listing; absent when the engine could not report them. */
export interface ContextEngineSummary {
  sourceCount: number;
  /** Connector ids of the sources, for the mark cluster. */
  sourceTypes: string[];
  roleCount: number;
  /** Source progress roll-up; null when the engine does not report progress. */
  progress: ContextEngineProgressSummary | null;
}

/** A context engine as shown in the listing. */
export interface ContextEngine {
  /** The engine's key in this console: its name at the BFF. */
  id: string;
  /** The engine's name at the BFF: unique within the organization. */
  handle: string;
  /** Display name. */
  name: string;
  description: string;
  state: ContextEngineState;
  statusReason?: string;
  createdAt: string;
  /** The environment the engine runs in (OpenChoreo environment name). */
  environment: string;
  /** The OpenChoreo project and component that run the engine; they scope a search of its logs. */
  project: string;
  component: string;
  /** The gateway URL integrations call; set only while the engine runs. */
  publicApiUrl?: string;
  /** Whether the gateway lets callers through to the REST API and the MCP server; set only while the engine runs. */
  access?: ContextEngineAccess;
  /** When the running pod started; set only while the engine runs. */
  startedAt?: string;
  /** When the engine was last asked to restart; a running pod that started before it is still restarting. */
  restartedAt?: string;
  /** Where the engine keeps its data: a PostgreSQL server WSO2 Cloud manages for it, the user's own, or its own pod. */
  database: EngineDataLocation;
  /** Adding the sources it was created with, which the BFF does once it runs; unset when it was created with none. */
  setup?: ContextEngineSetup;
}

/** Interrupted is a setup still pending long after it began, which nothing is finishing. */
export type ContextEngineSetupStatus = 'pending' | 'done' | 'failed' | 'interrupted';

export interface ContextEngineSetup {
  status: ContextEngineSetupStatus;
  /** The steps that failed. */
  warnings: string[];
}

export interface ContextEngineAccess {
  api: boolean;
  mcp: boolean;
}

/** Which surfaces the engine is published on. */
export interface ContextEngineExposure {
  api: boolean;
  mcp: boolean;
  /** The engine offers answers, so every question is answered; off, it returns facts only and refuses answer mode with 400 `not_offered`. */
  answers: boolean;
  /** The engine offers agentic search; off, it refuses a query asking for it with 400 `not_offered`. */
  agenticSearch: boolean;
  /** The search the engine runs when a public API or MCP call names none, and the Playground's starting choice. */
  defaultSearch: ContextQuerySearch;
}

/** Provider + model, without credentials — what the engine reports back. */
export interface ContextModelSummary {
  provider: string;
  model: string;
  dimensions?: number;
}

export interface ContextEngineModels {
  embedding: ContextModelSummary | null;
  llm: ContextModelSummary | null;
  /** The model that writes answers; null when the engine offers none. */
  answer?: ContextModelSummary | null;
  /** The answer model has an API key of its own; unknown when the BFF does not say. */
  answerOwnKey?: boolean;
  /** The engine holds indexed content, so the embedding model cannot change until it can re-index. */
  embeddingLocked?: boolean;
}

/** A language model to move to. Without a key, it keeps the stored one. */
export interface ContextModelChange {
  provider: string;
  model: string;
  apiKey?: string;
}

/** Only what changes is sent. The embedding model never changes, since every stored vector came from it; only its key can. */
export interface UpdateContextModelsInput {
  engineId: string;
  ingestion?: ContextModelChange;
  answer?: ContextModelChange | { sameAsIngestion: true };
  embeddingKey?: string;
}

/** The Change models drawer's fields. An empty key keeps the stored one. */
export interface ModelsDraft {
  embeddingKey: string;
  llm: LlmConfig;
  /** The ingestion model takes the embedding key. */
  shareKey: boolean;
  answerChoice: 'same' | 'different';
  answer: LlmConfig | null;
}

/** The full engine as shown on its detail page. */
export interface ContextEngineDetail extends ContextEngine {
  sources: ContextSource[];
  models: ContextEngineModels;
  /** Org role handles granted query access (derived from group grants). */
  queryRoles: string[];
  exposure: ContextEngineExposure;
  /** Per-store placement as the engine reports it; null when it has not reported configuration. */
  storage: Record<StorageKind, StorageSummary> | null;
}

// ── Sources ─────────────────────────────────────────────────────────────────

export type ContextSourceState = 'ready' | 'paused' | 'failed' | 'pending';

/** A source registered on the engine. */
export interface ContextSource {
  id: string;
  name: string;
  /** Connector id (see {@link SourceConnector}). */
  type: string;
  state: ContextSourceState | string;
}

/**
 * How a connector field is entered. `url` must be one http(s) URL; `urls` is a
 * newline-separated list of them; `secret` is masked and travels as a credential;
 * `select` is one of a fixed set of `options`; `file` is a text file whose contents
 * become the value; `tables` and `objects` are lists of database tables and Salesforce
 * objects, edited as one card each.
 */
export type SourceFieldKind = 'text' | 'secret' | 'url' | 'urls' | 'multiline' | 'select' | 'file' | 'tables' | 'objects';

/**
 * One database table a `tables` field syncs, as typed in the form. The field's value is a
 * JSON-encoded array of these; the column lists stay comma-separated text until they become a setting.
 */
export interface SourceTable {
  tableName: string;
  primaryKey: string;
  columns: string;
  updatedAtColumn: string;
}

/**
 * One Salesforce object an `objects` field syncs, as typed in the form. The field's value is a
 * JSON-encoded array of these; `fields` stays comma-separated text until it becomes a setting.
 */
export interface SourceObject {
  name: string;
  fields: string;
}

/** One choice in a `select` field. */
export interface SourceFieldOption {
  value: string;
  label: string;
}

/**
 * A field shows only when another field holds one of these values — how a connector
 * with alternative modes (e.g. Salesforce's OAuth2 flows) reveals just the inputs
 * that mode needs. Hidden fields are skipped by validation and left out of the payload.
 */
export interface SourceFieldCondition {
  field: string;
  equals: string[];
}

export interface SourceFieldDef {
  key: string;
  label: string;
  kind: SourceFieldKind;
  required?: boolean;
  placeholder?: string;
  helper?: string;
  defaultValue?: string;
  /** Choices for a `select` field. */
  options?: SourceFieldOption[];
  /** Send the value exactly as typed, without trimming (passwords). */
  verbatim?: boolean;
  /** Accepted file types for a `file` field, as an input `accept` string (e.g. ".rml.ttl,.ttl"). */
  accept?: string;
  /** The most characters the value may have. */
  maxLength?: number;
  /** The smallest and largest values a numeric field accepts, inclusive. */
  range?: { min: number; max: number };
  /** The only items a `list` field may hold; any item when absent. */
  allowed?: readonly string[];
  /** Render this field only when its condition is met; always shown when absent. */
  showWhen?: SourceFieldCondition;
  /**
   * Section this field belongs to. Consecutive fields sharing a group render under
   * one collapsible subheading, so a connector with many inputs (e.g. Salesforce)
   * reads as Connection / Data / Sync options instead of one long column. Fields
   * without a group, and connectors with only one group, render flat with no heading.
   */
  group?: string;
  /** Start this field's group collapsed (e.g. advanced options). */
  groupCollapsed?: boolean;
  /** Where the value goes in the integration's settings, as a dotted path (e.g. `auth.clientId`); the key when absent. */
  setting?: string;
  /** How the integration's settings type the value; a string when absent. A `list` is comma-separated in the form. */
  valueType?: 'integer' | 'number' | 'boolean' | 'list';
  /** Seconds the BFF turns into a cron schedule, so they must divide an hour or a day evenly in whole minutes or hours. */
  cronSeconds?: boolean;
}

export type SourceCategory = 'documentation' | 'cloud-storage' | 'code' | 'collaboration' | 'databases' | 'saas' | 'web-files';

/** Icon keys the source mark can draw for connectors without a brand logo. */
export type SourceIcon =
  | 'book'
  | 'building'
  | 'github'
  | 'globe'
  | 'upload'
  | 'database'
  | 'headset'
  | 'hash'
  | 'kanban'
  | 'file'
  | 'cloud'
  | 'folder'
  | 'mail'
  | 'table'
  | 'chat'
  | 'box'
  | 'plug'
  | 'shield'
  | 'video'
  | 'rss'
  | 'cart'
  | 'card'
  | 'code'
  | 'calendar';

/**
 * One entry in the connector catalog — everything the UI needs to list it and
 * render its configuration form. The catalog is schema-driven so it can grow to
 * hundreds of connectors without a component per type.
 */
export interface SourceConnector {
  id: string;
  name: string;
  description: string;
  category: SourceCategory;
  /** Shown in the Popular row and as a quick-add chip. */
  popular?: boolean;
  /** Logo path under the public folder; `icon` is drawn when absent. */
  logo?: string;
  /** Light variant of a dark logo, for the dark theme. */
  logoDark?: string;
  icon: SourceIcon;
  fields: SourceFieldDef[];
  /** Field keys shown in the one-line summary, in order. */
  summaryKeys: string[];
  /** Only one instance can be added (e.g. file upload). */
  single?: boolean;
  /** Reads structured records, so it can take an optional RML mapping that maps them into the graph. */
  isStructuredData?: boolean;
  /** Hidden from the Add Source catalog but still usable programmatically. */
  catalogHidden?: boolean;
}

/** A configured source in the wizard: the connector, a display name and the connector's field values. */
/**
 * One visibility rule: items the connector labels with `group` may be seen by
 * members of org role `role`. The engine holds back (quarantines) any item that
 * carries a group with no rule, and only role members with query access see the rest.
 */
export interface AudienceRule {
  /** The group label exactly as the connector sends it. */
  group: string;
  /** Org role handle — the same identifier the Access step grants query access to. */
  role: string;
}

export interface ContextSourceConfig {
  type: string;
  name: string;
  values: Record<string, string>;
  audience: AudienceRule[];
  /** File Upload only: files chosen in the wizard, uploaded right after the engine exists. The bytes live in {@link stagedFiles}, not here. */
  staged?: StagedFileMeta[];
  /** File Upload only: who can see the staged files; everyone who can query when unset. */
  stagedVisibility?: FileVisibility;
}

/**
 * Who can see uploaded files. `everyone` is anyone who can query the engine;
 * `roles` narrows that to members of the chosen org roles. The UI sends the role
 * handles as the files' audience tags and keeps the source's rules mapping each
 * handle to itself, so there are no labels to invent.
 */
export type FileVisibility = { kind: 'everyone' } | { kind: 'roles'; roles: string[] };

// ── Source progress ─────────────────────────────────────────────────────────

/** Whether the connector is still reading. The engine gives no percentage for this by design. */
export type SourceReadingState = 'idle' | 'reading' | 'completed';

/** `not_collected` until the engine's worker has asked the knowledge backend at least once. */
export type SourceIndexingState = 'not_collected' | 'ok' | 'unavailable';

/** Pipeline progress of one source, as `GET /v1/progress/spaces/{id}` reports it. */
/** Where one running delivery is: the phase of the pipeline it is in and, while the phase counts something, its position. */
export interface RecordProgress {
  recordId: string;
  /** starting, reading, mapping or indexing; inside the write also extracting (bytes of text), merging_nodes, merging_edges or embedding. */
  phase: string;
  done: number | null;
  total: number | null;
  updatedAt?: string;
  /** The staged document's size, while the engine still has it. */
  sizeBytes: number | null;
}

export interface SourceProgress {
  sourceId: string;
  reading: { state: SourceReadingState; startedAt?: string; completedAt?: string };
  /**
   * The source's records since the latest sync run started, each counted once by the state of its latest
   * delivery. `percent` is finished (succeeded + failed) over total; null when nothing was delivered.
   * `inProgress` lists the deliveries running now with their pipeline phase and position, and `bytes` the
   * records' sizes, so the card can show how far one file or a batch has come; `bytes` is null on an
   * engine that does not report them.
   */
  processing: {
    since?: string;
    total: number;
    queued: number;
    running: number;
    succeeded: number;
    failed: number;
    percent: number | null;
    inProgress: RecordProgress[];
    bytes: { delivered: number; finished: number } | null;
  };
  records: { active: number; quarantined: number; deleted: number };
  /** Active record versions the knowledge backend has indexed, from the last background collection. */
  indexing: {
    state: SourceIndexingState;
    expected: number | null;
    indexed: number | null;
    indexing: number | null;
    failed: number | null;
    missing: number | null;
    percent: number | null;
    collectedAt?: string;
    /** The failed records counted by error code, the same codes a failed file's record carries. Empty when none failed. */
    failures: Record<string, number>;
  };
}

export interface ContextEngineProgress {
  /** False when the engine does not serve the progress route yet. */
  available: boolean;
  /** Only the sources the caller may inspect: progress needs delivery or manage rights. */
  sources: SourceProgress[];
}

/** One word for where a source is in the pipeline, derived from its progress. `empty` is a source whose work is done but holds no record: every record was deleted, or the sync delivered nothing. */
export type SourceProgressStatus = 'waiting' | 'reading' | 'processing' | 'indexing' | 'processed' | 'attention' | 'empty';

/** Roll-up of every source's progress, for headers and the listing. */
export interface ContextEngineProgressSummary {
  /** Sources registered on the engine. */
  sourceCount: number;
  /** Sources whose delivered items are all finished (including those finished with errors). */
  processed: number;
  /** Sources still reading, processing or indexing. */
  active: number;
  /** Of the active sources, those whose connector is still reading, so their totals are not final. */
  reading: number;
  /** Sources with nothing stored: nothing received yet, or every record removed. */
  waiting: number;
  /** Sources the caller cannot see progress for. */
  hidden: number;
  /** Finished over delivered items across all sources in their current sync window; null when nothing was delivered. */
  percent: number | null;
  /** Delivered items that failed, across all sources. */
  failedItems: number;
}

// ── File uploads ────────────────────────────────────────────────────────────

/** A file chosen for upload, without its bytes; drafts keep this and the bytes are re-added. */
export interface StagedFileMeta {
  id: string;
  name: string;
  size: number;
  contentType: string;
}

/** Why a chosen file cannot be uploaded. */
export interface StagedFileCheck {
  /** Blocks the upload. */
  problem?: 'too-large' | 'unsupported';
  /** A file of this name is already in the source; uploading replaces it. */
  replaces: boolean;
}

/** The engine's per-record index state. */
export type ContextIndexState = 'pending' | 'indexed' | 'failed' | 'reconcile_required' | 'not_indexed';

/** `GET /v1/sources/{id}/records/{recordId}`. */
export interface ContextRecordStatus {
  recordId: string;
  state: 'active' | 'quarantined' | 'deleted' | string;
  currentVersion: string;
  quarantineReason?: string;
  indexState: ContextIndexState | string;
  indexError?: string;
  updatedAt: string;
}

/**
 * Where an uploaded file is, in plain words: the transfer, the engine's job,
 * then the record's index state. `stored` is a file the engine keeps but cannot
 * search because its knowledge backend is off; `unreadable` is a kept file whose type has no reader yet.
 */
export type UploadFileStatus = 'uploading' | 'queued' | 'indexing' | 'searchable' | 'stored' | 'unreadable' | 'held' | 'failed';

/** One file the UI uploaded to a source; remembered per browser until the engine lists records. */
export interface UploadedFile {
  recordId: string;
  name: string;
  size: number;
  contentType: string;
  /** Who the file was shared with. Absent on files uploaded under a label before this choice existed. */
  visibility?: FileVisibility;
  /** The audience tags sent with the file: role handles, or the legacy label. */
  audience: string[];
  /** The label of a file uploaded before visibility was chosen by role. */
  label?: string;
  version: string;
  uploadedAt: string;
  /** The engine job that applied, or will apply, the latest delivery; followed after a reload until it finishes. */
  jobId?: string;
  /** The hash of the bytes last sent, `sha256:<hex>`, so the same file dropped again is not sent again. */
  contentHash?: string;
}

export interface UploadEntry extends UploadedFile {
  status: UploadFileStatus;
  /** 0–100 while uploading. */
  progress: number;
  /** Why the file failed or is held back, for the row. */
  detail?: string;
  /** The engine refused the caller; the owner grant would fix it. */
  forbidden?: boolean;
  /** The engine is running the row's job again from the file it already has; nothing was uploaded. */
  retrying?: boolean;
  /** The engine's worker has started on the file, so the wait is the work itself, not the queue. */
  running?: boolean;
  /**
   * The last status read did not reach the engine, so `status` is the last one read: another read is
   * scheduled (`retrying`), or the reads stopped until the user checks again (`stopped`).
   */
  check?: 'retrying' | 'stopped';
}

export interface IngestFileInput {
  engineId: string;
  sourceId: string;
  recordId: string;
  content: Blob;
  contentType: string;
  /** Audience tags the source's rules map to engine groups: here, org role handles. */
  audience: string[];
  /** Numeric, growing: epoch milliseconds. */
  version: string;
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

export interface RecordDeleteInput {
  engineId: string;
  sourceId: string;
  recordId: string;
  /** The record's audience tags: the engine requires at least one and ignores them on a delete. */
  audience: string[];
  version: string;
}

// ── Models ──────────────────────────────────────────────────────────────────

export type LlmProvider = 'openai' | 'anthropic' | 'azure_openai' | 'mistral';

/** `azureApiVersion`/`azureBaseUrl` are only consumed when `provider === 'azure_openai'`. */
export interface LlmConfig {
  provider: LlmProvider;
  model: string;
  apiKey: string;
  azureBaseUrl: string;
  azureApiVersion: string;
}

// ── Storage ─────────────────────────────────────────────────────────────────

/** The three stores a context engine keeps its data in. */
export type StorageKind = 'vector' | 'relational' | 'graph';

/** The engine's embedded store — no setup, not shared. */
export interface ManagedStorage {
  mode: 'managed';
}

/** A managed database server from Infrastructure and the logical database on it. */
export interface InfrastructureStorage {
  mode: 'infrastructure';
  serverId: string;
  serverName: string;
  database: string;
}

/** A database the organization runs elsewhere — the graph store until Infrastructure offers one. */
export interface ExternalStorage {
  mode: 'external';
  uri: string;
  database: string;
  user: string;
  password: string;
}

export type StorageSelection = ManagedStorage | InfrastructureStorage | ExternalStorage;

export type ContextEngineStorage = Record<StorageKind, StorageSelection>;

/** What a new engine's engine managed stores are: files in its volume, or a PostgreSQL server of its own. */
export type EngineManagedServer = 'embedded' | 'postgres';

/** Where an engine keeps its data: a server WSO2 Cloud manages for it, or the user's own PostgreSQL. */
export type EngineDatabaseKind = 'managed' | 'external';

/** Where an existing engine keeps its data: one of the database kinds, or 'engine' for stores in its own pod, as engines created before managed servers do. */
export type EngineDataLocation = EngineDatabaseKind | 'engine';

/** How strictly the engine checks the server's TLS certificate. verify-ca and verify-full need the CA certificate. */
export type DatabaseSslMode = 'require' | 'verify-ca' | 'verify-full';

/** The user's own PostgreSQL server, as the BFF takes it on create and on a connection check. */
export interface ExternalDatabase {
  host: string;
  port: number;
  database: string;
  username: string;
  password: string;
  sslMode: DatabaseSslMode;
  /** PEM; set only for verify-ca and verify-full. */
  caCertificate?: string;
}

/** The wizard's database choice. The own-server fields stay as typed (port included) while the user switches back and forth. */
export interface DatabaseChoice {
  mode: EngineDatabaseKind;
  host: string;
  port: string;
  database: string;
  username: string;
  password: string;
  sslMode: DatabaseSslMode;
  caCertificate: string;
}

/** The own-server fields the wizard checks one by one. */
export type DatabaseField = 'host' | 'port' | 'database' | 'username' | 'password' | 'caCertificate';

/** A successful connection check: the server is reachable and has pgvector. */
export interface DatabaseCheckResult {
  serverVersion: string;
  pgvectorVersion: string;
}

/** How the engine reports one store back, without credentials. */
export interface StorageSummary {
  provider: string;
  /** Where it lives, e.g. a server name or "Engine managed". */
  label: string;
  /** Second line, e.g. the database name. */
  detail?: string;
}

// ── Wizard form ─────────────────────────────────────────────────────────────

export interface ContextEngineForm {
  sources: ContextSourceConfig[];
  /** Org role handles allowed to query. */
  roles: string[];
  embedding: EmbeddingConfig | null;
  llm: LlmConfig | null;
  /** Reuse the embedding API key for the language model when both use the same provider. */
  shareApiKey: boolean;
  /** Offer answers: the engine answers every query; off, it returns facts only. */
  answersEnabled: boolean;
  /** A separate model for writing answers; null uses the language model. */
  answerLlm: LlmConfig | null;
  storage: ContextEngineStorage;
  database: DatabaseChoice;
  name: string;
  description: string;
}

/** A wizard draft kept in session storage. Secrets are stripped before saving and re-entered on restore. */
export interface ContextEngineDraft {
  v: 1;
  savedAt: string;
  form: ContextEngineForm;
}

export interface CreateContextEngineInput {
  name: string;
  description: string;
  sources: ContextSourceConfig[];
  roles: string[];
  embedding: EmbeddingConfig;
  llm: LlmConfig;
  /** Whether the engine offers answers, and the model that writes them; a null model is the language model. */
  answers: { enabled: boolean; model: LlmConfig | null };
  storage: ContextEngineStorage;
  /** The user's own server; absent, WSO2 Cloud manages one for the engine. */
  database?: ExternalDatabase;
}

/** A source run by an integration the BFF deploys next to the engine. Settings never come back. */
export interface ContextIntegration {
  name: string;
  /** The OpenChoreo project and component that run the integration; they scope a search of its logs. */
  project: string;
  component: string;
  type: string;
  shape: 'automation' | 'service' | string;
  /** An automation's cron schedule, read in UTC as the cluster runs it; absent for a service. */
  schedule?: string;
  sourceId?: string;
  status: string;
  statusReason?: string;
  lastRun?: { status: string; startedAt?: string; completedAt?: string };
}

/** A key for the engine's public API, masked; the full key is shown once, when it is created. */
export interface ContextApiKey {
  name: string;
  displayName?: string;
  maskedKey: string;
  status: string;
  expiresAt?: string;
}

export interface CreatedContextApiKey {
  keyId: string;
  apiKey: string;
  expiresAt?: string;
}

// ── Jobs ────────────────────────────────────────────────────────────────────

export type ContextJobState = 'accepted' | 'queued' | 'running' | 'retry_wait' | 'succeeded' | 'failed';

export interface ContextJobError {
  code: string;
  message: string;
  traceId: string;
}

export interface ContextJob {
  id: string;
  state: ContextJobState | string;
  operation: string;
  traceId: string;
  attemptCount: number;
  createdAt: string;
  error?: ContextJobError;
}

export interface ContextJobHandle {
  jobId: string;
  statusUrl: string;
}

// ── Query ───────────────────────────────────────────────────────────────────

export type ContextQueryMode = 'context' | 'answer';

/** How the facts are found: the engine's own search, or a model exploring the knowledge graph from it. */
export type ContextQuerySearch = 'deterministic' | 'agentic';

export interface ContextQueryInput {
  engineId: string;
  question: string;
  mode: ContextQueryMode;
  limit?: number;
  /** The engine's own search unless `agentic` is asked for on an engine that offers it. */
  search?: ContextQuerySearch;
}

/** A first-to-last range, counted from one: lines as editors count them, sentences by the engine's rules. */
export interface ContextRange {
  first: number;
  last: number;
}

/**
 * Where a passage sits in its record version. The engine sets each part only
 * when it is certain: lines for text and Markdown, the nearest heading for
 * Markdown and HTML, the JSON path for JSON. Other types carry the chunk alone.
 */
export interface ContextEvidenceLocator {
  /** From zero. */
  chunkIndex?: number;
  /** Code-point offsets in the version's extracted text, end exclusive. */
  characters?: { start: number; end: number };
  sentences?: ContextRange;
  lines?: ContextRange;
  heading?: string;
  path?: string;
}

export interface ContextEvidence {
  id: string;
  recordId: string;
  sourceId: string;
  /** The record version the passage comes from; uploads use epoch milliseconds. */
  sourceVersion: string;
  passage: string;
  /** The compact `chunk:<n>` form; `locator` has the exact place. */
  location?: string;
  locator?: ContextEvidenceLocator;
  sourceUrl?: string;
}

/**
 * A relationship from the engine's knowledge graph, returned with a query in
 * graph mode. It stands on passages of the same result: every id in
 * `evidenceIds` names one of its `evidence`. The words were written by the
 * language model while indexing; an answer comes with the facts that support
 * it, and the passages show where each came from.
 */
export interface ContextFact {
  subject: string;
  relation: string;
  object: string;
  evidenceIds: string[];
  /** The entity the graph walk went through to reach this fact; absent for a fact about the passages the question found. */
  linkedThrough?: string;
  /** The relationship as one sentence, written while indexing; absent when the engine has none. It keeps what the short relation can lose, such as a "not". */
  text?: string;
  /** The kind of the subject and of the object, as the graph holds them: an entity is its name and its kind, so these pick the right one when a name is more than one entity. Absent when the engine gave none. */
  subjectKind?: string;
  objectKind?: string;
}

export interface ContextQueryResult {
  queryId: string;
  state: 'completed' | 'insufficient_evidence' | string;
  /** Answer mode only, as Markdown the model wrote. It carries no citations: `facts` lists the statements it was written from. */
  answer?: string;
  /** A reopened answer whose passages the reader can no longer all see: the text is withheld, the visible evidence stays. */
  answerWithheld?: boolean;
  evidence: ContextEvidence[];
  /** Graph mode only: relationships that stand on `evidence`, in the order the engine lists them; empty in chunks mode. */
  facts: ContextFact[];
  /** Graph mode only: pairs of facts the engine's contradiction check flagged among the passages, each side standing on `evidence`. */
  conflicts: ContextQueryConflict[];
  insufficientEvidence: boolean;
  traceId: string;
}

/** Two facts of a query that cannot both be true, with the check's reason and its confidence from 0 to 1. */
export interface ContextQueryConflict {
  first: ContextFact;
  second: ContextFact;
  reason: string;
  confidence: number | null;
}

/**
 * How a stored query ran, for its asker holding `trace.read`. It never names
 * what the access check withheld: only the counts taken when the query ran.
 */
export interface ContextQueryTrace {
  queryId: string;
  traceId: string;
  mode: ContextQueryMode;
  outcome: 'completed' | 'insufficient_evidence' | string;
  limit: number;
  /** Absent for a query the engine recorded before it kept the mode. */
  retrievalMode?: 'chunks' | 'graph' | string;
  /** The query's passages the reader may still read, in the order it returned them. */
  selectedEvidenceIds: string[];
  retrieved: number;
  suppressed: number;
  factsFound?: number;
  factsKept?: number;
  linkedThrough: string[];
  models: { embedding?: { provider: string; model: string }; answer?: { provider: string; model: string } };
  createdAt: string;
}

/** An entity in the graph view; its name and kind were written by the language model while indexing. */
export interface ContextGraphEntity {
  /** The engine's id, derived from the name. */
  id: string;
  name: string;
  kind?: string;
  /** Chunks of records the reader may read that name it. */
  mentions: number;
}

export interface ContextGraphRecord {
  /** The graph id mentions and relationships use. */
  id: string;
  sourceId: string;
  recordId: string;
}

export interface ContextGraphMention {
  entityId: string;
  recordNodeId: string;
  chunks: number;
}

export interface ContextGraphRelation {
  subjectId: string;
  relation: string;
  objectId: string;
  /** Graph ids of the records it was taken from; every one passed the access check. */
  recordNodeIds: string[];
  /** The relationship as one sentence, written while indexing; absent when the engine has none. */
  text?: string;
}

/**
 * Two relationships of the graph that the engine's contradiction check says cannot both be
 * true, with the check's reason and its confidence from 0 to 1. Each side names only records
 * the reader may read; the engine lists a conflict only when each side kept one.
 */
export interface ContextGraphConflict {
  first: ContextGraphRelation;
  second: ContextGraphRelation;
  reason: string;
  confidence: number | null;
}

/** The part of the engine's graph the reader may see. */
export interface ContextGraph {
  entities: ContextGraphEntity[];
  records: ContextGraphRecord[];
  mentions: ContextGraphMention[];
  relations: ContextGraphRelation[];
  /** Pairs of `relations` the contradiction check flagged. */
  conflicts: ContextGraphConflict[];
  /** Less-mentioned entities were left out to keep within the limit. */
  truncated: boolean;
}

/** One entity with the passages that name it and its relationships as facts on them. */
export interface ContextEntityView {
  entity: ContextGraphEntity;
  evidence: ContextEvidence[];
  /** Ids of `evidence` whose passage names the entity. */
  mentionedIn: string[];
  facts: ContextFact[];
  /** Every kind this name has, when it was asked for without a kind and the name is more than one entity. */
  kinds?: string[];
}

/**
 * A question asked from this browser, kept so it can be reopened. The engine
 * stores every query for its asker but has no route that lists them yet, and a
 * reopened query does not carry its question or time.
 */
export interface AskedQuestion {
  queryId: string;
  engineId: string;
  question: string;
  mode: ContextQueryMode;
  askedAt: string;
  /** What came back: a written answer, passages only, or nothing to show; `hidden` once a reopen withheld the answer. */
  outcome: 'answered' | 'passages' | 'none' | 'hidden';
  /** Passages returned when it was asked, to tell when some have gone since. */
  passages: number;
}

// ── Access ──────────────────────────────────────────────────────────────────

export interface ContextGrant {
  id: string;
  resourceId: string;
  actions: string[];
  principalId?: string;
  group?: string;
}

/** A change to a registered source; every field is optional, but one must be set. */
export interface UpdateContextSourceInput {
  engineId: string;
  sourceId: string;
  name?: string;
  /** Replaces all of the source's visibility rules. */
  audience?: AudienceRule[];
  state?: 'ready' | 'paused';
}

export interface PutContextGrantInput {
  engineId: string;
  grantId: string;
  actions: string[];
  group?: string;
  principalId?: string;
}

export interface ContextPrincipal {
  id: string;
  kind: 'user' | 'service' | string;
  email?: string;
  groups: string[];
}

// ── Post-create guidance and exposure ───────────────────────────────────────

export type GetStartedStepId = 'index' | 'ask' | 'publish' | 'grant';

export interface GetStartedStep {
  /** Button label when it differs from the step's default. */
  action?: string;
  id: GetStartedStepId;
  title: string;
  description?: string;
  state: 'done' | 'current' | 'todo';
}

export type McpClientId = 'claude-desktop' | 'cursor' | 'vscode' | 'generic';

/** A ready-to-paste MCP client configuration for one client. */
export interface McpClientConfig {
  id: McpClientId;
  label: string;
  /** Where the client keeps this file. */
  path: string;
  json: string;
}

/** One exchange in the Playground, kept for the life of the page so the conversation survives a tab switch or a passage page. */
export interface PlaygroundTurn {
  question: string;
  mode: ContextQueryMode;
  result: ContextQueryResult;
  /** The answer model failed, so the facts were asked for again without an answer: the engine's message about the failure. */
  answerError?: string;
  /** Reopened from the recent list: when it was asked, and how many passages it had then. */
  reopened?: { askedAt: string; passagesThen: number };
}

/** What asking came back with: the result, the mode it was answered in, and the answer model's failure when it was asked again for facts. */
export interface ContextAskResult {
  result: ContextQueryResult;
  mode: ContextQueryMode;
  answerError?: string;
}

export interface PlaygroundConversation {
  turns: PlaygroundTurn[];
  /** The search the user chose; unset until they choose one, so the engine's default holds. */
  search?: ContextQuerySearch;
  /** The question on its way to the engine; `token` tells its answer from a later question's, and `startedAt` is when it was sent. */
  pending?: { question: string; mode: ContextQueryMode; search: ContextQuerySearch; token: number; startedAt: number };
  /** The last question's failure, until it is dismissed or another question is asked. */
  failure?: { error: unknown; mode: ContextQueryMode; search: ContextQuerySearch; question: string };
}

/** Router state the engines list is opened with after an engine page deleted its engine, so the list confirms the delete. */
export interface ContextEnginesLocationState {
  engineDeleted: true;
  engineId: string;
  engineName: string;
  /** When the delete was accepted; only a list read after it confirms the engine is gone. */
  deletedAt: number;
}

/** Router state a passage or fact page is opened with, so its Back returns to where the reader came from. */
export interface ContextEvidenceLocationState {
  backTo?: ContextEngineTabKey;
}
