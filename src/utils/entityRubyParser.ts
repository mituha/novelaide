import {
  stripRubyWithMap,
  normalizeRubyPipe,
  formatRuby,
  parseRubiesSync,
} from 'tauri-plugin-novelaid-ruby-api';

export { parseRubiesSync };

export interface RubyEntityPart {
  /** 親文字（例: '勝魚'） */
  surface: string;
  /** ルビ（例: 'かつお'） */
  ruby: string;
  /** ルビ付き表記（半角パイプ必須、例: '|勝魚《かつお》'） */
  rubyText: string;
}

export interface ExtractedEntityRubies {
  /** ルビが含まれているか */
  hasRuby: boolean;
  /** 親文字全体（例: '勝魚武市'） */
  surfaceFull: string;
  /** ルビ付き表記全体（半角パイプ必須、例: '|勝魚《かつお》|武市《ぶし》'） */
  rubyTextFull: string;
  /** 読み全体（例: 'かつおぶし'） */
  readingFull: string;
  /** 分割パーツ一覧（2つ以上のルビがある場合など） */
  parts: RubyEntityPart[];
}

/**
 * 本文の最初の非空行（見出し行）を抽出します。
 * 行頭の見出し記号（#+ ）は自動的に除去されます。
 */
export function extractFirstNonEmptyLine(content: string): string {
  if (!content) return '';
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed) {
      // 見出し記号 (#+ ) を除去
      return trimmed.replace(/^#+\s*/, '').trim();
    }
  }
  return '';
}

/**
 * 本文（content）の最初の非空行からルビ付きの登場人物・地名情報を抽出します。
 * ルビ解析・半角パイプ正規化・ルビ整形はすべて tauri-plugin-novelaid-ruby に委譲します。
 */
export async function parseFirstLineRubies(content: string): Promise<ExtractedEntityRubies | null> {
  const firstLine = extractFirstNonEmptyLine(content);
  if (!firstLine) return null;

  let cleanText = '';
  let rubies: Array<{ surface: string; ruby: string }> = [];

  try {
    const result = await stripRubyWithMap(firstLine);
    cleanText = result.cleanText.trim();
    rubies = (result.existingRubies || []).map((r) => ({
      surface: r.surface.trim(),
      ruby: r.ruby.trim(),
    }));
  } catch (_e) {
    // Tauri環境外やAPI未疎通時は共通ライブラリの同期フォールバックを使用
    const fallback = parseRubiesSync(firstLine);
    cleanText = fallback.cleanText;
    rubies = fallback.rubies;
  }

  const hasRuby = rubies.length > 0;
  const parts: RubyEntityPart[] = rubies.map((r) => ({
    surface: r.surface,
    ruby: r.ruby,
    rubyText: formatRuby(r.surface, r.ruby),
  }));

  const readingFull = rubies.map((r) => r.ruby).join('');

  return {
    hasRuby,
    surfaceFull: cleanText || firstLine,
    rubyTextFull: normalizeRubyPipe(firstLine),
    readingFull,
    parts,
  };
}
