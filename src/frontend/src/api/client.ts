import axios, { AxiosInstance } from 'axios';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';
const DEMO_MODE = !process.env.REACT_APP_API_URL && !window.location.hostname.includes('localhost');

// ── Mock Data for Demo Mode ──────────────────────────

const MOCK_USER = {
  id: 'demo-001',
  ad_username: 'demo_user',
  display_name: 'Demo User',
  department: 'Big Data',
  role: 'big_data',
};

const MOCK_CONNECTIONS = [
  { id: 'ds-001', name: 'Tiptop ERP (Oracle)', db_type: 'oracle', host: '10.0.1.100', port: 1521, database_name: 'TIPTOP', username: 'erp_reader', password: '********', is_active: true, created_at: '2026-03-15T08:00:00Z' },
  { id: 'ds-002', name: 'Test Data (PostgreSQL)', db_type: 'postgresql', host: '10.0.2.50', port: 5432, database_name: 'test_results', username: 'qa_reader', password: '********', is_active: true, created_at: '2026-03-20T10:00:00Z' },
  { id: 'ds-003', name: 'Legacy System (PostgreSQL)', db_type: 'postgresql', host: '10.0.3.10', port: 5432, database_name: 'legacy_db', username: 'readonly', password: '********', is_active: false, created_at: '2026-01-10T08:00:00Z' },
];

const MOCK_TABLES = [
  { name: 'ima_file', schema: 'TIPTOP', row_count_estimate: 125000, comment: 'Item Master - BOM main table' },
  { name: 'pmn_file', schema: 'TIPTOP', row_count_estimate: 85000, comment: 'Purchase orders' },
  { name: 'ina_file', schema: 'TIPTOP', row_count_estimate: 340000, comment: 'Inventory records' },
  { name: 'oca_file', schema: 'TIPTOP', row_count_estimate: 67000, comment: 'Sales orders' },
  { name: 'bma_file', schema: 'TIPTOP', row_count_estimate: 450000, comment: 'BOM detail records' },
  { name: 'mps_schedule', schema: 'PROD', row_count_estimate: 12000, comment: 'Production schedule' },
  { name: 'work_center', schema: 'PROD', row_count_estimate: 85, comment: 'Work center master' },
];

const MOCK_COLUMNS = [
  { name: 'ima_part_no', data_type: 'VARCHAR2(40)', nullable: false, is_pk: true, is_fk: false, comment: 'Part number (PK)' },
  { name: 'ima_part_desc', data_type: 'NVARCHAR2(120)', nullable: false, is_pk: false, is_fk: false, comment: 'Part description' },
  { name: 'ima_unit', data_type: 'VARCHAR2(4)', nullable: true, is_pk: false, is_fk: false, comment: 'Unit of measure' },
  { name: 'ima_catg', data_type: 'VARCHAR2(10)', nullable: true, is_pk: false, is_fk: true, comment: 'Category code (FK to category)' },
  { name: 'ima_on_hand', data_type: 'NUMBER(16,4)', nullable: true, is_pk: false, is_fk: false, comment: 'On hand quantity' },
  { name: 'ima_safety_stk', data_type: 'NUMBER(16,4)', nullable: true, is_pk: false, is_fk: false, comment: 'Safety stock level' },
  { name: 'ima_lead_time', data_type: 'NUMBER(6)', nullable: true, is_pk: false, is_fk: false, comment: 'Lead time (days)' },
  { name: 'ima_update_date', data_type: 'DATE', nullable: true, is_pk: false, is_fk: false, comment: 'Last update date' },
];

const MOCK_FUNCTIONS = [
  { name: 'get_bom_explosion', schema: 'TIPTOP', parameters: '(p_part_no VARCHAR2, p_level NUMBER DEFAULT 99)', return_type: 'SYS_REFCURSOR' },
  { name: 'calc_mrp_demand', schema: 'TIPTOP', parameters: '(p_product VARCHAR2, p_start_date DATE, p_end_date DATE)', return_type: 'SYS_REFCURSOR' },
  { name: 'get_inventory_status', schema: 'TIPTOP', parameters: '(p_part_no VARCHAR2, p_warehouse VARCHAR2 DEFAULT NULL)', return_type: 'SYS_REFCURSOR' },
];

