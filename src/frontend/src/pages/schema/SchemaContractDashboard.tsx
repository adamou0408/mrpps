import React, { useState } from 'react';
import { Typography, Table, Tag, Badge, Button, Space, Alert, Timeline, Card, Radio, message } from 'antd';
import { SafetyCertificateOutlined, EyeOutlined, SyncOutlined, CheckCircleOutlined } from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { listRegistry, getSchemaAlerts, getValidationHistory, acceptChanges, SchemaRegistryEntry, ValidationLog, SchemaDiff } from '../../api/schemaContract';
import SchemaDiffViewer from './SchemaDiffViewer';

const { Title, Text } = Typography;

const SchemaContractDashboard: React.FC = () => {
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [diffVisible, setDiffVisible] = useState(false);
  const [selectedValidation, setSelectedValidation] = useState<ValidationLog | null>(null);
  const [selectedTableName, setSelectedTableName] = useState<string>('');
  const queryClient = useQueryClient();

  const { data: registry = [], isLoading: registryLoading } = useQuery({
    queryKey: ['schema-registry'],
    queryFn: () => listRegistry(),
  });

  const { data: alerts = [] } = useQuery<ValidationLog[]>({
    queryKey: ['schema-alerts'],
    queryFn: () => getSchemaAlerts(),
  });

  const { data: validationHistory = [] } = useQuery<ValidationLog[]>({
    queryKey: ['schema-validation-history'],
    queryFn: () => getValidationHistory(),
  });

  const acceptMutation = useMutation({
    mutationFn: (id: string) => acceptChanges(id),
    onSuccess: () => {
      message.success('已接受變更，同步已恢復');
      queryClient.invalidateQueries({ queryKey: ['schema-registry'] });
      queryClient.invalidateQueries({ queryKey: ['schema-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['schema-validation-history'] });
    },
  });

  const filteredRegistry = statusFilter === 'all'
    ? registry
    : registry.filter((r: SchemaRegistryEntry) => {
        if (statusFilter === 'passed') return r.last_validation_status === 'passed';
        if (statusFilter === 'warning') return r.last_validation_status === 'warning';
        if (statusFilter === 'failed') return r.last_validation_status === 'failed';
        return true;
      });

  const showDiff = (record: SchemaRegistryEntry) => {
    const alert = alerts.find((a: ValidationLog) => a.registry_id === record.id);
    const historyEntry = validationHistory.find((v: ValidationLog) => v.registry_id === record.id);
    const validation = alert || historyEntry;
    if (validation) {
      setSelectedValidation(validation);
      setSelectedTableName(record.table_name);
      setDiffVisible(true);
    }
  };

  const sourceTypeTag = (type: string) => {
    const colorMap: Record<string, string> = { table: 'blue', function: 'purple', view: 'cyan' };
    return <Tag color={colorMap[type] || 'default'}>{type}</Tag>;
  };

  const statusBadge = (status: string) => {
    const map: Record<string, { status: 'success' | 'warning' | 'error'; text: string }> = {
      passed: { status: 'success', text: '通過' },
      warning: { status: 'warning', text: '警告' },
      failed: { status: 'error', text: '失敗' },
    };
    const info = map[status] || map.passed;
    return <Badge status={info.status} text={info.text} />;
  };

  const columns = [
    {
      title: '資料表名稱',
      dataIndex: 'table_name',
      key: 'table_name',
      render: (val: string) => <Text strong>{val}</Text>,
    },
    {
      title: '來源類型',
      dataIndex: 'source_type',
      key: 'source_type',
      render: (val: string) => sourceTypeTag(val),
    },
    {
      title: '欄位數',
      key: 'column_count',
      render: (_: any, record: SchemaRegistryEntry) => record.columns?.length || 0,
    },
    {
      title: '上次驗證',
      dataIndex: 'updated_at',
      key: 'updated_at',
      render: (val: string) => new Date(val).toLocaleString('zh-TW'),
    },
    {
      title: '驗證狀態',
      dataIndex: 'last_validation_status',
      key: 'last_validation_status',
      render: (val: string) => statusBadge(val),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: any, record: SchemaRegistryEntry) => (
        <Space>
          <Button size="small" icon={<EyeOutlined />} onClick={() => showDiff(record)}>
            查看詳情
          </Button>
          <Button size="small" icon={<SyncOutlined />}>
            驗證
          </Button>
          {record.last_validation_status === 'failed' && (
            <Button
              size="small"
              type="primary"
              danger
              icon={<CheckCircleOutlined />}
              loading={acceptMutation.isPending}
              onClick={() => acceptMutation.mutate(record.id)}
            >
              接受變更
            </Button>
          )}
        </Space>
      ),
    },
  ];

  const failedAlerts = alerts.filter((a: ValidationLog) => a.status === 'failed');

  const timelineStatusColor = (status: string) => {
    if (status === 'passed') return 'green';
    if (status === 'warning') return 'orange';
    return 'red';
  };

  return (
    <div>
      <Title level={4} style={{ marginBottom: 16 }}>
        <SafetyCertificateOutlined style={{ marginRight: 8 }} />
        結構驗證
      </Title>

      {/* Active Alerts */}
      {failedAlerts.length > 0 && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 16 }}
          message={`結構變更警告: ${failedAlerts.length} 個資料表的結構發生異常變更，同步已暫停`}
          description={
            <div style={{ marginTop: 8 }}>
              {failedAlerts.map((alert: ValidationLog) => {
                const regEntry = registry.find((r: SchemaRegistryEntry) => r.id === alert.registry_id);
                return (
                  <div key={alert.id} style={{ marginBottom: 8 }}>
                    <Text strong>{regEntry?.table_name || alert.registry_id}</Text>
                    <span> - </span>
                    {alert.diffs.map((d: SchemaDiff, i: number) => (
                      <Tag key={i} color={d.severity === 'critical' ? 'red' : 'orange'} style={{ marginLeft: 4 }}>
                        {d.column}: {d.change_type}
                      </Tag>
                    ))}
                  </div>
                );
              })}
            </div>
          }
        />
      )}

      {/* Registry Table */}
      <Card style={{ marginBottom: 16 }}>
        <div style={{ marginBottom: 12 }}>
          <Radio.Group value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <Radio.Button value="all">全部</Radio.Button>
            <Radio.Button value="passed">通過</Radio.Button>
            <Radio.Button value="warning">警告</Radio.Button>
            <Radio.Button value="failed">失敗</Radio.Button>
          </Radio.Group>
        </div>
        <Table<SchemaRegistryEntry>
          columns={columns}
          dataSource={filteredRegistry}
          rowKey="id"
          loading={registryLoading}
          pagination={false}
          size="middle"
        />
      </Card>

      {/* Recent Validation History */}
      <Card title="最近驗證紀錄">
        <Timeline
          items={validationHistory.map((v: ValidationLog) => {
            const regEntry = registry.find((r: SchemaRegistryEntry) => r.id === v.registry_id);
            return {
              color: timelineStatusColor(v.status),
              children: (
                <div>
                  <Text type="secondary" style={{ marginRight: 8 }}>
                    {new Date(v.validation_time).toLocaleString('zh-TW')}
                  </Text>
                  <Text strong>{regEntry?.table_name || v.registry_id}</Text>
                  <span style={{ marginLeft: 8 }}>{statusBadge(v.status)}</span>
                  {v.diffs.length > 0 && (
                    <Tag style={{ marginLeft: 8 }}>{v.diffs.length} 個差異</Tag>
                  )}
                </div>
              ),
            };
          })}
        />
      </Card>

      <SchemaDiffViewer
        visible={diffVisible}
        onClose={() => setDiffVisible(false)}
        validation={selectedValidation}
        tableName={selectedTableName}
      />
    </div>
  );
};

export default SchemaContractDashboard;
