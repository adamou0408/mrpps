import apiClient from './client';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface EtlPipeline {
  id: string;
  name: string;
  description?: string;
  source_datasource_id: string;
  source_table: string;
  target_table: string;
  transform_config?: Record<string, any>;
  cron_expression?: string;
  is_active: boolean;
  last_run_at?: string;
  last_run_status?: string;
  last_run_duration_ms?: number;
  last_run_rows?: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}


// ---------------------------------------------------------------------------
// Pipeline API
// ---------------------------------------------------------------------------

export const listPipelines = () =>
  apiClient.get<EtlPipeline[]>('/api/etl/pipelines').then((r) => r.data);

export const createPipeline = (data: {
  name: string;
  source_datasource_id: string;
  source_table: string;
  target_table: string;
  transform_config?: Record<string, any>;
  cron_expression?: string;
}) => apiClient.post<EtlPipeline>('/api/etl/pipelines', data).then((r) => r.data);

export const getPipeline = (id: string) =>
  apiClient.get<EtlPipeline>(`/api/etl/pipelines/${id}`).then((r) => r.data);

export const updatePipeline = (id: string, data: Partial<EtlPipeline>) =>
  apiClient.put<EtlPipeline>(`/api/etl/pipelines/${id}`, data).then((r) => r.data);

export const deletePipeline = (id: string) =>
  apiClient.delete(`/api/etl/pipelines/${id}`).then((r) => r.data);

export const runPipeline = (id: string) =>
  apiClient.post(`/api/etl/pipelines/${id}/run`).then((r) => r.data);

export const getPipelineHistory = (id: string) =>
  apiClient.get(`/api/etl/pipelines/${id}/history`).then((r) => r.data);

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
