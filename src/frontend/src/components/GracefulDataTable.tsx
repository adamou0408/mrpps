import React, { useMemo } from 'react';
import { Table, Tag, Alert, Typography, Tooltip } from 'antd';
import { WarningOutlined, InfoCircleOutlined } from '@ant-design/icons';

const { Text } = Typography;

interface ExpectedColumn {
  key: string;
  title: string;
  dataType?: string;
}

interface GracefulDataTableProps {
  expectedColumns: ExpectedColumn[];
  data: any[];
  loading?: boolean;
}

const GracefulDataTable: React.FC<GracefulDataTableProps> = ({ expectedColumns, data, loading }) => {
  const analysis = useMemo(() => {
    if (!data || data.length === 0) {
      return { presentKeys: new Set<string>(), extraKeys: new Set<string>(), missingKeys: new Set<string>() };
    }

    const dataKeys = new Set<string>();
    data.forEach((row) => {
      Object.keys(row).forEach((k) => dataKeys.add(k));
    });

    const expectedKeys = new Set(expectedColumns.map((c) => c.key));
    const presentKeys = new Set<string>();
    const missingKeys = new Set<string>();
    const extraKeys = new Set<string>();

    expectedKeys.forEach((k) => {
      if (dataKeys.has(k)) {
        presentKeys.add(k);
      } else {
        missingKeys.add(k);
      }
    });

    dataKeys.forEach((k) => {
      if (!expectedKeys.has(k)) {
        extraKeys.add(k);
      }
    });

    return { presentKeys, extraKeys, missingKeys };
  }, [expectedColumns, data]);

  const columns = useMemo(() => {
    const cols: any[] = [];

    expectedColumns.forEach((col) => {
      const isMissing = analysis.missingKeys.has(col.key);
      cols.push({
        title: (
          <span>
            {col.title}
            {isMissing && (
              <Tooltip title="此欄位在資料中缺少">
                <WarningOutlined style={{ color: '#faad14', marginLeft: 4 }} />
              </Tooltip>
            )}
          </span>
        ),
        dataIndex: col.key,
        key: col.key,
        render: (val: any) => {
          if (val === undefined || val === null) {
            return <Text type="secondary" italic>N/A</Text>;
          }
          if (col.dataType) {
            const isNumber = col.dataType.toLowerCase().includes('number') || col.dataType.toLowerCase().includes('int');
            const isActuallyNumber = typeof val === 'number';
            if (isNumber && !isActuallyNumber && val !== '') {
              return (
                <span>
                  {String(val)}
                  <Tooltip title="資料格式與預期不符">
                    <WarningOutlined style={{ color: '#faad14', marginLeft: 4 }} />
                  </Tooltip>
                </span>
              );
            }
          }
          return String(val);
        },
      });
    });

    analysis.extraKeys.forEach((key) => {
      cols.push({
        title: (
          <span>
            {key}
            <Tag color="blue" style={{ marginLeft: 4, fontSize: 10 }}>new</Tag>
          </span>
        ),
        dataIndex: key,
        key: key,
        render: (val: any) => {
          if (val === undefined || val === null) {
            return <Text type="secondary" italic>N/A</Text>;
          }
          return String(val);
        },
      });
    });

    return cols;
  }, [expectedColumns, analysis]);

  const hasMissing = analysis.missingKeys.size > 0;
  const hasExtra = analysis.extraKeys.size > 0;

  return (
    <div>
      {(hasMissing || hasExtra) && (
        <Alert
          type="info"
          showIcon
          icon={<InfoCircleOutlined />}
          style={{ marginBottom: 12 }}
          message={
            <span>
              {hasMissing && `缺少 ${analysis.missingKeys.size} 個預期欄位 (${Array.from(analysis.missingKeys).join(', ')})`}
              {hasMissing && hasExtra && '; '}
              {hasExtra && `發現 ${analysis.extraKeys.size} 個額外欄位 (${Array.from(analysis.extraKeys).join(', ')})`}
            </span>
          }
        />
      )}
      <Table
        columns={columns}
        dataSource={data}
        loading={loading}
        rowKey={(_, index) => String(index)}
        size="small"
        pagination={{ pageSize: 20 }}
      />
    </div>
  );
};

export default GracefulDataTable;
