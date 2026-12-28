import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { PanelPlugin } from '../../types/panelPlugin';
import {
  SpellCheck,
  RefreshCw,
  Check,
  Sparkles,
  BookOpen,
  PieChart,
  AlertCircle,
  FileText,
  Tag,
  ArrowRight,
  LocateFixed,
  Hash,
} from 'lucide-react';
import { useDocument } from '../../contexts/DocumentContext';
import { useNotification } from '../../contexts/NotificationContext';
import { fileService } from '../../services/fileService';
import {
  checkText,
  getRubyCandidates,
  CheckTextResult,
  RubyCandidate,
  CalibrationIssue,
  CalibrationRange,
} from 'tauri-plugin-novelaid-calibration-api';
import { formatSmartRuby } from 'tauri-plugin-novelaid-ruby-api';
import {
  extractWidthAndNumeralItems,
  toFullWidth,
  toHalfWidth,
  arabicToKanjiPositional,
  arabicToKanjiDigits,
  kanjiToArabic,
  WidthNumeralOccurrence,
  NotationKind,
} from '../../utils/textWidthConverter';

type TabType = 'issues' | 'metrics' | 'ruby' | 'notation';
type NotationFilterType = 'all' | 'inconsistent' | 'mixed' | 'half' | 'full' | 'kanji';

const HALF_WIDTH_WARNING_STORAGE_KEY = 'novelaide.calibration.halfWidthWarning';

