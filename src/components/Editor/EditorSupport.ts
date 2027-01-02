import { Monaco } from '@monaco-editor/react';
import {
  NOVEL_BRACKET_PAIRS,
  NOVEL_MONARCH_PATTERNS,
  NOVEL_PATTERNS,
  createRubySnippet,
  createBoutenSnippet,
} from 'tauri-plugin-novelaid-ruby-api';
import {
  toFullWidth,
  toHalfWidth,
  arabicToKanjiPositional,
  kanjiToArabic,
} from '../../utils/textWidthConverter';
import {
  extractMarkdownLinks,
  resolveMarkdownLinkPath,
} from '../../utils/markdownLinkUtils';
import { basename } from '../../services/fileService';

/**
 * 小説エディターのドキュメントタイプ別の機能およびMonaco設定を管理するクラス
 * （novelaid-editor の実装に準拠）
 */
export class EditorSupport {
  private static markdownLinkRegistered = false;
  private static modelFilePathMap = new WeakMap<object, string>();
  private static openDocumentHandler: ((path: string) => void | Promise<void>) | null = null;

  /**
   * エディター内のモデルと実ファイルパスを紐付けます（Markdown 相対リンク解決に使用）
   */
  public static setModelFilePath(model: any, filePath: string) {
    if (model && filePath) {
      this.modelFilePathMap.set(model, filePath);
    }
  }

  /**
   * リンククリック時に呼び出すドキュメント切り替えハンドラを登録します
   */
  public static setOpenDocumentHandler(handler: (path: string) => void | Promise<void>) {
    this.openDocumentHandler = handler;
  }

  /**
   * Markdown 用の相対リンク検出（LinkProvider）およびリンクオープン処理（LinkOpener）を登録します。
   * 複数回呼び出されても安全に1度だけ登録されます。
   */
  public static registerMarkdownLinkSupport(monaco: Monaco) {
    if (this.markdownLinkRegistered) {
      return;
    }
    this.markdownLinkRegistered = true;

    // 1. Markdown 相対リンクプロバイダ（パス部分のみをリンク範囲とし、Ctrl+Click で開く）
    monaco.languages.registerLinkProvider('markdown', {
      provideLinks: (model: any) => {
        const currentFilePath = this.modelFilePathMap.get(model);
        if (!currentFilePath) {
          return { links: [] };
        }

        const matches = extractMarkdownLinks(model.getValue());
        const links = matches
          .map((m) => {
            const resolvedPath = resolveMarkdownLinkPath(currentFilePath, m.rawTarget);
            if (!resolvedPath) return null;

            const fileName = basename(resolvedPath) || m.rawTarget;
            return {
              range: {
                startLineNumber: m.lineNumber,
                startColumn: m.targetStartColumn,
                endLineNumber: m.lineNumber,
                endColumn: m.targetEndColumn,
              },
              url: monaco.Uri.from({
                scheme: 'novelaid-doc',
                authority: 'open',
                query: resolvedPath,
              }),
              tooltip: `ドキュメントを開く: ${fileName} (${m.rawTarget})`,
            };
          })
          .filter((item): item is NonNullable<typeof item> => item !== null);

        return { links };
      },
    });

    // 2. カスタムリンクオープナー（novelaid-doc:// をアプリ内のドキュメント切り替えへ委譲）
    monaco.editor.registerLinkOpener({
      open: async (resource: any) => {
        if (resource.scheme !== 'novelaid-doc') {
          return false;
        }
        const targetPath = resource.query;
        if (!targetPath || !this.openDocumentHandler) {
          return false;
        }
        try {
          await this.openDocumentHandler(targetPath);
        } catch (err) {
          console.error('Failed to open linked document from editor:', err);
        }
        return true;
      },
    });
  }