const MOCK_PREVIEW = [
  { ima_part_no: 'PS5021-E21', ima_part_desc: 'PS5021 PCIe Gen5 Controller', ima_unit: 'PCS', ima_catg: 'CTRL', ima_on_hand: 15000, ima_safety_stk: 5000, ima_lead_time: 45 },
  { ima_part_no: 'YMTC-X3-9070', ima_part_desc: 'YMTC 232L QLC NAND 1TB', ima_unit: 'PCS', ima_catg: 'FLASH', ima_on_hand: 82000, ima_safety_stk: 20000, ima_lead_time: 30 },
  { ima_part_no: 'PS5026-E26', ima_part_desc: 'PS5026 PCIe Gen5 Controller', ima_unit: 'PCS', ima_catg: 'CTRL', ima_on_hand: 8500, ima_safety_stk: 3000, ima_lead_time: 45 },
  { ima_part_no: 'KIOXIA-BICS6-512', ima_part_desc: 'Kioxia BiCS6 162L TLC 512GB', ima_unit: 'PCS', ima_catg: 'FLASH', ima_on_hand: 45000, ima_safety_stk: 10000, ima_lead_time: 25 },
  { ima_part_no: 'SK-176L-1T', ima_part_desc: 'SK Hynix 176L TLC NAND 1TB', ima_unit: 'PCS', ima_catg: 'FLASH', ima_on_hand: 62000, ima_safety_stk: 15000, ima_lead_time: 28 },
];

const MOCK_COMBOS = [
  { id: 'combo-001', controller_model: 'PS5021-E21', flash_model: 'YMTC-X3-9070', target_ratio: 40.0, status: 'active', approved_by: null, approved_at: '2026-03-28T10:00:00Z', published_at: '2026-03-28T14:00:00Z', created_by: null, created_at: '2026-03-25T09:00:00Z', updated_at: '2026-03-28T14:00:00Z' },
  { id: 'combo-002', controller_model: 'PS5021-E21', flash_model: 'KIOXIA-BICS6-512', target_ratio: 30.0, status: 'active', approved_by: null, approved_at: '2026-03-28T10:00:00Z', published_at: '2026-03-28T14:00:00Z', created_by: null, created_at: '2026-03-25T09:00:00Z', updated_at: '2026-03-28T14:00:00Z' },
  { id: 'combo-003', controller_model: 'PS5026-E26', flash_model: 'SK-176L-1T', target_ratio: 30.0, status: 'active', approved_by: null, approved_at: '2026-04-01T08:00:00Z', published_at: '2026-04-01T09:00:00Z', created_by: null, created_at: '2026-03-30T14:00:00Z', updated_at: '2026-04-01T09:00:00Z' },
  { id: 'combo-004', controller_model: 'PS5026-E26', flash_model: 'YMTC-X3-9070', target_ratio: 25.0, status: 'pending_approval', approved_by: null, approved_at: null, published_at: null, created_by: null, created_at: '2026-04-03T11:00:00Z', updated_at: '2026-04-03T11:00:00Z' },
];

const MOCK_INVENTORY = [
  { model: 'PS5021-E21 + YMTC 1TB SSD', warehouse: 'Hsinchu HQ', quantity: 15200, in_transit: 3000, last_updated: '2026-04-04T06:00:00Z' },
  { model: 'PS5021-E21 + Kioxia 512GB SSD', warehouse: 'Hsinchu HQ', quantity: 8700, in_transit: 5000, last_updated: '2026-04-04T06:00:00Z' },
  { model: 'PS5026-E26 + SK Hynix 1TB SSD', warehouse: 'Hsinchu HQ', quantity: 4200, in_transit: 2000, last_updated: '2026-04-04T06:00:00Z' },
  { model: 'PS5021-E21 + YMTC 1TB SSD', warehouse: 'Zhubei Factory', quantity: 22000, in_transit: 0, last_updated: '2026-04-04T06:00:00Z' },
  { model: 'PS5026-E26 + SK Hynix 1TB SSD', warehouse: 'Zhubei Factory', quantity: 1500, in_transit: 8000, last_updated: '2026-04-04T06:00:00Z' },
];

