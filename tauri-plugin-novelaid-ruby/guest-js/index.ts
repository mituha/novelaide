import { invoke } from '@tauri-apps/api/core';
import { CountOptions, DetailedCountResult, StrippedResultWithMap } from './models';

export * from './models';
export * from './patterns';

/**
 * ルビ記法（半角パイプ統一）を組み立てます。
 * 同期処理のため、エディタ挿入時などに即時呼び出しが可能です。
 *
 * @param surface 親文字（漢字など）
 * @param ruby ルビ（ふりがな）
 * @returns `|親文字《ルビ》`
 */
export function formatRuby(surface: string, ruby: string): string {
  return `|${surface}《${ruby}》`;
}

/**
 * 全角パイプ（｜）およびパイプなしルビ（漢字《ルビ》）を、半角パイプ必須形式（|親文字《ルビ》）に正規化します。
 * - 傍点（《《...》》）はそのまま保持します。
 * - 既に半角パイプがある場合は二重パイプにせず冪等に動作します。
 *
 * @param text 対象テキスト
 * @returns 半角パイプ必須形式に正規化されたテキスト
 */
export function normalizeRubyPipe(text: string): string {
  if (!text) return '';
  const combined =
    /《《[^《》\n]+》》|[|｜]([^|｜\n《》]+)《([^《》\n]+)》|([々〇\u4e00-\u9fcf\u3400-\u4dbfヶヵA-Za-z0-9Ａ-Ｚａ-ｚ０-９]+)《([^《》\n]+)》/g;
  return text.replace(
    combined,
    (
      match: string,
      pipedSurface: string | undefined,
      pipedRuby: string | undefined,
      plainSurface: string | undefined,
      plainRuby: string | undefined
    ) => {
      if (pipedSurface !== undefined && pipedRuby !== undefined) {
        return formatRuby(pipedSurface, pipedRuby);
      }
      if (plainSurface !== undefined && plainRuby !== undefined) {
        return formatRuby(plainSurface, plainRuby);
      }
      // 傍点 《《...》》 はそのまま保持
      return match;
    }
  );
}

/**
 * 正規表現を用いて同期的にルビ要素とクリーンテキストを抽出します。
 * バックエンド（stripRubyWithMap）が利用できない環境でのフォールバック等に使用します。
 */
export function parseRubiesSync(text: string): {
  cleanText: string;
  rubies: Array<{ surface: string; ruby: string }>;
} {
  if (!text) {
    return { cleanText: '', rubies: [] };
  }

  const rubies: Array<{ surface: string; ruby: string }> = [];
  const regex =
    /《《[^《》\n]+》》|[|｜]([^|｜\n《》]+)《([^《》\n]+)》|([々〇\u4e00-\u9fcf\u3400-\u4dbfヶヵA-Za-z0-9Ａ-Ｚａ-ｚ０-９]+)《([^《》\n]+)》/g;

  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match[1] !== undefined && match[2] !== undefined) {
      rubies.push({ surface: match[1].trim(), ruby: match[2].trim() });
    } else if (match[3] !== undefined && match[4] !== undefined) {
      rubies.push({ surface: match[3].trim(), ruby: match[4].trim() });
    }
  }

  // ルビ記法・傍点を除去してクリーンテキストを作成
  const cleanText = text
    .replace(/《《([^《》\n]+)》》/g, '$1')
    .replace(/[|｜]([^|｜\n《》]+)《[^《》\n]+》/g, '$1')
    .replace(/([々〇\u4e00-\u9fcf\u3400-\u4dbfヶヵA-Za-z0-9Ａ-Ｚａ-ｚ０-９]+)《[^《》\n]+》/g, '$1')
    .trim();

  return { cleanText, rubies };
}

export interface RubySnippetOptions {
  label: string;
  insertText: string;
  detail: string;
  filterText: string;
  documentation: string;
  sortText: string;
}

