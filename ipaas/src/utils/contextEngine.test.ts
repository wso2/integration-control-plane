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

import { describe, expect, it, vi } from 'vitest';
import {
  audienceError,
  restoreCase,
  audienceMappingFromRules,
  sourceAsConfig,
  checkStagedFile,
  contentTypeForFile,
  deliveryIdentity,
  engineMessage,
  engineErrorCode,
  sourceFailureNotice,
  evidenceBackTarget,
  answerFact,
  factEvidence,
  factNumberParam,
  isTransientReadError,
  formatBytes,
  nextRecordVersion,
  reselectedFileProblem,
  describeUploadAudience,
  splitSentences,
  askedQuestionMeta,
  evidencePart,
  evidencePlace,
  evidenceVersionLabel,
  versionFromLabel,
  isRestartPending,
  withLastKnownFacets,
  modelsDraftErrors,
  modelsDraftOf,
  modelsUpdate,
  passageLines,
  describeVisibility,
  everyoneRoles,
  sharingMismatches,
  stagedBlocker,
  stagedFileNote,
  stagedSummary,
  summarizeUploads,
  uploadSourceRules,
  unchangedDelivery,
  uploadStatusFromRecord,
  visibilityError,
  visibilityTags,
  visibilityWarnings,
  withSourceVisibilityRules,
  buildMcpClientConfig,
  evidenceLocationLabel,
  ownerGrantId,
  summarizeAudience,
  formatProgressPercent,
  isEngineProgressActive,
  overallProgress,
  progressHeadline,
  progressListingText,
  progressListingLine,
  listPollInterval,
  integrationsPollInterval,
  sourceIndexingText,
  sourceProgressDetail,
  sourceProgressStatus,
  recordPhaseText,
  sourceProgressValue,
  sourceSyncText,
  summarizeEngineProgress,
  buildMcpClientConfigs,
  buildQueryCurl,
  buildQueryResponseExample,
  answerChoice,
  applyAnswerChoice,
  canShareApiKey,
  connectorCountsByCategory,
  askWithAnswerFallback,
  engineQueryMode,
  isAnswerModelFailure,
  playgroundSearch,
  effectiveLlm,
  databaseFieldErrors,
  databaseStepBlocker,
  fromDraft,
  isPemCertificate,
  toExternalDatabase,
  effectiveVisibility,
  summarizeSourceVisibility,
  getStartedSteps,
  isFormDirty,
  isGraphUri,
  modelProviderName,
  modelsStepBlocker,
  nameStepBlocker,
  sanitizeStorage,
  storageSelectionError,
  storageAndDatabaseBlocker,
  storageStepBlocker,
  summarizeStorage,
  toStoragePayload,
  suggestedQuestions,
  toDraft,
  engineDescriptionError,
  engineNameError,
  filterConnectors,
  grantAllowsQuery,
  invalidSourceFields,
  isFieldVisible,
  isCustomModel,
  isFormComplete,
  isCronInterval,
  integrationTypeFor,
  isHttpUrl,
  isLlmValid,
  isNameStepValid,
  isSourceValid,
  visibleFields,
  isSourcesStepValid,
  resolveEngineBaseUrl,
  roleGrantId,
  rolesFromGrants,
  sourceFieldError,
  sourceIncompleteReason,
  sourceNameError,
  sourcesStepBlocker,
  splitUrls,
  parseTables,
  serializeTables,
  tableErrors,
  objectErrors,
  parseObjects,
  serializeObjects,
  summarizeSource,
  toConfigurationPayload,
  toBffCreateRequest,
  toCreateInput,
  toSourceRegistration,
  toIntegrationRequest,
  queuedUploadText,
  uploadSourceTitle,
  uploadIsSlow,
} from './contextEngine';
import {
  blankLlm,
  blankSource,
  CONTEXT_EMBEDDING_PROVIDERS,
  CONTEXT_ENGINE_DESCRIPTION_MAX,
  CONTEXT_ENGINE_NAME_MAX,
  defaultDatabaseChoice,
  defaultStorage,
  isConnectorEnabled,
  LLM_PROVIDERS,
  RML_MAPPING,
  SOURCE_CONNECTORS,
} from '../constants/contextEngine';
import { EMBEDDING_PROVIDERS } from '../constants/ragIngestion';
import type { ContextEngineDetail, ContextEngineForm, DatabaseChoice, ContextGrant, ContextRecordStatus, ContextSourceConfig, SourceProgress, UploadFileStatus } from '../types/contextEngine';
import { HttpError } from '../types/http';
import { dropStagedFile, putStagedFile } from './stagedFiles';
import type { EmbeddingConfig } from '../types/ragIngestion';

// The role path stays tested while choosing roles is turned off, so the switch is read through a getter the tests can flip.
const roleSwitch = vi.hoisted(() => ({ on: false }));
vi.mock('../constants/contextEngine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../constants/contextEngine')>()),
  get ROLE_VISIBILITY_ENABLED() {
    return roleSwitch.on;
  },
}));

/** Run `check` with choosing roles turned on, as before it was switched off. */
function withRoleVisibility(check: () => void): void {
  roleSwitch.on = true;
  try {
    check();
  } finally {
    roleSwitch.on = false;
  }
}

const embedding: EmbeddingConfig = { provider: 'openai', model: 'text-embedding-3-small', apiKey: 'sk-test', azureApiVersion: '', azureBaseUrl: '' };

const RULE = { group: 'engineering', role: 'admin' };

/** A source with field values and one complete visibility rule. */
const withValues = (id: string, values: Record<string, string>, name?: string): ContextSourceConfig => {
  const blank = blankSource(id);
  return { ...blank, name: name ?? SOURCE_CONNECTORS.find((c) => c.id === id)?.name ?? id, values: { ...blank.values, ...values }, audience: [RULE] };
};

/** The upload connector has no fields, so this is complete once it has a rule. */
const upload = (name?: string): ContextSourceConfig => withValues('upload', {}, name);

function completeForm(): ContextEngineForm {
  const github = withValues('github', { repositoryUrl: 'https://github.com/wso2/docs', accessToken: 'ghp_x' });
  return {
    sources: [github],
    roles: ['admin'],
    embedding,
    llm: { ...blankLlm('anthropic'), model: 'claude-sonnet-4-6', apiKey: 'sk-ant' },
    shareApiKey: false,
    answersEnabled: true,
    answerLlm: null,
    storage: defaultStorage(),
    database: defaultDatabaseChoice(),
    name: 'Support knowledge',
    description: 'Runbooks and docs',
  };
}

describe('url helpers', () => {
  it('accepts http(s) urls only', () => {
    expect(isHttpUrl('https://example.com/docs')).toBe(true);
    expect(isHttpUrl('http://localhost:3000')).toBe(true);
    expect(isHttpUrl('ftp://example.com')).toBe(false);
    expect(isHttpUrl('not a url')).toBe(false);
  });

  it('splits url lists on newlines and commas', () => {
    expect(splitUrls('https://a.com\n https://b.com ,, https://c.com\n')).toEqual(['https://a.com', 'https://b.com', 'https://c.com']);
    expect(splitUrls('')).toEqual([]);
  });

  it('resolves a dev proxy path against the origin and leaves absolute urls alone', () => {
    expect(resolveEngineBaseUrl('/context-engine-proxy', 'https://localhost:3000/')).toBe('https://localhost:3000/context-engine-proxy');
    expect(resolveEngineBaseUrl('https://engine.example.com/', 'https://localhost:3000')).toBe('https://engine.example.com');
    expect(resolveEngineBaseUrl('', 'https://localhost:3000')).toBe('');
  });
});

