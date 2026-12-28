import {
  DropTargetContext,
  DropTextContext,
  DropTextOption,
  NovelaidDragEntry,
} from '../../types/dropText';
import { fileService } from '../../services/fileService';
import { isImageExtension } from '../../utils/dragDataTransfer';
import { ExtractedEntityRubies, parseFirstLineRubies } from '../../utils/entityRubyParser';
import { DropTextRegistry } from './DropTextRegistry';

/** 本文読み取り・ルビ解析を行う対象拡張子 */
const TEXT_READABLE_EXTENSIONS = new Set(['md', 'markdown', 'txt', 'novel', 'yaml', 'yml', 'toml']);

/**
 * ドラッグ対象エントリとドロップ先情報から、プロバイダー共通の DropTextContext を構築します。
 * メタデータキャッシュ・ファイル本文1行目ルビ解析・相対パス計算を一元的に行います。
 */
export async function buildDropTextContext(
  entry: NovelaidDragEntry,
  target: DropTargetContext
): Promise<DropTextContext> {
  const droppedPath = entry.path;
  const fileName = entry.name || fileService.basename(droppedPath) || droppedPath;
  const dotIndex = fileName.lastIndexOf('.');
  const fileTitle =
    entry.fileTitle || (dotIndex > 0 ? fileName.slice(0, dotIndex) : fileName);
  const extension = dotIndex > 0 ? fileName.slice(dotIndex + 1).toLowerCase() : '';
  const isImage = !entry.isDirectory && isImageExtension(extension);

  // ドロップ先からの相対パス計算
  let relativePath: string | undefined;
  const targetDir =
    target.targetParentDir || (target.targetPath ? fileService.dirname(target.targetPath) : '');
  if (targetDir) {
    relativePath = fileService.computeRelativePath(targetDir, droppedPath);
  }

  // メタデータ解決（ドラッグペイロード優先、なければキャッシュを参照）
  let metadata: Record<string, any> = entry.metadata ? { ...entry.metadata } : {};
  if (!entry.isDirectory && Object.keys(metadata).length === 0) {
    try {
      const cache = await fileService.getMetadataCache();
      if (cache) {
        const direct = cache[droppedPath];
        if (direct) {
          metadata = { ...direct };
        } else {
          // パス区切り差・大文字小文字差を考慮した検索
          const matchedKey = Object.keys(cache).find((k) => fileService.isSamePath(k, droppedPath));
          if (matchedKey && cache[matchedKey]) {
            metadata = { ...cache[matchedKey] };
          }
        }
      }
    } catch {
      // キャッシュ取得失敗時は空メタデータで続行
    }
  }

  // 本文1行目のルビ抽出およびファイル内メタデータの補完
  let extractedRubies: ExtractedEntityRubies | null = null;
  if (!entry.isDirectory && !isImage && (extension === '' || TEXT_READABLE_EXTENSIONS.has(extension))) {
    try {
      const doc = await fileService.readFile(droppedPath);
      if (doc) {
        if (doc.metadata && Object.keys(doc.metadata).length > 0) {
          metadata = { ...metadata, ...doc.metadata };
        }
        if (doc.content) {
          extractedRubies = await parseFirstLineRubies(doc.content);
        }
      }
    } catch {
      // ファイル読み取り不可時はメタデータのみで続行
    }
  }

  return {
    entry,
    target,
    fileName,
    fileTitle,
    extension,
    isImage,
    relativePath,
    metadata,
    extractedRubies,
  };
}

/**
 * 任意のドロップ先（エディター・AIチャット・検索欄等）から呼び出せる共通解決関数。
 */
export async function resolveDropTextWithRegistry(
  registry: DropTextRegistry,
  entry: NovelaidDragEntry,
  target: DropTargetContext
): Promise<{ context: DropTextContext; options: DropTextOption[] }> {
  const context = await buildDropTextContext(entry, target);
  const options = await registry.resolveOptions(context);
  return { context, options };
}