/**
 * Monaco Editor 補完用のルビ記法スニペット定義を生成します。
 * 入力・挿入は半角パイプ（|）で統一されます。
 *
 * @param selectedText エディタで選択中のテキスト（存在する場合）
 */
export function createRubySnippet(selectedText?: string): RubySnippetOptions {
  const hasSelection = Boolean(selectedText && selectedText.length > 0);
  const escapedSelectedText = hasSelection ? selectedText!.replace(/[$}\\]/g, '\\$&') : '';

  return {
    label: 'ルビ: |漢字《かんじ》',
    insertText: hasSelection
      ? `|${escapedSelectedText}《\${1:よみ}》`
      : '|${1:漢字}《${2:よみ}》',
    detail: hasSelection
      ? `ルビ記法: |${selectedText}《…》`
      : 'ルビ記法（novelaid標準）',
    filterText: hasSelection
      ? `${selectedText} ルビ るび ruby 漢字 かんじ |｜`
      : 'ルビ るび ruby 漢字 かんじ |｜',
    documentation: hasSelection
      ? `選択中の「${selectedText}」にルビ記法を適用します。Tabキーで読みの入力へジャンプできます。`
      : '小説ルビ記法スニペット。Tabキーで漢字と読みに順次ジャンプできます。',
    sortText: '03_ruby',
  };
}

export interface BoutenSnippetOptions {
  label: string;
  insertText: string;
  detail: string;
  filterText: string;
  documentation: string;
  sortText: string;
}

/**
 * Monaco Editor 補完用の傍点記法スニペット定義を生成します。
 *
 * @param selectedText エディタで選択中のテキスト（存在する場合）
 */
export function createBoutenSnippet(selectedText?: string): BoutenSnippetOptions {
  const hasSelection = Boolean(selectedText && selectedText.length > 0);
  const escapedSelectedText = hasSelection ? selectedText!.replace(/[$}\\]/g, '\\$&') : '';

  return {
    label: '傍点: 《《強調》》',
    insertText: hasSelection
      ? `《《${escapedSelectedText}》》`
      : '《《${1:テキスト}》》',
    detail: hasSelection
      ? `傍点記法: 《《${selectedText}》》`
      : '傍点記法（強調）',
    filterText: hasSelection
      ? `${selectedText} 傍点 ぼうてん 強調 きょうちょう 《《`
      : '傍点 ぼうてん 強調 きょうちょう 《《',
    documentation: hasSelection
      ? `選択中の「${selectedText}」を傍点（《《…》》）で囲みます。`
      : '傍点記法スニペット。Tabキーでテキスト部分を直接入力できます。',
    sortText: '04_bouten',
  };
}

const isHiraganaChar = (c: string) => c >= '\u3040' && c <= '\u309F';
const isKanjiChar = (c: string) => (c >= '\u4E00' && c <= '\u9FFF') || c === '々' || c === '〇';

/**
 * 送り仮名（ひらがな）を自動検知して分離し、漢字部分にのみルビを振るスマート記法を生成します。
 * 本文への確定・適用段階で呼び出します。
 *
 * @example
 * formatSmartRuby('見下ろす', 'みおろす') // => '|見下《みお》ろす'
 * formatSmartRuby('見下ろす', 'みお')     // => '|見下《みお》ろす'
 * formatSmartRuby('お見舞い', 'おみまい') // => 'お|見舞《みま》い'
 * formatSmartRuby('見下ろす', 'ルックダウン') // => '|見下ろす《ルックダウン》'
 */
