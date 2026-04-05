import React, { useState, useEffect, useRef, useCallback } from 'react';
import {
  Card, Input, Button, Space, Typography, Tag, Select, InputNumber,
  Tabs, message, Spin, Alert, List,
} from 'antd';
import {
  SaveOutlined, PlayCircleOutlined, CheckCircleOutlined,
  CloseCircleOutlined, ClockCircleOutlined, SyncOutlined,
  ArrowLeftOutlined,
} from '@ant-design/icons';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useParams, useNavigate } from 'react-router-dom';
import {
  getParser, createParser, updateParser, runParser,
  validateScript, getParserHistory, PythonParser,
} from '../../api/etl';

const { Title, Text } = Typography;

const DEFAULT_SCRIPT = `# Python 排程腳本
# 可用變數：db_engine, db_url, logger
# 可用套件：pandas, numpy, sqlalchemy, datetime, json, csv, re, math

import pandas as pd
from sqlalchemy import text

# 從 Pigsty 讀取資料
# df = pd.read_sql("SELECT * FROM your_table LIMIT 10", db_engine)

# 處理資料
# ...

# 寫回 Pigsty
# df.to_sql("target_table", db_engine, if_exists="replace", index=False)

logger.info("腳本執行完成")
`;

type FrequencyType = 'every_n_min' | 'hourly' | 'daily' | 'custom';

function cronToFreq(cron?: string): { freq: FrequencyType; nMin: number; hour: string; minute: string; custom: string } {
  const defaults = { freq: 'daily' as FrequencyType, nMin: 30, hour: '6', minute: '0', custom: '' };
  if (!cron) return defaults;
  const parts = cron.split(' ');
  if (parts.length !== 5) return { ...defaults, freq: 'custom', custom: cron };
  const [min, hour] = parts;
  if (min.startsWith('*/')) return { ...defaults, freq: 'every_n_min', nMin: parseInt(min.slice(2), 10) };
  if (hour === '*' && min !== '*') return { ...defaults, freq: 'hourly', minute: min };
  if (hour !== '*' && min !== '*') return { ...defaults, freq: 'daily', hour, minute: min };
  return { ...defaults, freq: 'custom', custom: cron };
}

function buildCron(freq: FrequencyType, nMin: number, hour: string, minute: string, custom: string): string | undefined {
  switch (freq) {
    case 'every_n_min': return `*/${nMin} * * * *`;
    case 'hourly': return `${minute} * * * *`;
    case 'daily': return `${minute} ${hour} * * *`;
    case 'custom': return custom || undefined;
    default: return undefined;
  }
}

const statusBadge = (status?: string) => {
  switch (status) {
    case 'success': return <Tag icon={<CheckCircleOutlined />} color="success">成功</Tag>;
    case 'failed': return <Tag icon={<CloseCircleOutlined />} color="error">失敗</Tag>;
    case 'running': return <Tag icon={<SyncOutlined spin />} color="processing">執行中</Tag>;
    case 'timeout': return <Tag icon={<ClockCircleOutlined />} color="warning">逾時</Tag>;
    default: return <Tag color="default">未執行</Tag>;
  }
};