describe('source validation', () => {
  it('validates a field by kind and required-ness', () => {
    const url = SOURCE_CONNECTORS.find((c) => c.id === 'github')!.fields.find((f) => f.key === 'repositoryUrl')!;
    expect(sourceFieldError(url, '')).toBe('Repository URL is required.');
    expect(sourceFieldError(url, 'nope')).toBe('Enter a full http(s) URL.');
    expect(sourceFieldError(url, 'https://github.com/o/r')).toBe('');
    const paths = SOURCE_CONNECTORS.find((c) => c.id === 'github')!.fields.find((f) => f.key === 'includePaths')!;
    expect(sourceFieldError(paths, '')).toBe(''); // optional
    const urls = SOURCE_CONNECTORS.find((c) => c.id === 'website')!.fields.find((f) => f.key === 'urls')!;
    expect(sourceFieldError(urls, 'https://a.com\nnot-a-url')).toBe('Not a valid URL: not-a-url');
  });

  it('requires the per-connector fields', () => {
    expect(isSourceValid(blankSource('gdrive'))).toBe(false);
    expect(isSourceValid(withValues('gdrive', { folderId: 'abc', clientId: 'c', clientSecret: 's', refreshToken: 'r' }))).toBe(true);
    expect(isSourceValid(withValues('website', { urls: 'https://a.com\nnot-a-url' }))).toBe(false);
    expect(isSourceValid(withValues('website', { urls: 'https://a.com' }))).toBe(true);
    expect(isSourceValid(upload())).toBe(true);
    expect(isSourceValid({ ...blankSource('upload'), name: 'Handbook' })).toBe(true); // uploads choose who can see them per upload; no rules to type
    expect(isSourceValid(blankSource('upload'))).toBe(false); // a new source starts unnamed, so the user names it
    expect(isSourceValid({ type: 'gone', name: 'x', values: {}, audience: [RULE] })).toBe(false);
  });

  it('reports the first missing or invalid field and lists them in schema order', () => {
    const src = withValues('confluence', { baseUrl: 'bad-url', spaceKey: 'SUP' });
    expect(invalidSourceFields(src).map((f) => f.key)).toEqual(['baseUrl', 'email', 'apiToken']);
    expect(sourceIncompleteReason(src)).toBe('Base URL invalid');
    expect(sourceIncompleteReason(withValues('confluence', { baseUrl: 'https://x.atlassian.net/wiki' }))).toBe('Space Key missing');
    expect(sourceIncompleteReason(upload())).toBe('');
    expect(sourceIncompleteReason({ ...blankSource('upload'), name: 'Handbook' })).toBe('');
    expect(sourceIncompleteReason(blankSource('upload'))).toBe('Name missing');
    // Every source defaults to "everyone who can query"; only an empty "only some roles" choice is incomplete.
    const drive = withValues('gdrive', { folderId: 'abc', clientId: 'c', clientSecret: 's', refreshToken: 'r' });
    expect(sourceIncompleteReason(drive)).toBe('');
    withRoleVisibility(() => expect(sourceIncompleteReason({ ...drive, stagedVisibility: { kind: 'roles', roles: [] } })).toBe('Choose who can see this content'));
  });

  it('rejects empty and duplicate names', () => {
    expect(sourceNameError('  ', [])).not.toBe('');
    expect(sourceNameError('Docs', ['docs'])).not.toBe('');
    expect(sourceNameError('Docs', ['Other'])).toBe('');
    expect(isSourceValid({ ...upload(), name: '  ' })).toBe(false);
  });

  it('explains why the step is blocked, in priority order', () => {
    expect(sourcesStepBlocker([])).toBe('Add at least one source to continue');
    const a = upload();
    expect(sourcesStepBlocker([a])).toBeNull();
    expect(sourcesStepBlocker([a, upload()])).toBe('Give each source a unique name');
    expect(sourcesStepBlocker([a, withValues('github', {}, 'Platform docs')])).toBe('Complete “Platform docs” to continue');
    withRoleVisibility(() => expect(sourcesStepBlocker([a, { ...withValues('gdrive', { folderId: 'abc', apiKey: 'k' }, 'Second'), stagedVisibility: { kind: 'roles', roles: [] } }])).toBe('Complete “Second” to continue'));
    expect(isSourcesStepValid([a, upload('Second')])).toBe(true);
  });

  it('shows and requires only the fields of the chosen Salesforce auth flow', () => {
    const sf = SOURCE_CONNECTORS.find((c) => c.id === 'salesforce')!;
    const refreshToken = sf.fields.find((f) => f.key === 'refreshToken')!;
    const token = sf.fields.find((f) => f.key === 'token')!;
    const clientId = sf.fields.find((f) => f.key === 'clientId')!;

    // Default flow is client credentials: the Connected App fields show, the flow-specific secrets do not.
    expect(blankSource('salesforce').values.authType).toBe('client_credentials');
    expect(isFieldVisible(clientId, { authType: 'client_credentials' })).toBe(true);
    expect(isFieldVisible(refreshToken, { authType: 'client_credentials' })).toBe(false);
    expect(isFieldVisible(refreshToken, { authType: 'refresh_token' })).toBe(true);
    expect(isFieldVisible(token, { authType: 'bearer' })).toBe(true);
    expect(isFieldVisible(clientId, { authType: 'bearer' })).toBe(false);

    const base = { baseUrl: 'https://acme.my.salesforce.com', objects: serializeObjects([{ name: 'Account', fields: 'Name' }]) };
    // Client credentials is complete with the app key and secret; its hidden refresh token is not demanded.
    expect(isSourceValid(withValues('salesforce', { ...base, clientId: 'c', clientSecret: 's' }))).toBe(true);
    // Refresh-token flow additionally requires the refresh token.
    expect(isSourceValid(withValues('salesforce', { ...base, authType: 'refresh_token', clientId: 'c', clientSecret: 's' }))).toBe(false);
    expect(isSourceValid(withValues('salesforce', { ...base, authType: 'refresh_token', clientId: 'c', clientSecret: 's', refreshToken: 'r' }))).toBe(true);
    // Bearer flow needs only the access token.
    expect(invalidSourceFields(withValues('salesforce', { ...base, authType: 'bearer' })).map((f) => f.key)).toEqual(['token']);
    expect(isSourceValid(withValues('salesforce', { ...base, authType: 'bearer', token: 't' }))).toBe(true);

    expect(visibleFields(sf, { authType: 'bearer' }).map((f) => f.key)).not.toContain('refreshToken');
  });

  it('schedules the Google automations from a poll interval in seconds', () => {
    const sources = { gdrive: { folderId: 'f', authType: 'bearer', token: 't' }, 'google-calendar': { authType: 'bearer', token: 't' } };
    for (const [id, values] of Object.entries(sources)) {
      const type = integrationTypeFor(id)!;
      // Every 15 minutes unless set, as the catalog's default schedule.
      expect(toIntegrationRequest(withValues(id, values), type).settings.pollInterval).toBe(900);
      expect(toIntegrationRequest(withValues(id, { ...values, pollInterval: '3600' }), type).settings.pollInterval).toBe(3600);
      for (const bad of ['450', '5000', 'soon', '0']) {
        expect(invalidSourceFields(withValues(id, { ...values, pollInterval: bad })).map((f) => f.key)).toEqual(['pollInterval']);
      }
    }
  });

  it('accepts only poll intervals that have a cron schedule', () => {
    for (const ok of [60, 120, 300, 900, 1200, 1800, 3600, 7200, 10800, 21600, 43200, 86400]) expect(isCronInterval(ok)).toBe(true);
    for (const bad of [0, 30, 90, 450, 2400, 5400, 18000, 172800, 900.5]) expect(isCronInterval(bad)).toBe(false);
  });

  it('offers SAP SuccessFactors with the auth flows of its integration', () => {
    expect(isConnectorEnabled('sap-successfactors')).toBe(true);
    expect(integrationTypeFor('sap-successfactors')).toBe('sap_successfactors');
    expect(blankSource('sap-successfactors').values.authType).toBe('samlBearer');
    const connection = { hostname: 'api4.successfactors.com', companyId: 'acmeT1', username: 'integration' };
    expect(invalidSourceFields(withValues('sap-successfactors', { ...connection, clientId: 'key' })).map((f) => f.key)).toEqual(['privateKey', 'certificate']);
    expect(isSourceValid(withValues('sap-successfactors', { ...connection, authType: 'basic', password: 'p' }))).toBe(true);

    // The settings are the integration's own: the auth block nested, the PEMs kept whole, the hidden flow's fields left out.
    const pem = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';
    const sf = withValues('sap-successfactors', { ...connection, clientId: 'key', privateKey: 'k', certificate: pem, password: 'stale' });
    expect(toIntegrationRequest(sf, 'sap_successfactors').settings).toEqual({
      hostname: 'api4.successfactors.com',
      companyId: 'acmeT1',
      auth: { type: 'samlBearer', clientId: 'key', username: 'integration', privateKey: 'k', certificate: pem },
      pollInterval: 900,
      pageSize: 100,
    });
    expect(toIntegrationRequest(withValues('sap-successfactors', { ...connection, authType: 'basic', password: ' p ' }), 'sap_successfactors').settings.auth).toEqual({ type: 'basic', username: 'integration', password: ' p ' });

    // The fields split on commas.
    const scoped = withValues('sap-successfactors', { ...connection, authType: 'basic', password: 'p', fields: 'displayName, email' });
    expect(toIntegrationRequest(scoped, 'sap_successfactors').settings.fields).toEqual(['displayName', 'email']);

    // Only the person row's fields are accepted, as the integration names them.
    for (const bad of ['mail', 'displayName, Email', 'email, nickname']) {
      expect(invalidSourceFields(withValues('sap-successfactors', { ...connection, authType: 'basic', password: 'p', fields: bad })).map((f) => f.key)).toEqual(['fields']);
    }
    expect(isSourceValid(withValues('sap-successfactors', { ...connection, authType: 'basic', password: 'p', fields: 'personId, lastChanged' }))).toBe(true);
    const fields = SOURCE_CONNECTORS.find((c) => c.id === 'sap-successfactors')!.fields.find((f) => f.key === 'fields')!;
    expect(sourceFieldError(fields, 'displayName, mail')).toBe('Unknown value: mail. Use any of: personId, displayName, firstName, middleName, lastName, preferredName, email, effectiveDate, lastChanged.');

    // The cap is a number, and left out when empty.
    expect(toIntegrationRequest(withValues('sap-successfactors', { ...connection, authType: 'basic', password: 'p', maxPeople: '100' }), 'sap_successfactors').settings.maxPeople).toBe(100);
    expect(toIntegrationRequest(scoped, 'sap_successfactors').settings).not.toHaveProperty('maxPeople');

    // The poll interval is typed in seconds, and only seconds with a cron schedule are accepted.
    const basic = { ...connection, authType: 'basic', password: 'p' };
    expect(toIntegrationRequest(withValues('sap-successfactors', { ...basic, pollInterval: '120' }), 'sap_successfactors').settings.pollInterval).toBe(120);
    for (const bad of ['450', '5000', 'soon', '0']) {
      expect(invalidSourceFields(withValues('sap-successfactors', { ...basic, pollInterval: bad })).map((f) => f.key)).toEqual(['pollInterval']);
    }

    // The page size and the cap are held to the integration's 1 to 1000; an empty cap is every person.
    for (const key of ['pageSize', 'maxPeople']) {
      for (const bad of ['0', '1001']) expect(invalidSourceFields(withValues('sap-successfactors', { ...basic, [key]: bad })).map((f) => f.key)).toEqual([key]);
      for (const good of ['1', '1000']) expect(isSourceValid(withValues('sap-successfactors', { ...basic, [key]: good }))).toBe(true);
    }
    const pageSize = SOURCE_CONNECTORS.find((c) => c.id === 'sap-successfactors')!.fields.find((f) => f.key === 'pageSize')!;
    expect(sourceFieldError(pageSize, '1001')).toBe('Enter a number from 1 to 1000.');
    expect(isSourceValid(withValues('sap-successfactors', { ...basic, maxPeople: '' }))).toBe(true);
    // A value that is not a number is outside any range, whatever the field's value type.
    expect(sourceFieldError({ key: 'n', label: 'N', kind: 'text', range: { min: 1, max: 10 } }, 'soon')).toBe('Enter a number from 1 to 10.');
  });

  it('shows and requires only the fields of the chosen Google auth flow', () => {
    for (const id of ['gdrive', 'google-calendar']) {
      const google = SOURCE_CONNECTORS.find((c) => c.id === id)!;
      const refreshToken = google.fields.find((f) => f.key === 'refreshToken')!;
      const authType = google.fields.find((f) => f.key === 'authType')!;

      // Refresh token is the default; service accounts are not offered, since their key file cannot be mounted.
      expect(blankSource(id).values.authType).toBe('refresh_token');
      expect(authType.options!.map((o) => o.value)).toEqual(['refresh_token', 'bearer']);
      expect(isFieldVisible(refreshToken, { authType: 'refresh_token' })).toBe(true);
      expect(isFieldVisible(refreshToken, { authType: 'bearer' })).toBe(false);
    }
    // Refresh-token flow needs the client id, secret and refresh token besides the folder.
    expect(isSourceValid(withValues('gdrive', { folderId: 'f', clientId: 'c', clientSecret: 's' }))).toBe(false);
    expect(isSourceValid(withValues('gdrive', { folderId: 'f', clientId: 'c', clientSecret: 's', refreshToken: 'r' }))).toBe(true);
    // Bearer flow needs only the access token.
    expect(isSourceValid(withValues('gdrive', { folderId: 'f', authType: 'bearer', token: 't' }))).toBe(true);
  });

  it('models the Google Calendar settings on the shared Google auth', () => {
    const cal = blankSource('google-calendar');
    // Defaults match the connector: the primary calendar, meetings and out-of-office, no private events.
    expect(cal.values).toMatchObject({ authType: 'refresh_token', calendarId: 'primary', eventTypes: 'default, outOfOffice', includePrivateEvents: 'false', pageSize: '250' });
    expect(isConnectorEnabled('google-calendar')).toBe(true);

    // Only the credentials of the chosen flow are required; the calendar settings come prefilled.
    expect(isSourceValid(withValues('google-calendar', { clientId: 'c', clientSecret: 's' }))).toBe(false);
    expect(isSourceValid(withValues('google-calendar', { clientId: 'c', clientSecret: 's', refreshToken: 'r' }))).toBe(true);
    expect(isSourceValid(withValues('google-calendar', { authType: 'bearer', token: 't' }))).toBe(true);
    expect(invalidSourceFields(withValues('google-calendar', { authType: 'bearer', token: 't', calendarId: '' })).map((f) => f.key)).toEqual(['calendarId']);
  });

  it('offers an optional RML mapping on structured connectors', () => {
    const connector = (id: string) => SOURCE_CONNECTORS.find((c) => c.id === id)!;
    const rmlOf = (id: string) => visibleFields(connector(id), { authType: 'client_credentials' }).find((f) => f.key === 'rmlMapping');
    // The mapping is driven by the connector's isStructuredData flag, not declared in its fields.
    expect(connector('salesforce').isStructuredData).toBe(true);
    expect(connector('gdrive').isStructuredData).toBeUndefined();
    expect(rmlOf('salesforce')).toMatchObject({ kind: 'file', required: false, group: 'RML Mapping' });
    expect(rmlOf('gdrive')).toBeUndefined();
    expect(rmlOf('upload')).toBeUndefined();

    // Optional: a source is valid without it, and its contents travel as a setting when provided.
    const base = { baseUrl: 'https://acme.my.salesforce.com', objects: serializeObjects([{ name: 'Account', fields: 'Name' }]), clientId: 'c', clientSecret: 's' };
    expect(isSourceValid(withValues('salesforce', base))).toBe(true);
    const mapped = withValues('salesforce', { ...base, rmlMapping: '@prefix ex: <http://ex> .' });
    const settings = toConfigurationPayload(toCreateInput({ ...completeForm(), sources: [mapped] })).sources[0].settings;
    expect(settings.rmlMapping).toBe('@prefix ex: <http://ex> .');
  });

  it('models and enables the supported SQL databases', () => {
    const keys = (id: string) => SOURCE_CONNECTORS.find((c) => c.id === id)!.fields.map((f) => f.key);
    // Only MySQL, PostgreSQL and SQL Server are supported, and they are enabled.
    for (const id of ['mysql', 'postgresql', 'mssql']) expect(isConnectorEnabled(id)).toBe(true);
    // Core settings of the database integrations are present on each.
    for (const id of ['mysql', 'postgresql', 'mssql']) {
      expect(keys(id)).toEqual(expect.arrayContaining(['host', 'port', 'database', 'username', 'password', 'tables', 'pollInterval']));
      expect(keys(id)).not.toContain('tableName');
    }
    // MySQL has no schema layer; PostgreSQL and SQL Server do.
    expect(keys('mysql')).not.toContain('schema');
    expect(keys('postgresql')).toContain('schema');
    expect(keys('mssql')).toContain('schema');
    // PostgreSQL exposes its CDC replication overrides.
    expect(keys('postgresql')).toEqual(expect.arrayContaining(['slotName', 'publicationName']));
    // Per-dialect default ports.
    expect(blankSource('mysql').values.port).toBe('3306');
    expect(blankSource('mssql').values.port).toBe('1433');
    // Numeric fields refuse text.
    const db = { host: 'h', database: 'd', username: 'u', password: 'p', tables: serializeTables([{ tableName: 't', primaryKey: 'id', columns: '', updatedAtColumn: '' }]) };
    expect(invalidSourceFields(withValues('postgresql', { ...db, port: '54x' })).map((f) => f.key)).toEqual(['port']);
    expect(invalidSourceFields(withValues('postgresql', { ...db, port: '5432', pollInterval: 'soon' })).map((f) => f.key)).toEqual(['pollInterval']);
  });

  it('takes one or more tables on a database source', () => {
    const conn = { host: 'h', database: 'd', username: 'u', password: 'p' };
    const table = (tableName: string, primaryKey = 'id', columns = '', updatedAtColumn = '') => ({ tableName, primaryKey, columns, updatedAtColumn });
    const db = (...tables: ReturnType<typeof table>[]) => withValues('mysql', { ...conn, tables: serializeTables(tables) });
    const tablesDef = SOURCE_CONNECTORS.find((c) => c.id === 'mysql')!.fields.find((f) => f.key === 'tables')!;
    expect(tablesDef).toMatchObject({ kind: 'tables', required: true, group: 'Data to sync' });

    // A blank value is one blank table, and the source is not ready until it is filled in.
    expect(parseTables('')).toEqual([table('', '')]);
    expect(parseTables('not json')).toEqual([table('', '')]);
    expect(isSourceValid(withValues('mysql', conn))).toBe(false);
    expect(sourceIncompleteReason(withValues('mysql', conn))).toBe('Tables missing');
    expect(sourceFieldError(tablesDef, serializeTables([]))).toBe('Add at least one table.');

    expect(isSourceValid(db(table('EMPLOYEE', 'ID')))).toBe(true);
    expect(isSourceValid(db(table('EMPLOYEE', 'ID', 'ID, NAME', 'UPDATED_AT'), table('DEPT', 'DEPT_ID')))).toBe(true);
    // Every table needs a name and a primary key.
    expect(sourceFieldError(tablesDef, serializeTables([table('EMPLOYEE', 'ID'), table('DEPT', '')]))).toBe('Table 2: Primary Key is required.');
    expect(sourceIncompleteReason(db(table('EMPLOYEE', 'ID'), table('', 'ID')))).toBe('Tables invalid');
    // Table names are unique within the source, ignoring case.
    expect(sourceFieldError(tablesDef, serializeTables([table('employee'), table(' EMPLOYEE ')]))).toBe('Table 2: Another table has this name.');

    // Per-input messages, so the form can mark the input at fault.
    expect(tableErrors([table('EMP', 'ID', 'ID,,NAME'), table('emp', '')])).toEqual([
      { tableName: '', primaryKey: '', columns: '', updatedAtColumn: '' },
      { tableName: 'Another table has this name.', primaryKey: 'Primary Key is required.', columns: '', updatedAtColumn: '' },
    ]);
  });

  it('moves a restored draft from before multiple tables into the tables field', () => {
    const legacy = { type: 'mysql', name: 'DB', values: { host: 'h', tableName: 'EMP', primaryKey: 'ID', columns: 'ID, NAME', updatedAtColumn: '' }, audience: [RULE] };
    const restored = fromDraft(JSON.stringify({ v: 1, savedAt: '2026-01-01T00:00:00Z', form: { ...completeForm(), sources: [legacy] } }));
    const values = restored!.form.sources[0].values;
    expect(values.tableName).toBeUndefined();
    expect(parseTables(values.tables)).toEqual([{ tableName: 'EMP', primaryKey: 'ID', columns: 'ID, NAME', updatedAtColumn: '' }]);
  });

  it('takes one or more objects on a Salesforce source', () => {
    const conn = { baseUrl: 'https://acme.my.salesforce.com', clientId: 'c', clientSecret: 's' };
    const sf = (...objects: { name: string; fields: string }[]) => withValues('salesforce', { ...conn, objects: serializeObjects(objects) });
    const objectsDef = SOURCE_CONNECTORS.find((c) => c.id === 'salesforce')!.fields.find((f) => f.key === 'objects')!;
    expect(objectsDef).toMatchObject({ kind: 'objects', required: true, group: 'Data to sync' });

    expect(parseObjects('')).toEqual([{ name: '', fields: '' }]);
    expect(sourceIncompleteReason(withValues('salesforce', conn))).toBe('Objects missing');
    expect(isSourceValid(sf({ name: 'Account', fields: 'Name' }, { name: 'Contact', fields: 'FirstName, LastName' }))).toBe(true);
    // Every object needs fields, and names are unique ignoring case.
    expect(
      sourceFieldError(
        objectsDef,
        serializeObjects([
          { name: 'Account', fields: 'Name' },
          { name: 'Contact', fields: ' , ' },
        ]),
      ),
    ).toBe('Object 2: Fields is required.');
    expect(
      objectErrors([
        { name: 'Account', fields: 'Name' },
        { name: ' account ', fields: 'Name' },
      ])[1].name,
    ).toBe('Another object has this name.');
  });

  it('moves a restored Salesforce draft from before multiple objects into the objects field', () => {
    const legacy = { type: 'salesforce', name: 'SF', values: { baseUrl: 'https://acme.my.salesforce.com', sobject: 'Account', fields: 'Name, Industry' }, audience: [RULE] };
    const restored = fromDraft(JSON.stringify({ v: 1, savedAt: '2026-01-01T00:00:00Z', form: { ...completeForm(), sources: [legacy] } }));
    const values = restored!.form.sources[0].values;
    expect(values.sobject).toBeUndefined();
    expect(parseObjects(values.objects)).toEqual([{ name: 'Account', fields: 'Name, Industry' }]);
  });

  it('needs at least one complete, unique visibility rule', () => {
    expect(audienceError([])).toMatch(/nobody will see/);
    expect(audienceError([{ group: '', role: '' }])).toMatch(/nobody will see/);
    expect(audienceError([RULE, { group: '', role: '' }])).toBe(''); // blank placeholder rows are ignored
    expect(audienceError([{ group: 'engineering', role: '' }])).toMatch(/half-filled/);
    expect(audienceError([RULE, { group: ' engineering ', role: 'developer' }])).toMatch(/one role only/);
    expect(audienceError([RULE, { group: 'support', role: 'developer' }])).toBe('');
  });
});

