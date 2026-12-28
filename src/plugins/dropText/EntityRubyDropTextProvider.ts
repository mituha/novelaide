import { formatSmartRuby, normalizeRubyPipe } from 'tauri-plugin-novelaid-ruby-api';
import type { DropTextContext, DropTextOption, DropTextProvider } from '../../types/dropText';

/** 文字列または配列からトリム済み文字列リストを抽出 */
function normalizeList(val: unknown): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val
      .map((v) => (typeof v === 'string' ? v.trim() : ''))
      .filter((v) => v.length > 0);
  }
  if (typeof val === 'string') {
    return val
      .split(/[,、]/)
      .map((v) => v.trim())
      .filter((v) => v.length > 0);
  }
  return [];
}

/** 空白・中黒区切りの姓名・複合名を分割 */
function splitNameSegments(name: string): string[] {
  const trimmed = name.trim();
  if (!trimmed) return [];
  const parts = trimmed.split(/[ 　・]+/).map((p) => p.trim()).filter(Boolean);
  return parts.length >= 2 ? parts : [];
}

/**
 * 登場人物・地名・設定ファイル等から、ルビ付き表記・姓名分割・親文字・別名の候補を生成するプロバイダー
 */
export const EntityRubyDropTextProvider: DropTextProvider = {
  id: 'novelaid.dropText.entityRuby',
  name: 'ルビ・エンティティ表記プロバイダー',
  priority: 100,

  supports(context: DropTextContext): boolean {
    return !context.entry.isDirectory && !context.isImage;
  },

  provideDropOptions(context: DropTextContext): DropTextOption[] {
    const options: DropTextOption[] = [];
    const { extractedRubies, metadata, target, fileTitle } = context;

    // markdown ではリンク候補（priority 100〜90）の下に配置し、
    // novel やその他（ai-chat / search 等）ではルビ付き表記を最優先（priority 100〜）にする
    const isMarkdown = target.targetKind === 'markdown';
    const baseOffset = isMarkdown ? 45 : 100;

    // 1. 本文1行目のルビ解析結果がある場合
    if (extractedRubies && extractedRubies.hasRuby) {
      // ルビ付き全体
      options.push({
        id: 'entity-ruby-full',
        label: 'ルビ付き全体',
        insertText: extractedRubies.rubyTextFull,
        description: extractedRubies.readingFull
          ? `読み: ${extractedRubies.readingFull}`
          : undefined,
        category: 'ルビ・表記',
        priority: baseOffset,
      });

      // 分割パーツ（ルビ付き）：例 姓のみ・名のみ
      if (extractedRubies.parts.length >= 2) {
        extractedRubies.parts.forEach((part, idx) => {
          options.push({
            id: `entity-ruby-part-${idx}`,
            label: `一部（ルビ付き）`,
            insertText: part.rubyText,
            description: `${part.surface}（${part.ruby}）`,
            category: 'ルビ・表記',
            priority: baseOffset - 10 - idx,
          });
        });
      }

      // 親文字全体（ルビなし）
      if (extractedRubies.surfaceFull) {
        options.push({
          id: 'entity-surface-full',
          label: '親文字全体（ルビなし）',
          insertText: extractedRubies.surfaceFull,
          category: 'ルビ・表記',
          priority: baseOffset - 20,
        });
      }

      // 分割パーツ（ルビなし）：例 姓のみ・名のみ（ルビなし）
      if (extractedRubies.parts.length >= 2) {
        extractedRubies.parts.forEach((part, idx) => {
          options.push({
            id: `entity-surface-part-${idx}`,
            label: `一部（ルビなし）`,
            insertText: part.surface,
            category: 'ルビ・表記',
            priority: baseOffset - 25 - idx,
          });
        });
      }
    }

    // 2. Frontmatter メタデータ由来のルビ表記（ruby / reading）
    const metaRuby = typeof metadata.ruby === 'string' ? metadata.ruby.trim() : '';
    const metaName = typeof metadata.name === 'string' ? metadata.name.trim() : '';
    const metaReading = typeof metadata.reading === 'string' ? metadata.reading.trim() : '';

    if (metaRuby) {
      if (metaRuby.includes('《')) {
        options.push({
          id: 'meta-ruby-direct',
          label: 'ルビ付き（メタデータ）',
          insertText: normalizeRubyPipe(metaRuby),
          category: 'ルビ・表記',
          priority: baseOffset - 1,
        });
      } else {
        const surface = metaName || fileTitle;
        if (surface) {
          options.push({
            id: 'meta-ruby-formatted',
            label: 'ルビ付き（メタデータ）',
            insertText: formatSmartRuby(surface, metaRuby),
            description: `読み: ${metaRuby}`,
            category: 'ルビ・表記',
            priority: baseOffset - 1,
          });
        }
      }
    } else if (metaReading && (!extractedRubies || !extractedRubies.hasRuby)) {
      const surface = metaName || fileTitle;
      if (surface && !surface.includes('《')) {
        options.push({
          id: 'meta-reading-ruby',
          label: 'ルビ付き（読みメタデータ）',
          insertText: formatSmartRuby(surface, metaReading),
          description: `読み: ${metaReading}`,
          category: 'ルビ・表記',
          priority: baseOffset - 2,
        });
      }
    }

    // 3. スペース・中黒区切りの姓名分割（例: "ソラ・アルスター", "山田 太郎"）
    const candidateForSplit =
      extractedRubies?.surfaceFull || metaName || fileTitle;
    const segments = splitNameSegments(candidateForSplit);
    segments.forEach((seg, idx) => {
      options.push({
        id: `entity-name-segment-${idx}`,
        label: '一部（分割）',
        insertText: seg,
        category: 'ルビ・表記',
        priority: baseOffset - 30 - idx,
      });
    });

    // 4. 別名・通称（aliases / alias / nickname）
    const aliases = Array.from(
      new Set([
        ...normalizeList(metadata.aliases),
        ...normalizeList(metadata.alias),
        ...normalizeList(metadata.nickname),
      ])
    );
    aliases.forEach((alias, idx) => {
      options.push({
        id: `entity-alias-${idx}`,
        label: '別名・通称',
        insertText: alias,
        category: 'ルビ・表記',
        priority: baseOffset - 40 - idx,
      });
    });

    return options;
  },
};