const relativeTime = (dateStr?: string): string => {
  if (!dateStr) return '--';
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

const PythonParserEditor: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const isNew = !id || id === 'new';
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [scriptContent, setScriptContent] = useState(DEFAULT_SCRIPT);
  const [timeoutSeconds, setTimeoutSeconds] = useState(300);
  const [freqType, setFreqType] = useState<FrequencyType>('daily');
  const [nMin, setNMin] = useState(30);
  const [hour, setHour] = useState('6');
  const [minute, setMinute] = useState('0');
  const [customCron, setCustomCron] = useState('');

  const [runResult, setRunResult] = useState<{ status?: string; stdout?: string; stderr?: string; duration_ms?: number } | null>(null);
  const [validationResult, setValidationResult] = useState<{ valid?: boolean; error?: string | null } | null>(null);
  const [activeTab, setActiveTab] = useState('result');

  const { data: parser, isLoading } = useQuery({
    queryKey: ['parser', id],
    queryFn: () => getParser(id!),
    enabled: !isNew,
  });

  const { data: history = [] } = useQuery({
    queryKey: ['parser-history', id],
    queryFn: () => getParserHistory(id!),
    enabled: !isNew,
  });

  useEffect(() => {
    if (parser) {
      setName(parser.name || '');
      setDescription(parser.description || '');
      setScriptContent(parser.script_content || DEFAULT_SCRIPT);
      setTimeoutSeconds(parser.timeout_seconds || 300);
      const freq = cronToFreq(parser.cron_expression);
      setFreqType(freq.freq);
      setNMin(freq.nMin);
      setHour(freq.hour);
      setMinute(freq.minute);
      setCustomCron(freq.custom);
    }
  }, [parser]);

  const saveMutation = useMutation({
    mutationFn: (data: Partial<PythonParser>) =>
      isNew ? createParser(data) : updateParser(id!, data),
    onSuccess: (result) => {
      message.success('儲存成功');
      queryClient.invalidateQueries({ queryKey: ['parsers'] });
      if (isNew && result?.id) {
        navigate(`/etl/parsers/${result.id}`, { replace: true });
      }
    },
    onError: () => message.error('儲存失敗'),
  });

  const runMutation = useMutation({
    mutationFn: () => runParser(id!),
    onMutate: () => {
      setRunResult({ status: 'running' });
      setActiveTab('result');
    },
    onSuccess: (data) => {
      setRunResult(data);
      queryClient.invalidateQueries({ queryKey: ['parser-history', id] });
      queryClient.invalidateQueries({ queryKey: ['parsers'] });
    },
    onError: () => {
      setRunResult({ status: 'failed', stderr: '執行請求失敗' });
    },
  });

  const validateMutation = useMutation({
    mutationFn: () => validateScript(scriptContent),
    onSuccess: (data) => setValidationResult(data),
    onError: () => setValidationResult({ valid: false, error: '驗證請求失敗' }),
  });

  const handleSave = () => {
    if (!name.trim()) {
      message.warning('請輸入腳本名稱');
      return;
    }
    const cron = buildCron(freqType, nMin, hour, minute, customCron);
    saveMutation.mutate({
      name: name.trim(),
      description: description.trim() || undefined,
      script_content: scriptContent,
      cron_expression: cron,
      timeout_seconds: timeoutSeconds,
      is_active: true,
    });
  };

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const value = ta.value;
      const newValue = value.substring(0, start) + '    ' + value.substring(end);
      setScriptContent(newValue);
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 4;
      });
    }
  }, []);

  const lineCount = scriptContent.split('\n').length;

  if (!isNew && isLoading) {
    return <Spin size="large" style={{ display: 'block', margin: '100px auto' }} />;
  }

  return (
    <div>
      <div style={{ marginBottom: 16 }}>
        <Button icon={<ArrowLeftOutlined />} onClick={() => navigate('/etl/parsers')}>
          返回列表
        </Button>
      </div>

      {/* Top bar */}
      <Card size="small" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
          <div style={{ flex: '1 1 200px' }}>
            <Text strong style={{ display: 'block', marginBottom: 4 }}>名稱</Text>
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="腳本名稱" />
          </div>
          <div style={{ flex: '2 1 300px' }}>
            <Text strong style={{ display: 'block', marginBottom: 4 }}>描述</Text>
            <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="腳本描述" />
          </div>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 4 }}>排程</Text>
            <Space>
              <Select
                value={freqType}
                onChange={(v) => setFreqType(v)}
                style={{ width: 120 }}
                options={[
                  { value: 'every_n_min', label: '每 N 分鐘' },
                  { value: 'hourly', label: '每小時' },
                  { value: 'daily', label: '每日' },
                  { value: 'custom', label: '自訂' },
                ]}
              />
              {freqType === 'every_n_min' && (
                <InputNumber min={1} max={1440} value={nMin} onChange={(v) => setNMin(v || 30)} addonAfter="分鐘" />
              )}
              {freqType === 'hourly' && (
                <InputNumber min={0} max={59} value={parseInt(minute, 10)} onChange={(v) => setMinute(String(v ?? 0))} addonAfter="分" />
              )}
              {freqType === 'daily' && (
                <Space>
                  <InputNumber min={0} max={23} value={parseInt(hour, 10)} onChange={(v) => setHour(String(v ?? 0))} addonAfter="時" />
                  <InputNumber min={0} max={59} value={parseInt(minute, 10)} onChange={(v) => setMinute(String(v ?? 0))} addonAfter="分" />
                </Space>
              )}
              {freqType === 'custom' && (
                <Input value={customCron} onChange={(e) => setCustomCron(e.target.value)} placeholder="cron 表達式" style={{ width: 180 }} />
              )}
            </Space>
          </div>
          <div>
            <Text strong style={{ display: 'block', marginBottom: 4 }}>逾時</Text>
            <InputNumber min={10} max={3600} value={timeoutSeconds} onChange={(v) => setTimeoutSeconds(v || 300)} addonAfter="秒" />
          </div>
          <div>
            <Space>
              <Button icon={<SaveOutlined />} onClick={handleSave} loading={saveMutation.isPending}>
                儲存
              </Button>
              <Button
                type="primary"
                icon={<PlayCircleOutlined />}
                style={{ backgroundColor: '#52c41a', borderColor: '#52c41a' }}
                disabled={isNew}
                loading={runMutation.isPending}
                onClick={() => runMutation.mutate()}
              >
                執行
              </Button>
            </Space>
          </div>
        </div>
      </Card>

      {/* Main split layout */}
      <div style={{ display: 'flex', gap: 16 }}>
        {/* Left: Code editor (60%) */}
        <div style={{ flex: '0 0 60%', minWidth: 0 }}>
          <Card
            size="small"
            title="Python 腳本"
            extra={
              <Button
                size="small"
                onClick={() => validateMutation.mutate()}
                loading={validateMutation.isPending}
              >
                驗證語法
              </Button>
            }
          >
            {validationResult && (
              <Alert
                type={validationResult.valid ? 'success' : 'error'}
                message={validationResult.valid ? '語法正確' : `語法錯誤: ${validationResult.error}`}
                showIcon
                closable
                onClose={() => setValidationResult(null)}
                style={{ marginBottom: 8 }}
              />
            )}

            <Alert
              type="info"
              showIcon={false}
              style={{ marginBottom: 8, padding: '6px 12px' }}
              message={
                <div style={{ fontSize: 12 }}>
                  <div><Text type="secondary">可用變數: </Text><Text code>db_engine</Text> (SQLAlchemy 連線到 Pigsty), <Text code>db_url</Text> (連線字串), <Text code>logger</Text> (日誌)</div>
                  <div><Text type="secondary">可用套件: </Text>pandas, numpy, sqlalchemy, psycopg2, datetime, json, csv, re, math</div>
                </div>
              }
            />

            <div style={{ position: 'relative', backgroundColor: '#1e1e1e', borderRadius: 6, overflow: 'hidden' }}>
              <div style={{ display: 'flex', minHeight: 500 }}>
                {/* Line numbers */}
                <div
                  style={{
                    padding: '12px 8px 12px 12px',
                    textAlign: 'right',
                    color: '#858585',
                    fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
                    fontSize: 13,
                    lineHeight: '20px',
                    userSelect: 'none',
                    borderRight: '1px solid #333',
                    minWidth: 40,
                    whiteSpace: 'pre-line',
                  }}
                >
                  {Array.from({ length: lineCount }, (_, i) => i + 1).join('\n')}
                </div>
                {/* Textarea */}
                <textarea
                  ref={textareaRef}
                  value={scriptContent}
                  onChange={(e) => setScriptContent(e.target.value)}
                  onKeyDown={handleKeyDown}
                  spellCheck={false}
                  style={{
                    flex: 1,
                    padding: '12px',
                    backgroundColor: 'transparent',
                    color: '#d4d4d4',
                    fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
                    fontSize: 13,
                    lineHeight: '20px',
                    border: 'none',
                    outline: 'none',
                    resize: 'none',
                    minHeight: 500,
                    width: '100%',
                    tabSize: 4,
                  }}
                />
              </div>
            </div>
          </Card>
        </div>

        {/* Right: Output panel (40%) */}
        <div style={{ flex: '0 0 calc(40% - 16px)', minWidth: 0 }}>
          <Card size="small" style={{ height: '100%' }}>
            <Tabs
              activeKey={activeTab}
              onChange={setActiveTab}
              items={[
                {
                  key: 'result',
                  label: '執行結果',
                  children: (
                    <div>
                      {runResult ? (
                        <>
                          <div style={{ marginBottom: 8 }}>
                            <Space>
                              {statusBadge(runResult.status)}
                              {runResult.duration_ms != null && (
                                <Text type="secondary">{(runResult.duration_ms / 1000).toFixed(1)} 秒</Text>
                              )}
                            </Space>
                          </div>
                          {runResult.status === 'running' && (
                            <div style={{ textAlign: 'center', padding: 40 }}>
                              <Spin size="large" />
                              <div style={{ marginTop: 8 }}><Text type="secondary">執行中...</Text></div>
                            </div>
                          )}
                          {runResult.stdout && (
                            <pre
                              style={{
                                backgroundColor: '#1e1e1e',
                                color: '#d4d4d4',
                                padding: 12,
                                borderRadius: 6,
                                fontSize: 12,
                                fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
                                maxHeight: 400,
                                overflow: 'auto',
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                              }}
                            >
                              {runResult.stdout}
                            </pre>
                          )}
                          {runResult.stderr && (
                            <pre
                              style={{
                                backgroundColor: '#2d1111',
                                color: '#ff6b6b',
                                padding: 12,
                                borderRadius: 6,
                                fontSize: 12,
                                fontFamily: "'Consolas', 'Monaco', 'Courier New', monospace",
                                maxHeight: 200,
                                overflow: 'auto',
                                marginTop: 8,
                                whiteSpace: 'pre-wrap',
                                wordBreak: 'break-all',
                              }}
                            >
                              {runResult.stderr}
                            </pre>
                          )}
                        </>
                      ) : (
                        <div style={{ textAlign: 'center', padding: 40, color: '#999' }}>
                          <Text type="secondary">點擊「執行」按鈕來執行腳本</Text>
                        </div>
                      )}
                    </div>
                  ),
                },
                {
                  key: 'history',
                  label: '執行歷史',
                  children: (
                    <List
                      size="small"
                      dataSource={history}
                      locale={{ emptyText: '尚無執行紀錄' }}
                      renderItem={(item: { run_at: string; status: string; duration_ms: number; log?: string }) => (
                        <List.Item
                          style={{ cursor: 'pointer' }}
                          onClick={() => {
                            setRunResult({ status: item.status, stdout: item.log || `(${item.status})`, duration_ms: item.duration_ms });
                            setActiveTab('result');
                          }}
                        >
                          <Space>
                            {statusBadge(item.status)}
                            <Text type="secondary">{relativeTime(item.run_at)}</Text>
                            <Text type="secondary">{(item.duration_ms / 1000).toFixed(1)} 秒</Text>
                          </Space>
                        </List.Item>
                      )}
                    />
                  ),
                },
              ]}
            />
          </Card>
        </div>
      </div>
    </div>
  );
};

export default PythonParserEditor;
