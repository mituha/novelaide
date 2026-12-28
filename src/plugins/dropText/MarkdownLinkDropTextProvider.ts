import type { DropTextContext, DropTextOption, DropTextProvider } from '../../types/dropText';

/**
 * Markdown ターゲット向けに相対リンク・画像リンク・相対パス候補を生成するプロバイダー
 */
export const MarkdownLinkDropTextProvider: DropTextProvider = {
  id: 'novelaid.dropText.markdownLink',
  name: 'Markdownリンクプロバイダー',
  priority: 95,

  supports(context: DropTextContext): boolean {
    return context.target.targetKind === 'markdown' && !context.entry.isDirectory;
  },

  provideDropOptions(context: DropTextContext): DropTextOption[] {
    const options: DropTextOption[] = [];
    const linkTarget = context.relativePath || context.fileName;
    const displayTitle = context.fileTitle || context.fileName;

    // 1. 基本の Markdown 相対リンク（画像の場合は ![title](path)）
    options.push({
      id: 'markdown-relative-link',
      label: context.isImage ? '画像リンク（相対）' : 'Markdownリンク（相対）',
      insertText: `${context.isImage ? '!' : ''}[${displayTitle}](${linkTarget})`,
      description: linkTarget,
      category: 'リンク',
      priority: 100,
    });

    // 2. ルビ付き表示名の Markdown リンク（本文1行目にルビがある場合）
    if (!context.isImage && context.extractedRubies?.hasRuby) {
      options.push({
        id: 'markdown-ruby-link',
        label: 'Markdownリンク（ルビ付き）',
        insertText: `[${context.extractedRubies.rubyTextFull}](${linkTarget})`,
        description: linkTarget,
        category: 'リンク',
        priority: 90,
      });
    }

    // 3. 相対パスのみ
    if (context.relativePath) {
      options.push({
        id: 'markdown-relative-path',
        label: '相対パスのみ',
        insertText: context.relativePath,
        category: 'リンク',
        priority: 20,
      });
    }

    return options;
  },
};