describe('catalog', () => {
  it('every connector has a unique id, a category and consistent summary keys', () => {
    const ids = new Set(SOURCE_CONNECTORS.map((c) => c.id));
    expect(ids.size).toBe(SOURCE_CONNECTORS.length);
    for (const c of SOURCE_CONNECTORS) {
      const keys = new Set(c.fields.map((f) => f.key));
      expect(keys.size).toBe(c.fields.length);
      for (const k of c.summaryKeys) expect(keys.has(k)).toBe(true);
    }
  });

  it('filters by query and category and sorts by name', () => {
    const git = filterConnectors(SOURCE_CONNECTORS, 'git', 'all').map((c) => c.id);
    expect(git).toEqual(['gitbook', 'github', 'gitlab']);
    expect(filterConnectors(SOURCE_CONNECTORS, '', 'databases').every((c) => c.category === 'databases')).toBe(true);
    expect(filterConnectors(SOURCE_CONNECTORS, 'zzz-nothing', 'all')).toEqual([]);
    const counts = connectorCountsByCategory(SOURCE_CONNECTORS);
    expect(Object.values(counts).reduce((a, b) => a + b, 0)).toBe(SOURCE_CONNECTORS.length);
  });

  it('blank sources carry field defaults and reject unknown ids', () => {
    expect(blankSource('github').values.branch).toBe('main');
    expect(blankSource('postgresql').values.port).toBe('5432');
    expect(() => blankSource('nope')).toThrow();
  });
});

describe('model providers', () => {
  it('offers OpenAI and Anthropic language models, leaving out the OpenAI model being retired', () => {
    expect(LLM_PROVIDERS.map((p) => p.id)).toEqual(['openai', 'anthropic']);
    expect(LLM_PROVIDERS[0].models[0]).toBe('gpt-6-luna');
    expect(LLM_PROVIDERS[0].models).not.toContain('gpt-5-mini');
  });

  it('offers OpenAI embeddings only, and leaves the RAG ingestion list as it was', () => {
    expect(CONTEXT_EMBEDDING_PROVIDERS.map((p) => p.id)).toEqual(['openai']);
    expect(EMBEDDING_PROVIDERS.map((p) => p.id)).toEqual(['openai', 'azure_openai', 'mistral']);
  });

  it('names offered, retired and unknown providers', () => {
    expect(modelProviderName('embedding', 'openai')).toBe('OpenAI');
    expect(modelProviderName('llm', 'anthropic')).toBe('Anthropic');
    expect(modelProviderName('llm', 'azure_openai')).toBe('Azure OpenAI');
    expect(modelProviderName('embedding', 'mistral')).toBe('Mistral AI');
    expect(modelProviderName('llm', 'acme')).toBe('acme');
  });

  it('treats a model id outside the list, or any id when there is no list, as typed in', () => {
    const models = ['gpt-5-mini', 'gpt-6-luna'];
    expect(isCustomModel('', models)).toBe(false);
    expect(isCustomModel('gpt-5-mini', models)).toBe(false);
    expect(isCustomModel('gpt-4.1', models)).toBe(true);
    expect(isCustomModel('', [])).toBe(true);
  });
});

describe('model validation', () => {
  it('requires model and key, plus base url + version for azure', () => {
    expect(isLlmValid(null)).toBe(false);
    expect(isLlmValid(blankLlm('openai'))).toBe(false);
    expect(isLlmValid({ ...blankLlm('openai'), model: 'gpt-4o', apiKey: 'k' })).toBe(true);
    const azure = { ...blankLlm('azure_openai'), model: 'dep', apiKey: 'k' };
    expect(isLlmValid(azure)).toBe(false);
    expect(isLlmValid({ ...azure, azureBaseUrl: 'https://r.openai.azure.com' })).toBe(true);
  });
});

describe('name step', () => {
  it('flags over-long and blank names, keeps empty as "no error yet"', () => {
    expect(engineNameError('')).toBe('');
    expect(engineNameError('   ')).not.toBe('');
    expect(engineNameError('a'.repeat(CONTEXT_ENGINE_NAME_MAX + 1))).not.toBe('');
    expect(engineNameError('Support knowledge')).toBe('');
    expect(engineDescriptionError('x'.repeat(1001))).not.toBe('');
    expect(isNameStepValid('', '')).toBe(false);
    expect(isNameStepValid('ok', '')).toBe(true);
  });

  it('says why the step cannot proceed: a missing name first, then the first field error', () => {
    expect(nameStepBlocker('', '')).toBe('Enter a name for the engine');
    expect(nameStepBlocker('   ', '')).toBe('Enter a name for the engine');
    expect(nameStepBlocker('a'.repeat(CONTEXT_ENGINE_NAME_MAX + 1), '')).toBe(engineNameError('a'.repeat(CONTEXT_ENGINE_NAME_MAX + 1)));
    expect(nameStepBlocker('Ops', 'x'.repeat(CONTEXT_ENGINE_DESCRIPTION_MAX + 1))).toBe(engineDescriptionError('x'.repeat(CONTEXT_ENGINE_DESCRIPTION_MAX + 1)));
    expect(nameStepBlocker('Ops', '')).toBeNull();
  });
});

describe('form completion', () => {
  it('is complete only when every step passes', () => {
    const form = completeForm();
    expect(isFormComplete(form)).toBe(true);
    expect(isFormComplete({ ...form, sources: [] })).toBe(false);
    expect(isFormComplete({ ...form, llm: null })).toBe(false);
    expect(isFormComplete({ ...form, name: '' })).toBe(false);
  });

  it('is incomplete when only the name step fails, whatever the later steps hold', () => {
    const form = completeForm();
    expect(isFormComplete({ ...form, name: '   ' })).toBe(false);
    expect(isFormComplete({ ...form, description: 'x'.repeat(CONTEXT_ENGINE_DESCRIPTION_MAX + 1) })).toBe(false);
  });

  it('roles are optional — the owner can keep an engine private', () => {
    expect(isFormComplete({ ...completeForm(), roles: [] })).toBe(true);
  });

  it('converts to a create input with trimmed name/description', () => {
    const input = toCreateInput({ ...completeForm(), name: '  Ops  ', description: ' d ' });
    expect(input.name).toBe('Ops');
    expect(input.description).toBe('d');
    expect(() => toCreateInput({ ...completeForm(), llm: null })).toThrow();
  });

  it('leaves the environment to the BFF in the create request', () => {
    expect(toBffCreateRequest(toCreateInput(completeForm()))).not.toHaveProperty('environment');
  });
});

describe('access helpers', () => {
  it('derives grant ids and recovers roles from group grants', () => {
    expect(roleGrantId('admin')).toBe('role-admin');
    expect(roleGrantId('Data Analyst')).toBe('role-Data-Analyst');
    const grants: ContextGrant[] = [
      { id: 'role-admin', resourceId: 's1', actions: ['context.read', 'evidence.read', 'trace.read'], group: 'admin' },
      { id: 'reader-read', resourceId: 's1', actions: ['context.read'], principalId: 'prn_1' },
      { id: 'role-ops', resourceId: 's1', actions: ['context.read'], group: 'ops' },
    ];
    expect(rolesFromGrants(grants)).toEqual(['admin', 'ops']);
    expect(grantAllowsQuery(grants[0])).toBe(true);
    expect(grantAllowsQuery(grants[2])).toBe(false);
  });
});

describe('wire payloads', () => {
  it('turns rules into the engine mapping and a source back into a config', () => {
    expect(
      audienceMappingFromRules([
        { group: ' a ', role: ' admin ' },
        { group: 'b', role: '' },
        { group: '', role: 'x' },
        { group: 'a', role: 'developer' },
      ]),
    ).toEqual({ a: 'developer' });
    expect(audienceMappingFromRules(undefined)).toEqual({});
    const src = { id: 's1', name: 'Wiki', type: 'confluence', state: 'ready' };
    expect(sourceAsConfig(src)).toEqual({ type: 'confluence', name: 'Wiki', values: {}, audience: [], stagedVisibility: { kind: 'everyone' } });
    expect(sourceAsConfig(src, [{ group: 'eng', role: 'admin' }]).audience).toEqual([{ group: 'eng', role: 'admin' }]);
  });

  it('registers a source without credentials', () => {
    const src = completeForm().sources[0];
    expect(toSourceRegistration(src)).toEqual({ name: 'GitHub', type: 'github', audienceMapping: { engineering: 'admin' } });
    const trimmed = {
      ...src,
      audience: [
        { group: ' support ', role: 'developer' },
        { group: '', role: '' },
      ],
    };
    expect(toSourceRegistration(trimmed).audienceMapping).toEqual({ support: 'developer' });
  });

  it('separates settings from credentials and adds azure fields only for azure', () => {
    const payload = toConfigurationPayload(toCreateInput(completeForm()));
    expect(payload.sources[0].settings).toEqual({ repositoryUrl: 'https://github.com/wso2/docs', branch: 'main', includePaths: '' });
    expect(payload.sources[0].credentials).toEqual({ accessToken: 'ghp_x' });
    expect(payload.llm).toEqual({ provider: 'anthropic', model: 'claude-sonnet-4-6', apiKey: 'sk-ant' });
    expect(payload.embedding.baseUrl).toBeUndefined();
  });

  it('sends only the settings and credentials the chosen auth flow uses', () => {
    const objects = serializeObjects([{ name: 'Account', fields: 'Name, Industry' }]);
    const sf = withValues('salesforce', { baseUrl: 'https://acme.my.salesforce.com', objects, clientId: 'c', clientSecret: 's', refreshToken: 'stale' });
    const form = { ...completeForm(), sources: [sf] };
    const source = toConfigurationPayload(toCreateInput(form)).sources[0];
    // Client credentials is the default flow: the Connected App key is a setting, the hidden refresh token is dropped.
    expect(source.settings).toMatchObject({ authType: 'client_credentials', baseUrl: 'https://acme.my.salesforce.com', clientId: 'c', apiVersion: '59.0' });
    expect(JSON.parse(source.settings.objects)).toEqual([{ name: 'Account', fields: ['Name', 'Industry'] }]);
    expect(source.credentials).toEqual({ clientSecret: 's' });
    expect(source.credentials.refreshToken).toBeUndefined();
  });

  it('shapes an integration request as the integration settings type it', () => {
    const pg = withValues('postgresql', {
      host: 'db',
      port: '5432',
      database: 'cetest',
      schema: 'kb',
      username: 'u',
      password: ' p ',
      tables: serializeTables([{ tableName: ' articles ', primaryKey: 'id ', columns: 'title, body,, category', updatedAtColumn: '' }]),
      pollInterval: '60',
    });
    expect(toIntegrationRequest(pg, 'postgresql').settings).toEqual({
      host: 'db',
      port: 5432,
      databaseName: 'cetest',
      schema: 'kb',
      username: 'u',
      password: ' p ',
      tables: [{ name: 'articles', primaryKey: 'id', columns: ['title', 'body', 'category'] }],
      pollInterval: 60,
    });

    // Several tables, each as its own entry: columns and the updated-at column only when given.
    const mysql = withValues('mysql', {
      host: 'db',
      database: 'hr',
      username: 'u',
      password: 'p',
      tables: serializeTables([
        { tableName: 'EMPLOYEE', primaryKey: 'ID', columns: 'ID, NAME', updatedAtColumn: ' UPDATED_AT ' },
        { tableName: 'DEPT', primaryKey: 'DEPT_ID', columns: ' , ', updatedAtColumn: '' },
      ]),
    });
    expect(toIntegrationRequest(mysql, 'mysql').settings).toEqual({
      host: 'db',
      port: 3306,
      databaseName: 'hr',
      username: 'u',
      password: 'p',
      tables: [
        { name: 'EMPLOYEE', primaryKey: 'ID', columns: ['ID', 'NAME'], updatedAtColumn: 'UPDATED_AT' },
        { name: 'DEPT', primaryKey: 'DEPT_ID' },
      ],
    });
    // The configuration payload carries the same tables as one JSON setting.
    const configured = toConfigurationPayload(toCreateInput({ ...completeForm(), sources: [mysql] })).sources[0].settings;
    expect(JSON.parse(configured.tables)).toEqual(toIntegrationRequest(mysql, 'mysql').settings.tables);

    const sf = withValues('salesforce', {
      baseUrl: 'https://acme.my.salesforce.com',
      objects: serializeObjects([
        { name: ' Account ', fields: 'Name, Industry' },
        { name: 'Contact', fields: 'FirstName,, Email ' },
      ]),
      clientId: 'c',
      clientSecret: 's',
      refreshToken: 'stale',
      rmlMapping: '@prefix ex: <http://ex> .',
    });
    // The auth flow nests under auth; each object is its own entry; the hidden refresh token and the mapping file are left out.
    expect(toIntegrationRequest(sf, 'salesforce').settings).toEqual({
      baseUrl: 'https://acme.my.salesforce.com',
      auth: { type: 'client_credentials', clientId: 'c', clientSecret: 's' },
      objects: [
        { name: 'Account', fields: ['Name', 'Industry'] },
        { name: 'Contact', fields: ['FirstName', 'Email'] },
      ],
      apiVersion: '59.0',
    });

    const calendar = withValues('google-calendar', { authType: 'bearer', token: 't', eventTypes: 'default' });
    expect(toIntegrationRequest(calendar, 'google_calendar').settings).toEqual({ auth: { type: 'bearer', token: 't' }, calendarId: 'primary', eventTypes: ['default'], includePrivateEvents: false, pollInterval: 900, pageSize: 250 });
  });

  it('sends a structured connector’s RML mapping with its integration request', () => {
    const rml = '@prefix rr: <http://www.w3.org/ns/r2rml#> .';
    expect(toIntegrationRequest(withValues('mysql', { rmlMapping: `${rml}\n` }), 'mysql').rmlMapping).toBe(rml);
    expect(toIntegrationRequest(withValues('mysql', {}), 'mysql')).not.toHaveProperty('rmlMapping');
  });

  it('refuses an RML mapping over the engine’s limit', () => {
    const [field] = RML_MAPPING;
    expect(sourceFieldError(field, 'a'.repeat(100_000))).toBe('');
    expect(sourceFieldError(field, 'a'.repeat(100_001))).toBe('Mapping file must be at most 100,000 characters.');
  });

  it('summarizes sources for review', () => {
    expect(summarizeSource(withValues('amazons3', { bucketName: 'docs', prefix: 'kb/' }))).toBe('docs · kb/');
    expect(summarizeSource(withValues('website', { urls: 'https://a.com\nhttps://b.com' }))).toBe('2 URLs');
    expect(summarizeSource(blankSource('gdrive'))).toBe('Not configured yet');
    expect(summarizeSource(blankSource('upload'))).toBe('Upload files after the engine is created');
    expect(summarizeAudience([RULE, { group: 'support', role: 'developer' }], { admin: 'Admin' })).toBe('engineering → Admin · support → developer');
    expect(summarizeAudience([{ group: '', role: '' }])).toBe('Not visible to anyone yet');
  });
});

describe('exposure snippets', () => {
  it("builds a curl against the engine's one public route, leaving the search and limit to the engine", () => {
    const curl = buildQueryCurl('https://engine.example.com');
    expect(curl).toContain('https://engine.example.com/v1/context');
    expect(curl).toContain('"query": "What is our rollback procedure?"');
    // The engine is its address, and it decides whether to answer; neither is in the body.
    expect(curl).not.toContain('spaceId');
    expect(curl).not.toContain('"mode"');
    expect(curl).not.toContain('/v1/answer');
    expect(curl).toContain('X-API-Key: $API_KEY');
  });

  it('keeps a question from a link inside the curl body when pasted into a shell', () => {
    const curl = buildQueryCurl('https://engine.example.com', "x' ; touch /tmp/pwned ; echo '");
    const body = curl.slice(curl.indexOf("-d '"));
    expect(body).toBe(`-d '${JSON.stringify({ query: "x' ; touch /tmp/pwned ; echo '" }, null, 2).replaceAll("'", "'\\''")}'`);
  });

  it('shows the public response with an answer only for an engine that answers', () => {
    const answered = JSON.parse(buildQueryResponseExample(true, 'agentic'));
    expect(Object.keys(answered)).toEqual(['state', 'search', 'answer', 'statements', 'evidence', 'agent']);
    expect(typeof answered.answer).toBe('string');
    const plain = JSON.parse(buildQueryResponseExample(false));
    expect(plain).toMatchObject({ search: 'deterministic', answer: null });
    expect(plain).not.toHaveProperty('agent');
  });

  it('builds an mcp client config keyed by the engine name', () => {
    const cfg = JSON.parse(buildMcpClientConfig('https://engine.example.com/', 'Support Knowledge!'));
    expect(Object.keys(cfg.mcpServers)).toEqual(['support-knowledge']);
    expect(cfg.mcpServers['support-knowledge'].url).toBe('https://engine.example.com/v1/mcp');
    expect(cfg.mcpServers['support-knowledge'].headers).toEqual({ 'X-API-Key': '<api key>' });
  });
});

