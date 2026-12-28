import { ExtractedEntityRubies } from '../utils/entityRubyParser';

/** novelaide 共通ドラッグ＆ドロップ用カスタム MIME タイプ */
export const NOVELAID_DRAG_MIME = 'application/x-novelaide-entry';

/** ドラッグ元パネルの種別 */
export type NovelaidDragSource =
  | 'file-explorer'
  | 'metadata-list'
  | 'open-documents'
  | 'search'
  | 'external';

/**
 * 各パネル間でやり取りする共通ドラッグペイロード
 * （既存の FileExplorer / BatchFileSelector との互換フィールドを維持）
 */
export interface NovelaidDragEntry {
  /** 対象ファイルまたはフォルダのパス */
  path: string;
  /** ディレクトリかどうか */
  isDirectory?: boolean;
  /** ファイル名（拡張子あり、例: 勝魚武市.md） */
  name?: string;
  /** ファイルタイトル（拡張子なし、例: 勝魚武市） */
  fileTitle?: string;
  /** メタデータ優先の表示タイトル */
  title?: string;
  /** ドラッグ元パネル種別 */
  source?: NovelaidDragSource;
  /** メタデータカテゴリ（character / location / plot 等） */
  category?: string;
  /** 既知の Frontmatter メタデータ（あれば添付） */
  metadata?: Record<string, any>;
}

/**
 * ドロップ先のコンテキスト情報（エディター・AIチャット・検索欄など任意ターゲット共通）
 */
export interface DropTargetContext {
  /** ドロップ先の種別（'novel' | 'markdown' | 'code' | 'ai-chat' | 'search' 等、将来拡張可能） */
  targetKind: string;
  /** ドロップ先がファイルの場合のパス（相対パス計算に使用・省略可） */
  targetPath?: string;
  /** ドロップ先の親ディレクトリ（省略可） */
  targetParentDir?: string;
  /** プロジェクトルートパス（省略可） */
  projectPath?: string;
}

/**
 * プロバイダーへ渡される解決済みドロップコンテキスト
 */
export interface DropTextContext {
  /** ドラッグ元のエントリ情報 */
  entry: NovelaidDragEntry;
  /** ドロップ先情報 */
  target: DropTargetContext;
  /** ファイル名（拡張子あり） */
  fileName: string;
  /** ファイルタイトル（拡張子なし） */
  fileTitle: string;
  /** 拡張子（小文字・ドットなし、例: 'md', 'png'） */
  extension: string;
  /** 画像ファイルかどうか */
  isImage: boolean;
  /** ドロップ先からの相対パス（POSIX '/' 区切り、計算可能な場合） */
  relativePath?: string;
  /** 解決済みメタデータ（Frontmatter） */
  metadata: Record<string, any>;
  /** 本文1行目から抽出したルビ・分割情報（取得できた場合） */
  extractedRubies: ExtractedEntityRubies | null;
}

/**
 * ドロップ時に選択・挿入可能なテキスト候補
 */
export interface DropTextOption {
  /** 候補識別子 */
  id: string;
  /** ユーザーに表示するラベル（例: 'ルビ付き全体', '姓のみ（ルビ付き）', 'Markdownリンク'） */
  label: string;
  /** 実際に挿入する文字列 */
  insertText: string;
  /** 補助説明（任意） */
  description?: string;
  /** グループカテゴリ（例: 'ルビ・表記', 'リンク', '基本'） */
  category?: string;
  /** 優先度（大きいほど上位に表示・先頭がデフォルト候補） */
  priority: number;
  /** デフォルト候補フラグ */
  isDefault?: boolean;
}

/**
 * 拡張可能なドロップ文字列候補プロバイダー
 */
export interface DropTextProvider {
  /** プロバイダーの一意ID */
  id: string;
  /** 表示名 */
  name: string;
  /** プロバイダー優先度（降順評価） */
  priority: number;
  /** 指定コンテキストに対応するか */
  supports(context: DropTextContext): boolean;
  /** 挿入候補リストを生成 */
  provideDropOptions(context: DropTextContext): Promise<DropTextOption[]> | DropTextOption[];
}
