import { dropTextRegistry } from '../../core/dropTextRegistry';
import { EntityRubyDropTextProvider } from './EntityRubyDropTextProvider';
import { MarkdownLinkDropTextProvider } from './MarkdownLinkDropTextProvider';
import { BasicFileDropTextProvider } from './BasicFileDropTextProvider';

let initialized = false;

/**
 * 組み込みのドロップ文字列候補プロバイダー群を共通レジストリへ登録します（冪等）
 */
export function registerBuiltinDropTextProviders(): void {
  if (initialized) return;
  initialized = true;

  dropTextRegistry.register(EntityRubyDropTextProvider);
  dropTextRegistry.register(MarkdownLinkDropTextProvider);
  dropTextRegistry.register(BasicFileDropTextProvider);
}

export {
  EntityRubyDropTextProvider,
  MarkdownLinkDropTextProvider,
  BasicFileDropTextProvider,
};