describe('shared api key', () => {
  it('only offers sharing when providers match and copies the key on submit', () => {
    const form = completeForm();
    expect(canShareApiKey(form.embedding, form.llm)).toBe(false); // openai vs anthropic
    const sameProvider: ContextEngineForm = { ...form, llm: { ...blankLlm('openai'), model: 'gpt-4.1', apiKey: '' }, shareApiKey: true };
    expect(canShareApiKey(sameProvider.embedding, sameProvider.llm)).toBe(true);
    expect(effectiveLlm(sameProvider)?.apiKey).toBe('sk-test');
    expect(modelsStepBlocker(sameProvider)).toBeNull();
    expect(modelsStepBlocker({ ...sameProvider, shareApiKey: false })).toBe('Complete the ingestion language model');
    expect(toCreateInput(sameProvider).llm.apiKey).toBe('sk-test');
  });

  it('names the first missing piece of the models step', () => {
    const noAnswerModel = { answersEnabled: true, answerLlm: null };
    expect(modelsStepBlocker({ embedding: null, llm: null, shareApiKey: false, ...noAnswerModel })).toBe('Choose an embedding model');
    expect(modelsStepBlocker({ embedding, llm: null, shareApiKey: false, ...noAnswerModel })).toBe('Choose an ingestion language model');
  });

  it('checks a separate answer model only while answers are offered', () => {
    const form = { ...completeForm(), answerLlm: blankLlm('openai') };
    expect(modelsStepBlocker(form)).toBe('Complete the answer language model');
    expect(modelsStepBlocker({ ...form, answersEnabled: false })).toBeNull();
    const chosen = { ...form, answerLlm: { ...blankLlm('openai'), model: 'gpt-5', apiKey: 'sk-answer' } };
    expect(modelsStepBlocker(chosen)).toBeNull();
    expect(toCreateInput(chosen).answers).toEqual({ enabled: true, model: chosen.answerLlm });
    expect(toCreateInput({ ...chosen, answersEnabled: false }).answers).toEqual({ enabled: false, model: null });
    expect(toCreateInput(completeForm()).answers).toEqual({ enabled: true, model: null });
  });
});

describe('answer model choice', () => {
  const different = { ...blankLlm('openai'), model: 'gpt-5', apiKey: 'sk-answer' };

  it('reads the choice from the form', () => {
    expect(answerChoice({ answersEnabled: true, answerLlm: null })).toBe('same');
    expect(answerChoice({ answersEnabled: true, answerLlm: different })).toBe('different');
    expect(answerChoice({ answersEnabled: false, answerLlm: null })).toBe('off');
  });

  it('reads a restored draft that is off but still holds a model as off', () => {
    expect(answerChoice({ answersEnabled: false, answerLlm: different })).toBe('off');
  });

  it('maps same and off onto no separate model', () => {
    const form = { ...completeForm(), answerLlm: different };
    expect(applyAnswerChoice('same', form)).toEqual({ answersEnabled: true, answerLlm: null });
    expect(applyAnswerChoice('off', form)).toEqual({ answersEnabled: false, answerLlm: null });
  });

  it('starts a different model on the language model provider', () => {
    expect(applyAnswerChoice('different', completeForm())).toEqual({ answersEnabled: true, answerLlm: blankLlm('anthropic') });
    expect(applyAnswerChoice('different', { llm: null, answerLlm: null }).answerLlm).toEqual(blankLlm(LLM_PROVIDERS[0].id));
  });

  it('keeps a different model already chosen', () => {
    expect(applyAnswerChoice('different', { ...completeForm(), answerLlm: different })).toEqual({ answersEnabled: true, answerLlm: different });
  });

  it('round-trips each choice through the form state', () => {
    for (const choice of ['same', 'different', 'off'] as const) {
      expect(answerChoice(applyAnswerChoice(choice, completeForm()))).toBe(choice);
    }
  });

  it('blocks the models step only while a different model is incomplete', () => {
    const form = completeForm();
    expect(modelsStepBlocker({ ...form, ...applyAnswerChoice('same', form) })).toBeNull();
    expect(modelsStepBlocker({ ...form, ...applyAnswerChoice('off', form) })).toBeNull();
    expect(modelsStepBlocker({ ...form, ...applyAnswerChoice('different', form) })).toBe('Complete the answer language model');
    expect(modelsStepBlocker({ ...form, ...applyAnswerChoice('different', { ...form, answerLlm: different }) })).toBeNull();
  });
});

describe('drafts', () => {
  it('strips every secret and round-trips the rest', () => {
    const form = completeForm();
    const draft = toDraft(form, '2026-09-23T10:00:00Z');
    expect(draft.form.sources[0].values.accessToken).toBe('');
    expect(draft.form.sources[0].values.repositoryUrl).toBe('https://github.com/wso2/docs');
    expect(draft.form.embedding?.apiKey).toBe('');
    expect(draft.form.llm?.apiKey).toBe('');
    expect(draft.form.llm?.model).toBe('claude-sonnet-4-6');
    const restored = fromDraft(JSON.stringify(draft));
    expect(restored?.savedAt).toBe('2026-09-23T10:00:00Z');
    expect(restored?.form.name).toBe('Support knowledge');
    expect(restored?.form.roles).toEqual(['admin']);
    expect(restored?.form.answersEnabled).toBe(true);
    const separate = toDraft({ ...form, answersEnabled: false, answerLlm: { ...blankLlm('openai'), model: 'gpt-5', apiKey: 'sk-answer' } }, 'x');
    expect(separate.form.answerLlm?.apiKey).toBe('');
    const reopened = fromDraft(JSON.stringify(separate))!.form;
    expect(reopened.answersEnabled).toBe(false);
    expect(reopened.answerLlm?.model).toBe('gpt-5');
  });

  it('rejects malformed or foreign drafts', () => {
    expect(fromDraft(null)).toBeNull();
    expect(fromDraft('not json')).toBeNull();
    expect(fromDraft(JSON.stringify({ v: 2, form: {} }))).toBeNull();
    // Malformed models in an old draft are dropped or coerced, never handed to the wizard's checks.
    const malformed = { v: 1, savedAt: 'x', form: { sources: [], roles: [], name: 'E', embedding: 'openai', llm: { provider: 'openai' }, storage: {} } };
    const bad = fromDraft(JSON.stringify(malformed))!.form;
    expect(bad.embedding).toBeNull();
    expect(bad.llm).toEqual({ provider: 'openai', model: '', apiKey: '', azureBaseUrl: '', azureApiVersion: '' });
    expect(fromDraft(JSON.stringify({ ...malformed, form: { ...malformed.form, llm: { provider: 'nope', model: 'x' } } }))!.form.llm).toBeNull();
    expect(fromDraft(JSON.stringify({ v: 1, form: { name: 'x' } }))).toBeNull();
  });

  it('drops a model whose provider is no longer offered, and keeps the rest of the draft', () => {
    const form = toDraft(completeForm(), 'x').form;
    const stale = { v: 1, savedAt: 'x', form: { ...form, embedding: { ...form.embedding, provider: 'azure_openai' }, llm: { ...form.llm, provider: 'mistral' }, answerLlm: { ...blankLlm('openai'), provider: 'azure_openai', model: 'dep' } } };
    const restored = fromDraft(JSON.stringify(stale))!.form;
    expect(restored.embedding).toBeNull();
    expect(restored.llm).toBeNull();
    // A separate answer model stays separate, with a model to choose, instead of turning into the language model.
    expect(restored.answerLlm).toEqual(blankLlm('openai'));
    expect(answerChoice(restored)).toBe('different');
    expect(restored.name).toBe('Support knowledge');
    expect(restored.sources).toHaveLength(1);
  });

  it('knows when there is nothing worth keeping', () => {
    const empty = { sources: [], roles: [], embedding: null, llm: null, shareApiKey: false, answersEnabled: true, answerLlm: null, database: defaultDatabaseChoice() };
    expect(isFormDirty({ ...empty, storage: defaultStorage(), name: '', description: '  ' })).toBe(false);
    expect(isFormDirty({ ...empty, answersEnabled: false, storage: defaultStorage(), name: '', description: '' })).toBe(true);
    expect(isFormDirty({ ...empty, storage: { ...defaultStorage(), vector: { mode: 'infrastructure', serverId: 's1', serverName: 'v', database: 'd' } }, name: '', description: '' })).toBe(true);
    expect(isFormDirty({ ...completeForm(), sources: [], roles: [], embedding: null, llm: null, description: '' })).toBe(true); // name
    expect(isFormDirty({ ...empty, storage: defaultStorage(), database: { ...defaultDatabaseChoice(), mode: 'external' }, name: '', description: '' })).toBe(true);
  });

  it("keeps the own database's details but not its password, and restores old drafts to the managed one", () => {
    const form = { ...completeForm(), database: ownDatabase() };
    const draft = toDraft(form, 'x');
    expect(draft.form.database.password).toBe('');
    expect(fromDraft(JSON.stringify(draft))!.form.database).toEqual({ ...ownDatabase(), password: '' });
    const { database: _dropped, ...old } = draft.form;
    expect(fromDraft(JSON.stringify({ ...draft, form: old }))!.form.database).toEqual(defaultDatabaseChoice());
    expect(fromDraft(JSON.stringify({ ...draft, form: { ...old, database: { mode: 'external', port: 5432, sslMode: 'disable' } } }))!.form.database).toEqual({ ...defaultDatabaseChoice(), mode: 'external' });
  });
});

const PEM = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';

function ownDatabase(over: Partial<DatabaseChoice> = {}): DatabaseChoice {
  return { mode: 'external', host: ' db.example.com ', port: '5433', database: 'context', username: 'engine', password: ' s3cret ', sslMode: 'verify-full', caCertificate: `${PEM}\n`, ...over };
}

describe('own database', () => {
  it('asks nothing of the managed database', () => {
    expect(databaseFieldErrors(defaultDatabaseChoice())).toEqual({});
    expect(databaseStepBlocker({ ...defaultDatabaseChoice(), host: 'bad host' })).toBeNull();
  });

  it('accepts complete details', () => {
    expect(databaseFieldErrors(ownDatabase())).toEqual({});
    expect(databaseStepBlocker(ownDatabase())).toBeNull();
    expect(isFormComplete({ ...completeForm(), database: ownDatabase() })).toBe(true);
    expect(isFormComplete({ ...completeForm(), database: ownDatabase({ host: '' }) })).toBe(false);
  });

  it('checks each field and reports the first problem as the blocker', () => {
    const blank = { ...defaultDatabaseChoice(), mode: 'external' as const, port: '' };
    expect(Object.keys(databaseFieldErrors(blank))).toEqual(['host', 'port', 'database', 'username', 'password', 'caCertificate']);
    expect(databaseStepBlocker(blank)).toBe('Enter the host');
    expect(databaseFieldErrors(ownDatabase({ host: 'postgres://db' })).host).toMatch(/without a scheme/);
  });

  it.each(['db.example.com:5432', 'engine@db.example.com', 'db/x', 'db?x', 'db#x', '[::1]', 'db example.com', '1.2.3.4:5432', ':5432'])('rejects the host %j', (host) => {
    expect(databaseFieldErrors(ownDatabase({ host })).host).toBe('Enter a host name or IP address, without a scheme, port or user');
  });

  it.each(['db.example.com', '10.0.0.5', '::1', '2001:db8::1', '::ffff:10.0.0.5', 'localhost'])('accepts the host %j', (host) => {
    expect(databaseFieldErrors(ownDatabase({ host })).host).toBeUndefined();
    expect(databaseFieldErrors(ownDatabase({ database: '  ' })).database).toBe('Enter the database name');
  });

  it.each(['0', '65536', '54a', '-1', '5.5'])('rejects port %s', (port) => {
    expect(databaseFieldErrors(ownDatabase({ port })).port).toBe('Enter a port from 1 to 65535');
  });

  it.each(['1', '5432', '65535'])('accepts port %s', (port) => {
    expect(databaseFieldErrors(ownDatabase({ port })).port).toBeUndefined();
  });

  it('needs a PEM CA certificate for verify-ca and verify-full only', () => {
    expect(databaseFieldErrors(ownDatabase({ sslMode: 'verify-ca', caCertificate: '' })).caCertificate).toMatch(/verify-ca needs it/);
    expect(databaseFieldErrors(ownDatabase({ caCertificate: 'MIIB' })).caCertificate).toMatch(/BEGIN CERTIFICATE/);
    expect(databaseFieldErrors(ownDatabase({ sslMode: 'require', caCertificate: '' }))).toEqual({});
    expect(isPemCertificate(`  ${PEM}  `)).toBe(true);
    expect(isPemCertificate('-----BEGIN CERTIFICATE-----')).toBe(false);
  });

  it('maps to the BFF shape: trimmed, numeric port, the password as typed, the CA only when used', () => {
    expect(toExternalDatabase(ownDatabase())).toEqual({ host: 'db.example.com', port: 5433, database: 'context', username: 'engine', password: ' s3cret ', sslMode: 'verify-full', caCertificate: PEM });
    expect(toExternalDatabase(ownDatabase({ sslMode: 'require' }))).not.toHaveProperty('caCertificate');
  });

  it('sends the own database on create, and nothing for the managed one', () => {
    expect(toBffCreateRequest(toCreateInput(completeForm()))).not.toHaveProperty('database');
    expect(toBffCreateRequest(toCreateInput({ ...completeForm(), database: ownDatabase() })).database).toEqual(toExternalDatabase(ownDatabase()));
  });

  it('ignores the per-store choices, hidden for the own server, in the blocker and the request', () => {
    const hidden = { ...defaultStorage(), graph: { mode: 'external' as const, uri: 'bolt://g:7687', database: 'neo4j', user: 'u', password: 'p' } };
    expect(storageStepBlocker(hidden)).not.toBeNull();
    expect(storageAndDatabaseBlocker({ storage: hidden, database: ownDatabase() })).toBeNull();
    expect(storageAndDatabaseBlocker({ storage: hidden, database: { ...ownDatabase(), mode: 'managed' } })).toBe(storageStepBlocker(hidden));
    expect(isFormComplete({ ...completeForm(), storage: hidden, database: ownDatabase() })).toBe(true);
    expect(toCreateInput({ ...completeForm(), storage: hidden, database: ownDatabase() }).storage).toEqual(defaultStorage());
  });
});

function engineDetail(over: Partial<ContextEngineDetail> = {}): ContextEngineDetail {
  return {
    id: 'support-knowledge',
    handle: 'support-knowledge',
    name: 'Support Knowledge',
    description: '',
    state: 'ready',
    createdAt: '2026-09-23T09:00:00Z',
    access: { api: false, mcp: false },
    environment: 'development',
    project: 'defaultaiproject',
    component: 'ce-57c584b7be',
    sources: [
      { id: 's1', name: 'Platform docs', type: 'github', state: 'ready' },
      { id: 's2', name: 'Support runbooks', type: 'confluence', state: 'ready' },
    ],
    models: { embedding: null, llm: null },
    queryRoles: [],
    exposure: { api: false, mcp: false, answers: true, agenticSearch: true, defaultSearch: 'agentic' },
    storage: null,
    database: 'managed',
    ...over,
  };
}

