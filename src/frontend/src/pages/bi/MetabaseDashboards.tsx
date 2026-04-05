import React from 'react';
import { Card, Row, Col, Button, Typography, Empty, Spin, Alert, Space } from 'antd';
import { FundOutlined, LinkOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { listMetabaseDashboards, getMetabaseSsoUrl } from '../../api/etl';

const { Title, Paragraph } = Typography;

interface MetabaseDashboard {
  id: number;
  name: string;
  description?: string;
  collection?: { name: string };
}

const MetabaseDashboards: React.FC = () => {
  const navigate = useNavigate();

  const { data: dashboards = [], isLoading, error } = useQuery<MetabaseDashboard[]>({
    queryKey: ['metabase-dashboards'],
    queryFn: listMetabaseDashboards,
  });

  const handleOpenMetabase = async () => {
    try {
      const data = await getMetabaseSsoUrl('/');
      window.open(data.sso_url, '_blank');
    } catch {
      window.open('/bi/embed', '_blank');
    }
  };

  if (isLoading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', padding: 64 }}>
        <Spin size="large" tip="載入儀表板清單..." />
      </div>
    );
  }

  if (error) {
    return (
      <Alert type="error" message="載入失敗" description="無法取得儀表板清單，請稍後再試" />
    );
  }

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <Title level={4} style={{ margin: 0 }}>Metabase 儀表板</Title>
        <Button type="primary" icon={<LinkOutlined />} onClick={handleOpenMetabase}>
          開啟 Metabase
        </Button>
      </div>

      {dashboards.length === 0 ? (
        <Empty description="尚無儀表板，請在 Metabase 中建立" />
      ) : (
        <Row gutter={[16, 16]}>
          {dashboards.map((d) => (
            <Col key={d.id} xs={24} sm={12} lg={8}>
              <Card
                hoverable
                actions={[
                  <Button
                    type="link"
                    icon={<FundOutlined />}
                    onClick={() => navigate(`/bi/embed/dashboard/${d.id}`)}
                  >
                    開啟
                  </Button>,
                ]}
              >
                <Card.Meta
                  title={d.name}
                  description={
                    <div>
                      {d.description && <Paragraph ellipsis={{ rows: 2 }}>{d.description}</Paragraph>}
                      {d.collection && (
                        <Space>
                          <span style={{ color: '#999' }}>{d.collection.name}</span>
                        </Space>
                      )}
                    </div>
                  }
                />
              </Card>
            </Col>
          ))}
        </Row>
      )}
    </div>
  );
};

export default MetabaseDashboards;
