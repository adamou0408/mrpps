import apiClient from './client';

export interface SchemaRegistryEntry {
  id: string;
  datasource_id?: string;
  table_name: string;
  source_type: string;
  columns: SchemaColumn[];
  registered_at: string;
  updated_at: string;
  is_active: boolean;
  last_validation_status?: string;
}

export interface SchemaColumn {
  name: string;
  data_type: string;
  nullable: boolean;
  sample_value?: string;
  format_pattern?: string;
}

export interface SchemaDiff {
  column: string;
  change_type: 'added' | 'removed' | 'type_changed' | 'nullable_changed' | 'format_changed';
  old_value: string;
  new_value: string;
  severity: 'critical' | 'warning' | 'info';
}

export interface ValidationLog {
  id: string;
  registry_id: string;
  table_name?: string;
  validation_time: string;
  status: 'passed' | 'warning' | 'failed';
  diffs: SchemaDiff[];
  action_taken?: string;
  intake_file?: string;
}

export const listRegistry = (params?: any) => apiClient.get('/api/schema-contract/registry', { params }).then(r => r.data);
export const getRegistryDetail = (id: string) => apiClient.get(`/api/schema-contract/registry/${id}`).then(r => r.data);
export const registerSchema = (data: any) => apiClient.post('/api/schema-contract/registry', data).then(r => r.data);
export const updateRegistry = (id: string, data: any) => apiClient.put(`/api/schema-contract/registry/${id}`, data).then(r => r.data);
export const acceptChanges = (id: string) => apiClient.post(`/api/schema-contract/registry/${id}/accept-changes`).then(r => r.data);
export const getValidationHistory = (params?: any) => apiClient.get('/api/schema-contract/validation-history', { params }).then(r => r.data);
export const getSchemaAlerts = () => apiClient.get('/api/schema-contract/alerts').then(r => r.data);
