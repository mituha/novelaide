import { NOVELAID_DRAG_MIME, NovelaidDragEntry } from '../types/dropText';

/**
 * ドラッグ開始時に novelaide 共通ペイロード（application/x-novelaide-entry + text/plain）を設定します。
 */
export function setNovelaidDragData(
  dataTransfer: DataTransfer,
  entry: NovelaidDragEntry,
  effectAllowed: DataTransfer['effectAllowed'] = 'copy'
): void {
  dataTransfer.setData('text/plain', entry.path);
  dataTransfer.setData(NOVELAID_DRAG_MIME, JSON.stringify(entry));
  dataTransfer.effectAllowed = effectAllowed;
}

/**
 * DataTransfer が novelaide 由来のエントリまたはファイルパスを含むか判定して読み取ります。
 * 通常のテキスト選択ドラッグ（ファイルパスでないプレーンテキスト）の場合は null を返します。
 */
export function readNovelaidDragData(dataTransfer: DataTransfer | null): NovelaidDragEntry | null {
  if (!dataTransfer) return null;

  // 1. カスタム MIME ペイロードを優先読み取り
  const rawEntry = dataTransfer.getData(NOVELAID_DRAG_MIME);
  if (rawEntry) {
    try {
      const parsed = JSON.parse(rawEntry) as NovelaidDragEntry;
      if (parsed && typeof parsed.path === 'string' && parsed.path.trim().length > 0) {
        return {
          ...parsed,
          path: parsed.path.trim(),
        };
      }
    } catch {
      // JSON パース失敗時は text/plain へフォールバック
    }
  }

  // 2. フォールバック: text/plain がファイルパス形式の場合のみ採用
  const textData = dataTransfer.getData('text/plain');
  if (textData) {
    const trimmed = textData.trim();
    // 改行を含まず、パス区切り文字（/ または \）を含む単一パス文字列のみをファイルパスとみなす
    if (trimmed && !/[\r\n]/.test(trimmed) && (trimmed.includes('/') || trimmed.includes('\\'))) {
      return {
        path: trimmed,
        source: 'external',
      };
    }
  }

  return null;
}

/**
 * 画像拡張子かどうかを判定します（小文字・ドットなし拡張子を受け取る）
 */
const IMAGE_EXTENSIONS = new Set([
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'svg',
  'bmp',
  'ico',
  'avif',
]);

export function isImageExtension(ext: string): boolean {
  if (!ext) return false;
  const normalized = ext.replace(/^\./, '').toLowerCase();
  return IMAGE_EXTENSIONS.has(normalized);
}