describe('first run', () => {
  it('marks the first unfinished step current and the rest todo', () => {
    const steps = getStartedSteps(engineDetail(), false);
    expect(steps.map((s) => s.id)).toEqual(['index', 'ask', 'publish', 'grant']);
    expect(steps.map((s) => s.state)).toEqual(['current', 'todo', 'todo', 'todo']);
    expect(steps[0].description).toBe('Items become searchable as the connector delivers them from 2 sources.');
    const indexed = { sourceCount: 2, processed: 2, active: 0, reading: 0, waiting: 0, hidden: 0, percent: 100, failedItems: 0 };
    const later = getStartedSteps(engineDetail({ queryRoles: ['admin'] }), true, indexed);
    expect(later.map((s) => s.state)).toEqual(['done', 'done', 'current', 'done']);
    expect(later[3].description).toBe('1 role can query.');
  });

  it('completes the index step from source progress once nothing is still moving', () => {
    const summary = { sourceCount: 2, processed: 1, active: 1, reading: 0, waiting: 0, hidden: 0, percent: 50, failedItems: 0 };
    const moving = getStartedSteps(engineDetail(), false, summary);
    expect(moving[0].state).toBe('current');
    expect(moving[0].description).toBe('Syncing 1 of 2 sources. Items become searchable as the connector delivers them from 2 sources.');
    expect(getStartedSteps(engineDetail(), false, { ...summary, active: 0, waiting: 1 })[0].state).toBe('done');
    expect(getStartedSteps(engineDetail(), false, { ...summary, processed: 0, active: 0, waiting: 2 })[0].state).toBe('current');
  });

  it('talks about files, not a connector, when every source is an upload', () => {
    const uploads = engineDetail({ sources: [{ id: 's1', name: 'File Upload', type: 'upload', state: 'ready' }] });
    const summary = { sourceCount: 1, processed: 1, active: 1, reading: 0, waiting: 0, hidden: 0, percent: 50, failedItems: 0 };
    expect(getStartedSteps(uploads, false, summary)[0].description).toBe('Syncing 1 source.');
    expect(getStartedSteps(uploads, false)[0].description).toBe('Files become searchable after upload.');
    expect(getStartedSteps(engineDetail(), false)[2]).toMatchObject({ title: 'Connect an agent' });
  });

  it('marks the connect step done once the API or MCP tab was opened, unless access is known to be off', () => {
    expect(getStartedSteps(engineDetail({ access: undefined }), false, null, false, true)[2].state).toBe('done');
    expect(getStartedSteps(engineDetail(), false, null, false, true)[2].state).toBe('todo');
    expect(getStartedSteps(engineDetail({ access: { api: false, mcp: true } }), false, null, false, true)[2].state).toBe('done');
    expect(getStartedSteps(engineDetail({ access: { api: true, mcp: true } }), false)[2].state).not.toBe('done');
  });
});

describe('playground mode and search', () => {
  const exposure = (over: Partial<ContextEngineDetail['exposure']> = {}): ContextEngineDetail['exposure'] => ({ api: false, mcp: false, answers: true, agenticSearch: true, defaultSearch: 'agentic', ...over });

  it('asks every question for an answer when the engine offers answers, and for facts only when it does not', () => {
    expect(engineQueryMode(engineDetail())).toBe('answer');
    expect(engineQueryMode(engineDetail({ exposure: exposure({ answers: false }) }))).toBe('context');
  });

  it("starts with the engine's default search until the user picks one", () => {
    expect(playgroundSearch(exposure())).toBe('agentic');
    expect(playgroundSearch(exposure({ defaultSearch: 'deterministic' }))).toBe('deterministic');
    expect(playgroundSearch(exposure(), 'deterministic')).toBe('deterministic');
    expect(playgroundSearch(exposure({ defaultSearch: 'deterministic' }), 'agentic')).toBe('agentic');
  });

  it('never searches agentically on an engine that does not offer it, whatever the default or the choice', () => {
    expect(playgroundSearch(exposure({ agenticSearch: false }))).toBe('deterministic');
    expect(playgroundSearch(exposure({ agenticSearch: false }), 'agentic')).toBe('deterministic');
  });
});

describe('a failed answer', () => {
  const failed = (status: number, code: string, message = 'The answer model rejected the key.') => new HttpError(status, JSON.stringify({ code, message, traceId: 't' }));
  const input = { engineId: 'e', question: 'Who does John Doe report to?', mode: 'answer' as const, limit: 15, search: 'agentic' as const };
  const facts = { queryId: 'q2', state: 'completed', evidence: [], facts: [], conflicts: [], insufficientEvidence: false, traceId: 't2' };

  it('is a 503 from the answer model: unavailable, or a model provider failure', () => {
    expect(isAnswerModelFailure(failed(503, 'unavailable'))).toBe(true);
    expect(isAnswerModelFailure(failed(503, 'backend_model_access_denied'))).toBe(true);
    expect(isAnswerModelFailure(failed(503, 'search_failed'))).toBe(false);
    expect(isAnswerModelFailure(failed(502, 'unavailable'))).toBe(false);
    expect(isAnswerModelFailure(new Error('down'))).toBe(false);
  });

  it('asks once more for the facts alone, with the same question, search and limit, and keeps why', async () => {
    const run = vi.fn().mockRejectedValueOnce(failed(503, 'backend_model_access_denied')).mockResolvedValueOnce(facts);
    await expect(askWithAnswerFallback(run, input)).resolves.toEqual({ result: facts, mode: 'context', answerError: 'The answer model rejected the key.' });
    expect(run).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenLastCalledWith({ ...input, mode: 'context' });
  });

  it('passes an answer straight through, and leaves other failures as errors', async () => {
    await expect(askWithAnswerFallback(vi.fn().mockResolvedValue(facts), input)).resolves.toEqual({ result: facts, mode: 'answer' });
    const searchFailed = failed(503, 'search_failed');
    const run = vi.fn().mockRejectedValue(searchFailed);
    await expect(askWithAnswerFallback(run, input)).rejects.toBe(searchFailed);
    expect(run).toHaveBeenCalledTimes(1);
    // A context question has no answer to give up on.
    const unavailable = failed(503, 'unavailable');
    await expect(askWithAnswerFallback(vi.fn().mockRejectedValue(unavailable), { ...input, mode: 'context' })).rejects.toBe(unavailable);
  });

  it("gives the retry's own failure when asking for the facts fails too", async () => {
    const second = failed(503, 'search_failed');
    const run = vi.fn().mockRejectedValueOnce(failed(503, 'unavailable')).mockRejectedValueOnce(second);
    await expect(askWithAnswerFallback(run, input)).rejects.toBe(second);
  });
});

describe('owner grant and evidence labels', () => {
  it('keys the creator grant by principal within the grant-id charset', () => {
    expect(ownerGrantId('prn_5489f0de')).toBe('owner-prn_5489f0de');
    expect(ownerGrantId('user@example.com')).toBe('owner-user-example.com');
  });

  it('turns chunk locations into human parts', () => {
    expect(evidenceLocationLabel('chunk:0')).toBe('Part 1');
    expect(evidenceLocationLabel('page 4')).toBe('page 4');
    expect(evidenceLocationLabel(undefined)).toBe('');
  });

  it('restores a draft saved before visibility existed with no rules and everyone visibility', () => {
    const old = JSON.stringify({ v: 1, savedAt: 'x', form: { sources: [{ type: 'upload', name: 'Files', values: {} }], roles: [], name: 'n', description: '' } });
    const restored = fromDraft(old)?.form.sources[0];
    expect(restored?.audience).toEqual([]);
    expect(restored?.stagedVisibility).toEqual({ kind: 'everyone' });
  });
});

describe('playground helpers', () => {
  it('seeds suggestions from source names', () => {
    const qs = suggestedQuestions(engineDetail());
    expect(qs[0]).toBe('Summarize what is in Platform docs');
    expect(qs[1]).toBe('Summarize what is in Support runbooks');
    expect(qs.length).toBeLessThanOrEqual(4);
    expect(suggestedQuestions({ sources: [] })).toEqual(['What should a new team member read first?', 'Which documents mention rate limits or quotas?']);
  });
});

describe('mcp client configs', () => {
  it('shapes the same server for each client', () => {
    const cfgs = buildMcpClientConfigs('https://engine.example.com', 'Support Knowledge');
    expect(cfgs.map((c) => c.id)).toEqual(['claude-desktop', 'cursor', 'vscode', 'generic']);
    const claude = JSON.parse(cfgs[0].json);
    expect(claude.mcpServers['support-knowledge'].url).toBe('https://engine.example.com/v1/mcp');
    const vscode = JSON.parse(cfgs[2].json);
    expect(vscode.servers['support-knowledge'].type).toBe('http');
    expect(cfgs[1].path).toBe('.cursor/mcp.json');
  });
});

describe('storage', () => {
  it('managed stores are always usable; infrastructure needs a server and a database', () => {
    expect(storageSelectionError('vector', { mode: 'managed' })).toBe('');
    expect(storageSelectionError('vector', { mode: 'infrastructure', serverId: '', serverName: '', database: '' })).toBe('Choose a vector database server, or switch to Engine managed');
    expect(storageSelectionError('relational', { mode: 'infrastructure', serverId: 's1', serverName: 'platform-db', database: ' ' })).toBe('Enter the database to use on platform-db');
    expect(storageSelectionError('relational', { mode: 'infrastructure', serverId: 's1', serverName: 'platform-db', database: 'context_engine' })).toBe('');
  });

  it('external graph needs a graph uri and full credentials', () => {
    expect(isGraphUri('bolt://graph.internal:7687')).toBe(true);
    expect(isGraphUri('neo4j+s://abc.databases.neo4j.io')).toBe(true);
    expect(isGraphUri('graph.internal:7687')).toBe(false);
    const ext = { mode: 'external' as const, uri: 'bolt://graph.internal:7687', database: 'neo4j', user: 'neo4j', password: 'pw' };
    expect(storageSelectionError('graph', ext)).toBe('');
    expect(storageSelectionError('graph', { ...ext, uri: 'nope' })).toBe('Enter a bolt://, neo4j:// or http(s):// URI');
    expect(storageSelectionError('graph', { ...ext, password: '' })).toBe('Enter the database, user and password');
  });

  it('the step blocker accepts only engine managed stores for now', () => {
    expect(storageStepBlocker(defaultStorage())).toBeNull();
    expect(storageStepBlocker({ ...defaultStorage(), relational: { mode: 'infrastructure', serverId: 's1', serverName: 'pg', database: 'context' } })).toBe('Only engine managed storage is available for now');
  });

  it('summarizes each mode in two lines', () => {
    expect(summarizeStorage('graph', { mode: 'managed' }, 'embedded')).toEqual({ primary: 'Engine managed', secondary: 'Kuzu · built in' });
    expect(summarizeStorage('vector', { mode: 'infrastructure', serverId: 's1', serverName: 'support-vectors', database: 'context_vectors' }, 'embedded')).toEqual({ primary: 'support-vectors', secondary: 'pgvector · context_vectors' });
    expect(summarizeStorage('graph', { mode: 'external', uri: 'bolt://graph.internal:7687', database: 'neo4j', user: 'u', password: 'p' }, 'embedded')).toEqual({ primary: 'Neo4j', secondary: 'graph.internal:7687 · neo4j' });
  });

  it.each([
    ['vector', 'embedded', 'LanceDB · built in'],
    ['relational', 'embedded', 'SQLite · built in'],
    ['graph', 'embedded', 'Kuzu · built in'],
    ['vector', 'postgres', 'PostgreSQL + pgvector · own server'],
    ['relational', 'postgres', 'PostgreSQL · own server'],
    ['graph', 'postgres', 'PostgreSQL · own server'],
  ] as const)('names the engine managed %s store of a deployment whose engines are %s', (kind, server, secondary) => {
    expect(summarizeStorage(kind, { mode: 'managed' }, server)).toEqual({ primary: 'Engine managed', secondary });
  });

  it('maps to the engine payload and requires a resolved connection for infrastructure', () => {
    expect(toStoragePayload('relational', { mode: 'managed' })).toEqual({ provider: 'sqlite' });
    const infra = { mode: 'infrastructure' as const, serverId: 's1', serverName: 'platform-db', database: 'context_engine' };
    expect(() => toStoragePayload('relational', infra)).toThrow();
    expect(toStoragePayload('relational', infra, { host: 'h', port: '5432', user: 'admin', password: 'pw', sslRequired: true })).toEqual({
      provider: 'postgres',
      serverId: 's1',
      serverName: 'platform-db',
      host: 'h',
      port: '5432',
      database: 'context_engine',
      user: 'admin',
      password: 'pw',
      sslRequired: true,
    });
    const payload = toConfigurationPayload(toCreateInput({ ...completeForm(), storage: { ...defaultStorage(), graph: { mode: 'external', uri: 'bolt://g:7687', database: 'neo4j', user: 'u', password: 'p' } } }));
    expect(payload.storage.vector).toEqual({ provider: 'lancedb' });
    expect(payload.storage.graph).toEqual({ provider: 'neo4j', uri: 'bolt://g:7687', database: 'neo4j', user: 'u', password: 'p' });
  });

  it('sanitizes stored storage and strips the external password from drafts', () => {
    expect(sanitizeStorage(undefined)).toEqual(defaultStorage());
    expect(sanitizeStorage({ vector: { mode: 'infrastructure', serverId: 's1', serverName: 'v', database: 'd' }, graph: { mode: 'bogus' } })).toEqual({ ...defaultStorage(), vector: { mode: 'infrastructure', serverId: 's1', serverName: 'v', database: 'd' } });
    const form = { ...completeForm(), storage: { ...defaultStorage(), graph: { mode: 'external' as const, uri: 'bolt://g:7687', database: 'neo4j', user: 'u', password: 'secret' } } };
    const draft = toDraft(form, '2026-09-24T10:00:00Z');
    expect(draft.form.storage.graph).toEqual({ mode: 'external', uri: 'bolt://g:7687', database: 'neo4j', user: 'u', password: '' });
    expect(fromDraft(JSON.stringify(draft))?.form.storage.graph.mode).toBe('external');
  });
});

type ProgressOverrides = { [K in keyof SourceProgress]?: K extends 'sourceId' ? string : Partial<SourceProgress[K]> };

const progress = (o: ProgressOverrides = {}): SourceProgress => ({
  sourceId: o.sourceId ?? 'src_1',
  reading: { state: 'idle', ...o.reading },
  processing: { total: 0, queued: 0, running: 0, succeeded: 0, failed: 0, percent: null, inProgress: [], bytes: null, ...o.processing },
  records: { active: 0, quarantined: 0, deleted: 0, ...o.records },
  indexing: { state: 'not_collected', expected: null, indexed: null, indexing: null, failed: null, missing: null, percent: null, failures: {}, ...o.indexing },
});

