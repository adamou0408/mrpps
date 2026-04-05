import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import MainLayout from './layouts/MainLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import ConnectionList from './pages/connections/ConnectionList';
import SchemaExplorer from './pages/schema/SchemaExplorer';
import ProtectedRoute from './components/ProtectedRoute';
import ComboList from './pages/combos/ComboList';
import InventorySearch from './pages/inventory/InventorySearch';
import MrpOverview from './pages/mrp/MrpOverview';
import MpsPage from './pages/mrp/MpsPage';
import PMDashboard from './pages/dashboards/PMDashboard';
import QualityDashboard from './pages/dashboards/QualityDashboard';
import SyncDashboard from './pages/dashboards/SyncDashboard';
import SyncConfigList from './pages/sync/SyncConfigList';
import AirbyteStatus from './pages/etl/AirbyteStatus';
import PythonParserList from './pages/etl/PythonParserList';
import PythonParserEditor from './pages/etl/PythonParserEditor';
import MetabaseDashboards from './pages/bi/MetabaseDashboards';
import MetabaseQuestions from './pages/bi/MetabaseQuestions';
import MetabaseEmbed from './pages/bi/MetabaseEmbed';
import SchemaContractDashboard from './pages/schema/SchemaContractDashboard';

const App: React.FC = () => {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route
        path="/"
        element={
          <ProtectedRoute>
            <MainLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<Navigate to="/dashboard" replace />} />
        <Route path="dashboard" element={<DashboardPage />} />
        <Route path="connections" element={<ConnectionList />} />
        <Route path="schema" element={<SchemaExplorer />} />
        <Route path="schema/contract" element={<SchemaContractDashboard />} />
        <Route path="combos" element={<ComboList />} />
        <Route path="inventory" element={<InventorySearch />} />
        <Route path="mrp" element={<MrpOverview />} />
        <Route path="mrp/mps" element={<MpsPage />} />
        <Route path="dashboards/pm" element={<PMDashboard />} />
        <Route path="dashboards/quality" element={<QualityDashboard />} />
        <Route path="dashboards/sync" element={<SyncDashboard />} />
        <Route path="sync/config" element={<SyncConfigList />} />
        <Route path="etl/airbyte" element={<AirbyteStatus />} />
        <Route path="etl/parsers" element={<PythonParserList />} />
        <Route path="etl/parsers/new" element={<PythonParserEditor />} />
        <Route path="etl/parsers/:id" element={<PythonParserEditor />} />
        <Route path="bi" element={<Navigate to="/bi/dashboards" replace />} />
        <Route path="bi/dashboards" element={<MetabaseDashboards />} />
        <Route path="bi/questions" element={<MetabaseQuestions />} />
        <Route path="bi/embed/:type/:id" element={<MetabaseEmbed />} />
        <Route path="bi/embed" element={<MetabaseEmbed />} />
      </Route>
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
};

export default App;