export const CalibrationPanel: React.FC = () => {
  const { activeDocument, updateContent } = useDocument();
  const { showToast } = useNotification();

  const [activeTab, setActiveTab] = useState<TabType>('issues');
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<CheckTextResult | null>(null);
  const [rubies, setRubies] = useState<RubyCandidate[]>([]);
  const [filterType, setFilterType] = useState<string>('all');
  const [notationFilter, setNotationFilter] = useState<NotationFilterType>('all');
  const [halfWidthWarningEnabled, setHalfWidthWarningEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HALF_WIDTH_WARNING_STORAGE_KEY) !== 'false';
    } catch {
      return true;
    }
  });
  const [showAllFreq, setShowAllFreq] = useState<boolean>(false);
  const [includeSingleCharFreq, setIncludeSingleCharFreq] = useState<boolean>(false);
  const activePathRef = useRef<string | null>(activeDocument?.path ?? null);
  const isDictSyncedRef = useRef<boolean>(false);

  useEffect(() => {
    activePathRef.current = activeDocument?.path ?? null;
  }, [activeDocument?.path]);

  const runCalibration = useCallback(async (forceSyncDict: boolean = false) => {
    // novel 形式以外のドキュメント、または本文が空の場合は校正を実行しない
    if (!activeDocument?.content || activeDocument.documentType !== 'novel') {
      setResult(null);
      setRubies([]);
      if (activePathRef.current) {
        window.dispatchEvent(
          new CustomEvent('calibration-issues-update', {
            detail: { path: activePathRef.current, issues: [] },
          })
        );
      }
      return;
    }

    setLoading(true);
    try {
      if (forceSyncDict || !isDictSyncedRef.current) {
        await fileService.syncProjectMetadataToMorphology();
        isDictSyncedRef.current = true;
      }
      const [res, rubyRes] = await Promise.all([
        checkText(activeDocument.content, {
          'novel-half-width-warning': halfWidthWarningEnabled,
        }),
        getRubyCandidates(activeDocument.content),
      ]);
      setResult(res);
      setRubies(rubyRes);

      // エディタ側へ波線表示用マーカーイベントを発火
      window.dispatchEvent(
        new CustomEvent('calibration-issues-update', {
          detail: { path: activeDocument.path, issues: res.issues },
        })
      );
    } catch (err) {
      console.error('Calibration error:', err);
      showToast({
        type: 'error',
        message: `校正チェックに失敗しました: ${String(err)}`,
      });
    } finally {
      setLoading(false);
    }
  }, [activeDocument?.path, activeDocument?.content, halfWidthWarningEnabled, showToast]);

  const handleToggleHalfWidthWarning = (checked: boolean) => {
    setHalfWidthWarningEnabled(checked);
    try {
      localStorage.setItem(HALF_WIDTH_WARNING_STORAGE_KEY, String(checked));
    } catch {
      // ignore storage errors
    }
  };

  const handleManualRefresh = useCallback(async () => {
    await runCalibration(true);
  }, [runCalibration]);

  useEffect(() => {
    runCalibration();
  }, [runCalibration]);

  // エディタ上の該当位置へジャンプ
  const handleJumpToRange = (range: CalibrationRange) => {
    if (!activeDocument) return;
    window.dispatchEvent(
      new CustomEvent('editor-jump-to', {
        detail: {
          path: activeDocument.path,
          line: range.startLine,
          column: range.startColumn,
          endLine: range.endLine,
          endColumn: range.endColumn,
        },
      })
    );
  };

  // 指摘修正の適用
  const handleApplyIssue = (issue: CalibrationIssue) => {
    if (!activeDocument || !issue.suggestion) return;

    const lines = activeDocument.content.split('\n');
    const lineIndex = issue.range.startLine - 1;
    if (lineIndex < 0 || lineIndex >= lines.length) return;

    const targetLine = lines[lineIndex];
    // 簡易置換: 指定列周辺の置換
    // startColumn, endColumn は 1-based (byte/char)
    const startCol = Math.max(0, issue.range.startColumn - 1);
    const endCol = Math.min(targetLine.length, issue.range.endColumn - 1);

    const newLine =
      targetLine.substring(0, startCol) +
      issue.suggestion +
      targetLine.substring(endCol);

    lines[lineIndex] = newLine;
    const newContent = lines.join('\n');
    updateContent(activeDocument.path, newContent);

    showToast({
      type: 'success',
      message: `修正を適用しました（L${issue.range.startLine}）: 「${issue.suggestion}」`,
    });
  };

  // ルビ挿入の適用
  const handleApplyRuby = (ruby: RubyCandidate) => {
    if (!activeDocument) return;

    const rubyFormatted = formatSmartRuby(ruby.surface, ruby.ruby);
    // 最初の出現箇所を置換、または行番号から置換
    const lines = activeDocument.content.split('\n');
    const lineIndex = ruby.range.startLine - 1;

    if (lineIndex >= 0 && lineIndex < lines.length) {
      const targetLine = lines[lineIndex];
      const startCol = Math.max(0, ruby.range.startColumn - 1);
      const endCol = Math.min(targetLine.length, ruby.range.endColumn - 1);
      lines[lineIndex] =
        targetLine.substring(0, startCol) +
        rubyFormatted +
        targetLine.substring(endCol);
    } else {
      lines[0] = lines[0].replace(ruby.surface, rubyFormatted);
    }

    const newContent = lines.join('\n');
    updateContent(activeDocument.path, newContent);

    showToast({
      type: 'success',
      message: `ルビを挿入しました: ${rubyFormatted}`,
    });
  };

  // AIに相談（将来連携用モック）
  const handleConsultAi = (issue: CalibrationIssue) => {
    showToast({
      type: 'info',
      message: `AIパートナー連携（準備中）: 「${issue.message}」に関する言い換え案を推敲します`,
    });
  };

  const getRuleBadgeStyle = (ruleType: string) => {
    switch (ruleType) {
      case 'novel_style':
        return { bg: '#e0f2fe', color: '#0369a1', label: '作法' };
      case 'kanji_open_close':
        return { bg: '#fef3c7', color: '#b45309', label: '開き' };
      case 'particle_repetition':
        return { bg: '#ede9fe', color: '#6d28d9', label: '助詞' };
      case 'consistency':
        return { bg: '#fce7f3', color: '#be185d', label: 'ゆれ' };
      case 'half_width':
        return { bg: '#ffedd5', color: '#c2410c', label: '半角' };
      default:
        return { bg: '#f1f5f9', color: '#475569', label: '校正' };
    }
  };

  const isNovel = activeDocument?.documentType === 'novel';

  // 英数・記号・漢数字の列挙リスト
  const notationItems = useMemo<WidthNumeralOccurrence[]>(() => {
    if (!isNovel || !activeDocument?.content) return [];
    return extractWidthAndNumeralItems(activeDocument.content);
  }, [isNovel, activeDocument?.content]);

  // 同一表記の出現回数マップ（一括統一ボタン表示用）
  const notationSurfaceCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of notationItems) {
      map.set(item.surface, (map.get(item.surface) || 0) + 1);
    }
    return map;
  }, [notationItems]);

  const filteredNotationItems = useMemo(() => {
    return notationItems.filter((item) => {
      if (notationFilter === 'all') return true;
      if (notationFilter === 'inconsistent') return item.hasInconsistency;
      return item.kind === notationFilter;
    });
  }, [notationItems, notationFilter]);

  // 英数・数字の個別変換適用
  const handleReplaceNotation = (item: WidthNumeralOccurrence, converted: string) => {
    if (!activeDocument || converted === item.surface) return;
    const lines = activeDocument.content.split('\n');
    const lineIndex = item.range.startLine - 1;
    if (lineIndex < 0 || lineIndex >= lines.length) return;

    const targetLine = lines[lineIndex];
    const startCol = Math.max(0, item.range.startColumn - 1);
    const endCol = Math.min(targetLine.length, item.range.endColumn - 1);
    lines[lineIndex] =
      targetLine.substring(0, startCol) + converted + targetLine.substring(endCol);

    updateContent(activeDocument.path, lines.join('\n'));
    showToast({
      type: 'success',
      message: `表記を変換しました（L${item.range.startLine}）: 「${item.surface}」→「${converted}」`,
    });
  };

  // 同一表記の一括統一（ルビ内を除いた抽出範囲を後ろから順に安全置換）
  const handleReplaceAllNotation = (surface: string, converted: string) => {
    if (!activeDocument || converted === surface) return;
    const targets = notationItems
      .filter((item) => item.surface === surface)
      .sort(
        (a, b) =>
          b.range.startLine - a.range.startLine ||
          b.range.startColumn - a.range.startColumn
      );
    if (targets.length === 0) return;

    const lines = activeDocument.content.split('\n');
    for (const t of targets) {
      const lineIndex = t.range.startLine - 1;
      if (lineIndex < 0 || lineIndex >= lines.length) continue;
      const targetLine = lines[lineIndex];
      const startCol = Math.max(0, t.range.startColumn - 1);
      const endCol = Math.min(targetLine.length, t.range.endColumn - 1);
      lines[lineIndex] =
        targetLine.substring(0, startCol) + converted + targetLine.substring(endCol);
    }

    updateContent(activeDocument.path, lines.join('\n'));
    showToast({
      type: 'success',
      message: `${targets.length} 件を一括変換しました: 「${surface}」→「${converted}」`,
    });
  };

  const getNotationBadgeStyle = (kind: NotationKind) => {
    switch (kind) {
      case 'mixed':
        return { bg: '#fee2e2', color: '#dc2626', label: '全半混在' };
      case 'half':
        return { bg: '#ffedd5', color: '#c2410c', label: '半角' };
      case 'full':
        return { bg: '#dbeafe', color: '#1d4ed8', label: '全角' };
      case 'kanji':
        return { bg: '#dcfce7', color: '#15803d', label: '漢数字' };
    }
  };

  const filteredIssues =
    result?.issues.filter((i) => {
      if (filterType === 'all') return true;
      return i.ruleType === filterType;
    }) || [];

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        backgroundColor: 'var(--bg-primary, #ffffff)',
        color: 'var(--text-primary, #333333)',
        fontSize: '13px',
      }}
    >
      {/* ツールバー */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          borderBottom: '1px solid var(--border-color, #e5e7eb)',
          backgroundColor: 'var(--bg-secondary, #f9fafb)',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
          <SpellCheck size={16} color="var(--accent-color, #3b82f6)" />
          <span>校正・解析</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <label
            title="半角英数字・記号（: - @ 等）にエディター波線ワーニングを表示（連続装飾記号は除外）"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              fontSize: '11px',
              color: 'var(--text-secondary, #4b5563)',
              cursor: isNovel ? 'pointer' : 'not-allowed',
              opacity: isNovel ? 1 : 0.5,
              userSelect: 'none',
            }}
          >
            <input
              type="checkbox"
              checked={halfWidthWarningEnabled}
              disabled={!isNovel}
              onChange={(e) => handleToggleHalfWidthWarning(e.target.checked)}
            />
            <span>半角警告</span>
          </label>
          <button
            onClick={handleManualRefresh}
            disabled={loading || !activeDocument || !isNovel}
            title={!isNovel ? '小説（novel）編集時のみ実行可能' : '再検証を実行'}
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
              padding: '4px 8px',
              borderRadius: '4px',
              border: '1px solid var(--border-color, #d1d5db)',
              backgroundColor: 'var(--bg-primary, #ffffff)',
              cursor: loading || !activeDocument || !isNovel ? 'not-allowed' : 'pointer',
              fontSize: '11px',
              opacity: loading || !activeDocument || !isNovel ? 0.6 : 1,
            }}
          >
            <RefreshCw size={12} style={{ animation: loading ? 'spin 1s linear infinite' : 'none' }} />
            <span>{loading ? '検証中...' : '再検証'}</span>
          </button>
        </div>
      </div>

      {/* ファイル情報 */}
      <div
        style={{
          padding: '6px 12px',
          fontSize: '11px',
          color: 'var(--text-secondary, #6b7280)',
          borderBottom: '1px solid var(--border-color, #e5e7eb)',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <FileText size={12} />
        <span
          style={{
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {activeDocument ? activeDocument.fileTitle || activeDocument.baseName : '開いているファイルがありません'}
        </span>
      </div>

      {!isNovel ? (
        <div
          style={{
            padding: '24px 16px',
            textAlign: 'center',
            color: 'var(--text-secondary, #6b7280)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '12px',
          }}
        >
          <Sparkles size={32} color="var(--accent-color, #3b82f6)" style={{ opacity: 0.6 }} />
          <div>
            <div style={{ fontWeight: 600, color: 'var(--text-primary, #111827)', marginBottom: '4px' }}>
              小説以外のファイルが開かれています
            </div>
            <div style={{ fontSize: '12px', lineHeight: '1.5' }}>
              形式: <code>{activeDocument?.documentType || 'unknown'}</code>
              <br />
              校正・文体解析機能は小説（novel）編集時のみ動作します。
            </div>
            {activeDocument?.documentType === 'markdown' && (
              <div
                style={{
                  marginTop: '12px',
                  padding: '8px 12px',
                  backgroundColor: 'var(--bg-secondary, #f3f4f6)',
                  borderRadius: '6px',
                  fontSize: '11px',
                  textAlign: 'left',
                }}
              >
                ※エディター上でのルビ振り（<kbd>Ctrl+R</kbd>）や傍点（<kbd>Ctrl+B</kbd>）は引き続きご利用いただけます。
              </div>
            )}
          </div>
        </div>
      ) : (
        <>
          {/* タブバー */}
      <div
        style={{
          display: 'flex',
          borderBottom: '1px solid var(--border-color, #e5e7eb)',
          backgroundColor: 'var(--bg-primary, #ffffff)',
        }}
      >
        <button
          onClick={() => setActiveTab('issues')}
          style={{
            flex: 1,
            padding: '8px 4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            border: 'none',
            borderBottom: activeTab === 'issues' ? '2px solid var(--accent-color, #3b82f6)' : '2px solid transparent',
            backgroundColor: 'transparent',
            fontWeight: activeTab === 'issues' ? 600 : 400,
            color: activeTab === 'issues' ? 'var(--accent-color, #3b82f6)' : 'var(--text-secondary, #6b7280)',
            cursor: 'pointer',
            fontSize: '12px',
          }}
        >
          <AlertCircle size={13} />
          <span>指摘 ({result?.issues.length ?? 0})</span>
        </button>

        <button
          onClick={() => setActiveTab('metrics')}
          style={{
            flex: 1,
            padding: '8px 4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            border: 'none',
            borderBottom: activeTab === 'metrics' ? '2px solid var(--accent-color, #3b82f6)' : '2px solid transparent',
            backgroundColor: 'transparent',
            fontWeight: activeTab === 'metrics' ? 600 : 400,
            color: activeTab === 'metrics' ? 'var(--accent-color, #3b82f6)' : 'var(--text-secondary, #6b7280)',
            cursor: 'pointer',
            fontSize: '12px',
          }}
        >
          <PieChart size={13} />
          <span>文体・比率</span>
        </button>

        <button
          onClick={() => setActiveTab('ruby')}
          style={{
            flex: 1,
            padding: '8px 4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            border: 'none',
            borderBottom: activeTab === 'ruby' ? '2px solid var(--accent-color, #3b82f6)' : '2px solid transparent',
            backgroundColor: 'transparent',
            fontWeight: activeTab === 'ruby' ? 600 : 400,
            color: activeTab === 'ruby' ? 'var(--accent-color, #3b82f6)' : 'var(--text-secondary, #6b7280)',
            cursor: 'pointer',
            fontSize: '12px',
          }}
        >
          <BookOpen size={13} />
          <span>ルビ支援 ({rubies.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('notation')}
          style={{
            flex: 1,
            padding: '8px 4px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '4px',
            border: 'none',
            borderBottom: activeTab === 'notation' ? '2px solid var(--accent-color, #3b82f6)' : '2px solid transparent',
            backgroundColor: 'transparent',
            fontWeight: activeTab === 'notation' ? 600 : 400,
            color: activeTab === 'notation' ? 'var(--accent-color, #3b82f6)' : 'var(--text-secondary, #6b7280)',
            cursor: 'pointer',
            fontSize: '12px',
          }}
        >
          <Hash size={13} />
          <span>英数・記号 ({notationItems.length})</span>
        </button>
      </div>

      {/* タブコンテンツ */}
      <div
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: '12px',
        }}
      >
        {!activeDocument ? (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              height: '100%',
              color: 'var(--text-secondary, #9ca3af)',
              gap: '8px',
            }}
          >
            <FileText size={28} opacity={0.4} />
            <span>エディタでファイルを開いてください</span>
          </div>
        ) : activeTab === 'issues' ? (
          <div>
            {/* フィルター */}
            <div
              style={{
                display: 'flex',
                gap: '4px',
                marginBottom: '10px',
                flexWrap: 'wrap',
              }}
            >
              {[
                { id: 'all', label: 'すべて' },
                { id: 'novel_style', label: '作法' },
                { id: 'half_width', label: '半角' },
                { id: 'consistency', label: 'ゆれ' },
                { id: 'kanji_open_close', label: '開き' },
                { id: 'particle_repetition', label: '助詞' },
              ].map((f) => (
                <button
                  key={f.id}
                  onClick={() => setFilterType(f.id)}
                  style={{
                    padding: '2px 8px',
                    borderRadius: '12px',
                    fontSize: '10px',
                    border: '1px solid var(--border-color, #e5e7eb)',
                    backgroundColor:
                      filterType === f.id
                        ? 'var(--accent-color, #3b82f6)'
                        : 'var(--bg-secondary, #f3f4f6)',
                    color: filterType === f.id ? '#ffffff' : 'var(--text-secondary, #4b5563)',
                    cursor: 'pointer',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredIssues.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '40px 0',
                  color: 'var(--text-secondary, #9ca3af)',
                  gap: '8px',
                }}
              >
                <Check size={28} color="#10b981" />
                <span>気になる箇所は見つかりませんでした</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {filteredIssues.map((issue) => {
                  const badge = getRuleBadgeStyle(issue.ruleType);
                  return (
                    <div
                      key={issue.id}
                      onClick={() => handleJumpToRange(issue.range)}
                      title="クリックしてエディターの該当箇所へジャンプ"
                      style={{
                        padding: '10px',
                        borderRadius: '6px',
                        border: '1px solid var(--border-color, #e5e7eb)',
                        backgroundColor: 'var(--bg-secondary, #f9fafb)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        cursor: 'pointer',
                        transition: 'border-color 0.15s, background-color 0.15s',
                      }}
                      onMouseEnter={(e) => {
                        e.currentTarget.style.borderColor = 'var(--accent-color, #3b82f6)';
                      }}
                      onMouseLeave={(e) => {
                        e.currentTarget.style.borderColor = 'var(--border-color, #e5e7eb)';
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                          <span
                            style={{
                              padding: '1px 6px',
                              borderRadius: '4px',
                              fontSize: '10px',
                              fontWeight: 600,
                              backgroundColor: badge.bg,
                              color: badge.color,
                            }}
                          >
                            {badge.label}
                          </span>
                          <span
                            style={{
                              fontSize: '11px',
                              color: 'var(--text-secondary, #6b7280)',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '2px',
                            }}
                          >
                            <LocateFixed size={11} opacity={0.7} />
                            <span>L{issue.range.startLine}:{issue.range.startColumn}</span>
                          </span>
                        </div>

                        <div style={{ display: 'flex', gap: '4px' }}>
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleConsultAi(issue);
                            }}
                            title="AIパートナーに相談"
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: '2px',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              fontSize: '10px',
                              border: '1px solid #c7d2fe',
                              backgroundColor: '#eef2ff',
                              color: '#4f46e5',
                              cursor: 'pointer',
                            }}
                          >
                            <Sparkles size={11} />
                            <span>AI</span>
                          </button>

                          {issue.suggestion && (
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleApplyIssue(issue);
                              }}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: '2px',
                                padding: '2px 6px',
                                borderRadius: '4px',
                                fontSize: '10px',
                                border: '1px solid #bbf7d0',
                                backgroundColor: '#f0fdf4',
                                color: '#16a34a',
                                cursor: 'pointer',
                                fontWeight: 500,
                              }}
                            >
                              <Check size={11} />
                              <span>適用</span>
                            </button>
                          )}
                        </div>
                      </div>

                      <div
                        style={{
                          fontSize: '12px',
                          lineHeight: '1.4',
                          color: 'var(--text-primary, #1f2937)',
                        }}
                      >
                        {issue.message}
                      </div>

                      {issue.suggestion && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '6px',
                            fontSize: '11px',
                            padding: '4px 6px',
                            borderRadius: '4px',
                            backgroundColor: 'rgba(0,0,0,0.03)',
                            color: 'var(--text-secondary, #4b5563)',
                          }}
                        >
                          <span style={{ fontWeight: 600 }}>修正案:</span>
                          <span style={{ color: '#16a34a', fontWeight: 600 }}>
                            {issue.suggestion}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        ) : activeTab === 'metrics' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {/* 文字比率メーター */}
            <div
              style={{
                padding: '12px',
                borderRadius: '6px',
                border: '1px solid var(--border-color, #e5e7eb)',
                backgroundColor: 'var(--bg-secondary, #f9fafb)',
              }}
            >
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  marginBottom: '10px',
                  display: 'flex',
                  justifyContent: 'space-between',
                }}
              >
                <span>漢字・ひらがな比率</span>
                <span style={{ fontSize: '11px', color: 'var(--text-secondary, #6b7280)' }}>
                  総文字数: {result?.totalChars.toLocaleString() ?? 0} 字
                </span>
              </div>

              {/* 比率バー */}
              <div
                style={{
                  height: '14px',
                  width: '100%',
                  backgroundColor: '#e5e7eb',
                  borderRadius: '7px',
                  display: 'flex',
                  overflow: 'hidden',
                  marginBottom: '8px',
                }}
              >
                <div
                  title={`漢字: ${result?.kanjiRatio ?? 0}%`}
                  style={{
                    width: `${result?.kanjiRatio ?? 0}%`,
                    backgroundColor: '#3b82f6',
                  }}
                />
                <div
                  title={`ひらがな: ${result?.hiraganaRatio ?? 0}%`}
                  style={{
                    width: `${result?.hiraganaRatio ?? 0}%`,
                    backgroundColor: '#10b981',
                  }}
                />
              </div>

              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '11px',
                  color: 'var(--text-secondary, #6b7280)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      backgroundColor: '#3b82f6',
                      borderRadius: '2px',
                    }}
                  />
                  <span>漢字: {result?.kanjiRatio ?? 0}% (目安 20~30%)</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <span
                    style={{
                      width: '8px',
                      height: '8px',
                      backgroundColor: '#10b981',
                      borderRadius: '2px',
                    }}
                  />
                  <span>ひらがな: {result?.hiraganaRatio ?? 0}%</span>
                </div>
              </div>
            </div>

            {/* 頻出語ランキング */}
            <div>
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  marginBottom: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <Tag size={13} />
                  <span>頻出語ランキング {showAllFreq ? '（全件）' : '（上位15件）'}</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      fontSize: '11px',
                      fontWeight: 'normal',
                      cursor: 'pointer',
                      color: 'var(--text-secondary, #6b7280)',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={includeSingleCharFreq}
                      onChange={(e) => setIncludeSingleCharFreq(e.target.checked)}
                    />
                    <span>1文字を含む</span>
                  </label>
                  <button
                    type="button"
                    style={{
                      padding: '2px 6px',
                      fontSize: '10px',
                      borderRadius: '4px',
                      border: '1px solid var(--border-color, #e5e7eb)',
                      backgroundColor: showAllFreq ? 'var(--accent-color, #3b82f6)' : 'var(--bg-secondary, #f3f4f6)',
                      color: showAllFreq ? '#ffffff' : 'var(--text-secondary, #4b5563)',
                      cursor: 'pointer',
                    }}
                    onClick={() => setShowAllFreq((prev) => !prev)}
                  >
                    {showAllFreq ? '上位15件へ' : '全件表示'}
                  </button>
                </div>
              </div>

              {(() => {
                const sourceList = (result?.allFrequencies && result.allFrequencies.length > 0)
                  ? result.allFrequencies
                  : (result?.frequencies || []);
                const filtered = sourceList.filter((item) => {
                  if (!includeSingleCharFreq && item.word.length < 2) return false;
                  return true;
                });
                const displayList = showAllFreq ? filtered : filtered.slice(0, 15);

                if (displayList.length === 0) {
                  return (
                    <div
                      style={{
                        padding: '20px 0',
                        textAlign: 'center',
                        color: 'var(--text-secondary, #9ca3af)',
                        fontSize: '12px',
                      }}
                    >
                      頻出語データはありません
                    </div>
                  );
                }

                return (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    {displayList.map((item, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 8px',
                          borderRadius: '4px',
                          backgroundColor: 'var(--bg-secondary, #f9fafb)',
                          border: '1px solid var(--border-color, #e5e7eb)',
                          fontSize: '12px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span
                            style={{
                              fontSize: '10px',
                              fontWeight: 700,
                              color: idx < 3 ? 'var(--accent-color, #3b82f6)' : 'var(--text-secondary, #9ca3af)',
                              width: '20px',
                            }}
                          >
                            {idx + 1}
                          </span>
                          <span style={{ fontWeight: 500 }}>{item.word}</span>
                          <span
                            style={{
                              fontSize: '10px',
                              padding: '1px 4px',
                              borderRadius: '3px',
                              backgroundColor: '#f1f5f9',
                              color: '#64748b',
                            }}
                          >
                            {item.pos}
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: '11px',
                            fontWeight: 600,
                            color: 'var(--text-secondary, #4b5563)',
                          }}
                        >
                          {item.count} 回
                        </span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          </div>
        ) : activeTab === 'ruby' ? (
          /* ルビ支援タブ */
          <div>
            <div
              style={{
                fontSize: '11px',
                color: 'var(--text-secondary, #6b7280)',
                marginBottom: '10px',
                lineHeight: '1.4',
              }}
            >
              本文中の難読語・人名などのルビ付与候補です。「挿入」をクリックすると青空文庫形式（|漢字《ルビ》）でエディタに反映されます。
            </div>

            {rubies.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '40px 0',
                  color: 'var(--text-secondary, #9ca3af)',
                  gap: '8px',
                }}
              >
                <BookOpen size={28} opacity={0.4} />
                <span>ルビ推奨語は見つかりませんでした</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {rubies.map((ruby, idx) => (
                  <div
                    key={idx}
                    onClick={() => handleJumpToRange(ruby.range)}
                    title="クリックしてエディターの該当箇所へジャンプ"
                    style={{
                      padding: '8px 10px',
                      borderRadius: '6px',
                      border: '1px solid var(--border-color, #e5e7eb)',
                      backgroundColor: 'var(--bg-secondary, #f9fafb)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer',
                      transition: 'border-color 0.15s',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.borderColor = 'var(--accent-color, #3b82f6)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.borderColor = 'var(--border-color, #e5e7eb)';
                    }}
                  >
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span style={{ fontWeight: 600, fontSize: '13px' }}>{ruby.surface}</span>
                        <ArrowRight size={12} color="var(--text-secondary, #9ca3af)" />
                        <span style={{ color: 'var(--accent-color, #3b82f6)', fontWeight: 600, fontSize: '12px' }}>
                          {ruby.ruby}
                        </span>
                      </div>
                      <div
                        style={{
                          fontSize: '10px',
                          color: 'var(--text-secondary, #9ca3af)',
                          marginTop: '2px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '2px',
                        }}
                      >
                        <LocateFixed size={10} opacity={0.7} />
                        <span>L{ruby.range.startLine}:{ruby.range.startColumn}</span>
                      </div>
                    </div>

                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleApplyRuby(ruby);
                      }}
                      style={{
                        padding: '3px 8px',
                        borderRadius: '4px',
                        border: '1px solid #bfdbfe',
                        backgroundColor: '#eff6ff',
                        color: '#2563eb',
                        fontSize: '11px',
                        fontWeight: 500,
                        cursor: 'pointer',
                      }}
                    >
                      挿入
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* 英数・数字タブ */
          <div>
            <div
              style={{
                fontSize: '11px',
                color: 'var(--text-secondary, #6b7280)',
                marginBottom: '8px',
                lineHeight: '1.4',
              }}
            >
              本文中の英数字・記号（`:` `-` `!` `?` `@` 等）・漢数字を列挙します（ルビ内および `:--------------:` 等の連続装飾記号は除外）。フォント上で区別しづらい全角・半角をバッジで確認し、個別変換または一括統一できます。
            </div>

            {/* フィルターチップ */}
            <div
              style={{
                display: 'flex',
                gap: '4px',
                marginBottom: '10px',
                flexWrap: 'wrap',
              }}
            >
              {(
                [
                  { id: 'all', label: `すべて (${notationItems.length})` },
                  {
                    id: 'inconsistent',
                    label: `ゆれ (${notationItems.filter((i) => i.hasInconsistency).length})`,
                  },
                  {
                    id: 'mixed',
                    label: `混在 (${notationItems.filter((i) => i.kind === 'mixed').length})`,
                  },
                  {
                    id: 'half',
                    label: `半角 (${notationItems.filter((i) => i.kind === 'half').length})`,
                  },
                  {
                    id: 'full',
                    label: `全角 (${notationItems.filter((i) => i.kind === 'full').length})`,
                  },
                  {
                    id: 'kanji',
                    label: `漢数字 (${notationItems.filter((i) => i.kind === 'kanji').length})`,
                  },
                ] as Array<{ id: NotationFilterType; label: string }>
              ).map((f) => (
                <button
                  key={f.id}
                  onClick={() => setNotationFilter(f.id)}
                  style={{
                    padding: '2px 8px',
                    borderRadius: '12px',
                    fontSize: '10px',
                    border: '1px solid var(--border-color, #e5e7eb)',
                    backgroundColor:
                      notationFilter === f.id
                        ? 'var(--accent-color, #3b82f6)'
                        : 'var(--bg-secondary, #f3f4f6)',
                    color:
                      notationFilter === f.id ? '#ffffff' : 'var(--text-secondary, #4b5563)',
                    cursor: 'pointer',
                  }}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredNotationItems.length === 0 ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: '40px 0',
                  color: 'var(--text-secondary, #9ca3af)',
                  gap: '8px',
                }}
              >
                <Hash size={28} opacity={0.4} />
                <span>該当する英数・数字表記はありません</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {filteredNotationItems.map((item, idx) => {
                  const badge = getNotationBadgeStyle(item.kind);
                  const sameCount = notationSurfaceCounts.get(item.surface) || 1;
                  const fullConverted = toFullWidth(item.surface);
                  const halfConverted = toHalfWidth(item.surface);
                  const kanjiPos = item.isPureArabicNumber
                    ? arabicToKanjiPositional(item.surface)
                    : null;
                  const kanjiDig =
                    item.isPureArabicNumber && item.surface.length >= 2
                      ? arabicToKanjiDigits(item.surface)
                      : null;
                  const arabicFull =
                    item.kind === 'kanji' ? kanjiToArabic(item.surface, 'full') : null;
                  const arabicHalf =
                    item.kind === 'kanji' ? kanjiToArabic(item.surface, 'half') : null;

                  return (
                    <div
                      key={`${item.range.startLine}-${item.range.startColumn}-${idx}`}
                      onClick={() => handleJumpToRange(item.range)}
                      title="クリックしてエディターの該当箇所へジャンプ"
                      style={{
                        padding: '8px 10px',
                        borderRadius: '6px',
                        border: item.hasInconsistency
                          ? '1px solid #f59e0b'
                          : '1px solid var(--border-color, #e5e7eb)',
                        backgroundColor: 'var(--bg-secondary, #f9fafb)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        cursor: 'pointer',
                        transition: 'border-color 0.15s',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '6px',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                          <span
                            style={{
                              padding: '1px 6px',
                              borderRadius: '4px',
                              fontSize: '10px',
                              fontWeight: 600,
                              backgroundColor: badge.bg,
                              color: badge.color,
                              flexShrink: 0,
                            }}
                          >
                            {badge.label}
                          </span>
                          {item.hasInconsistency && item.kind !== 'mixed' && (
                            <span
                              style={{
                                padding: '1px 5px',
                                borderRadius: '4px',
                                fontSize: '10px',
                                fontWeight: 600,
                                backgroundColor: '#fce7f3',
                                color: '#be185d',
                                flexShrink: 0,
                              }}
                            >
                              ゆれ
                            </span>
                          )}
                          <span
                            style={{
                              fontWeight: 600,
                              fontSize: '13px',
                              fontFamily: 'var(--font-mono, Consolas, monospace)',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {item.surface}
                          </span>
                        </div>
                        <span
                          style={{
                            fontSize: '10px',
                            color: 'var(--text-secondary, #9ca3af)',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '2px',
                            flexShrink: 0,
                          }}
                        >
                          <LocateFixed size={10} opacity={0.7} />
                          <span>
                            L{item.range.startLine}:{item.range.startColumn}
                          </span>
                        </span>
                      </div>

                      {/* 全半混在時の文字別内訳表示 */}
                      {item.charBreakdown && (
                        <div
                          style={{
                            fontSize: '10px',
                            color: '#b91c1c',
                            fontFamily: 'var(--font-mono, Consolas, monospace)',
                            display: 'flex',
                            flexWrap: 'wrap',
                            gap: '4px',
                          }}
                        >
                          {item.charBreakdown.map((cb, cIdx) => (
                            <span
                              key={cIdx}
                              style={{
                                padding: '0 3px',
                                borderRadius: '2px',
                                backgroundColor: cb.width === 'full' ? '#dbeafe' : '#ffedd5',
                                color: cb.width === 'full' ? '#1d4ed8' : '#c2410c',
                              }}
                            >
                              {cb.char}[{cb.width === 'full' ? '全' : '半'}]
                            </span>
                          ))}
                        </div>
                      )}

                      {/* 相互変換アクションボタン */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        {(item.kind === 'half' || item.kind === 'mixed') &&
                          fullConverted !== item.surface && (
                            <>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleReplaceNotation(item, fullConverted);
                                }}
                                title={`「${fullConverted}」へ変換`}
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                  border: '1px solid #bfdbfe',
                                  backgroundColor: '#eff6ff',
                                  color: '#1d4ed8',
                                  fontSize: '10px',
                                  fontWeight: 500,
                                  cursor: 'pointer',
                                }}
                              >
                                →全角 ({fullConverted})
                              </button>
                              {sameCount >= 2 && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleReplaceAllNotation(item.surface, fullConverted);
                                  }}
                                  title={`本文内の「${item.surface}」全${sameCount}件を「${fullConverted}」へ一括変換`}
                                  style={{
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    border: '1px solid #93c5fd',
                                    backgroundColor: '#dbeafe',
                                    color: '#1e40af',
                                    fontSize: '10px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  全{sameCount}件→全角
                                </button>
                              )}
                            </>
                          )}

                        {(item.kind === 'full' || item.kind === 'mixed') &&
                          halfConverted !== item.surface && (
                            <>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleReplaceNotation(item, halfConverted);
                                }}
                                title={`「${halfConverted}」へ変換`}
                                style={{
                                  padding: '2px 7px',
                                  borderRadius: '4px',
                                  border: '1px solid #fed7aa',
                                  backgroundColor: '#fff7ed',
                                  color: '#c2410c',
                                  fontSize: '10px',
                                  fontWeight: 500,
                                  cursor: 'pointer',
                                }}
                              >
                                →半角 ({halfConverted})
                              </button>
                              {sameCount >= 2 && (
                                <button
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleReplaceAllNotation(item.surface, halfConverted);
                                  }}
                                  title={`本文内の「${item.surface}」全${sameCount}件を「${halfConverted}」へ一括変換`}
                                  style={{
                                    padding: '2px 6px',
                                    borderRadius: '4px',
                                    border: '1px solid #fdba74',
                                    backgroundColor: '#ffedd5',
                                    color: '#9a3412',
                                    fontSize: '10px',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  全{sameCount}件→半角
                                </button>
                              )}
                            </>
                          )}

                        {kanjiPos && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReplaceNotation(item, kanjiPos);
                            }}
                            title={`位取り漢数字「${kanjiPos}」へ変換`}
                            style={{
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border: '1px solid #bbf7d0',
                              backgroundColor: '#f0fdf4',
                              color: '#15803d',
                              fontSize: '10px',
                              fontWeight: 500,
                              cursor: 'pointer',
                            }}
                          >
                            →漢数字 ({kanjiPos})
                          </button>
                        )}

                        {kanjiDig && kanjiDig !== kanjiPos && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReplaceNotation(item, kanjiDig);
                            }}
                            title={`桁並び漢数字「${kanjiDig}」へ変換`}
                            style={{
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border: '1px solid #bbf7d0',
                              backgroundColor: '#f0fdf4',
                              color: '#15803d',
                              fontSize: '10px',
                              fontWeight: 500,
                              cursor: 'pointer',
                            }}
                          >
                            →漢(桁) ({kanjiDig})
                          </button>
                        )}

                        {arabicFull && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReplaceNotation(item, arabicFull);
                            }}
                            title={`全角数字「${arabicFull}」へ変換`}
                            style={{
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border: '1px solid #bfdbfe',
                              backgroundColor: '#eff6ff',
                              color: '#1d4ed8',
                              fontSize: '10px',
                              fontWeight: 500,
                              cursor: 'pointer',
                            }}
                          >
                            →全角数字 ({arabicFull})
                          </button>
                        )}

                        {arabicHalf && (
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleReplaceNotation(item, arabicHalf);
                            }}
                            title={`半角数字「${arabicHalf}」へ変換`}
                            style={{
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border: '1px solid #fed7aa',
                              backgroundColor: '#fff7ed',
                              color: '#c2410c',
                              fontSize: '10px',
                              fontWeight: 500,
                              cursor: 'pointer',
                            }}
                          >
                            →半角数字 ({arabicHalf})
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </>
  )}
</div>
  );
};

export const CalibrationPanelPlugin: PanelPlugin = {
  id: 'novelaid.panel.calibration',
  title: '文章校正・文体解析',
  icon: SpellCheck,
  defaultPlacement: 'right',
  allowedPlacements: ['left', 'right'],
  scope: 'document',
  supportedDocumentTypes: ['novel'],
  priority: 70,
  component: CalibrationPanel,
};
