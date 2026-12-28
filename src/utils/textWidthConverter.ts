/**
 * 英数字・記号の全角／半角変換、アラビア数字・漢数字の相互変換、
 * および小説本文からの表記抽出を行う共通ユーティリティ（UI非依存）
 *
 * 【小説執筆運用ルール】
 * - 空白（スペース）: 原則全角（'　'）のみ。半角→全角で全角化し、全角→半角では保持する。
 * - パイプ（ルビ記号）: 原則半角（'|'）のみ。全角→半角で半角化し、半角→全角では保持する。
 */

/**
 * 半角英数字・記号を全角に変換します。
 * - 半角空白 ' ' → 全角空白 '　'
 * - 半角パイプ '|' はルビ記法保護のため変換せず保持
 */
export function toFullWidth(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = ch.charCodeAt(0);
    if (ch === ' ') {
      out += '\u3000';
    } else if (ch === '|') {
      // パイプは半角のみ運用
      out += '|';
    } else if (code >= 0x21 && code <= 0x7e) {
      out += String.fromCharCode(code + 0xfee0);
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * 全角英数字・記号を半角に変換します。
 * - 全角パイプ '｜' → 半角パイプ '|'
 * - 全角空白 '　' は字下げ・感嘆符後空白保護のため変換せず保持
 */
export function toHalfWidth(text: string): string {
  let out = '';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    const code = ch.charCodeAt(0);
    if (ch === '\u3000') {
      // 空白は全角のみ運用
      out += '\u3000';
    } else if (code >= 0xff01 && code <= 0xff5e) {
      out += String.fromCharCode(code - 0xfee0);
    } else {
      out += ch;
    }
  }
  return out;
}

const KANJI_DIGITS = ['〇', '一', '二', '三', '四', '五', '六', '七', '八', '九'];
const SMALL_UNITS = ['', '十', '百', '千'];
const LARGE_UNITS = ['', '万', '億', '兆'];

/** 0〜9999 の非負整数を位取り漢数字に変換 */
function fourDigitsToKanji(n: number): string {
  if (n === 0) return '';
  let result = '';
  const d3 = Math.floor(n / 1000);
  const d2 = Math.floor((n % 1000) / 100);
  const d1 = Math.floor((n % 100) / 10);
  const d0 = n % 10;
  const digits = [d0, d1, d2, d3];

  for (let pos = 3; pos >= 0; pos--) {
    const d = digits[pos];
    if (d === 0) continue;
    // 十・百・千の位の「1」は省略（例: 12 -> 十二, 100 -> 百, 1000 -> 千）
    if (pos > 0 && d === 1) {
      result += SMALL_UNITS[pos];
    } else {
      result += KANJI_DIGITS[d] + SMALL_UNITS[pos];
    }
  }
  return result;
}

/** 非負整数文字列を位取り漢数字に変換（例: "2026" -> "二千二十六", "12" -> "十二"） */
export function numberStringToKanjiPositional(numStr: string): string {
  const half = toHalfWidth(numStr).replace(/^0+(?=\d)/, '');
  if (!/^\d+$/.test(half)) return numStr;
  if (half === '0') return '〇';
  // 16桁を超える場合は桁並びへフォールバック
  if (half.length > 16) {
    return numberStringToKanjiDigits(half);
  }

  const chunks: number[] = [];
  for (let end = half.length; end > 0; end -= 4) {
    const start = Math.max(0, end - 4);
    chunks.push(parseInt(half.slice(start, end), 10));
  }

  let result = '';
  for (let i = chunks.length - 1; i >= 0; i--) {
    const chunkVal = chunks[i];
    if (chunkVal === 0) continue;
    // 「一万」「一億」「一兆」のときは「一」を付ける
    if (i > 0 && chunkVal === 1) {
      result += '一' + LARGE_UNITS[i];
    } else {
      result += fourDigitsToKanji(chunkVal) + LARGE_UNITS[i];
    }
  }
  return result || '〇';
}

/** 非負整数文字列を桁並び漢数字に変換（例: "2026" -> "二〇二六"） */
export function numberStringToKanjiDigits(numStr: string): string {
  const half = toHalfWidth(numStr);
  if (!/^\d+$/.test(half)) return numStr;
  return half
    .split('')
    .map((d) => KANJI_DIGITS[parseInt(d, 10)] ?? d)
    .join('');
}

/**
 * テキスト中のアラビア数字列（半角・全角）を位取り漢数字に変換します。
 */
export function arabicToKanjiPositional(text: string): string {
  return text.replace(/[0-9０-９]+/g, (match) => numberStringToKanjiPositional(match));
}

/**
 * テキスト中のアラビア数字列（半角・全角）を桁並び漢数字に変換します。
 */
export function arabicToKanjiDigits(text: string): string {
  return text.replace(/[0-9０-９]+/g, (match) => numberStringToKanjiDigits(match));
}

const KANJI_DIGIT_MAP: Record<string, number> = {
  '〇': 0,
  '零': 0,
  '一': 1,
  '二': 2,
  '三': 3,
  '四': 4,
  '五': 5,
  '六': 6,
  '七': 7,
  '八': 8,
  '九': 9,
};

const SMALL_UNIT_MAP: Record<string, number> = {
  '十': 10,
  '百': 100,
  '千': 1000,
};

const LARGE_UNIT_MAP: Record<string, number> = {
  '万': 10000,
  '億': 100000000,
  '兆': 1000000000000,
};

/**
 * 単一の漢数字列を数値文字列に変換します（位取り・桁並び両対応）。
 * 解析できない場合は null を返します。
 */
export function parseKanjiNumeral(kanjiStr: string): string | null {
  if (!kanjiStr) return null;

  const hasUnit = /[十百千万億兆]/.test(kanjiStr);

  // 1. 単位文字を含まない場合は桁並び漢数字としてそのまま変換（例: 二〇二六 -> "2026"）
  if (!hasUnit) {
    let out = '';
    for (const ch of kanjiStr) {
      if (ch in KANJI_DIGIT_MAP) {
        out += String(KANJI_DIGIT_MAP[ch]);
      } else {
        return null;
      }
    }
    return out.length > 0 ? out : null;
  }

  // 2. 位取り漢数字の解析（例: 二千二十六 -> "2026", 十二 -> "12", 一万五千 -> "15000"）
  let total = 0;
  let section = 0;
  let currentDigit: number | null = null;

  for (const ch of kanjiStr) {
    if (ch in KANJI_DIGIT_MAP) {
      const val = KANJI_DIGIT_MAP[ch];
      if (currentDigit !== null) {
        // 単位なしで連続した数字（例: 二三万 等）は桁を繰り上げ
        currentDigit = currentDigit * 10 + val;
      } else {
        currentDigit = val;
      }
    } else if (ch in SMALL_UNIT_MAP) {
      const unit = SMALL_UNIT_MAP[ch];
      section += (currentDigit !== null ? currentDigit : 1) * unit;
      currentDigit = null;
    } else if (ch in LARGE_UNIT_MAP) {
      const unit = LARGE_UNIT_MAP[ch];
      const secVal = section + (currentDigit !== null ? currentDigit : 0);
      total += (secVal === 0 ? 1 : secVal) * unit;
      section = 0;
      currentDigit = null;
    } else {
      return null;
    }
  }

  total += section + (currentDigit !== null ? currentDigit : 0);
  return String(total);
}

/**
 * テキスト中の漢数字列をアラビア数字（半角または全角）に変換します。
 */
export function kanjiToArabic(text: string, width: 'half' | 'full' = 'half'): string {
  return text.replace(/[〇零一二三四五六七八九十百千万億兆]+/g, (match) => {
    const parsed = parseKanjiNumeral(match);
    if (parsed === null) return match;
    return width === 'full' ? toFullWidth(parsed) : parsed;
  });
}

/** 抽出トークンの表記種別 */
export type NotationKind = 'full' | 'half' | 'mixed' | 'kanji';

/** 1文字ごとの全半角内訳 */
export interface CharWidthInfo {
  char: string;
  width: 'full' | 'half';
}

/** 本文から抽出された英数字・記号・漢数字の出現情報 */
export interface WidthNumeralOccurrence {
  /** 表示文字列 */
  surface: string;
  /** 表記種別 */
  kind: NotationKind;
  /** 半角正規化キー（英数字・記号トークンは半角化文字列、漢数字は数値文字列） */
  normalizedKey: string;
  /** 純粋なアラビア数字（半角・全角）のみで構成されているか */
  isPureArabicNumber: boolean;
  /** 同一ドキュメント内で同一キーに複数表記（または1語内混在）があるか */
  hasInconsistency: boolean;
  /** 1文字ごとの全半角内訳（全半混在の視覚確認用） */
  charBreakdown?: CharWidthInfo[];
  /** 1-based 行・列範囲（CalibrationRange 互換） */
  range: {
    startLine: number;
    startColumn: number;
    endLine: number;
    endColumn: number;
  };
}

function isHalfAsciiTarget(ch: string): boolean {
  const code = ch.charCodeAt(0);
  // 0x21..0x7E（ただしルビ用パイプ '|' は除外）
  return code >= 0x21 && code <= 0x7e && ch !== '|';
}

function isFullAsciiTarget(ch: string): boolean {
  const code = ch.charCodeAt(0);
  // 0xFF01..0xFF5E（ただし全角パイプ '｜' は別ルール担当のため除外）
  return code >= 0xff01 && code <= 0xff5e && ch !== '｜';
}

function isHalfAlnum(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 0x30 && code <= 0x39) || // 0-9
    (code >= 0x41 && code <= 0x5a) || // A-Z
    (code >= 0x61 && code <= 0x7a) // a-z
  );
}