  /**
   * Monacoのグローバル設定（言語定義やテーマ、補完）を登録します
   */
  public static registerLanguages(monaco: Monaco) {
    if (monaco.languages.getLanguages().some((lang: any) => lang.id === 'novel')) {
      return;
    }

    // 1. novel 言語の登録
    monaco.languages.register({ id: 'novel' });

    // 2. Monarch トークナイザーの定義 (会話文・ルビ・傍点)
    monaco.languages.setMonarchTokensProvider('novel', {
      tokenizer: {
        root: [
          [
            NOVEL_MONARCH_PATTERNS.DIALOGUE_START,
            { token: 'novel.dialogue', next: '@dialogue' },
          ],
          [
            NOVEL_MONARCH_PATTERNS.DIALOGUE_DOUBLE_START,
            { token: 'novel.dialogue', next: '@dialogue_double' },
          ],
          [NOVEL_MONARCH_PATTERNS.RUBY_PIPE, 'novel.ruby'],
          [NOVEL_MONARCH_PATTERNS.RUBY_KANJI, 'novel.ruby'],
          [NOVEL_MONARCH_PATTERNS.BOUTEN, 'novel.bouten'],
          { include: '@whitespace' },
        ],
        dialogue: [
          [
            NOVEL_MONARCH_PATTERNS.DIALOGUE_END,
            { token: 'novel.dialogue', next: '@pop' },
          ],
          [NOVEL_MONARCH_PATTERNS.RUBY_PIPE, 'novel.ruby'],
          [NOVEL_MONARCH_PATTERNS.RUBY_KANJI, 'novel.ruby'],
          [NOVEL_MONARCH_PATTERNS.BOUTEN, 'novel.bouten'],
          [/./, 'novel.dialogue'],
        ],
        dialogue_double: [
          [
            NOVEL_MONARCH_PATTERNS.DIALOGUE_DOUBLE_END,
            { token: 'novel.dialogue', next: '@pop' },
          ],
          [NOVEL_MONARCH_PATTERNS.RUBY_PIPE, 'novel.ruby'],
          [NOVEL_MONARCH_PATTERNS.RUBY_KANJI, 'novel.ruby'],
          [NOVEL_MONARCH_PATTERNS.BOUTEN, 'novel.bouten'],
          [/./, 'novel.dialogue'],
        ],
        whitespace: [[/[ \t\r\n]+/, 'white']],
      },
    });

    // 3. テーマの定義
    monaco.editor.defineTheme('novel-dark', {
      base: 'vs-dark',
      inherit: true,
      rules: [
        { token: 'novel.dialogue', foreground: 'A6E22E' }, // 明るい緑
        { token: 'novel.ruby', foreground: '66D9EF', fontStyle: 'italic' }, // 水色イタリック
        { token: 'novel.bouten', foreground: 'FD971F', fontStyle: 'bold' }, // オレンジ太字
      ],
      colors: {},
    });

    monaco.editor.defineTheme('novel-light', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'novel.dialogue', foreground: '008000' }, // 濃い緑
        { token: 'novel.ruby', foreground: '0055D4', fontStyle: 'italic' }, // ブルー
        { token: 'novel.bouten', foreground: 'D84315', fontStyle: 'bold' }, // 赤茶
      ],
      colors: {},
    });

    monaco.editor.defineTheme('novel-sepia', {
      base: 'vs',
      inherit: true,
      rules: [
        { token: 'novel.dialogue', foreground: '2E6830' },
        { token: 'novel.ruby', foreground: '1A5276', fontStyle: 'italic' },
        { token: 'novel.bouten', foreground: 'BA4A00', fontStyle: 'bold' },
      ],
      colors: {
        'editor.background': '#F4ECD8',
        'editor.foreground': '#433422',
        'editorLineNumber.foreground': '#8D7B68',
        'editorLineNumber.activeForeground': '#433422',
        'editorCursor.foreground': '#433422',
        'editor.selectionBackground': '#E2D5B8',
        'editor.lineHighlightBackground': '#EDE4CD40',
      },
    });

    // 4. 小説・マークダウン執筆用の補完プロバイダ（三点リーダー、ダッシュ、ルビ、傍点、閉じ括弧）
    ['novel', 'markdown'].forEach((lang) => {
      monaco.languages.registerCompletionItemProvider(lang, {
        provideCompletionItems: (model: any, position: any) => {
          // アクティブなエディターから選択範囲および選択テキストを取得
          const activeEditor = monaco.editor
            .getEditors()
            .find((ed: any) => ed.getModel() === model);
          const selection = activeEditor?.getSelection();
          const hasSelection = !!(selection && !selection.isEmpty());
          const selectedText = hasSelection ? model.getValueInRange(selection) : '';

          // 適用対象の範囲（単一 IRange）
          // ※ Monaco は CompletionItemRanges.insert.startColumn !== replace.startColumn の場合
          // isInvalid = true として全破棄するため、必ず単一の IRange を使用する
          const targetRange = hasSelection
            ? {
                startLineNumber: selection.startLineNumber,
                startColumn: selection.startColumn,
                endLineNumber: selection.endLineNumber,
                endColumn: selection.endColumn,
              }
            : {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: position.column,
                endColumn: position.column,
              };

          const suggestions: any[] = [
            {
              label: '……',
              kind: monaco.languages.CompletionItemKind.Text,
              insertText: '……',
              filterText: hasSelection
                ? `${selectedText} …… ... さんてん リーダー`
                : '…… ... さんてん リーダー',
              detail: '三点リーダー（2倍角）',
              documentation: '小説用三点リーダー（……）を挿入します。',
              range: targetRange,
              sortText: '01_ellipsis',
            },
            {
              label: '――',
              kind: monaco.languages.CompletionItemKind.Text,
              insertText: '――',
              filterText: hasSelection
                ? `${selectedText} ―― -- ダッシュ だっしゅ`
                : '―― -- ダッシュ だっしゅ',
              detail: 'ダッシュ（2倍角）',
              documentation: '小説用ダッシュ（――）を挿入します。',
              range: targetRange,
              sortText: '02_dash',
            },
            (() => {
              const rubySnippet = createRubySnippet(selectedText);
              return {
                label: rubySnippet.label,
                kind: monaco.languages.CompletionItemKind.Snippet,
                insertText: rubySnippet.insertText,
                insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                filterText: rubySnippet.filterText,
                detail: rubySnippet.detail,
                documentation: rubySnippet.documentation,
                range: targetRange,
                sortText: rubySnippet.sortText,
              };
            })(),
            (() => {
              const boutenSnippet = createBoutenSnippet(selectedText);
              return {
                label: boutenSnippet.label,
                kind: monaco.languages.CompletionItemKind.Snippet,
                insertText: boutenSnippet.insertText,
                insertTextRules: monaco.languages.CompletionItemInsertTextRule.InsertAsSnippet,
                filterText: boutenSnippet.filterText,
                detail: boutenSnippet.detail,
                documentation: boutenSnippet.documentation,
                range: targetRange,
                sortText: boutenSnippet.sortText,
              };
            })(),
          ];

          // 閉じ括弧の補完ロジック（tauri-plugin-novelaid-ruby 一元管理定義を使用）
          const textBefore = model.getValueInRange({
            startLineNumber: 1,
            startColumn: 1,
            endLineNumber: position.lineNumber,
            endColumn: position.column,
          });
          const textAfter = model.getValueInRange({
            startLineNumber: position.lineNumber,
            startColumn: position.column,
            endLineNumber: model.getLineCount(),
            endColumn: model.getLineMaxColumn(model.getLineCount()),
          });

          const bracketPairs = NOVEL_BRACKET_PAIRS;

          for (const pair of bracketPairs) {
            const lastOpenIdx = textBefore.lastIndexOf(pair.open);
            const lastCloseIdx = textBefore.lastIndexOf(pair.close);

            if (lastOpenIdx > lastCloseIdx) {
              const nextOpenIdx = textAfter.indexOf(pair.open);
              const nextCloseIdx = textAfter.indexOf(pair.close);

              if (
                nextCloseIdx === -1 ||
                (nextOpenIdx !== -1 && nextCloseIdx > nextOpenIdx)
              ) {
                suggestions.push({
                  label: pair.close,
                  kind: monaco.languages.CompletionItemKind.Text,
                  insertText: pair.close,
                  detail: pair.label,
                  range: targetRange,
                  sortText: '05_close_bracket',
                });
              }
            }
          }

          return { suggestions };
        },
      });
    });

    // 5. 小説・マークダウン共通のメタデータ補完（登場人物・場所等：ルビ付き対応）
    ['novel', 'markdown'].forEach((lang) => {
      monaco.languages.registerCompletionItemProvider(lang, {
        provideCompletionItems: (model: any, position: any) => {
          const metaEntries: Array<{
            name: string;
            rubyText: string;
            reading?: string;
            type: 'character' | 'location';
            isPart?: boolean;
          }> = (window as any).__novelaid_metadata_completions || [];

          if (!metaEntries.length) return { suggestions: [] };

          // アクティブなエディターから選択範囲および選択テキストを取得
          const activeEditor = monaco.editor
            .getEditors()
            .find((ed: any) => ed.getModel() === model);
          const selection = activeEditor?.getSelection();
          const hasSelection = !!(selection && !selection.isEmpty());
          const selectedText = hasSelection ? model.getValueInRange(selection) : '';

          // 適用対象の範囲（単一 IRange）
          const targetRange = hasSelection
            ? {
                startLineNumber: selection.startLineNumber,
                startColumn: selection.startColumn,
                endLineNumber: selection.endLineNumber,
                endColumn: selection.endColumn,
              }
            : {
                startLineNumber: position.lineNumber,
                endLineNumber: position.lineNumber,
                startColumn: position.column,
                endColumn: position.column,
              };

          // 選択テキストがある場合は filterText 先頭に付与して完全一致スコアを獲得
          const prefixFilter = selectedText ? `${selectedText} ` : '';

          const suggestions = metaEntries.map((entry) => {
            const isChara = entry.type === 'character';
            const detailLabel = isChara
              ? entry.isPart
                ? '登場人物（姓名・一部）'
                : '登場人物（ルビ付き）'
              : entry.isPart
                ? '地名・舞台（一部）'
                : '地名・舞台（ルビ付き）';

            // 検索キーワード: 選択テキスト + 親文字 + 読み + ルビ表記
            const searchTerms = [
              entry.name,
              entry.reading || '',
              entry.rubyText,
            ].filter(Boolean).join(' ');

            return {
              label: entry.rubyText,
              kind: isChara
                ? monaco.languages.CompletionItemKind.User
                : monaco.languages.CompletionItemKind.Class,
              insertText: entry.rubyText,
              detail: detailLabel,
              documentation: `【${detailLabel}】\n親文字: ${entry.name}\n読み: ${entry.reading || 'なし'}\n挿入記法: ${entry.rubyText}`,
              filterText: `${prefixFilter}${searchTerms}`,
              range: targetRange,
              sortText: entry.isPart ? '07_entity_part' : '06_entity_full',
            };
          });

          return { suggestions };
        },
      });
    });
  }

  /**
   * 指定記号で選択領域を囲みます
   */
  public static wrapSelection(
    editor: any,
    prefix: string,
    suffix: string,
    label: string = 'wrap-action',
  ) {
    const selection = editor.getSelection();
    const model = editor.getModel();
    if (!selection || !model) return;

    const text = model.getValueInRange(selection);
    const range = {
      startLineNumber: selection.startLineNumber,
      startColumn: selection.startColumn,
      endLineNumber: selection.endLineNumber,
      endColumn: selection.endColumn,
    };

    const newText = `${prefix}${text}${suffix}`;
    const op = {
      identifier: { major: 1, minor: 1 },
      range,
      text: newText,
      forceMoveMarkers: true,
    };

    editor.executeEdits(label, [op]);

    if (text === '') {
      const newColumn = selection.startColumn + prefix.length;
      editor.setPosition({
        lineNumber: selection.startLineNumber,
        column: newColumn,
      });
    }
  }

  /**
   * 選択範囲のテキストを変換関数で置換します（未選択時は何もしない）
   */
  public static replaceSelection(
    editor: any,
    transform: (selectedText: string) => string,
    label: string = 'transform-selection',
  ) {
    const selection = editor.getSelection();
    const model = editor.getModel();
    if (!selection || selection.isEmpty() || !model) return;

    const text = model.getValueInRange(selection);
    if (!text) return;

    const converted = transform(text);
    if (converted === text) return;

    const range = {
      startLineNumber: selection.startLineNumber,
      startColumn: selection.startColumn,
      endLineNumber: selection.endLineNumber,
      endColumn: selection.endColumn,
    };

    editor.executeEdits(label, [
      {
        identifier: { major: 1, minor: 1 },
        range,
        text: converted,
        forceMoveMarkers: true,
      },
    ]);
  }

  /**
   * カーソル位置に単語を挿入します（選択範囲を上書き）
   */
  public static insertWord(
    editor: any,
    word: string,
    label: string = 'insert-word',
  ) {
    const selection = editor.getSelection();
    if (!selection) return;

    const op = {
      identifier: { major: 1, minor: 1 },
      range: selection,
      text: word,
      forceMoveMarkers: true,
    };
    editor.executeEdits(label, [op]);
  }

  /**
   * エディターインスタンスごとの設定・コンテキストメニューアクションを適用します
   */
  public static setupEditorInstance(
    editor: any,
    monaco: Monaco,
    docType: string,
    callbacks: {
      onOpenRubyDialog: (selectedText: string) => void;
    }
  ) {
    const isNovel = docType === 'novel';
    const isMarkdown = docType === 'markdown';

    if (isNovel || isMarkdown) {
      // ルビを振る
      editor.addAction({
        id: 'insert-ruby',
        label: 'ルビを振る',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyR],
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1.5,
        run: () => {
          const selection = editor.getSelection();
          const model = editor.getModel();
          if (selection && model) {
            const text = model.getValueInRange(selection);
            if (text) {
              callbacks.onOpenRubyDialog(text);
            }
          }
        },
      });

      // 傍点を振る
      editor.addAction({
        id: 'insert-bouten',
        label: '傍点を振る',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.KeyB],
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1.6,
        run: () => this.wrapSelection(editor, '《《', '》》', 'insert-bouten'),
      });

      // 「」を追加
      editor.addAction({
        id: 'insert-corner-brackets',
        label: '「」を追加',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyCode.BracketLeft],
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1.7,
        run: () => this.wrapSelection(editor, '「', '」', 'insert-corner-brackets'),
      });

      // 『』を追加
      editor.addAction({
        id: 'insert-corner-brackets2',
        label: '『』を追加',
        keybindings: [monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.BracketLeft],
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 1.8,
        run: () => this.wrapSelection(editor, '『', '』', 'insert-corner-brackets2'),
      });

      // ―― を追加
      editor.addAction({
        id: 'insert-dash',
        label: '―― を追加',
        keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.Minus],
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 2.1,
        run: () => this.insertWord(editor, '――', 'insert-dash'),
      });

      // …… を追加
      editor.addAction({
        id: 'insert-ellipsis',
        label: '…… を追加',
        keybindings: [monaco.KeyMod.Alt | monaco.KeyCode.Period],
        contextMenuGroupId: 'navigation',
        contextMenuOrder: 2.2,
        run: () => this.insertWord(editor, '……', 'insert-ellipsis'),
      });

      // --- 選択文字の相互変換メニュー（全角／半角・漢数字） ---
      editor.addAction({
        id: 'convert-to-full-width',
        label: '選択文字を全角に変換（英数字・記号・空白）',
        precondition: 'editorHasSelection',
        contextMenuGroupId: '2_conversion',
        contextMenuOrder: 1.1,
        run: () => this.replaceSelection(editor, toFullWidth, 'convert-to-full-width'),
      });

      editor.addAction({
        id: 'convert-to-half-width',
        label: '選択文字を半角に変換（英数字・記号・パイプ）',
        precondition: 'editorHasSelection',
        contextMenuGroupId: '2_conversion',
        contextMenuOrder: 1.2,
        run: () => this.replaceSelection(editor, toHalfWidth, 'convert-to-half-width'),
      });

      editor.addAction({
        id: 'convert-arabic-to-kanji',
        label: '選択文字のアラビア数字を漢数字に変換',
        precondition: 'editorHasSelection',
        contextMenuGroupId: '2_conversion',
        contextMenuOrder: 1.3,
        run: () => this.replaceSelection(editor, arabicToKanjiPositional, 'convert-arabic-to-kanji'),
      });

      editor.addAction({
        id: 'convert-kanji-to-arabic-full',
        label: '選択文字の漢数字を全角数字に変換',
        precondition: 'editorHasSelection',
        contextMenuGroupId: '2_conversion',
        contextMenuOrder: 1.4,
        run: () =>
          this.replaceSelection(
            editor,
            (s) => kanjiToArabic(s, 'full'),
            'convert-kanji-to-arabic-full'
          ),
      });

      editor.addAction({
        id: 'convert-kanji-to-arabic-half',
        label: '選択文字の漢数字を半角数字に変換',
        precondition: 'editorHasSelection',
        contextMenuGroupId: '2_conversion',
        contextMenuOrder: 1.5,
        run: () =>
          this.replaceSelection(
            editor,
            (s) => kanjiToArabic(s, 'half'),
            'convert-kanji-to-arabic-half'
          ),
      });
    }
  }

  /**
   * エディターのデコレーション（全角スペース可視化、ルビ・傍点ホバー）を生成します
   */
  public static getEditorDecorations(model: any): any[] {
    const newDecorations: any[] = [];
    const text = model.getValue();

    // 1. 全角スペースの可視化（novelaid-ruby の FULL_WIDTH_SPACE パターン使用）
    const regex = new RegExp(NOVEL_PATTERNS.FULL_WIDTH_SPACE.source, 'g');
    let match;
    while ((match = regex.exec(text)) !== null) {
      const startPos = model.getPositionAt(match.index);
      const endPos = model.getPositionAt(match.index + 1);
      newDecorations.push({
        range: {
          startLineNumber: startPos.lineNumber,
          startColumn: startPos.column,
          endLineNumber: endPos.lineNumber,
          endColumn: endPos.column,
        },
        options: {
          inlineClassName: 'monaco-full-width-space',
          stickiness: 1, // TrackedRangeStickiness.NeverGrowsWhenTypingAtEdges
        },
      });
    }

    // 2. ルビのハイライト (マークダウンと小説両方)
    const usedRanges: { start: number; end: number }[] = [];
    const rubyPipePattern = new RegExp(NOVEL_PATTERNS.RUBY_WITH_PIPE.source, 'g');
    let rubyMatch;
    while ((rubyMatch = rubyPipePattern.exec(text)) !== null) {
      const startPos = model.getPositionAt(rubyMatch.index);
      const endPos = model.getPositionAt(rubyMatch.index + rubyMatch[0].length);
      usedRanges.push({ start: rubyMatch.index, end: rubyMatch.index + rubyMatch[0].length });
      newDecorations.push({
        range: {
          startLineNumber: startPos.lineNumber,
          startColumn: startPos.column,
          endLineNumber: endPos.lineNumber,
          endColumn: endPos.column,
        },
        options: {
          hoverMessage: { value: 'ルビ記法: `' + rubyMatch[0] + '`' },
        },
      });
    }

    // 3. 傍点のハイライト
    const boutenPattern = new RegExp(NOVEL_PATTERNS.BOUTEN.source, 'g');
    let boutenMatch;
    while ((boutenMatch = boutenPattern.exec(text)) !== null) {
      const startPos = model.getPositionAt(boutenMatch.index);
      const endPos = model.getPositionAt(boutenMatch.index + boutenMatch[0].length);
      newDecorations.push({
        range: {
          startLineNumber: startPos.lineNumber,
          startColumn: startPos.column,
          endLineNumber: endPos.lineNumber,
          endColumn: endPos.column,
        },
        options: {
          hoverMessage: { value: '傍点記法: `' + boutenMatch[0] + '`' },
        },
      });
    }

    return newDecorations;
  }
}
