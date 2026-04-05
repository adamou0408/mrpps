import apiClient from './client';

// ---------------------------------------------------------------------------
// Airbyte
// ---------------------------------------------------------------------------

export interface AirbyteConnection {
  connectionId: string;
  name: string;
  source: { name: string; sourceName: string };
  destination: { name: string; destinationName: string };
  status: string;
  schedule?: { units: number; timeUnit: string };
}

export const getAirbyteHealth = () => apiClient.get('/api/etl/airbyte/health').then(r => r.data);
export const listAirbyteConnections = () => apiClient.get('/api/etl/airbyte/connections').then(r => r.data);
export const triggerAirbyteSync = (id: string) => apiClient.post(`/api/etl/airbyte/connections/${id}/sync`).then(r => r.data);
export const getAirbyteSyncStatus = (id: string) => apiClient.get(`/api/etl/airbyte/connections/${id}/status`).then(r => r.data);

// ---------------------------------------------------------------------------
// Python Parser
// ---------------------------------------------------------------------------

export interface PythonParser {
  id: string;
  name: string;
  description?: string;
  script_content: string;
  cron_expression?: string;
  is_active: boolean;
  timeout_seconds: number;
  last_run_at?: string;
  last_run_status?: string;
  last_run_duration_ms?: number;
  last_run_log?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export const listParsers = () => apiClient.get('/api/etl/parsers').then(r => r.data);
export const createParser = (data: Partial<PythonParser>) => apiClient.post('/api/etl/parsers', data).then(r => r.data);
export const getParser = (id: string) => apiClient.get(`/api/etl/parsers/${id}`).then(r => r.data);
export const updateParser = (id: string, data: Partial<PythonParser>) => apiClient.put(`/api/etl/parsers/${id}`, data).then(r => r.data);
export const deleteParser = (id: string) => apiClient.delete(`/api/etl/parsers/${id}`).then(r => r.data);
export const runParser = (id: string) => apiClient.post(`/api/etl/parsers/${id}/run`).then(r => r.data);
export const getParserHistory = (id: string) => apiClient.get(`/api/etl/parsers/${id}/history`).then(r => r.data);
export const validateScript = (script: string) => apiClient.post('/api/etl/parsers/validate', { script_content: script }).then(r => r.data);

// ---------------------------------------------------------------------------
// Metabase API
// ---------------------------------------------------------------------------

export const getMetabaseSsoUrl = (returnTo?: string) =>
  apiClient.get('/api/etl/metabase/sso', { params: { return_to: returnTo } }).then((r) => r.data);

export const syncMetabaseUser = () =>
  apiClient.post('/api/etl/metabase/sync-user').then((r) => r.data);

export const getMetabaseEmbedUrl = (resourceType: string, resourceId: number) =>
  apiClient.get(`/api/etl/metabase/embed/${resourceType}/${resourceId}`).then((r) => r.data);

export const listMetabaseDashboards = () =>
  apiClient.get('/api/etl/metabase/dashboards').then((r) => r.data);

export const listMetabaseQuestions = () =>
  apiClient.get('/api/etl/metabase/questions').then((r) => r.data);