const MOCK_SHORTAGES = [
  { part_number: 'YMTC-X3-9070', part_name: 'YMTC 232L QLC NAND 1TB', required_qty: 120000, available_qty: 82000, net_requirement: 35000, severity: 'warning' as const, due_date: '2026-04-15' },
  { part_number: 'DRAM-DDR5-8G', part_name: 'DDR5 8GB Cache DRAM', required_qty: 18000, available_qty: 5000, net_requirement: 12000, severity: 'critical' as const, due_date: '2026-04-10' },
];

const MOCK_PM_KPIS = {
  total_products: 6,
  active_mps_count: 4,
  avg_yield: 94.2,
  bottleneck_count: 1,
  on_track_pct: 66.7,
  at_risk_pct: 16.7,
  delayed_pct: 16.6,
};

const MOCK_PM_OVERVIEW = [
  { product_model: 'PS5021+YMTC 1TB', combo: 'PS5021-E21 / YMTC-X3-9070', design_status: 'complete', test_status: 'passing (96.1%)', production_status: 'in_progress', overall_health: 'green' },
  { product_model: 'PS5021+Kioxia 512G', combo: 'PS5021-E21 / KIOXIA-BICS6-512', design_status: 'complete', test_status: 'passing (93.8%)', production_status: 'planned', overall_health: 'green' },
  { product_model: 'PS5026+SK 1TB', combo: 'PS5026-E26 / SK-176L-1T', design_status: 'complete', test_status: 'warning (88.5%)', production_status: 'in_progress', overall_health: 'yellow' },
  { product_model: 'PS5026+YMTC 1TB', combo: 'PS5026-E26 / YMTC-X3-9070', design_status: 'in_review', test_status: 'pending', production_status: 'planned', overall_health: 'yellow' },
];

const MOCK_PM_ALERTS = [
  { type: 'crp_bottleneck', severity: 'critical', message: 'SMT Line 2 utilization at 97% — capacity bottleneck', source: 'CRP', timestamp: '2026-04-04T07:30:00Z' },
  { type: 'mrp_shortage', severity: 'warning', message: 'DRAM-DDR5-8G shortage: need 12,000 more units', source: 'MRP', timestamp: '2026-04-04T06:00:00Z' },
  { type: 'quality', severity: 'warning', message: 'PS5026+SK 1TB yield dropped to 88.5% (threshold: 90%)', source: 'QA', timestamp: '2026-04-04T05:00:00Z' },
  { type: 'sync_lag', severity: 'info', message: 'Tiptop inventory sync lagging 8 minutes', source: 'Sync', timestamp: '2026-04-04T08:00:00Z' },
];

const MOCK_YIELD_SUMMARY = {
  avg_yield: 94.2, min_yield: 88.5, max_yield: 97.3, total_batches: 156, total_units: 890000,
  by_product: [
    { model: 'PS5021+YMTC 1TB', avg_yield: 96.1, trend: 'up' },
    { model: 'PS5021+Kioxia 512G', avg_yield: 93.8, trend: 'stable' },
    { model: 'PS5026+SK 1TB', avg_yield: 88.5, trend: 'down' },
  ],
};

const MOCK_YIELD_TREND = [
  { period: '2026-03-01', yield_rate: 93.5, total_units: 28000 },
  { period: '2026-03-08', yield_rate: 94.1, total_units: 32000 },
  { period: '2026-03-15', yield_rate: 93.8, total_units: 30000 },
  { period: '2026-03-22', yield_rate: 95.2, total_units: 35000 },
  { period: '2026-03-29', yield_rate: 94.8, total_units: 33000 },
  { period: '2026-04-04', yield_rate: 94.2, total_units: 31000 },
];

