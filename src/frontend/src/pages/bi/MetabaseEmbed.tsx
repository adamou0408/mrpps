import React, { useState, useEffect, useCallback } from 'react';
import { Spin, Button, Alert, Space } from 'antd';
import { LinkOutlined, ReloadOutlined } from '@ant-design/icons';
import { useParams } from 'react-router-dom';
import { getMetabaseSsoUrl, getMetabaseEmbedUrl } from '../../api/etl';

const MetabaseEmbed: React.FC = () => {
  const { type, id } = useParams<{ type?: string; id?: string }>();
  const [iframeUrl, setIframeUrl] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>('');

  const loadUrl = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (type && id) {
        const data = await getMetabaseEmbedUrl(type, Number(id));
        setIframeUrl(data.embed_url);
      } else {
        const data = await getMetabaseSsoUrl('/');
        setIframeUrl(data.sso_url);
      }
    } catch (err: any) {
      setError(err?.message || '無法取得 Metabase 連線，請稍後再試');
    } finally {
      setLoading(false);
    }
  }, [type, id]);

  useEffect(() => {
    loadUrl();
  }, [loadUrl]);

  if (loading) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 'calc(100vh - 112px)' }}>
        <Spin size="large" tip="正在連線至 Metabase..." />
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', height: 'calc(100vh - 112px)' }}>
        <Alert
          type="error"
          message="連線失敗"
          description={error}
          action={
            <Button icon={<ReloadOutlined />} onClick={loadUrl}>
              重試
            </Button>
          }
        />
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: 'calc(100vh - 112px)', margin: -24 }}>
      <div style={{ padding: '8px 16px', borderBottom: '1px solid #f0f0f0', display: 'flex', justifyContent: 'flex-end' }}>
        <Space>
          <Button
            icon={<ReloadOutlined />}
            size="small"
            onClick={loadUrl}
          >
            重新載入
          </Button>
          <Button
            type="primary"
            icon={<LinkOutlined />}
            size="small"
            onClick={() => window.open(iframeUrl, '_blank')}
          >
            開啟完整 Metabase
          </Button>
        </Space>
      </div>
      <iframe
        src={iframeUrl}
        title="Metabase"
        style={{ flex: 1, width: '100%', border: 'none' }}
      />
    </div>
  );
};

export default MetabaseEmbed;