function isFullAlnum(ch: string): boolean {
  const code = ch.charCodeAt(0);
  return (
    (code >= 0xff10 && code <= 0xff19) || // ０-９
    (code >= 0xff21 && code <= 0xff3a) || // Ａ-Ｚ
    (code >= 0xff41 && code <= 0xff5a) // ａ-ｚ
  );
}

function isAlnumChar(ch: string): boolean {
  return isHalfAlnum(ch) || isFullAlnum(ch);
}

function isTargetWidthChar(ch: string): boolean {
  return isHalfAsciiTarget(ch) || isFullAsciiTarget(ch);
}

/**
 * 装飾・区切り記号の連続塊かどうかを判定します。
 * 記号のみ（英数字を含まない）で構成され、同一記号が2文字以上連続している場合
 * （例: ":--------------:", "---", "===", "***", "－－－"）を装飾とみなします。
 */
export function isDecorativeSymbolRun(seq: string): boolean {
  if (seq.length < 2) return false;
  let hasRepeated = false;
  for (let i = 0; i < seq.length; i++) {
    if (isAlnumChar(seq[i])) return false;
    if (i > 0 && seq[i] === seq[i - 1]) {
      hasRepeated = true;
    }
  }
  return hasRepeated;
}

/**
 * 本文中からルビ内（《...》）および装飾区切り記号（:--------------: 等）を除外して、
 * 英数字・記号（: - ! ? @ 等）および漢数字列を抽出します。
 * 校正パネルの「英数・記号」タブでの列挙・可視化・相互変換に使用します。
 */