export function formatSmartRuby(surface: string, ruby: string): string {
  if (!surface || !ruby) return '';
  const sChars = Array.from(surface);
  const rChars = Array.from(ruby);

  if (!sChars.some(isKanjiChar)) {
    return formatRuby(surface, ruby);
  }

  // 1. 先頭の一致するひらがな（接頭辞）
  let prefixLen = 0;
  while (
    prefixLen < sChars.length &&
    prefixLen < rChars.length &&
    isHiraganaChar(sChars[prefixLen]) &&
    sChars[prefixLen] === rChars[prefixLen]
  ) {
    prefixLen++;
  }

  // 2. 末尾の一致するひらがな（送り仮名）
  let sEnd = sChars.length;
  let rEnd = rChars.length;
  const suffixChars: string[] = [];

  while (
    sEnd > prefixLen &&
    rEnd > prefixLen &&
    isHiraganaChar(sChars[sEnd - 1]) &&
    sChars[sEnd - 1] === rChars[rEnd - 1]
  ) {
    suffixChars.push(sChars[sEnd - 1]);
    sEnd--;
    rEnd--;
  }
  suffixChars.reverse();

  // 3. ルビ側がすでに短縮されている場合（例: surface="見下ろす", ruby="みお"）
  if (suffixChars.length === 0 && rChars.every(isHiraganaChar)) {
    let tempEnd = sEnd;
    const okuri: string[] = [];
    while (tempEnd > prefixLen && isHiraganaChar(sChars[tempEnd - 1])) {
      okuri.push(sChars[tempEnd - 1]);
      tempEnd--;
    }
    if (tempEnd > prefixLen && sChars.slice(prefixLen, tempEnd).some(isKanjiChar)) {
      okuri.reverse();
      suffixChars.push(...okuri);
      sEnd = tempEnd;
    }
  }

  const coreSurface = sChars.slice(prefixLen, sEnd).join('');
  const coreRuby = rChars.slice(prefixLen, rEnd).join('');

  if (coreSurface && coreRuby && Array.from(coreSurface).some(isKanjiChar)) {
    const prefix = sChars.slice(0, prefixLen).join('');
    const suffix = suffixChars.join('');
    return `${prefix}|${coreSurface}《${coreRuby}》${suffix}`;
  }

  return formatRuby(surface, ruby);
}

/**
 * 小説記法（ルビ・傍点）をHTMLタグに変換します。
 *
 * @param text 対象テキスト
 * @returns `<ruby><rt>` および `<span class="bouten">` に置換された文字列
 */
export async function transformToHtml(text: string): Promise<string> {
  return await invoke<string>('plugin:novelaid-ruby|transform_to_html', {
    text,
  });
}

/**
 * ルビ記法や傍点を除去し、親文字のみのテキストを取得します。
 *
 * @param text 対象テキスト
 * @returns ルビ記法等が除去されたプレーンテキスト
 */
export async function stripRuby(text: string): Promise<string> {
  return await invoke<string>('plugin:novelaid-ruby|strip_ruby', {
    text,
  });
}

/**
 * ルビ記法や傍点を除去し、各文字の元位置マッピング（行・列）および既存ルビ範囲情報を取得します。
 *
 * @param text 対象テキスト
 * @returns クリーンテキストと位置マッピング情報
 */
export async function stripRubyWithMap(text: string): Promise<StrippedResultWithMap> {
  return await invoke<StrippedResultWithMap>('plugin:novelaid-ruby|strip_ruby_with_map', {
    text,
  });
}

/**
 * ルビ読みのみをスペース区切りで抽出します。
 *
 * @param text 対象テキスト
 * @returns 抽出されたルビ文字列
 */
export async function extractRubyText(text: string): Promise<string> {
  return await invoke<string>('plugin:novelaid-ruby|extract_ruby_text', {
    text,
  });
}

/**
 * 詳細な文字数カウント・原稿用紙換算枚数を高速計算します。
 *
 * @param text 対象テキスト
 * @param options カウントオプション
 * @returns 詳細カウント結果
 */
export async function countCharacters(
  text: string,
  options?: CountOptions
): Promise<DetailedCountResult> {
  return await invoke<DetailedCountResult>('plugin:novelaid-ruby|count_characters', {
    text,
    options,
  });
}