describe('source progress', () => {
  it('tells the operator what to fix when files failed on the model provider', () => {
    expect(sourceFailureNotice(progress({ indexing: { state: 'ok', expected: 3, indexed: 1, failed: 2, failures: { backend_model_access_denied: 2 } } }))).toBe(
      "2 files in this source are not searchable: the model provider rejected the engine's API key, or the key may not use the configured model. Fix the engine's model settings.",
    );
    expect(sourceFailureNotice(progress({ indexing: { state: 'ok', expected: 2, indexed: 1, failed: 1, failures: { backend_model_unavailable: 1 } } }))).toBe('1 file in this source is not searchable: the engine could not reach its model provider.');
    // Two codes have no single cause, so the notice counts every file and names none. It names no retry either, since a connector source has no Retry.
    expect(sourceFailureNotice(progress({ indexing: { state: 'ok', expected: 4, indexed: 1, failed: 3, failures: { backend_model_access_denied: 2, backend_model_quota_exceeded: 1 } } }))).toBe(
      '3 files in this source are not searchable: the model provider failed on them for more than one reason.',
    );
    // A file the engine cannot read is the file's own problem, told on its row, not a notice.
    expect(sourceFailureNotice(progress({ indexing: { state: 'ok', expected: 2, indexed: 1, failed: 1, failures: { extraction_unsupported: 1 } } }))).toBeNull();
    expect(sourceFailureNotice(progress({ indexing: { state: 'unavailable', failures: { backend_model_access_denied: 2 } } }))).toBeNull();
    expect(sourceFailureNotice(progress())).toBeNull();
  });

  it('reads the engine error code from a failed request', () => {
    expect(engineErrorCode(new HttpError(503, 'HTTP 503: {"code":"backend_model_access_denied","message":"The model provider rejected the key"}'))).toBe('backend_model_access_denied');
    expect(engineErrorCode(new HttpError(503, 'HTTP 503: Service Unavailable'))).toBeNull();
    expect(engineErrorCode(new Error('offline'))).toBeNull();
  });

  it('derives the pipeline status in priority order', () => {
    expect(sourceProgressStatus(progress())).toBe('waiting');
    expect(sourceProgressStatus(progress({ reading: { state: 'reading' }, processing: { total: 4, queued: 4, percent: 0 } }))).toBe('reading');
    expect(sourceProgressStatus(progress({ reading: { state: 'completed' }, processing: { total: 4, queued: 1, running: 1, succeeded: 2, percent: 50 } }))).toBe('processing');
    expect(sourceProgressStatus(progress({ reading: { state: 'completed' }, processing: { total: 4, succeeded: 4, percent: 100 }, records: { active: 4 }, indexing: { state: 'ok', expected: 4, indexed: 2, indexing: 2, percent: 50 } }))).toBe('indexing');
    expect(sourceProgressStatus(progress({ reading: { state: 'completed' }, processing: { total: 4, succeeded: 4, percent: 100 }, records: { active: 4 } }))).toBe('processed');
    expect(sourceProgressStatus(progress({ reading: { state: 'completed' }, processing: { total: 4, succeeded: 3, failed: 1, percent: 100 }, records: { active: 3 } }))).toBe('attention');
    expect(sourceProgressStatus(progress({ reading: { state: 'completed' }, processing: { total: 2, succeeded: 2, percent: 100 }, records: { active: 1, quarantined: 1 } }))).toBe('attention');
    // Every uploaded file was deleted: the uploads and the deletes all finished, but nothing is stored.
    expect(sourceProgressStatus(progress({ processing: { total: 12, succeeded: 12, percent: 100 }, records: { active: 0, deleted: 6 } }))).toBe('empty');
  });

  it('treats a finished sync with nothing stored as empty, not waiting or processed', () => {
    expect(sourceProgressStatus(progress({ reading: { state: 'completed' } }))).toBe('empty');
    expect(sourceProgressStatus(progress({ records: { active: 12 } }))).toBe('processed');
  });

  it('picks the bar value, indeterminate whenever the connector is still reading', () => {
    expect(sourceProgressValue(progress())).toBe(0);
    expect(sourceProgressValue(progress({ reading: { state: 'reading' } }))).toBeNull();
    expect(sourceProgressValue(progress({ reading: { state: 'reading' }, processing: { total: 4, succeeded: 4, percent: 100 } }))).toBeNull();
    expect(sourceProgressValue(progress({ reading: { state: 'completed' }, processing: { total: 4, queued: 3, succeeded: 1, percent: 25 } }))).toBe(25);
    expect(sourceProgressValue(progress({ reading: { state: 'completed' }, records: { active: 4 }, indexing: { state: 'ok', expected: 4, indexed: 3, indexing: 1, percent: 75 } }))).toBe(75);
    expect(sourceProgressValue(progress({ reading: { state: 'completed' }, records: { active: 4 } }))).toBe(100);
    // Nothing stored: the bar is not shown, so it reads as nothing done.
    expect(sourceProgressValue(progress({ reading: { state: 'completed' } }))).toBe(0);
  });

  it('measures running work by bytes and shows where a running record is', () => {
    const mapping = { recordId: 'results/osgi_extraction.json', phase: 'mapping', done: 1200, total: 3129, sizeBytes: 1000 };
    const one = progress({ processing: { total: 1, running: 1, percent: 0, inProgress: [mapping], bytes: { delivered: 1000, finished: 0 } } });
    // One file being mapped: its share of items is the bar.
    expect(sourceProgressValue(one)).toBeCloseTo(38.35, 1);
    expect(sourceProgressDetail(one)).toBe('0 of 1 item processed · osgi_extraction.json: mapping items 1,200 of 3,129');
    // Inside the store's write the engine has no position: one file alone gets no number.
    const writing = progress({ processing: { total: 1, running: 1, percent: 0, inProgress: [{ ...mapping, phase: 'indexing', done: null }], bytes: { delivered: 1000, finished: 0 } } });
    expect(sourceProgressValue(writing)).toBeNull();
    expect(sourceProgressDetail(writing)).toMatch(/osgi_extraction.json: indexing 3,129 items$/);
    // Many files: finished bytes plus the running file's share, over everything delivered.
    const batch = progress({ processing: { total: 4, succeeded: 2, running: 1, queued: 1, percent: 50, inProgress: [{ ...mapping, done: 3129 }], bytes: { delivered: 4000, finished: 2000 } } });
    expect(sourceProgressValue(batch)).toBe(75);
    // An engine without byte reports falls back to the share of finished records.
    expect(sourceProgressValue(progress({ processing: { total: 4, succeeded: 1, running: 1, queued: 2, percent: 25 } }))).toBe(25);
    expect(recordPhaseText({ recordId: 'a', phase: 'starting', done: null, total: null, sizeBytes: null })).toBe('starting');
    expect(recordPhaseText({ recordId: 'a', phase: 'reading', done: null, total: null, sizeBytes: 5 })).toBe('reading the file');
    // Inside the knowledge store's write, the provider's own steps.
    expect(recordPhaseText({ recordId: 'a', phase: 'extracting', done: 1_258_291, total: 3_040_870, sizeBytes: 3_040_870 })).toBe('reading the text 1.2 MB of 2.9 MB');
    expect(recordPhaseText({ recordId: 'a', phase: 'extracting', done: 524_288, total: null, sizeBytes: 900_000 })).toBe('reading the text, 512 KB so far');
    expect(recordPhaseText({ recordId: 'a', phase: 'merging_edges', done: 20_000, total: 48_375, sizeBytes: 5 })).toBe('merging edges 20,000 of 48,375');
    expect(recordPhaseText({ recordId: 'a', phase: 'embedding', done: 1_200, total: null, sizeBytes: 5 })).toBe('embedding 1,200 so far');
    // One file alone: the step's own share, or no number while the step counts nothing yet.
    expect(sourceProgressValue(progress({ processing: { total: 1, running: 1, inProgress: [{ recordId: 'a', phase: 'merging_edges', done: 20_000, total: 48_375, sizeBytes: 1000 }], bytes: { delivered: 1000, finished: 0 } } }))).toBeCloseTo(41.3, 0);
    expect(sourceProgressValue(progress({ processing: { total: 1, running: 1, inProgress: [{ recordId: 'a', phase: 'extracting', done: 512, total: null, sizeBytes: 1000 }], bytes: { delivered: 1000, finished: 0 } } }))).toBeNull();
  });

  it('floors percentages so in-flight work never reads 100%', () => {
    expect(formatProgressPercent(99.9)).toBe('99%');
    expect(formatProgressPercent(33.3)).toBe('33%');
    expect(formatProgressPercent(140)).toBe('100%');
  });

  it('describes counts, failures and stored records', () => {
    expect(sourceProgressDetail(progress())).toBe('No sync yet.');
    expect(sourceProgressDetail(progress({ reading: { state: 'reading' } }))).toBe('Nothing delivered yet · 0 records stored');
    expect(sourceProgressDetail(progress({ reading: { state: 'reading' }, processing: { total: 12, succeeded: 12, percent: 100 }, records: { active: 12 } }))).toBe('12 of 12 items processed so far · 12 records stored');
    expect(sourceProgressDetail(progress({ reading: { state: 'completed' }, processing: { total: 1200, queued: 658, succeeded: 540, failed: 2, percent: 45.2 }, records: { active: 538, quarantined: 1 } }))).toBe(
      '542 of 1,200 items processed · 2 failed · 1 quarantined',
    );
    expect(sourceProgressDetail(progress({ reading: { state: 'completed' }, processing: { total: 1, succeeded: 1, percent: 100 }, records: { active: 1 } }))).toBe('1 of 1 item processed · 1 record stored');
    // Nothing stored: the deletes are not shown as processed work, since that reads as if content were there.
    expect(sourceProgressDetail(progress({ processing: { total: 12, succeeded: 12, percent: 100 }, records: { deleted: 6 } }))).toBe('All records were deleted. Nothing is stored.');
    expect(sourceProgressDetail(progress({ reading: { state: 'completed' } }))).toBe('Nothing is stored. The latest sync delivered nothing.');
    // While items are still queued the stored count, which spans every sync, is left out rather than shown against a different base.
    expect(sourceProgressDetail(progress({ reading: { state: 'completed' }, processing: { total: 50, queued: 48, succeeded: 2, percent: 4 }, records: { active: 3 } }))).toBe('2 of 50 items processed');
  });

  it('reports sync timing and indexing only when the engine has something to say', () => {
    const recent = new Date(Date.now() - 3 * 60_000).toISOString();
    expect(sourceSyncText(progress())).toBeNull();
    expect(sourceSyncText(progress({ reading: { state: 'reading', startedAt: recent } }))).toBe('Still reading · sync started 3 min ago');
    expect(sourceSyncText(progress({ reading: { state: 'completed', completedAt: recent } }))).toBe('Last sync finished 3 min ago');
    expect(sourceIndexingText(progress())).toBeNull();
    expect(sourceIndexingText(progress({ indexing: { state: 'unavailable' } }))).toMatch(/unavailable/);
    expect(sourceIndexingText(progress({ indexing: { state: 'ok', expected: 8, indexed: 6, indexing: 1, missing: 1, percent: 75 } }))).toBe('75% indexed (6 of 8) · 1 missing');
    // While items are still queued, the index snapshot covers only the records stored so far: a count, not a percentage.
    expect(sourceIndexingText(progress({ processing: { total: 50, queued: 48, succeeded: 2, percent: 4 }, records: { active: 3 }, indexing: { state: 'ok', expected: 3, indexed: 2, indexing: 1, percent: 66.7 } }))).toBe('2 indexed so far');
    expect(sourceIndexingText(progress({ reading: { state: 'reading' }, indexing: { state: 'ok', expected: 3, indexed: 2, percent: 66.7 } }))).toBe('2 indexed so far');
  });

  it('rolls progress up across sources, counting ones the caller cannot inspect as hidden', () => {
    const list = [
      progress({ sourceId: 'a', reading: { state: 'completed' }, processing: { total: 10, succeeded: 9, failed: 1, percent: 100 }, records: { active: 9 } }),
      progress({ sourceId: 'b', reading: { state: 'reading' }, processing: { total: 10, queued: 8, succeeded: 2, percent: 20 } }),
      progress({ sourceId: 'c' }),
    ];
    const sum = summarizeEngineProgress(['a', 'b', 'c', 'd'], list);
    expect(sum).toEqual({ sourceCount: 4, processed: 1, active: 1, reading: 1, waiting: 1, hidden: 1, percent: 60, failedItems: 1 });
    expect(progressHeadline(sum)).toBe('Syncing 1 of 3 sources');
    expect(progressHeadline({ ...sum, active: 0, processed: 2 })).toBe('2 of 3 sources processed');
    expect(progressHeadline(summarizeEngineProgress(['b'], [list[1]]))).toBe('Syncing 1 source');
    expect(progressListingText(sum)).toBe('Syncing');
    expect(progressListingText({ ...sum, reading: 0 })).toBe('Syncing · 60%');
    expect(isEngineProgressActive({ available: true, sources: list })).toBe(true);
    expect(isEngineProgressActive({ available: false, sources: list })).toBe(false);
  });

  it('follows the earliest moving stage for the whole-engine bar', () => {
    const done = progress({ sourceId: 'a', reading: { state: 'completed' }, processing: { total: 10, succeeded: 10, percent: 100 }, records: { active: 10 } });
    const queued = progress({ sourceId: 'b', reading: { state: 'completed' }, processing: { total: 10, queued: 5, succeeded: 5, percent: 50 } });
    const reading = progress({ sourceId: 'c', reading: { state: 'reading' }, processing: { total: 10, succeeded: 10, percent: 100 } });
    const indexing = progress({ sourceId: 'd', reading: { state: 'completed' }, processing: { total: 10, succeeded: 10, percent: 100 }, records: { active: 10 }, indexing: { state: 'ok', expected: 10, indexed: 4, indexing: 6, percent: 40 } });
    expect(overallProgress([done])).toBeNull();
    expect(overallProgress([done, reading])).toEqual({ value: null, text: '100% of delivered items processed so far' });
    expect(overallProgress([queued, indexing])).toEqual({ value: 75, text: '75% of delivered items processed' });
    expect(overallProgress([done, indexing])).toEqual({ value: 40, text: '40% of stored records indexed' });
    expect(overallProgress([progress({ reading: { state: 'reading' } })])).toEqual({ value: null, text: 'Waiting for the first items' });
  });

  it('keeps the listing quiet when there is nothing to report', () => {
    expect(progressListingText(null)).toBeNull();
    expect(progressListingText(summarizeEngineProgress([], []))).toBeNull();
    expect(progressListingText(summarizeEngineProgress(['a'], []))).toBeNull();
    expect(progressListingText(summarizeEngineProgress(['a'], [progress({ sourceId: 'a' })]))).toBe('Waiting for data');
    expect(progressListingText(summarizeEngineProgress(['a', 'b'], [progress({ sourceId: 'a', records: { active: 3 } }), progress({ sourceId: 'b' })]))).toBe('1 of 2 processed');
    expect(progressHeadline(summarizeEngineProgress(['a'], []))).toBe('Progress hidden');
  });

  it('says when an engine with sources reported no progress', () => {
    expect(progressListingLine({ sourceCount: 0, progress: null })).toBeNull();
    expect(progressListingLine({ sourceCount: 2, progress: null })).toBe('Progress unavailable');
    expect(progressListingLine({ sourceCount: 1, progress: summarizeEngineProgress(['a'], [progress({ sourceId: 'a' })]) })).toBe('Waiting for data');
  });

  it('polls the list while any engine syncs or is being deleted', () => {
    const syncing = summarizeEngineProgress(['b'], [progress({ sourceId: 'b', processing: { total: 10, queued: 6, succeeded: 4, percent: 40 } })]);
    expect(listPollInterval(undefined)).toBe(false);
    expect(listPollInterval([{ state: 'ready', summary: { progress: null } }])).toBe(false);
    expect(listPollInterval([{ state: 'ready', summary: { progress: syncing } }])).toBe(3000);
    expect(listPollInterval([{ state: 'deleting', summary: null }])).toBe(3000);
  });

  it('reads integrations quickly while one settles, and at the idle rate only when following runs', () => {
    expect(integrationsPollInterval([{ status: 'provisioning' }, { status: 'ready' }], false)).toBe(4000);
    expect(integrationsPollInterval([{ status: 'removing' }], false, true)).toBe(4000);
    expect(integrationsPollInterval(undefined, true)).toBe(4000);
    expect(integrationsPollInterval([{ status: 'ready' }], false)).toBe(false);
    expect(integrationsPollInterval([{ status: 'ready' }, { status: 'failed' }], false, true)).toBe(15000);
    expect(integrationsPollInterval([], false, true)).toBe(false);
  });
});

