import React from 'react';
import {
  Table, Button, Tag, Space, Typography, Card, Popconfirm, message,
} from 'antd';
import {
  PlusOutlined, PlayCircleOutlined, EditOutlined, DeleteOutlined,
  SyncOutlined, CheckCircleOutlined, CloseCircleOutlined,
  ClockCircleOutlined, MinusCircleOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import {
  listParsers, deleteParser, updateParser, runParser, PythonParser,
} from '../../api/etl';

const { Title } = Typography;

const cronToHuman = (cron?: string): string => {
  if (!cron) return '--';
  const parts = cron.split(' ');
  if (parts.length !== 5) return cron;
  const [minute, hour, dayOfMonth, , ] = parts;

  if (minute.startsWith('*/')) {
    return `每 ${minute.slice(2)} 分鐘`;
  }
  if (hour === '*' && minute !== '*') {
    return `每小時第 ${minute} 分`;
  }
  if (hour.startsWith('*/')) {
    return `每 ${hour.slice(2)} 小時`;
  }
  if (dayOfMonth === '*' && hour !== '*' && minute !== '*') {
    return `每日 ${hour}:${minute.padStart(2, '0')}`;
  }
  return cron;
};

const relativeTime = (dateStr?: string): string => {
  if (!dateStr) return '從未執行';
  const now = new Date();
  const then = new Date(dateStr);
  const diffMs = now.getTime() - then.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin < 1) return '剛剛';
  if (diffMin < 60) return `${diffMin} 分鐘前`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} 小時前`;
  const diffDay = Math.floor(diffHour / 24);
  return `${diffDay} 天前`;
};

const statusTag = (status?: string) => {
  switch (status) {
    case 'success':
      return <Tag icon={<CheckCircleOutlined />} color="success">成功</Tag>;
    case 'failed':
      return <Tag icon={<CloseCircleOutlined />} color="error">失敗</Tag>;
    case 'running':
      return <Tag icon={<SyncOutlined spin />} color="processing">執行中</Tag>;
    case 'timeout':
      return <Tag icon={<ClockCircleOutlined />} color="warning">逾時</Tag>;
    default:
      return <Tag icon={<MinusCircleOutlined />} color="default">未執行</Tag>;
  }
};

const PythonParserList: React.FC = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data: parsers = [], isLoading } = useQuery({
    queryKey: ['parsers'],
    queryFn: listParsers,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteParser,
    onSuccess: () => {
      message.success('腳本已刪除');
      queryClient.invalidateQueries({ queryKey: ['parsers'] });
    },
    onError: () => message.error('刪除失敗'),
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, is_active }: { id: string; is_active: boolean }) =>
      updateParser(id, { is_active }),
    onSuccess: () => {
      message.success('狀態已更新');
      queryClient.invalidateQueries({ queryKey: ['parsers'] });
    },
  });

  const runMutation = useMutation({
    mutationFn: runParser,
    onSuccess: () => {
      message.success('腳本已觸發執行');
      queryClient.invalidateQueries({ queryKey: ['parsers'] });
    },
    onError: () => message.error('執行失敗'),
  });

  const columns = [
    {
      title: '名稱',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '描述',
      dataIndex: 'description',
      key: 'description',
      render: (v: string) => v || '--',
    },
    {
      title: '排程',
      dataIndex: 'cron_expression',
      key: 'cron',
      render: (v: string) => cronToHuman(v),
    },
    {
      title: '上次執行',
      key: 'last_run',
      render: (_: unknown, r: PythonParser) => relativeTime(r.last_run_at),
    },
    {
      title: '狀態',
      key: 'status',
      render: (_: unknown, r: PythonParser) => statusTag(r.last_run_status),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: unknown, r: PythonParser) => (
        <Space>
          <Button
            size="small"
            icon={<EditOutlined />}
            onClick={() => navigate(`/etl/parsers/${r.id}`)}
          >
            編輯
          </Button>
          <Button
            size="small"
            type="primary"
            icon={<PlayCircleOutlined />}
            loading={runMutation.isPending}
            onClick={() => runMutation.mutate(r.id)}
          >
            執行
          </Button>
          <Button
            size="small"
            onClick={() => toggleMutation.mutate({ id: r.id, is_active: !r.is_active })}
          >
            {r.is_active ? '停用' : '啟用'}
          </Button>
          <Popconfirm
            title="確定刪除此腳本？"
            onConfirm={() => deleteMutation.mutate(r.id)}
          >
            <Button size="small" danger icon={<DeleteOutlined />}>
              刪除
            </Button>
          </Popconfirm>
        </Space>
      ),
    },
  ];

  return (
    <div>
      <Card>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 16 }}>
          <Title level={4} style={{ margin: 0 }}>Python 排程腳本</Title>
          <Button
            type="primary"
            icon={<PlusOutlined />}
            onClick={() => navigate('/etl/parsers/new')}
          >
            新增腳本
          </Button>
        </div>
        <Table
          dataSource={parsers}
          columns={columns}
          rowKey="id"
          loading={isLoading}
          pagination={{ pageSize: 10 }}
        />
      </Card>
    </div>
  );
};

export default PythonParserList;
