import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { DropTextOption } from '../../../types/dropText';
import './DropOptionMenu.css';

export interface DropOptionMenuProps {
  /** 表示基準の画面座標（clientX / clientY） */
  position: { x: number; y: number };
  /** 選択可能な候補リスト */
  options: DropTextOption[];
  /** ヘッダータイトル（省略時はデフォルト文言） */
  title?: string;
  /** 候補確定時のコールバック */
  onSelect: (option: DropTextOption) => void;
  /** キャンセル時のコールバック */
  onCancel: () => void;
}

/**
 * ドロップ時の挿入文字列形式を選択するための汎用フローティングメニュー（エディター非依存）
 * - 矢印キー（↑/↓）＋ Enter、クリック、数字キー（1〜9）で即確定
 * - Esc またはメニュー外クリックでキャンセル
 * - ビューポート端のはみ出しを自動補正
 */
export const DropOptionMenu: React.FC<DropOptionMenuProps> = ({
  position,
  options,
  title = '挿入形式を選択',
  onSelect,
  onCancel,
}) => {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [adjustedPos, setAdjustedPos] = useState<{ left: number; top: number }>({
    left: position.x,
    top: position.y,
  });

  // 候補リスト変更時は先頭を選択状態にリセット
  useEffect(() => {
    setSelectedIndex(0);
  }, [options]);

  // 画面端のはみ出し補正
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const margin = 8;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    let left = position.x;
    let top = position.y + 6;

    if (left + rect.width + margin > vw) {
      left = Math.max(margin, vw - rect.width - margin);
    }
    if (top + rect.height + margin > vh) {
      top = Math.max(margin, position.y - rect.height - 6);
    }

    setAdjustedPos({ left, top });
  }, [position, options.length]);

  // キーボード操作・外部クリック監視
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (prev + 1) % options.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setSelectedIndex((prev) => (prev - 1 + options.length) % options.length);
        return;
      }
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        const chosen = options[selectedIndex];
        if (chosen) onSelect(chosen);
        return;
      }
      // 数字キー 1〜9 によるクイック選択
      if (/^[1-9]$/.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) {
        const idx = parseInt(e.key, 10) - 1;
        if (idx >= 0 && idx < options.length) {
          e.preventDefault();
          e.stopPropagation();
          onSelect(options[idx]);
        }
      }
    };

    const handleMouseDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onCancel();
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('mousedown', handleMouseDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('mousedown', handleMouseDown, true);
    };
  }, [options, selectedIndex, onSelect, onCancel]);

  if (options.length === 0) return null;

  return (
    <div
      ref={menuRef}
      className="drop-option-menu"
      style={{ left: `${adjustedPos.left}px`, top: `${adjustedPos.top}px` }}
      role="listbox"
      aria-label={title}
    >
      <div className="drop-option-menu-header">
        <span className="drop-option-menu-title">{title}</span>
        <span className="drop-option-menu-hint">Enter / 1-9 / Esc</span>
      </div>
      <div className="drop-option-menu-list">
        {options.map((opt, idx) => {
          const isSelected = idx === selectedIndex;
          return (
            <button
              key={opt.id}
              type="button"
              role="option"
              aria-selected={isSelected}
              className={`drop-option-menu-item ${isSelected ? 'selected' : ''}`}
              onMouseEnter={() => setSelectedIndex(idx)}
              onClick={() => onSelect(opt)}
            >
              <span className="drop-option-menu-index">
                {idx < 9 ? idx + 1 : '·'}
              </span>
              <div className="drop-option-menu-content">
                <div className="drop-option-menu-label-row">
                  <span className="drop-option-menu-label">{opt.label}</span>
                  {opt.isDefault && (
                    <span className="drop-option-menu-default-badge">既定</span>
                  )}
                </div>
                <div className="drop-option-menu-preview" title={opt.insertText}>
                  {opt.insertText}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