describe('file uploads', () => {
  const MB = 1024 * 1024;
  const record = (o: Partial<ContextRecordStatus>): ContextRecordStatus => ({ recordId: 'r', state: 'active', currentVersion: '1', indexState: 'pending', updatedAt: 'x', ...o });

  it('decides the content type by extension before the browser type', () => {
    expect(contentTypeForFile('notes.md', '')).toBe('text/markdown');
    expect(contentTypeForFile('README.MD', 'application/octet-stream')).toBe('text/markdown');
    expect(contentTypeForFile('data.json')).toBe('application/json');
    expect(contentTypeForFile('accounts.CSV', 'application/vnd.ms-excel')).toBe('text/csv');
    expect(contentTypeForFile('archive', 'text/plain; charset=utf-8')).toBe('text/plain');
    expect(contentTypeForFile('photo.png', 'image/png')).toBe('');
  });

  it('formats sizes without a stray decimal', () => {
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(3277)).toBe('3.2 KB');
    expect(formatBytes(25 * MB)).toBe('25 MB');
    expect(formatBytes(4.8 * MB)).toBe('4.8 MB');
  });

  it('picks a version newer than the record, even when the record is ahead of the clock', () => {
    expect(nextRecordVersion('1000', 5000)).toBe('5000');
    expect(nextRecordVersion('5000', 5000)).toBe('5001');
    expect(nextRecordVersion('9000', 5000)).toBe('9001');
    expect(nextRecordVersion(undefined, 5000)).toBe('5000');
  });

  it('accepts a file chosen again only when its name and size match the record', () => {
    const record = { name: 'oncall.txt', size: 1100 };
    expect(reselectedFileProblem(record, { name: 'oncall.txt', size: 1100 })).toBeNull();
    expect(reselectedFileProblem(record, { name: 'oncall.txt', size: 1200 })).toBe('That is not oncall.txt (1.1 KB). Choose the same file that was uploaded.');
    expect(reselectedFileProblem(record, { name: 'other.txt', size: 1100 })).not.toBeNull();
  });

  it('checks a chosen file and explains the outcome', () => {
    const big = { name: 'metrics.json', size: 41.2 * MB, contentType: 'application/json' };
    const bin = { name: 'app.bin', size: 10, contentType: '' };
    const pdf = { name: 'ref.pdf', size: 4.8 * MB, contentType: 'application/pdf' };
    const dup = { name: 'oncall.txt', size: 1100, contentType: 'text/plain' };
    expect(checkStagedFile(big, [])).toEqual({ problem: 'too-large', replaces: false });
    expect(stagedFileNote(checkStagedFile(big, []))).toBe('This file is over the 25 MB limit.');
    expect(checkStagedFile(bin, [])).toEqual({ problem: 'unsupported', replaces: false });
    expect(checkStagedFile(pdf, [])).toEqual({ replaces: false });
    expect(checkStagedFile(dup, ['oncall.txt'])).toEqual({ replaces: true });
    expect(stagedFileNote(checkStagedFile(dup, ['oncall.txt']))).toBe('Replaces the version already in the source');
    expect(stagedSummary([big, bin, pdf, dup], ['oncall.txt'])).toEqual({ ready: 2, skipped: 2, bytes: pdf.size + dup.size });
  });

  it('turns a file visibility choice into role tags and identity rules', () => {
    const everyone = everyoneRoles(['admin', 'developer', 'viewer'], ['developer', 'project-admin']);
    expect(everyone).toEqual(['admin', 'developer', 'viewer', 'project-admin']);
    // Without org roles, the granted roles and the uploader's own groups stand in.
    expect(everyoneRoles(undefined, ['developer'], ['admin', 'operators'])).toEqual(['developer', 'admin', 'operators']);
    expect(visibilityTags({ kind: 'everyone' }, everyone)).toEqual(everyone);
    expect(visibilityTags(undefined, everyone)).toEqual(everyone);
    expect(visibilityTags({ kind: 'roles', roles: [' viewer ', 'viewer', 'admin'] }, everyone)).toEqual(['viewer', 'admin']);
    expect(uploadSourceRules(['admin', 'viewer', 'admin'])).toEqual([
      { group: 'admin', role: 'admin' },
      { group: 'viewer', role: 'viewer' },
    ]);
    // An upload allows every granted role; a connector's audience comes from its own visibility.
    withRoleVisibility(() => {
      const sources = withSourceVisibilityRules([upload('Files'), withValues('gdrive', { folderId: 'abc', apiKey: 'k' }), { ...withValues('gdrive', { folderId: 'x', apiKey: 'y' }), stagedVisibility: { kind: 'roles', roles: ['viewer'] } }], ['admin']);
      expect(sources[0].audience).toEqual([{ group: 'admin', role: 'admin' }]);
      expect(sources[1].audience).toEqual([{ group: 'admin', role: 'admin' }]);
      expect(sources[2].audience).toEqual([{ group: 'viewer', role: 'viewer' }]);
    });
    expect(visibilityError({ kind: 'roles', roles: [] })).toBe('Choose at least one role');
    expect(visibilityError({ kind: 'everyone' })).toBe('');
  });

  it('describes who can see uploaded files', () => {
    const names = { admin: 'Admin', viewer: 'Viewer' };
    expect(describeVisibility(undefined)).toBe('Everyone who can query');
    expect(describeVisibility({ kind: 'roles', roles: ['admin', 'viewer'] }, names)).toBe('Admin, Viewer');
    expect(describeUploadAudience({ label: 'eng' })).toBe('Label “eng”');
    expect(describeUploadAudience({ visibility: { kind: 'roles', roles: ['viewer'] } }, names)).toBe('Viewer');
  });

  it('warns when shared roles cannot query or the uploader is left out', () => {
    const everyone = ['admin', 'developer', 'viewer'];
    const names = { viewer: 'Viewer', developer: 'Developer' };
    expect(visibilityWarnings({ visibility: { kind: 'everyone' }, everyone, queryRoles: ['admin'], myGroups: ['admin', 'operators'] })).toEqual([]);
    expect(visibilityWarnings({ visibility: { kind: 'roles', roles: ['viewer'] }, everyone, queryRoles: ['admin'], myGroups: ['admin', 'operators'], roleNames: names })).toEqual([
      "Viewer can't query this engine, so it won't find these files until granted access.",
      "You aren't in any of these roles, so these files won't show in your own answers.",
    ]);
    expect(visibilityWarnings({ visibility: { kind: 'roles', roles: ['viewer', 'developer'] }, everyone, queryRoles: ['admin'], roleNames: names })[0]).toBe("Viewer and Developer can't query this engine, so they won't find these files until granted access.");
    // In the wizard's first step query access is not chosen yet, so only the uploader check applies.
    expect(visibilityWarnings({ visibility: { kind: 'roles', roles: ['admin'] }, everyone, myGroups: ['admin'] })).toEqual([]);
  });

  it('finds where query access and visibility disagree across an engine', () => {
    const everyone = ['admin', 'developer', 'viewer'];
    const drive = { ...withValues('gdrive', { folderId: 'abc', apiKey: 'k' }, 'Drive'), stagedVisibility: { kind: 'roles' as const, roles: ['viewer'] } };
    const files = { ...upload('Files'), stagedVisibility: { kind: 'everyone' as const } };
    withRoleVisibility(() => {
      // Files shared with everyone cover every role; the drive is shared only with viewer.
      expect(sharingMismatches([drive, files], ['developer'], everyone, ['admin'])).toEqual({ seeNothing: [], cannotQuery: ['viewer'], hiddenFromMe: ['Drive'] });
      // With only the connector, Developer can query but sees nothing.
      expect(sharingMismatches([drive], ['developer', 'viewer'], everyone, ['viewer'])).toEqual({ seeNothing: ['developer'], cannotQuery: [], hiddenFromMe: [] });
    });
  });

  it('maps record status to a file status', () => {
    expect(uploadStatusFromRecord(record({ indexState: 'indexed' }))).toEqual({ status: 'searchable' });
    expect(uploadStatusFromRecord(record({ indexState: 'pending' }))).toEqual({ status: 'indexing' });
    expect(uploadStatusFromRecord(record({ indexState: 'reconcile_required' }))).toEqual({ status: 'indexing' });
    expect(uploadStatusFromRecord(record({ indexState: 'failed', indexError: 'extraction_unsupported' })).status).toBe('unreadable');
    expect(uploadStatusFromRecord(record({ indexState: 'failed', indexError: 'backend_error' }))).toEqual({ status: 'failed', detail: 'Indexing failed: backend_error.' });
    // The engine's model failure codes say what to fix, so the file shows that instead of a code.
    expect(uploadStatusFromRecord(record({ indexState: 'failed', indexError: 'backend_model_access_denied' }))).toEqual({
      status: 'failed',
      detail: "The engine's model provider rejected its API key, or the key may not use the configured model. Fix the model settings, then retry the file.",
    });
    expect(uploadStatusFromRecord(record({ indexState: 'failed', indexError: 'backend_model_unavailable' })).detail).toBe('The engine could not reach its model provider. Retry the file later.');
    expect(uploadStatusFromRecord(record({ indexState: 'not_indexed' })).status).toBe('stored');
    withRoleVisibility(() =>
      expect(uploadStatusFromRecord(record({ state: 'quarantined', quarantineReason: 'unmapped_audience' }))).toEqual({
        status: 'held',
        detail: 'Nobody can see this file. Change who can see it.',
      }),
    );
    // Changing who can see a file is hidden while roles are turned off, so the message does not point to it.
    expect(uploadStatusFromRecord(record({ state: 'quarantined', quarantineReason: 'unmapped_audience' }))).toEqual({
      status: 'held',
      detail: 'Nobody can see this file.',
    });
    expect(summarizeUploads([{ status: 'searchable' }, { status: 'searchable' }, { status: 'held' }, { status: 'uploading' }])).toBe('4 files · 1 in progress · 2 searchable · 1 held back');
    expect(summarizeUploads([])).toBe('No files uploaded from this browser');
  });

  it('tells an unchanged file from a changed one by its hash and roles, not its version', () => {
    const sent = { contentHash: 'sha256:aa', audience: ['viewer', 'developer'] };
    expect(unchangedDelivery(sent, 'sha256:aa', ['developer', 'viewer'])).toBe(true);
    expect(unchangedDelivery(sent, 'sha256:bb', ['developer', 'viewer'])).toBe(false);
    expect(unchangedDelivery(sent, 'sha256:aa', ['viewer'])).toBe(false);
    // A file remembered before hashes were kept, or never sent, is sent once more.
    expect(unchangedDelivery({ audience: ['viewer'] }, 'sha256:aa', ['viewer'])).toBe(false);
    expect(unchangedDelivery(undefined, 'sha256:aa', ['viewer'])).toBe(false);
  });

  it('reads the engine message out of an HTTP error', () => {
    expect(engineMessage(new HttpError(415, 'HTTP 415: {"code":"unsupported_media_type","message":"Unsupported Media Type","traceId":"t"}'))).toBe('Unsupported Media Type');
    expect(engineMessage(new HttpError(502, 'HTTP 502: Bad Gateway'))).toBe('Bad Gateway');
    expect(engineMessage(new Error('offline'))).toBe('offline');
    expect(deliveryIdentity('a.md', '17')).toBe('4:a.md:17');
  });

  it('sends a passage page back to where the reader came from', () => {
    expect(evidenceBackTarget({ backTo: 'playground' }, 'HotpotQA engine')).toEqual({ tab: 'playground', label: 'Back to the Playground' });
    expect(evidenceBackTarget(null, 'HotpotQA engine')).toEqual({ tab: 'overview', label: 'Back to HotpotQA engine' });
    expect(evidenceBackTarget(undefined, undefined)).toEqual({ tab: 'overview', label: 'Back to the context engine' });
  });

  it('treats only unreachable, timed out, rate limited or server errors as transient status reads', () => {
    expect(isTransientReadError(new TypeError('Failed to fetch'))).toBe(true);
    expect(isTransientReadError(new Error('Maximum update depth exceeded'))).toBe(true);
    expect(isTransientReadError(new HttpError(503, 'HTTP 503: unavailable'))).toBe(true);
    expect(isTransientReadError(new HttpError(0, 'HTTP 0: '))).toBe(true);
    expect(isTransientReadError(new HttpError(408, 'HTTP 408: timeout'))).toBe(true);
    expect(isTransientReadError(new HttpError(429, 'HTTP 429: slow down'))).toBe(true);
    expect(isTransientReadError(new HttpError(404, 'HTTP 404: not found'))).toBe(false);
    expect(isTransientReadError(new HttpError(403, 'HTTP 403: forbidden'))).toBe(false);
    expect(isTransientReadError(new HttpError(400, 'HTTP 400: bad request'))).toBe(false);
  });

  it('blocks a File Upload source whose staged files lack a role choice or their bytes', () => {
    const src: ContextSourceConfig = { ...upload('Files'), staged: [{ id: 'f1', name: 'a.md', size: 10, contentType: 'text/markdown' }], stagedVisibility: { kind: 'roles', roles: [] } };
    withRoleVisibility(() => {
      expect(stagedBlocker(src)).toBe('Choose who can see the files');
      expect(isSourceValid(src)).toBe(false);
    });
    const labelled: ContextSourceConfig = { ...src, stagedVisibility: { kind: 'everyone' } };
    expect(stagedBlocker(labelled)).toBe('Re-add 1 file');
    expect(sourceIncompleteReason(labelled)).toBe('Re-add 1 file');
    putStagedFile('f1', new Blob(['# a']));
    expect(stagedBlocker(labelled)).toBe('');
    expect(isSourceValid(labelled)).toBe(true);
    expect(summarizeSource(labelled)).toBe('1 file staged · 10 B');
    dropStagedFile('f1');
    expect(summarizeSource(upload())).toBe('Upload files after the engine is created');
  });

  it('keeps staged file names and their role choice in a restored draft', () => {
    const staged = [{ id: 'f1', name: 'a.md', size: 10, contentType: 'text/markdown' }];
    const form = { ...completeForm(), sources: [{ ...upload('Files'), staged, stagedVisibility: { kind: 'roles' as const, roles: ['viewer'] } }] };
    const restored = fromDraft(JSON.stringify(toDraft(form, 'x')))!.form.sources[0];
    expect(restored.staged).toEqual(staged);
    expect(restored.stagedVisibility).toEqual({ kind: 'roles', roles: ['viewer'] });
    // A draft saved with the old label falls back to everyone who can query.
    const old = JSON.stringify({ v: 1, savedAt: 'x', form: { ...form, sources: [{ ...upload('Files'), staged, stagedLabel: 'eng' }] } });
    expect(fromDraft(old)!.form.sources[0].stagedVisibility).toEqual({ kind: 'everyone' });
  });

  it('shares everything with everyone who can query while choosing roles is turned off', async () => {
    const actual = await vi.importActual<typeof import('../constants/contextEngine')>('../constants/contextEngine');
    expect(actual.ROLE_VISIBILITY_ENABLED).toBe(false);
    const roles = { kind: 'roles' as const, roles: ['viewer'] };
    expect(effectiveVisibility(roles, false)).toEqual({ kind: 'everyone' });
    expect(effectiveVisibility(undefined, false)).toEqual({ kind: 'everyone' });
    expect(effectiveVisibility(roles, true)).toEqual(roles);
    expect(effectiveVisibility(undefined, true)).toEqual({ kind: 'everyone' });

    // A restored draft that still holds a role choice registers and validates as everyone.
    const everyone = ['admin', 'developer', 'viewer'];
    const drive = { ...withValues('gdrive', { folderId: 'abc', clientId: 'c', clientSecret: 's', refreshToken: 'r' }, 'Drive'), stagedVisibility: roles };
    const [registered] = withSourceVisibilityRules([drive], everyone);
    expect(registered.audience).toEqual(uploadSourceRules(everyone));
    expect(summarizeSourceVisibility(drive)).toBe('Everyone who can query');
    expect(sharingMismatches([drive], ['developer'], everyone, ['admin'])).toEqual({ seeNothing: [], cannotQuery: [], hiddenFromMe: [] });
    const empty: ContextSourceConfig = { ...upload('Files'), staged: [{ id: 'f9', name: 'a.md', size: 10, contentType: 'text/markdown' }], stagedVisibility: { kind: 'roles', roles: [] } };
    putStagedFile('f9', new Blob(['# a']));
    expect(stagedBlocker(empty)).toBe('');
    expect(isSourceValid(empty)).toBe(true);
    expect(sourceIncompleteReason({ ...drive, stagedVisibility: { kind: 'roles', roles: [] } })).toBe('');
    dropStagedFile('f9');
  });

  it('offers the upload step first on an engine that only has an upload source', () => {
    const steps = getStartedSteps(engineDetail(), false, null, true);
    expect(steps[0]).toMatchObject({ id: 'index', title: 'Upload your first files', action: 'Upload files', state: 'current' });
    const indexed = { sourceCount: 1, processed: 1, active: 0, reading: 0, waiting: 0, hidden: 0, percent: 100, failedItems: 0 };
    expect(getStartedSteps(engineDetail(), false, indexed, true)[0].title).toBe('Index your sources');
  });
});

