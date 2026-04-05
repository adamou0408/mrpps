import React from 'react';
import { Table, Button, Tag, Space, Typography, Card, Alert, Spin } from 'antd';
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

  const { data: health, isLoading: healthLoading, isError: healthError } = useQuery({
    queryKey: ['airbyte-health'],
    queryFn: getAirbyteHealth,
    refetchInterval: 30000,
  });

  const { data: connections = [], isLoading: connLoading } = useQuery({
    queryKey: ['airbyte-connections'],
    queryFn: listAirbyteConnections,
    refetchInterval: 30000,
    enabled: !!health && !healthError,
  });

  const syncMutation = useMutation({
    mutationFn: triggerAirbyteSync,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['airbyte-connections'] });
    },
  });

  const isOnline = !!health && !healthError;

  const columns = [
    {
      title: '名稱',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '來源',
      key: 'source',
      render: (_: unknown, r: AirbyteConnection) => `${r.source.name} (${r.source.sourceName})`,
    },
    {
      title: '目標',
      key: 'destination',
      render: (_: unknown, r: AirbyteConnection) => `${r.destination.name} (${r.destination.destinationName})`,
    },
    {
      title: '排程',
      key: 'schedule',
      render: (_: unknown, r: AirbyteConnection) => scheduleLabel(r.schedule),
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
      render: (_: unknown, r: AirbyteConnection) => (
        <Button
          size="small"
          type="primary"
          icon={<SyncOutlined />}
          disabled={r.status !== 'active'}
          loading={syncMutation.isPending}
          onClick={() => syncMutation.mutate(r.connectionId)}
        >
          觸發同步
        </Button>
      ),
    },
  ];

  return (
    <div>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
          <Space>
            <Title level={4} style={{ margin: 0 }}>Airbyte 同步狀態</Title>
            {healthLoading ? (
              <Spin size="small" />
            ) : (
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
                  {isOnline ? 'Airbyte 運行中' : 'Airbyte 離線'}
                </Text>
                {isOnline && health?.version && (
                  <Text type="secondary">v{health.version}</Text>
                )}
              </Space>
            )}
          </Space>
          <Button
            type="default"
            icon={<LinkOutlined />}
            onClick={() => window.open('http://localhost:8002', '_blank')}
          >
            開啟 Airbyte
          </Button>
        </div>

        {!isOnline && !healthLoading && (
          <Alert
            type="warning"
            showIcon
            message="Airbyte 尚未啟動"
            description="Airbyte 尚未啟動。請執行 docker compose up 來啟動 Airbyte 服務。"
            style={{ marginBottom: 16 }}
          />
        )}

        <Table
          dataSource={connections}
          columns={columns}
          rowKey="connectionId"
          loading={connLoading}
          pagination={false}
        />
      </Card>
    </div>
  );
};

export default AirbyteStatus;
