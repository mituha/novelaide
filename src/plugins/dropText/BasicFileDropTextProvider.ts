import type { DropTextContext, DropTextOption, DropTextProvider } from '../../types/dropText';

/**
 * すべてのドロップ対象に対して基本のファイルタイトル・メタデータタイトル・ファイル名候補を提供するプロバイダー
 */
export const BasicFileDropTextProvider: DropTextProvider = {
  id: 'novelaid.dropText.basicFile',
  name: '基本ファイル情報プロバイダー',
  priority: 50,

  supports(context: DropTextContext): boolean {
    return Boolean(context.fileTitle || context.fileName);
  },

  provideDropOptions(context: DropTextContext): DropTextOption[] {
    const options: DropTextOption[] = [];
    const { fileTitle, fileName, metadata, target } = context;

    const isMarkdown = target.targetKind === 'markdown';
    const titlePriority = isMarkdown ? 40 : 70;

    // 1. ファイルタイトル（拡張子なし）— ルビがない novel でのデフォルト候補
    if (fileTitle) {
      options.push({
        id: 'basic-file-title',
        label: 'ファイルタイトル',
        insertText: fileTitle,
        category: '基本',
        priority: titlePriority,
      });
    }

    // 2. メタデータタイトル（name / title がファイルタイトルと異なる場合）
    const metaTitle =
      (typeof metadata.name === 'string' && metadata.name.trim()) ||
      (typeof metadata.title === 'string' && metadata.title.trim()) ||
      (typeof context.entry.title === 'string' && context.entry.title.trim()) ||
      '';
    if (metaTitle && metaTitle !== fileTitle) {
      options.push({
        id: 'basic-meta-title',
        label: 'メタデータタイトル',
        insertText: metaTitle,
        category: '基本',
        priority: titlePriority - 2,
      });
    }

    // 3. ファイル名（拡張子あり）
    if (fileName && fileName !== fileTitle) {
      options.push({
        id: 'basic-file-name',
        label: 'ファイル名（拡張子あり）',
        insertText: fileName,
        category: '基本',
        priority: 15,
      });
    }

    return options;
  },
};