describe('provenance and evidence', () => {
  const ev = (locator: object, passage = 'a\nb\nc') => ({ id: 'e', recordId: 'r.md', sourceId: 's', sourceVersion: '1', passage, location: 'chunk:2', locator });

  it('names where a passage sits, as precisely as the engine placed it', () => {
    expect(evidencePlace(ev({ chunkIndex: 0, lines: { first: 4, last: 7 }, sentences: { first: 2, last: 3 }, heading: 'Rollback steps' }))).toEqual({ path: undefined, parts: ['Lines 4–7', 'under “Rollback steps”'], coarse: false });
    expect(evidencePlace(ev({ chunkIndex: 0, lines: { first: 9, last: 9 } })).parts).toEqual(['Line 9']);
    expect(evidencePlace(ev({ chunkIndex: 1, path: '$.rollback.freezeWindow', sentences: { first: 1, last: 1 } }))).toEqual({ path: '$.rollback.freezeWindow', parts: [], coarse: false });
    expect(evidencePlace(ev({ chunkIndex: 3, sentences: { first: 3, last: 4 }, heading: 'Incidents' })).parts).toEqual(['Sentences 3–4', 'under “Incidents”']);
    // A PDF or office file is placed by its part only.
    expect(evidencePlace(ev({ chunkIndex: 2 }))).toEqual({ path: undefined, parts: ['Part 3'], coarse: true });
    expect(evidencePlace({ location: 'chunk:4', locator: undefined })).toEqual({ path: undefined, parts: ['Part 5'], coarse: true });
  });

  it('numbers the part a passage came from, from the locator or the location', () => {
    expect(evidencePart(ev({ chunkIndex: 2 }))).toBe(3);
    expect(evidencePart({ location: 'chunk:4', locator: undefined })).toBe(5);
    expect(evidencePart({ location: 'page:4', locator: undefined })).toBeUndefined();
  });

  it('shows epoch versions as dates and leaves other versions alone', () => {
    expect(evidenceVersionLabel('1790872243455')).toMatch(/2026/);
    expect(evidenceVersionLabel('v12')).toBe('v12');
    expect(evidenceVersionLabel('17')).toBe('17');
    // A version that is not a date is named, not dated.
    expect(versionFromLabel('1790872243455')).toMatch(/^Version from .*2026/);
    expect(versionFromLabel('v12')).toBe('Version v12');
  });

  it('numbers passage lines only when they line up with the locator', () => {
    expect(passageLines(ev({ lines: { first: 4, last: 6 } }))).toEqual([
      { n: 4, text: 'a' },
      { n: 5, text: 'b' },
      { n: 6, text: 'c' },
    ]);
    expect(passageLines(ev({ lines: { first: 1, last: 11 } }))).toBeNull();
    expect(passageLines(ev({}))).toBeNull();
  });

  it('splits text into sentences that join back together', () => {
    const text = 'Open the Deploy page. Pick the release!\nThen promote it. Finally update DNS';
    const pieces = splitSentences(text);
    expect(pieces).toEqual(['Open the Deploy page. ', 'Pick the release!\n', 'Then promote it. ', 'Finally update DNS']);
    expect(pieces.join('')).toBe(text);
    expect(splitSentences('e.g. 5 seconds.')).toEqual(['e.g. ', '5 seconds.']);
    expect(splitSentences('')).toEqual([]);
  });

  it('finds the passages a fact stands on, in its order, among those returned', () => {
    const ev = (id: string) => ({ id, recordId: `${id}.md`, sourceId: 'src', sourceVersion: '1', passage: id });
    const evidence = [ev('evi_1'), ev('evi_2'), ev('evi_3')];
    expect(factEvidence({ evidenceIds: ['evi_3', 'evi_1'] }, evidence).map((e) => e.id)).toEqual(['evi_3', 'evi_1']);
    // A passage the result no longer holds is left out.
    expect(factEvidence({ evidenceIds: ['evi_2', 'evi_9'] }, evidence).map((e) => e.id)).toEqual(['evi_2']);
  });

  it("opens an answer's statement by its number only while the answer is shown", () => {
    const ev = (id: string) => ({ id, recordId: `${id}.md`, sourceId: 'src', sourceVersion: '1', passage: id });
    const fact = (subject: string, evidenceIds: string[]) => ({ subject, relation: 'owns', object: 'Refunds', evidenceIds });
    const result = { answer: 'Finance owns refunds.', facts: [fact('Support', ['evi_1']), fact('Finance', ['evi_2'])], evidence: [ev('evi_1'), ev('evi_2')] };
    expect(answerFact(result, 2)).toEqual({ n: 2, fact: result.facts[1], support: [result.evidence[1]] });
    expect(answerFact(result, 3)).toBeNull();
    expect(answerFact(result, null)).toBeNull();
    expect(answerFact(undefined, 1)).toBeNull();
    // A withheld answer may have lost statements, which shifts the numbers of those after them.
    expect(answerFact({ ...result, answer: undefined }, 2)).toBeNull();
    // A statement the result holds none of the passages of is not shown.
    expect(answerFact({ ...result, evidence: [ev('evi_1')] }, 2)).toBeNull();
  });

  it("reads a fact's number from a URL", () => {
    expect(factNumberParam('3')).toBe(3);
    expect(factNumberParam('12')).toBe(12);
    for (const bad of [undefined, '', '0', '-1', '1.5', '03', '2x']) expect(factNumberParam(bad)).toBeNull();
  });

  it('describes a stored question for the recent list', () => {
    const now = new Date().toISOString();
    expect(askedQuestionMeta({ askedAt: now, outcome: 'answered', passages: 3 })).toBe('Just now · answered · 3 evidence');
    expect(askedQuestionMeta({ askedAt: now, outcome: 'passages', passages: 1 })).toBe('Just now · 1 evidence');
    expect(askedQuestionMeta({ askedAt: now, outcome: 'hidden', passages: 2 })).toBe('Just now · answer hidden');
  });
});

describe('changing models on a running engine', () => {
  const models = { embedding: { provider: 'openai', model: 'text-embedding-3-small' }, llm: { provider: 'openai', model: 'gpt-6-luna' }, answer: { provider: 'openai', model: 'gpt-6-luna' } };
  const draft = modelsDraftOf(models);

  it('sends only what changes, and nothing for an untouched draft', () => {
    expect(modelsUpdate(models, draft, true)).toBeNull();
    expect(modelsUpdate(models, { ...draft, embeddingKey: 'sk-e', shareKey: true }, true)).toEqual({ embeddingKey: 'sk-e', ingestion: { provider: 'openai', model: 'gpt-6-luna', apiKey: 'sk-e' } });
    const anthropic = { ...draft.llm, provider: 'anthropic' as const, model: 'claude-haiku-5-5' };
    expect(modelsUpdate(models, { ...draft, answerChoice: 'different', answer: anthropic }, true)).toEqual({ answer: { provider: 'anthropic', model: 'claude-haiku-5-5' } });
    expect(modelsUpdate({ ...models, answer: { provider: 'anthropic', model: 'claude-haiku-5-5' } }, draft, true)).toEqual({ answer: { sameAsIngestion: true } });
    const ownKey = { ...models, answerOwnKey: true };
    expect(modelsDraftOf(ownKey)).toMatchObject({ answerChoice: 'different', answer: { provider: 'openai', model: 'gpt-6-luna', apiKey: '' } });
    expect(modelsUpdate(ownKey, modelsDraftOf(ownKey), true)).toBeNull();
  });

  it('asks for a key when a provider changes, unless the answer model can borrow the ingestion key', () => {
    const anthropic = { ...draft.llm, provider: 'anthropic' as const, model: 'claude-haiku-5-5' };
    expect(modelsDraftErrors(models, { ...draft, llm: anthropic }, true).llm).toBe('A new provider needs its own key.');
    expect(modelsDraftErrors(models, { ...draft, answerChoice: 'different', answer: anthropic }, true).answer).toBe('A new provider needs its own key.');
    expect(modelsDraftErrors(models, { ...draft, llm: { ...anthropic, apiKey: 'sk-a' }, answerChoice: 'different', answer: anthropic }, true)).toEqual({ llm: '', answer: '' });
    expect(modelsDraftErrors(models, { ...draft, embeddingKey: 'sk-e', shareKey: true, llm: anthropic }, true).llm).toBe('A new provider needs its own key.');
    const ownAnswerKey = { ...models, answer: { provider: 'openai', model: 'gpt-6.1-terra' }, answerOwnKey: true };
    expect(modelsDraftErrors(ownAnswerKey, { ...modelsDraftOf(ownAnswerKey), llm: { ...anthropic, apiKey: 'sk-a' } }, true)).toEqual({ llm: '', answer: '' });
    expect(modelsDraftErrors({ ...ownAnswerKey, answerOwnKey: false }, { ...modelsDraftOf(ownAnswerKey), llm: { ...anthropic, apiKey: 'sk-a' } }, true).answer).toBe('A new provider needs its own key.');
    expect(modelsUpdate(models, { ...draft, embeddingKey: 'sk-e', shareKey: true, llm: { ...anthropic, apiKey: 'sk-a' } }, true)?.ingestion).toEqual({ provider: 'anthropic', model: 'claude-haiku-5-5', apiKey: 'sk-a' });
  });

  it('keeps a restart pending until a pod that started after it runs', () => {
    const asked = '2026-11-06T09:12:03.512Z';
    const now = Date.parse(asked) + 20_000;
    expect(isRestartPending('2026-11-06T08:00:00Z', asked, now)).toBe(true);
    expect(isRestartPending(undefined, asked, now)).toBe(true);
    expect(isRestartPending('2026-11-06T09:12:40Z', asked, now)).toBe(false);
    expect(isRestartPending('2026-11-06T08:00:00Z', asked, Date.parse(asked) + 10 * 60_000)).toBe(false);
  });

  it('keeps the last known models and sources while a restarted engine is not ready', () => {
    const last = engineDetail({ models: { embedding: null, llm: { provider: 'openai', model: 'gpt-5-mini' } } });
    const restarting = engineDetail({ startedAt: '2026-11-06T08:00:00Z', restartedAt: new Date().toISOString(), sources: [], models: { embedding: null, llm: null }, exposure: { api: true, mcp: false, answers: false, agenticSearch: false, defaultSearch: 'deterministic' } });
    expect(withLastKnownFacets(restarting, last)).toMatchObject({ sources: last.sources, models: last.models, exposure: { api: true, mcp: false, answers: true, agenticSearch: true, defaultSearch: 'agentic' } });
    expect(withLastKnownFacets({ ...restarting, restartedAt: undefined }, last)).toEqual({ ...restarting, restartedAt: undefined });
    const notReady = { ...restarting, state: 'provisioning' as const, startedAt: new Date().toISOString() };
    expect(withLastKnownFacets(notReady, last)).toMatchObject({ sources: last.sources, models: last.models });
    expect(withLastKnownFacets({ ...notReady, state: 'deleting' }, last)).toEqual({ ...notReady, state: 'deleting' });
    expect(withLastKnownFacets(notReady, undefined)).toEqual(notReady);
  });
});

describe('upload and processing time texts', () => {
  const uploadedAt = '2026-10-30T09:50:00.000Z';
  const at = (minutes: number) => Date.parse(uploadedAt) + minutes * 60_000;

  it('says what the engine is doing with a queued file and for how long', () => {
    expect(queuedUploadText({ uploadedAt, running: true }, at(14))).toBe('Uploaded · the engine is reading it with its language model and adding it to the graph · 14 min so far');
    expect(queuedUploadText({ uploadedAt }, at(0))).toBe('Uploaded · waiting for the engine to start on it · under a minute so far');
    expect(queuedUploadText({ uploadedAt, retrying: true, running: true }, at(14))).toBe('Running again from the stored file.');
    // A row remembered without a usable time still says what is happening.
    expect(queuedUploadText({ uploadedAt: 'bad', running: true }, at(14))).toBe('Uploaded · the engine is reading it with its language model and adding it to the graph');
  });

  it('warns about big files only after two minutes', () => {
    expect(uploadIsSlow({ uploadedAt }, at(1))).toBe(false);
    expect(uploadIsSlow({ uploadedAt }, at(2))).toBe(true);
    expect(uploadIsSlow({ uploadedAt: 'bad' }, at(60))).toBe(false);
  });
});

describe('uploadSourceTitle', () => {
  const of = (...statuses: UploadFileStatus[]) => statuses.map((status) => ({ status }));

  it('counts the files the engine has while the rest upload', () => {
    expect(uploadSourceTitle(of('queued', 'uploading', 'uploading'), 'Docs')).toBe('Uploading 3 files to “Docs” · 1 of 3 sent');
  });

  it('says the files are sent once the engine has them all, while it still indexes them', () => {
    expect(uploadSourceTitle(of('queued', 'indexing', 'searchable'), 'Docs')).toBe('3 files sent to “Docs” · indexing');
  });

  it('does not count a file the engine never received as sent', () => {
    expect(uploadSourceTitle([{ status: 'failed' }, { status: 'uploading' }, { status: 'queued', jobId: 'job_1' }], 'Docs')).toBe('Uploading 3 files to “Docs” · 1 of 3 sent');
    expect(uploadSourceTitle([{ status: 'failed' }, { status: 'queued', jobId: 'job_1' }, { status: 'indexing', jobId: 'job_2' }], 'Docs')).toBe('2 files sent to “Docs” · indexing · 1 failed');
    // A file the engine took and then failed on was sent.
    expect(
      uploadSourceTitle(
        [
          { status: 'failed', jobId: 'job_0' },
          { status: 'queued', jobId: 'job_1' },
        ],
        'Docs',
      ),
    ).toBe('2 files sent to “Docs” · indexing');
  });

  it('says how many failed once nothing is running', () => {
    expect(uploadSourceTitle(of('searchable', 'failed'), 'Docs')).toBe('2 files uploaded to “Docs” · 1 failed');
    expect(uploadSourceTitle(of('searchable'), 'Docs')).toBe('1 file uploaded to “Docs”');
  });
});

describe('restoreCase', () => {
  it('takes the spelling from inside a sentence', () => {
    expect(restoreCase('seeing ai', ['Apps such as Seeing AI describe scenes.'])).toBe('Seeing AI');
  });

  it('does not keep a capital that only opens a sentence', () => {
    expect(restoreCase('vista spaces', ['Vista spaces are wide views.'])).toBe('vista spaces');
    expect(restoreCase('vista spaces', ['Vista spaces are wide. We study vista spaces here.'])).toBe('vista spaces');
  });

  it('keeps a capital beyond the first letter even at a sentence start', () => {
    expect(restoreCase('scene2audio', ['Scene2Audio converts images.'])).toBe('Scene2Audio');
  });
});
