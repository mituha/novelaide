import { DropTargetContext, DropTextOption, NovelaidDragEntry } from '../../types/dropText';
import { DropTextRegistry } from './DropTextRegistry';
import { buildDropTextContext, resolveDropTextWithRegistry } from './resolveDropText';
import { EntityRubyDropTextProvider } from '../../plugins/dropText/EntityRubyDropTextProvider';
import { MarkdownLinkDropTextProvider } from '../../plugins/dropText/MarkdownLinkDropTextProvider';
import { BasicFileDropTextProvider } from '../../plugins/dropText/BasicFileDropTextProvider';

export { DropTextRegistry, buildDropTextContext, resolveDropTextWithRegistry };

/** アプリ共通のドロップ文字列候補レジストリ（シングルトン） */
export const dropTextRegistry = new DropTextRegistry();

// 組み込みプロバイダーの登録（searchRegistry と同一パターン）
dropTextRegistry.register(EntityRubyDropTextProvider);
dropTextRegistry.register(MarkdownLinkDropTextProvider);
dropTextRegistry.register(BasicFileDropTextProvider);

/**
 * アプリ共通レジストリを使って、ドロップ対象・ドロップ先に応じた選択可能文字列候補を解決します。
 */
export async function resolveDropTextOptions(
  entry: NovelaidDragEntry,
  target: DropTargetContext
): Promise<{ context: Awaited<ReturnType<typeof buildDropTextContext>>; options: DropTextOption[] }> {
  return resolveDropTextWithRegistry(dropTextRegistry, entry, target);
}