const MOCK_SYNC_CONFIGS = [
  { id: 'sc-001', data_source_id: 'ds-001', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'ina_file', sync_mode: 'cdc', cron_expression: null, is_active: true, created_at: '2026-03-15T08:00:00Z', updated_at: '2026-03-28T10:00:00Z' },
  { id: 'sc-002', data_source_id: 'ds-001', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'oca_file', sync_mode: 'cdc', cron_expression: null, is_active: true, created_at: '2026-03-15T09:00:00Z', updated_at: '2026-03-28T10:00:00Z' },
  { id: 'sc-003', data_source_id: 'ds-002', data_source_name: 'Test Data (PostgreSQL)', table_name: 'test_results', sync_mode: 'cdc', cron_expression: null, is_active: true, created_at: '2026-03-20T10:00:00Z', updated_at: '2026-03-28T10:00:00Z' },
  { id: 'sc-004', data_source_id: 'ds-001', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'pmn_file', sync_mode: 'batch', cron_expression: '0 * * * *', is_active: true, created_at: '2026-03-16T08:00:00Z', updated_at: '2026-03-28T10:00:00Z' },
  { id: 'sc-005', data_source_id: 'ds-001', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'bma_file', sync_mode: 'batch', cron_expression: '0 6 * * *', is_active: true, created_at: '2026-03-16T09:00:00Z', updated_at: '2026-03-28T10:00:00Z' },
  { id: 'sc-006', data_source_id: 'ds-003', data_source_name: 'Legacy System (PostgreSQL)', table_name: 'legacy_orders', sync_mode: 'batch', cron_expression: '*/30 * * * *', is_active: false, created_at: '2026-01-10T08:00:00Z', updated_at: '2026-02-15T10:00:00Z' },
];

const MOCK_SYNC_STATUS = [
  { config_id: 'sc-001', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'ina_file', sync_mode: 'cdc', cron_expression: null, is_active: true, last_sync_at: '2026-04-04T07:52:00Z', lag_seconds: 480, health: 'lagging', error_message: null, error_at: null },
  { config_id: 'sc-002', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'oca_file', sync_mode: 'cdc', cron_expression: null, is_active: true, last_sync_at: '2026-04-04T07:59:30Z', lag_seconds: 30, health: 'healthy', error_message: null, error_at: null },
  { config_id: 'sc-003', data_source_name: 'Test Data (PostgreSQL)', table_name: 'test_results', sync_mode: 'cdc', cron_expression: null, is_active: true, last_sync_at: '2026-04-04T07:59:55Z', lag_seconds: 5, health: 'healthy', error_message: null, error_at: null },
  { config_id: 'sc-004', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'pmn_file', sync_mode: 'batch', cron_expression: '0 * * * *', is_active: true, last_sync_at: '2026-04-04T07:00:00Z', lag_seconds: 3600, health: 'healthy', error_message: null, error_at: null },
  { config_id: 'sc-005', data_source_name: 'Tiptop ERP (Oracle)', table_name: 'bma_file', sync_mode: 'batch', cron_expression: '0 6 * * *', is_active: true, last_sync_at: '2026-04-04T06:00:00Z', lag_seconds: 7200, health: 'failed', error_message: 'ORA-12541: TNS:no listener — Oracle DB 連線逾時，無法建立連線至 10.0.1.100:1521', error_at: '2026-04-04T06:00:05Z' },
  { config_id: 'sc-006', data_source_name: 'Legacy System (PostgreSQL)', table_name: 'legacy_orders', sync_mode: 'batch', cron_expression: '*/30 * * * *', is_active: false, last_sync_at: '2026-02-15T10:00:00Z', lag_seconds: null, health: 'inactive', error_message: null, error_at: null },
];

const MOCK_SYNC_OVERVIEW = {
  total_configs: 8, active: 7, by_mode: { cdc: 3, batch: 5 }, healthy: 6, lagging: 1, failed: 0,
};

const MOCK_SYNC_DETAILED = [
  { data_source: 'Tiptop ERP', table_name: 'ina_file (Inventory)', mode: 'cdc', last_sync_at: '2026-04-04T07:52:00Z', lag_seconds: 480, health: 'lagging' },
  { data_source: 'Tiptop ERP', table_name: 'oca_file (Sales Orders)', mode: 'cdc', last_sync_at: '2026-04-04T07:59:30Z', lag_seconds: 30, health: 'healthy' },
  { data_source: 'Tiptop ERP', table_name: 'pmn_file (Purchase Orders)', mode: 'batch', last_sync_at: '2026-04-04T07:00:00Z', lag_seconds: 3600, health: 'healthy' },
  { data_source: 'Tiptop ERP', table_name: 'bma_file (BOM)', mode: 'batch', last_sync_at: '2026-04-04T06:00:00Z', lag_seconds: 7200, health: 'healthy' },
  { data_source: 'Test DB', table_name: 'test_results', mode: 'cdc', last_sync_at: '2026-04-04T07:59:55Z', lag_seconds: 5, health: 'healthy' },
];

