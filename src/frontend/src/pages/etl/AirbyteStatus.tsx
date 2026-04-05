import React from 'react';
import { Table, Button, Tag, Space, Typography, Card, Alert, Spin, Result } from 'antd';
import { SyncOutlined, LinkOutlined } from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  getAirbyteHealth,
  listAirbyteConnections,
  triggerAirbyteSync,
  AirbyteConnection,
} from '../../api/etl';

const { Title, Text } = Typography;

const scheduleLabel = (schedule?: { units: number; timeUnit: string } | null) => {
  if (!schedule) return '--';
  const { units, timeUnit } = schedule;
  switch (timeUnit) {
    case 'minutes':
      return `每 ${units} 分鐘`;
    case 'hours':
      return `每 ${units} 小時`;
    case 'days':
      return `每 ${units} 天`;
    default:
      return `${units} ${timeUnit}`;
  }
};

const AirbyteStatus: React.FC = () => {
  const queryClient = useQueryClient();

  const healthQuery = useQuery({
    queryKey: ['airbyte-health'],
    queryFn: () => getAirbyteHealth(),
    refetchInterval: 30000,
    retry: 0,
  });

  const connectionsQuery = useQuery({
    queryKey: ['airbyte-connections'],
    queryFn: () => listAirbyteConnections(),
    refetchInterval: 30000,
    retry: 0,
  });

  const syncMutation = useMutation({
    mutationFn: (id: string) => triggerAirbyteSync(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['airbyte-connections'] });
    },
  });

  const health = healthQuery.data;
  const connections: AirbyteConnection[] = Array.isArray(connectionsQuery.data) ? connectionsQuery.data : [];
  const isOnline = !!health && !!health.status;
  const isLoading = healthQuery.isLoading || connectionsQuery.isLoading;

  const columns = [
    {
      title: '名稱',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '來源',
      key: 'source',
      render: (_: any, r: AirbyteConnection) =>
        r.source ? `${r.source.name} (${r.source.sourceName})` : '--',
    },
    {
      title: '目標',
      key: 'destination',
      render: (_: any, r: AirbyteConnection) =>
        r.destination ? `${r.destination.name} (${r.destination.destinationName})` : '--',
    },
    {
      title: '排程',
      key: 'schedule',
      render: (_: any, r: AirbyteConnection) => scheduleLabel(r.schedule),
    },
    {
      title: '狀態',
      dataIndex: 'status',
      key: 'status',
      render: (status: string) =>
        status === 'active' ? (
          <Tag color="green">啟用</Tag>
        ) : (
          <Tag color="default">停用</Tag>
        ),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: any, r: AirbyteConnection) => (
        <Button
          size="small"
          type="primary"
          icon={<SyncOutlined />}
          disabled={r.status !== 'active'}
          onClick={() => syncMutation.mutate(r.connectionId)}
        >
          觸發同步
        </Button>
      ),
    },
  ];

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 400 }}>
        <Spin size="large" tip="載入中..." />
      </div>
    );
  }

  return (
    <div style={{ padding: 0 }}>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16, flexWrap: 'wrap', gap: 8 }}>
          <Space>
            <Title level={4} style={{ margin: 0 }}>Airbyte 同步狀態</Title>
            <Space>
              <span
                style={{
                  display: 'inline-block',
                  width: 10,
                  height: 10,
                  borderRadius: '50%',
                  backgroundColor: isOnline ? '#52c41a' : '#ff4d4f',
                }}
              />
              <Text type={isOnline ? 'success' : 'danger'}>
                {isOnline ? 'Airbyte 運行中' : 'Airbyte 離線 (Demo)'}
              </Text>
              {isOnline && health?.version && (
                <Text type="secondary">v{health.version}</Text>
              )}
            </Space>
          </Space>
          <Button
            type="default"
            icon={<LinkOutlined />}
            onClick={() => window.open('http://localhost:8002', '_blank')}
          >
            開啟 Airbyte
          </Button>
        </div>

        {connections.length === 0 && !isOnline ? (
          <Result
            status="info"
            title="Airbyte 尚未啟動"
            subTitle="請在本機執行 docker compose up 來啟動 Airbyte 服務。目前顯示的是 Demo 資料。"
          />
        ) : null}

        <Table
          dataSource={connections}
          columns={columns}
          rowKey="connectionId"
          loading={false}
          pagination={false}
          locale={{ emptyText: '目前沒有 Airbyte 連線設定' }}
        />
      </Card>
    </div>
  );
};

export default AirbyteStatus;
