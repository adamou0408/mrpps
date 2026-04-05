import React from 'react';
import { Table, Button, Typography, Alert, Space } from 'antd';
import { BarChartOutlined, LinkOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { listMetabaseQuestions, getMetabaseSsoUrl } from '../../api/etl';

const { Title } = Typography;

interface MetabaseQuestion {
  id: number;
  name: string;
  collection?: { name: string };
  creator?: { common_name: string };
  updated_at?: string;
}

const MetabaseQuestions: React.FC = () => {
  const navigate = useNavigate();

  const { data: questions = [], isLoading, error } = useQuery<MetabaseQuestion[]>({
    queryKey: ['metabase-questions'],
    queryFn: listMetabaseQuestions,
  });

  const handleOpenMetabase = async () => {
    try {
      const data = await getMetabaseSsoUrl('/');
      window.open(data.sso_url, '_blank');
    } catch {
      window.open('/bi/embed', '_blank');
    }
  };

  const columns = [
    {
      title: '名稱',
      dataIndex: 'name',
      key: 'name',
    },
    {
      title: '集合',
      dataIndex: ['collection', 'name'],
      key: 'collection',
    },
    {
      title: '建立者',
      dataIndex: ['creator', 'common_name'],
      key: 'creator',
    },
    {
      title: '最後更新',
      dataIndex: 'updated_at',
      key: 'updated_at',
      render: (v: string) => (v ? new Date(v).toLocaleString('zh-TW') : '--'),
    },
    {
      title: '操作',
      key: 'actions',
      render: (_: unknown, record: MetabaseQuestion) => (
        <Button
          size="small"
          icon={<BarChartOutlined />}
          onClick={() => navigate(`/bi/embed/question/${record.id}`)}
        >
          開啟
        </Button>
      ),
    },
  ];

  if (error) {
    return (
      <Alert type="error" message="載入失敗" description="無法取得報表清單，請稍後再試" />
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <Title level={4} style={{ margin: 0 }}>Metabase 報表</Title>
        <Space>
          <Button type="primary" icon={<LinkOutlined />} onClick={handleOpenMetabase}>
            開啟 Metabase
          </Button>
        </Space>
      </div>

      <Table
        dataSource={questions}
        columns={columns}
        rowKey="id"
        loading={isLoading}
        pagination={{ pageSize: 10 }}
        locale={{ emptyText: '尚無報表，請在 Metabase 中建立' }}
      />
    </div>
  );
};

export default MetabaseQuestions;