export function extractWidthAndNumeralItems(content: string): WidthNumeralOccurrence[] {
  if (!content) return [];

  const lines = content.split(/\r?\n/);
  const items: WidthNumeralOccurrence[] = [];

  const kanjiRegex = /^[〇零一二三四五六七八九十百千万億兆]+$/;

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const len = line.length;

    // 《...》 内の文字位置をマスクして除外する
    const inRuby = new Array<boolean>(len).fill(false);
    let depth = 0;
    for (let i = 0; i < len; i++) {
      if (line[i] === '《') {
        depth++;
        inRuby[i] = true;
      } else if (line[i] === '》') {
        inRuby[i] = true;
        if (depth > 0) depth--;
      } else if (depth > 0) {
        inRuby[i] = true;
      }
    }

    let i = 0;
    while (i < len) {
      if (inRuby[i]) {
        i++;
        continue;
      }

      const ch = line[i];

      // 1. 英数字・ASCII/全角記号の連続塊を抽出
      if (isTargetWidthChar(ch)) {
        const start = i;
        while (i < len && !inRuby[i] && isTargetWidthChar(line[i])) {
          i++;
        }
        const surface = line.slice(start, i);

        // 装飾・区切り記号塊（:--------------: や --- 等）は除外
        if (isDecorativeSymbolRun(surface)) {
          continue;
        }

        let hasHalf = false;
        let hasFull = false;
        const breakdown: CharWidthInfo[] = [];

        for (const c of surface) {
          if (isHalfAsciiTarget(c)) {
            hasHalf = true;
            breakdown.push({ char: c, width: 'half' });
          } else if (isFullAsciiTarget(c)) {
            hasFull = true;
            breakdown.push({ char: c, width: 'full' });
          }
        }

        const kind: NotationKind =
          hasHalf && hasFull ? 'mixed' : hasFull ? 'full' : 'half';
        const normalizedKey = toHalfWidth(surface);
        const isPureArabicNumber = /^[0-9]+$/.test(normalizedKey);

        items.push({
          surface,
          kind,
          normalizedKey,
          isPureArabicNumber,
          hasInconsistency: kind === 'mixed',
          charBreakdown: kind === 'mixed' ? breakdown : undefined,
          range: {
            startLine: lineIdx + 1,
            startColumn: start + 1,
            endLine: lineIdx + 1,
            endColumn: i + 1,
          },
        });
        continue;
      }

      // 2. 漢数字列を抽出
      if (kanjiRegex.test(ch)) {
        const start = i;
        while (i < len && !inRuby[i] && kanjiRegex.test(line[i])) {
          i++;
        }
        const surface = line.slice(start, i);
        const parsed = parseKanjiNumeral(surface);
        if (parsed !== null) {
          items.push({
            surface,
            kind: 'kanji',
            normalizedKey: parsed,
            isPureArabicNumber: false,
            hasInconsistency: false,
            range: {
              startLine: lineIdx + 1,
              startColumn: start + 1,
              endLine: lineIdx + 1,
              endColumn: i + 1,
            },
          });
        }
        continue;
      }

      i++;
    }
  }

  // 同一正規化キーに対して異なる表記（例: "２－Ｏ" と "2-O"、"：" と ":"）が併存している場合にゆれフラグを立てる
  const variantsByKey = new Map<string, Set<string>>();
  for (const item of items) {
    if (item.kind === 'kanji') continue;
    let set = variantsByKey.get(item.normalizedKey);
    if (!set) {
      set = new Set<string>();
      variantsByKey.set(item.normalizedKey, set);
    }
    set.add(item.surface);
  }

  for (const item of items) {
    if (item.kind === 'kanji') continue;
    const variants = variantsByKey.get(item.normalizedKey);
    if (variants && variants.size >= 2) {
      item.hasInconsistency = true;
    }
  }

  return items;
}
