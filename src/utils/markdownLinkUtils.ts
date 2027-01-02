import { resolveRelativePath } from '../services/fileService';

export interface MarkdownLinkMatch {
  /** 1-based 行番号 */
  lineNumber: number;
  /** パス部分の 1-based 開始列（inclusive） */
  targetStartColumn: number;
  /** パス部分の 1-based 終了列（exclusive、Monaco IRange 準拠） */
  targetEndColumn: number;
  /** リンク先の生ターゲット文字列（クエリ・アンカー除去前のパス部分） */
  rawTarget: string;
  /** ラベル文字列 */
  label: string;
}

const EXTERNAL_SCHEME_RE = /^(?:https?|mailto|tel|data|asset|javascript|novelaid-doc):/i;

/**
 * リンクターゲット文字列からフラグメント（#...）やクエリ（?...）を除去し、URIデコードしたローカルパスを返します。
 * 外部URLやアンカーのみ（#section）の場合は null を返します。
 */
export function extractLocalLinkTarget(rawTarget: string): string | null {
  const trimmed = rawTarget.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('#')) return null;
  if (EXTERNAL_SCHEME_RE.test(trimmed)) return null;

  // フラグメント・クエリを除去
  const withoutHash = trimmed.split('#')[0];
  const withoutQuery = withoutHash.split('?')[0].trim();
  if (!withoutQuery) return null;

  try {
    return decodeURIComponent(withoutQuery);
  } catch {
    return withoutQuery;
  }
}

/**
 * 現在のファイルパスを基準に、Markdown リンクターゲットを正規化されたドキュメントパスへ解決します。
 * 外部URLやアンカーのみの場合は null を返します。
 */
export function resolveMarkdownLinkPath(
  currentFilePath: string,
  rawTarget: string
): string | null {
  const localTarget = extractLocalLinkTarget(rawTarget);
  if (!localTarget) return null;

  const resolved = resolveRelativePath(currentFilePath, localTarget);
  return resolved || null;
}

/**
 * Markdown テキストからローカルドキュメントへの `[label](target)` リンクを抽出します。
 *
 * - リンク対象範囲はパス部分のみ（案1・VS Code 準拠）を返します。
 * - 画像記法 `![alt](src)`、フェンスドコードブロック（``` / ~~~）、インラインコード（`...`）内は除外します。
 * - 外部URL（http:// 等）およびアンカーのみ（#...）は除外します。
 * - ラベルにルビ記法（例: `[|地下《モール》|商店街《モール》](./地下商店街.md)`）が含まれていても正しく抽出します。
 */
export function extractMarkdownLinks(text: string): MarkdownLinkMatch[] {
  const results: MarkdownLinkMatch[] = [];
  if (!text) return results;

  const lines = text.split(/\r?\n/);
  let inFence = false;
  let fenceChar = '';

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    const trimmedStart = line.trimStart();

    // フェンスドコードブロックの開始・終了を判定
    const fenceMatch = trimmedStart.match(/^(`{3,}|~{3,})/);
    if (fenceMatch) {
      const ch = fenceMatch[1][0];
      if (!inFence) {
        inFence = true;
        fenceChar = ch;
      } else if (ch === fenceChar) {
        inFence = false;
        fenceChar = '';
      }
      continue;
    }

    if (inFence) continue;

    // 1行内を走査（インラインコードをスキップしつつ `[label](target)` を抽出）
    const len = line.length;
    let i = 0;

    while (i < len) {
      // インラインコード `...` をスキップ
      if (line[i] === '`') {
        let tickEnd = i;
        while (tickEnd < len && line[tickEnd] === '`') tickEnd++;
        const tickCount = tickEnd - i;
        const closeMarker = '`'.repeat(tickCount);
        const closeIdx = line.indexOf(closeMarker, tickEnd);
        if (closeIdx !== -1) {
          i = closeIdx + tickCount;
          continue;
        }
        i = tickEnd;
        continue;
      }

      if (line[i] === '[') {
        // 画像記法 `![alt](src)` は除外
        const isImage = i > 0 && line[i - 1] === '!';
        // バックスラッシュエスケープ `\[` は除外
        const isEscaped = i > 0 && line[i - 1] === '\\';

        if (!isImage && !isEscaped) {
          // 対応する `]` を検索（エスケープ `\]` やネストを考慮）
          let labelEnd = -1;
          let depth = 0;
          for (let j = i + 1; j < len; j++) {
            if (line[j] === '\\' && j + 1 < len) {
              j++;
              continue;
            }
            if (line[j] === '[') {
              depth++;
            } else if (line[j] === ']') {
              if (depth === 0) {
                labelEnd = j;
                break;
              }
              depth--;
            }
          }

          if (labelEnd !== -1 && labelEnd + 1 < len && line[labelEnd + 1] === '(') {
            const parenStart = labelEnd + 1;
            let cursor = parenStart + 1;

            // 先頭空白をスキップ
            while (cursor < len && (line[cursor] === ' ' || line[cursor] === '\t')) {
              cursor++;
            }

            let targetStart = -1;
            let targetEnd = -1;
            let parenEnd = -1;

            if (cursor < len && line[cursor] === '<') {
              // 山括弧囲み `<./path with spaces.md>`
              targetStart = cursor + 1;
              const angleClose = line.indexOf('>', targetStart);
              if (angleClose !== -1) {
                targetEnd = angleClose;
                const nextParen = line.indexOf(')', angleClose + 1);
                if (nextParen !== -1) {
                  parenEnd = nextParen;
                }
              }
            } else if (cursor < len) {
              // 通常形式 `./地下商店街.md` または `./地下商店街.md "title"`
              targetStart = cursor;
              let pDepth = 0;
              let j = cursor;
              while (j < len) {
                const ch = line[j];
                if (ch === '\\' && j + 1 < len) {
                  j += 2;
                  continue;
                }
                if (ch === '(') {
                  pDepth++;
                } else if (ch === ')') {
                  if (pDepth === 0) {
                    targetEnd = j;
                    parenEnd = j;
                    break;
                  }
                  pDepth--;
                } else if ((ch === ' ' || ch === '\t') && pDepth === 0) {
                  // タイトル開始の空白
                  targetEnd = j;
                  // 閉じ括弧 `)` まで探す
                  let k = j + 1;
                  while (k < len && line[k] !== ')') k++;
                  if (k < len && line[k] === ')') {
                    parenEnd = k;
                  }
                  break;
                }
                j++;
              }
            }

            if (targetStart !== -1 && targetEnd > targetStart && parenEnd !== -1) {
              const rawTarget = line.slice(targetStart, targetEnd);
              if (extractLocalLinkTarget(rawTarget) !== null) {
                results.push({
                  lineNumber: lineIdx + 1,
                  targetStartColumn: targetStart + 1,
                  targetEndColumn: targetEnd + 1,
                  rawTarget,
                  label: line.slice(i + 1, labelEnd),
                });
              }
              i = parenEnd + 1;
              continue;
            }
          }
        }
      }

      i++;
    }
  }

  return results;
}