// ── Mock Response Handler ────────────────────────────

function mockResponse(data: any): any {
  return { data, status: 200, statusText: 'OK', headers: {}, config: {} };
}

function findMockData(url: string, method: string): any {
  // Auth
  if (url.includes('/auth/login')) return mockResponse({ access_token: 'demo-token-12345', token_type: 'bearer', user: MOCK_USER });
  if (url.includes('/auth/me')) return mockResponse(MOCK_USER);
  // Connections
  if (url.match(/\/connections\/supported-types/)) return mockResponse(['oracle', 'postgresql', 'mysql', 'sqlserver']);
  if (url.match(/\/connections\/[^/]+\/test/)) return mockResponse({ success: true, message: 'Connection successful', server_version: 'Oracle 19c Enterprise Edition' });
  if (url.includes('/connections') && method === 'GET') return mockResponse(MOCK_CONNECTIONS);
  // Schema
  if (url.match(/\/schema\/[^/]+\/tables\/[^/]+\/columns/)) return mockResponse(MOCK_COLUMNS);
  if (url.match(/\/schema\/[^/]+\/tables\/[^/]+\/preview/)) return mockResponse(MOCK_PREVIEW);
  if (url.match(/\/schema\/[^/]+\/tables/)) return mockResponse(MOCK_TABLES);
  if (url.match(/\/schema\/[^/]+\/functions/)) return mockResponse(MOCK_FUNCTIONS);
  if (url.match(/\/schema\/[^/]+\/search/)) return mockResponse(MOCK_TABLES);
  // Combos
  if (url.includes('/combos/active')) return mockResponse(MOCK_COMBOS.filter(c => c.status === 'active'));
  if (url.includes('/combos/history')) return mockResponse([]);
  if (url.includes('/combos') && method === 'GET') return mockResponse(MOCK_COMBOS);
  // Inventory
  if (url.includes('/inventory/search')) return mockResponse(MOCK_INVENTORY);
  if (url.includes('/inventory/summary')) return mockResponse({ total_skus: 5, total_quantity: 51600, total_in_transit: 18000 });
  // Sync
  if (url.includes('/sync/status')) return mockResponse(MOCK_SYNC_DETAILED);
  if (url.includes('/sync/configs') && method === 'GET') return mockResponse(MOCK_SYNC_CONFIGS);
  // MRP
  if (url.includes('/mrp/run') && method === 'POST') return mockResponse({ run_id: 'run-001', status: 'completed', shortages: MOCK_SHORTAGES, summary: { total_parts: 45, shortage_count: 2, run_date: '2026-04-05' } });
  if (url.includes('/mrp/shortages')) return mockResponse(MOCK_SHORTAGES);
  if (url.match(/\/mrp\/bom\/[^/]+\/expand/)) return mockResponse([{ part_number: 'PS5021-E21', part_name: 'Controller', quantity: 1, level: 0, children: [{ part_number: 'YMTC-X3-9070', part_name: 'NAND Flash 1TB', quantity: 4, level: 1 }, { part_number: 'DRAM-DDR5-8G', part_name: 'DDR5 Cache', quantity: 1, level: 1 }, { part_number: 'PCB-2280-M2', part_name: 'M.2 PCB', quantity: 1, level: 1, children: [{ part_number: 'CAP-0402', part_name: 'MLCC Cap', quantity: 48, level: 2 }] }] }]);
  if (url.includes('/mrp/mps/generate') && method === 'POST') return mockResponse({ message: 'MPS generated' });
  if (url.includes('/mrp/mps') && method === 'GET') return mockResponse([{ id: 'mps-1', product_model: 'PS5021+YMTC 1TB', period: '04-07~04-13', planned_qty: 12000, confirmed_qty: 10000, combo: 'PS5021/YMTC', status: 'confirmed' }, { id: 'mps-2', product_model: 'PS5021+Kioxia 512G', period: '04-07~04-13', planned_qty: 8000, confirmed_qty: 0, combo: 'PS5021/Kioxia', status: 'planned' }]);
  if (url.includes('/mrp/crp/run') && method === 'POST') return mockResponse({ bottlenecks: [{ work_center: 'SMT Line 2', utilization: 97.2, capacity: 15000, load: 14580, status: 'overloaded' }] });
  if (url.includes('/mrp/crp/bottlenecks')) return mockResponse([{ work_center: 'SMT Line 2', utilization: 97.2, capacity: 15000, load: 14580, status: 'overloaded' }]);
  // Dashboards
  if (url.includes('/dashboards/pm/kpis')) return mockResponse(MOCK_PM_KPIS);
  if (url.includes('/dashboards/pm/overview')) return mockResponse(MOCK_PM_OVERVIEW);
  if (url.includes('/dashboards/pm/alerts')) return mockResponse(MOCK_PM_ALERTS);
  if (url.includes('/dashboards/quality/yield-summary')) return mockResponse(MOCK_YIELD_SUMMARY);
  if (url.includes('/dashboards/quality/yield-trend')) return mockResponse(MOCK_YIELD_TREND);
  if (url.includes('/dashboards/quality/alerts')) return mockResponse([{ type: 'yield_drop', severity: 'warning', message: 'PS5026+SK 1TB yield 88.5%' }]);
  if (url.includes('/dashboards/sync/overview')) return mockResponse(MOCK_SYNC_OVERVIEW);
  if (url.includes('/dashboards/sync/detailed')) return mockResponse(MOCK_SYNC_DETAILED);
  // Airbyte
  if (url.includes('/airbyte/health')) return mockResponse({ status: 'ok', version: '0.63.0' });
  if (url.includes('/airbyte/connections') && url.includes('/sync') && method === 'POST') return mockResponse({ jobId: 'job-123', status: 'running' });
  if (url.includes('/airbyte/connections') && url.includes('/status')) return mockResponse({ status: 'succeeded', lastSyncAt: '2026-04-05T08:00:00Z' });
  if (url.includes('/airbyte/connections')) return mockResponse([{ connectionId: 'conn-001', name: 'Tiptop Oracle -> Pigsty', source: { name: 'Tiptop', sourceName: 'Oracle' }, destination: { name: 'Pigsty', destinationName: 'PostgreSQL' }, status: 'active', schedule: { units: 1, timeUnit: 'hours' } }, { connectionId: 'conn-002', name: 'Test DB -> Pigsty', source: { name: 'Test Results', sourceName: 'PostgreSQL' }, destination: { name: 'Pigsty', destinationName: 'PostgreSQL' }, status: 'active', schedule: { units: 15, timeUnit: 'minutes' } }, { connectionId: 'conn-003', name: 'Legacy MySQL -> Pigsty', source: { name: 'Legacy System', sourceName: 'MySQL' }, destination: { name: 'Pigsty', destinationName: 'PostgreSQL' }, status: 'inactive', schedule: null }]);
  // Metabase
  if (url.includes('/metabase/sso')) return mockResponse({ sso_url: 'http://localhost:3001/auth/sso?jwt=demo' });
  if (url.includes('/metabase/dashboards')) return mockResponse([{ id: 1, name: '生產總覽儀表板', description: '即時狀態', collection: { name: '製造部' } }]);
  if (url.includes('/metabase/questions')) return mockResponse([{ id: 1, name: '本週庫存總覽', collection: { name: '製造部' }, creator: { common_name: 'Admin' }, updated_at: '2026-04-04T10:00:00Z' }]);
  if (url.includes('/metabase/embed')) return mockResponse({ embed_url: 'http://localhost:3001/embed/dashboard/1' });
  // Parser
  if (url.includes('/parsers/validate') && method === 'POST') return mockResponse({ valid: true, error: null });
  if (url.match(/\/parsers\/[^/]+\/run/) && method === 'POST') return mockResponse({ status: 'success', stdout: 'INFO done\n1,250 rows', stderr: '' });
  if (url.match(/\/parsers\/[^/]+\/history/)) return mockResponse([{ run_at: '2026-04-05T06:00:00Z', status: 'success', duration_ms: 12500 }]);
  if (url.includes('/parsers') && method === 'POST') return mockResponse({ id: 'parser-new', name: 'New', script_content: '', is_active: true });
  if (url.includes('/parsers') && method === 'GET') return mockResponse([{ id: 'parser-001', name: 'BOM 展開計算', description: '每日展開 BOM', script_content: '# BOM\nlogger.info("done")', cron_expression: '0 6 * * *', is_active: true, timeout_seconds: 300, last_run_at: '2026-04-05T06:00:00Z', last_run_status: 'success', last_run_duration_ms: 12500, created_by: 'demo-001', created_at: '2026-04-01T10:00:00Z', updated_at: '2026-04-04T06:00:00Z' }, { id: 'parser-002', name: 'Flash 價格計算', description: '每小時計算', script_content: '# Flash\nlogger.info("done")', cron_expression: '0 * * * *', is_active: true, timeout_seconds: 120, last_run_at: '2026-04-05T07:00:00Z', last_run_status: 'success', last_run_duration_ms: 8200, created_by: 'demo-001', created_at: '2026-04-02T14:00:00Z', updated_at: '2026-04-05T07:00:00Z' }]);
  // Schema Contract
  if (url.includes('/schema-contract/alerts')) return mockResponse([{ id: 'alert-1', registry_id: 'reg-001', table_name: 'ina_file', validation_time: '2026-04-05T08:00:00Z', status: 'failed', diffs: [{ column: 'ina_qty_oh', change_type: 'type_changed', old_value: 'NUMBER(16,4)', new_value: 'VARCHAR2(20)', severity: 'critical' }], action_taken: 'sync_paused' }]);
  if (url.includes('/schema-contract/registry') && url.includes('/accept-changes')) return mockResponse({ message: 'Updated' });
  if (url.includes('/schema-contract/registry')) return mockResponse([{ id: 'reg-001', table_name: 'ina_file', source_type: 'table', columns: [{ name: 'ina_part_no', data_type: 'VARCHAR2(40)', nullable: false }], registered_at: '2026-04-01T10:00:00Z', updated_at: '2026-04-05T08:00:00Z', is_active: true, last_validation_status: 'failed' }, { id: 'reg-002', table_name: 'oca_file', source_type: 'table', columns: [{ name: 'oca_order_no', data_type: 'VARCHAR2(20)', nullable: false }], registered_at: '2026-04-01T10:00:00Z', updated_at: '2026-04-04T06:00:00Z', is_active: true, last_validation_status: 'passed' }]);
  if (url.includes('/schema-contract/validation-history')) return mockResponse([{ id: 'vlog-1', registry_id: 'reg-001', validation_time: '2026-04-05T08:00:00Z', status: 'failed', diffs: [{ column: 'ina_qty_oh', change_type: 'type_changed', old_value: 'NUMBER', new_value: 'VARCHAR', severity: 'critical' }], action_taken: 'sync_paused' }]);
  // Default
  return mockResponse([]);
}

function createMockClient(): AxiosInstance {
  const handler = (method: string) => (url: string, _dataOrConfig?: any) => {
    return Promise.resolve(findMockData(url, method));
  };
  return {
    get: handler('GET'),
    post: handler('POST'),
    put: handler('PUT'),
    delete: handler('DELETE'),
    patch: handler('PATCH'),
    request: (config: any) => Promise.resolve(findMockData(config.url || '', (config.method || 'GET').toUpperCase())),
    defaults: { headers: { common: {} } },
    interceptors: { request: { use: () => 0, eject: () => {} }, response: { use: () => 0, eject: () => {} } },
  } as any as AxiosInstance;
}

// ── Create Client ────────────────────────────────────

const apiClient = axios.create({
  baseURL: API_URL,
  headers: { 'Content-Type': 'application/json' },
});

// Add JWT token interceptor
apiClient.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Handle 401 responses
apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

// In DEMO mode, replace the real client with a mock that never hits the network
let activeClient: AxiosInstance;

if (DEMO_MODE) {
  console.log('[MRP Platform] Running in DEMO mode with mock data');
  activeClient = createMockClient();
} else {
  activeClient = apiClient;
}

export default activeClient;
export { DEMO_MODE };
