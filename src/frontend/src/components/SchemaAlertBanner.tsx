import React from 'react';
import { Alert, Space, Typography } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { getSchemaAlerts, ValidationLog, SchemaDiff } from '../api/schemaContract';

const { Text } = Typography;

const SchemaAlertBanner: React.FC = () => {
  const navigate = useNavigate();

  const { data: alerts = [] } = useQuery<ValidationLog[]>({
    queryKey: ['schema-alerts'],
    queryFn: () => getSchemaAlerts(),
    refetchInterval: 60000,
  });

  const failedAlerts = alerts.filter((a: ValidationLog) => a.status === 'failed');
  const warningAlerts = alerts.filter((a: ValidationLog) => a.status === 'warning');

  if (failedAlerts.length === 0 && warningAlerts.length === 0) {
    return null;
  }

  const alertType = failedAlerts.length > 0 ? 'error' : 'warning';

  const descriptions = [...failedAlerts, ...warningAlerts].map((alert: ValidationLog) => {
    const diffCount = alert.diffs?.length || 0;
    const tableName = alert.table_name || alert.registry_id;
    return `${tableName} 有 ${diffCount} 個欄位異常`;
  });

  return (
    <Alert
      type={alertType as 'error' | 'warning'}
      showIcon
      closable
      style={{ marginBottom: 16 }}
      message={
        <Space>
          <Text strong>
            資料結構已變更 — {descriptions.join('; ')}
          </Text>
          <a onClick={() => navigate('/schema/contract')}>查看詳情</a>
        </Space>
      }
    />
  );
};

export default SchemaAlertBanner;
