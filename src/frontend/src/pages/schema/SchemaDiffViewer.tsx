import React from 'react';
import { Modal, Table, Tag, Badge, Button, Typography, Space, message } from 'antd';
import { CheckCircleOutlined, FileTextOutlined } from '@ant-design/icons';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { SchemaDiff, ValidationLog, acceptChanges } from '../../api/schemaContract';

const { Text, Paragraph } = Typography;

interface SchemaDiffViewerProps {
  visible: boolean;
  onClose: () => void;
  validation: ValidationLog | null;
  tableName?: string;
}

const changeTypeLabels: Record<string, { text: string; color: string }> = {
  added: { text: '新增欄位', color: 'blue' },
  removed: { text: '欄位移除', color: 'red' },
  type_changed: { text: '型別變更', color: 'red' },
  nullable_changed: { text: '可空變更', color: 'orange' },
  format_changed: { text: '格式變更', color: 'default' },
};

const severityLabels: Record<string, { text: string; color: string }> = {
  critical: { text: '嚴重', color: 'red' },
  warning: { text: '警告', color: 'orange' },
  info: { text: '資訊', color: 'blue' },
};

const statusBadge: Record<string, { status: 'success' | 'warning' | 'error'; text: string }> = {
  passed: { status: 'success', text: '通過' },
  warning: { status: 'warning', text: '警告' },
  failed: { status: 'error', text: '失敗' },
};

const SchemaDiffViewer: React.FC<SchemaDiffViewerProps> = ({ visible, onClose, validation, tableName }) => {
  const queryClient = useQueryClient();

  const acceptMutation = useMutation({
    mutationFn: () => acceptChanges(validation?.registry_id || ''),
    onSuccess: () => {
      message.success('已接受變更，同步已恢復');
      queryClient.invalidateQueries({ queryKey: ['schema-registry'] });
      queryClient.invalidateQueries({ queryKey: ['schema-alerts'] });
      queryClient.invalidateQueries({ queryKey: ['schema-validation-history'] });
      onClose();
    },
    onError: () => {
      message.error('操作失敗，請重試');
    },
  });

  if (!validation) return null;

  const badge = statusBadge[validation.status] || statusBadge.passed;

  const columns = [
    {
      title: '欄位名稱',
      dataIndex: 'column',
      key: 'column',
      render: (val: string) => <Text strong>{val}</Text>,
    },
    {
      title: '變更類型',
      dataIndex: 'change_type',
      key: 'change_type',
      render: (val: string) => {
        const label = changeTypeLabels[val] || { text: val, color: 'default' };
        return <Tag color={label.color}>{label.text}</Tag>;
      },
    },
    {
      title: '原始值',
      dataIndex: 'old_value',
      key: 'old_value',
      render: (val: string) => <Text type="secondary">{val}</Text>,
    },
    {
      title: '新的值',
      dataIndex: 'new_value',
      key: 'new_value',
      render: (val: string) => <Text>{val}</Text>,
    },
    {
      title: '嚴重度',
      dataIndex: 'severity',
      key: 'severity',
      render: (val: string) => {
        const label = severityLabels[val] || { text: val, color: 'default' };
        return <Tag color={label.color}>{label.text}</Tag>;
      },
    },
  ];

  return (
    <Modal
      title={
        <Space>
          <Text strong>{tableName || validation.table_name || '結構差異'}</Text>
          <Badge status={badge.status} text={badge.text} />
          <Text type="secondary" style={{ fontSize: 12 }}>
            {new Date(validation.validation_time).toLocaleString('zh-TW')}
          </Text>
        </Space>
      }
      open={visible}
      onCancel={onClose}
      width={900}
      footer={
        <Space>
          {validation.status === 'failed' && (
            <Button
              type="primary"
              icon={<CheckCircleOutlined />}
              loading={acceptMutation.isPending}
              onClick={() => acceptMutation.mutate()}
            >
              接受變更
            </Button>
          )}
          {validation.intake_file && (
            <Button icon={<FileTextOutlined />}>
              查看自動回報
            </Button>
          )}
          <Button onClick={onClose}>關閉</Button>
        </Space>
      }
    >
      <Paragraph type="warning" style={{ marginBottom: 16 }}>
        以下欄位的結構與預期不一致。嚴重變更已暫停同步，請確認後操作。
      </Paragraph>
      <Table<SchemaDiff>
        columns={columns}
        dataSource={validation.diffs}
        rowKey="column"
        pagination={false}
        size="small"
      />
    </Modal>
  );
};

export default SchemaDiffViewer;
