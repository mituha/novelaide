import * as novelaidFs from "tauri-plugin-novelaid-fs-api";
import * as novelaidMetadata from "tauri-plugin-novelaid-metadata-api";
import * as novelaidCalibration from "tauri-plugin-novelaid-calibration-api";
import { DirEntry, FileDocument } from "../types/document";

// パス操作ユーティリティの公開
export const {
  basename,
  dirname,
  extname,
  stem,
  joinPath,
  normalizePath,
  isSubPath,
} = novelaidFs;

/**
 * Windows / Unix 共通のパス同一性判定
 * セパレータ（/ vs \）を正規化し、Windows環境を考慮して大文字小文字を無視して比較する
 */
export function isSamePath(p1: string, p2: string): boolean {
  if (!p1 || !p2) return false;
  return normalizePath(p1).toLowerCase() === normalizePath(p2).toLowerCase();
}

/**
 * パスが絶対パスかどうか判定
 */
export function isAbsolute(p: string): boolean {
  if (!p) return false;
  // Windows: C:\, \\, or Unix: /
  return /^[a-zA-Z]:[\\/]|^[\\/]{2}|^\//.test(p);
}

/**
 * 基準ディレクトリからの相対パスを取得
 */
export function getRelativePath(basePath: string, targetPath: string): string {
  if (!basePath || !targetPath) return targetPath;
  const normBase = normalizePath(basePath).replace(/[\/\\]+$/, '');
  const normTarget = normalizePath(targetPath);
  if (normTarget.toLowerCase().startsWith(normBase.toLowerCase())) {
    let rel = normTarget.slice(normBase.length);
    rel = rel.replace(/^[\/\\]+/, '');
    return rel;
  }
  return normTarget;
}

/**
 * 2つのパス間で `../` を含む正確な POSIX 形式の相対パスを計算します。
 * Markdown リンク生成等、兄弟ディレクトリや上位ディレクトリへの参照に使用します。
 */
export function computeRelativePath(fromDir: string, toPath: string): string {
  if (!fromDir || !toPath) return toPath.replace(/\\/g, '/');

  const normFrom = fromDir.replace(/\\/g, '/').replace(/\/+$/, '');
  const normTo = toPath.replace(/\\/g, '/').replace(/\/+$/, '');

  // Windows ドライブレターの抽出・比較（例: "D:"）
  const fromDriveMatch = normFrom.match(/^([a-zA-Z]:)(?:\/(.*))?$/);
  const toDriveMatch = normTo.match(/^([a-zA-Z]:)(?:\/(.*))?$/);

  if (fromDriveMatch || toDriveMatch) {
    if (!fromDriveMatch || !toDriveMatch) {
      return normTo;
    }
    if (fromDriveMatch[1].toLowerCase() !== toDriveMatch[1].toLowerCase()) {
      return normTo;
    }
  }

  const stripRoot = (p: string) => p.replace(/^[a-zA-Z]:/, '').replace(/^\/+/, '');
  const fromParts = stripRoot(normFrom).split('/').filter(Boolean);
  const toParts = stripRoot(normTo).split('/').filter(Boolean);

  // 共通プレフィックス長を算出（Windows互換のため大文字小文字を無視して比較）
  let commonLen = 0;
  const minLen = Math.min(fromParts.length, toParts.length);
  while (
    commonLen < minLen &&
    fromParts[commonLen].toLowerCase() === toParts[commonLen].toLowerCase()
  ) {
    commonLen++;
  }

  const upCount = fromParts.length - commonLen;
  const downParts = toParts.slice(commonLen);
  const relParts = [...Array(upCount).fill('..'), ...downParts];

  return relParts.length > 0 ? relParts.join('/') : '.';
}

/**
 * パス文字列内の `.` および `..` セグメントを正規化します（Windows ドライブレター / POSIX 両対応）。
 */
function collapseDotSegments(rawPath: string): string {
  const normalized = normalizePath(rawPath);
  const driveMatch = normalized.match(/^([a-zA-Z]:)(?:\/(.*))?$/);
  const isUnc = normalized.startsWith('//');

  let prefix = '';
  let rest = normalized;

  if (driveMatch) {
    prefix = `${driveMatch[1]}/`;
    rest = driveMatch[2] || '';
  } else if (isUnc) {
    prefix = '//';
    rest = normalized.slice(2);
  } else if (normalized.startsWith('/')) {
    prefix = '/';
    rest = normalized.slice(1);
  }

  const stack: string[] = [];
  for (const part of rest.split('/')) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (stack.length > 0 && stack[stack.length - 1] !== '..') {
        stack.pop();
      } else if (!prefix) {
        stack.push('..');
      }
    } else {
      stack.push(part);
    }
  }

  if (prefix) {
    return `${prefix}${stack.join('/')}`;
  }
  return stack.join('/') || '.';
}

/**
 * 基準ファイルパスから相対パス（`./` や `../` を含む）を解決し、正規化された絶対パスを返します。
 * 既に絶対パスの場合は `.` / `..` の正規化のみ行います。
 */
export function resolveRelativePath(baseFilePath: string, targetPath: string): string {
  if (!targetPath) return '';
  const cleanedTarget = targetPath.trim();
  if (!cleanedTarget) return '';

  if (isAbsolute(cleanedTarget)) {
    return collapseDotSegments(cleanedTarget);
  }

  if (!baseFilePath) {
    return collapseDotSegments(cleanedTarget);
  }

  const baseDir = dirname(baseFilePath);
  const combined = baseDir ? joinPath(baseDir, cleanedTarget) : cleanedTarget;
  return collapseDotSegments(combined);
}

// ブラウザ環境やプレビュー撮影用のモックデータ
const MOCK_ENTRIES: DirEntry[] = [
  {
    name: "01_プロローグ.md",
    path: "mock/01_プロローグ.md",
    relativePath: "01_プロローグ.md",
    absolutePath: "mock/01_プロローグ.md",
    projectPath: "mock",
    relativeParentDir: "",
    parentDir: "mock",
    baseName: "01_プロローグ.md",
    fileTitle: "01_プロローグ",
    extension: "md",
    isDirectory: false,
    documentType: "novel",
    children: null,
  },
  {
    name: "02_第1章_出会い.md",
    path: "mock/02_第1章_出会い.md",
    relativePath: "02_第1章_出会い.md",
    absolutePath: "mock/02_第1章_出会い.md",
    projectPath: "mock",
    relativeParentDir: "",
    parentDir: "mock",
    baseName: "02_第1章_出会い.md",
    fileTitle: "02_第1章_出会い",
    extension: "md",
    isDirectory: false,
    documentType: "novel",
    children: null,
  },
  {
    name: "03_第2章_旅立ち.md",
    path: "mock/03_第2章_旅立ち.md",
    relativePath: "03_第2章_旅立ち.md",
    absolutePath: "mock/03_第2章_旅立ち.md",
    projectPath: "mock",
    relativeParentDir: "",
    parentDir: "mock",
    baseName: "03_第2章_旅立ち.md",
    fileTitle: "03_第2章_旅立ち",
    extension: "md",
    isDirectory: false,
    documentType: "novel",
    children: null,
  },
  {
    name: "characters",
    path: "mock/characters",
    relativePath: "characters",
    absolutePath: "mock/characters",
    projectPath: "mock",
    relativeParentDir: "",
    parentDir: "mock",
    baseName: "characters",
    fileTitle: "characters",
    extension: "",
    isDirectory: true,
    documentType: "markdown",
    children: [
      {
        name: "主人公_ソラ.md",
        path: "mock/characters/主人公_ソラ.md",
        relativePath: "characters/主人公_ソラ.md",
        absolutePath: "mock/characters/主人公_ソラ.md",
        projectPath: "mock",
        relativeParentDir: "characters",
        parentDir: "mock/characters",
        baseName: "主人公_ソラ.md",
        fileTitle: "主人公_ソラ",
        extension: "md",
        isDirectory: false,
        documentType: "markdown",
        children: null,
      },
      {
        name: "魔女_ルナ.md",
        path: "mock/characters/魔女_ルナ.md",
        relativePath: "characters/魔女_ルナ.md",
        absolutePath: "mock/characters/魔女_ルナ.md",
        projectPath: "mock",
        relativeParentDir: "characters",
        parentDir: "mock/characters",
        baseName: "魔女_ルナ.md",
        fileTitle: "魔女_ルナ",
        extension: "md",
        isDirectory: false,
        documentType: "markdown",
        children: null,
      },
    ],
  },
  {
    name: "settings",
    path: "mock/settings",
    relativePath: "settings",
    absolutePath: "mock/settings",
    projectPath: "mock",
    relativeParentDir: "",
    parentDir: "mock",
    baseName: "settings",
    fileTitle: "settings",
    extension: "",
    isDirectory: true,
    documentType: "markdown",
    children: [
      {
        name: "世界観_帝国史.md",
        path: "mock/settings/世界観_帝国史.md",
        relativePath: "settings/世界観_帝国史.md",
        absolutePath: "mock/settings/世界観_帝国史.md",
        projectPath: "mock",
        relativeParentDir: "settings",
        parentDir: "mock/settings",
        baseName: "世界観_帝国史.md",
        fileTitle: "世界観_帝国史",
        extension: "md",
        isDirectory: false,
        documentType: "markdown",
        children: null,
      },
    ],
  },
  {
    name: "assets",
    path: "mock/assets",
    relativePath: "assets",
    absolutePath: "mock/assets",
    projectPath: "mock",
    relativeParentDir: "",
    parentDir: "mock",
    baseName: "assets",
    fileTitle: "assets",
    extension: "",
    isDirectory: true,
    documentType: "image",
    children: [
      {
        name: "大陸地図.png",
        path: "mock/assets/大陸地図.png",
        relativePath: "assets/大陸地図.png",
        absolutePath: "mock/assets/大陸地図.png",
        projectPath: "mock",
        relativeParentDir: "assets",
        parentDir: "mock/assets",
        baseName: "大陸地図.png",
        fileTitle: "大陸地図",
        extension: "png",
        isDirectory: false,
        documentType: "image",
        children: null,
      },
    ],
  },
];

export const fileService = {
  // パス操作ユーティリティ（novelaid-fs プラグインから標準委譲）
  basename,
  dirname,
  extname,
  stem,
  joinPath,
  normalizePath,
  isSubPath,
  isSamePath,
  isAbsolute,
  getRelativePath,
  computeRelativePath,
  resolveRelativePath,

  // プロジェクトディレクトリの設定
  async setProjectDirectory(path: string | null): Promise<void> {
    try {
      await novelaidFs.setProjectDirectory(path);
    } catch (err) {
      console.warn("setProjectDirectory fallback:", err);
    }
  },

  // 現在のプロジェクトディレクトリの取得
  async getProjectDirectory(): Promise<string | null> {
    try {
      return await novelaidFs.getProjectDirectory();
    } catch {
      return null;
    }
  },

  // フォルダ内のファイル・フォルダ一覧を再帰取得
  async readDirectory(path: string, recursive: boolean = true): Promise<DirEntry[]> {
    try {
      return await novelaidFs.readDirectory(path, recursive);
    } catch (err) {
      // ブラウザ環境やTauri外での実行時はモックを返却
      console.warn("Tauri IPC未接続のためモックデータを表示します:", err);
      return MOCK_ENTRIES;
    }
  },

  // ファイルステータス取得（軽量mtime確認）
  async getDocumentStat(path: string): Promise<novelaidFs.DocumentStat> {
    try {
      return await novelaidFs.getDocumentStat(path);
    } catch (err) {
      console.warn("getDocumentStat fallback:", err);
      return {
        path,
        exists: true,
        mtimeMs: Date.now(),
        size: 0,
      };
    }
  },

  // ファイル読み込み（Tauri バックエンドが安全に確定情報を返すため、無理なフォールバックは完全撤廃）
  async readFile(path: string): Promise<FileDocument> {
    // ブラウザ単体テスト環境向けモックチェック
    if (path.startsWith('mock/')) {
      const found = MOCK_ENTRIES.find(e => e.path === path);
      if (found) {
        return {
          path: found.path,
          relativePath: found.relativePath,
          absolutePath: found.absolutePath,
          projectPath: found.projectPath,
          relativeParentDir: found.relativeParentDir,
          parentDir: found.parentDir,
          baseName: found.baseName,
          fileTitle: found.fileTitle,
          extension: found.extension,
          documentType: found.documentType,
          metadata: {},
          mtimeMs: Date.now(),
          content: `# ${found.fileTitle}`,
        };
      }
    }

    return await novelaidFs.readDocument(path);
  },

  // ファイルバイナリ読み込み
  async readFileBinary(path: string): Promise<Uint8Array | null> {
    try {
      const data = await novelaidFs.readFileBinary(path);
      return new Uint8Array(data);
    } catch (err) {
      console.warn("readFileBinary failed:", err);
      return null;
    }
  },

  // ファイル保存
  async writeFile(path: string, content: string, metadata: any = {}, docInfo?: Partial<FileDocument>): Promise<number> {
    const doc: FileDocument = {
      path,
      relativePath: docInfo?.relativePath || basename(path),
      absolutePath: docInfo?.absolutePath || path,
      projectPath: docInfo?.projectPath || '',
      relativeParentDir: docInfo?.relativeParentDir || '',
      parentDir: docInfo?.parentDir || dirname(path),
      baseName: docInfo?.baseName || basename(path),
      fileTitle: docInfo?.fileTitle || stem(path),
      extension: docInfo?.extension || extname(path),
      content,
      metadata,
      documentType: docInfo?.documentType || "novel",
      mtimeMs: Date.now(),
    };
    return await novelaidFs.writeDocument(doc.absolutePath || path, doc);
  },

  // 新規ファイル作成
  async createFile(path: string, content: string = ""): Promise<void> {
    try {
      await novelaidFs.createFile(path, content);
    } catch (err) {
      console.warn("createFile fallback:", err);
    }
  },

  // 次の新規ファイルを自動推測して作成
  async createNextFile(dirPath: string): Promise<DirEntry> {
    try {
      return await novelaidFs.createNextFile(dirPath);
    } catch (err) {
      console.warn("createNextFile fallback:", err);
      const fileName = "0130_第13話.txt";
      const targetPath = joinPath(dirPath, fileName);
      return {
        name: fileName,
        path: fileName,
        relativePath: fileName,
        absolutePath: targetPath,
        projectPath: dirPath,
        relativeParentDir: "",
        parentDir: dirPath,
        baseName: fileName,
        fileTitle: "0130_第13話",
        extension: "txt",
        isDirectory: false,
        documentType: "novel",
        children: null,
      };
    }
  },

  // 新規フォルダ作成
  async createDirectory(path: string): Promise<void> {
    try {
      await novelaidFs.createDirectory(path);
    } catch (err) {
      console.warn("createDirectory fallback:", err);
    }
  },

  // ファイルまたはフォルダ削除
  async remove(path: string, force: boolean = false): Promise<novelaidFs.RemoveResult> {
    try {
      return await novelaidFs.remove(path, force);
    } catch (err) {
      console.warn("remove fallback:", err);
      return { status: "notFound" };
    }
  },

  // リネーム
  async rename(oldPath: string, newPath: string): Promise<void> {
    try {
      await novelaidFs.rename(oldPath, newPath);
    } catch (err) {
      console.warn("rename fallback:", err);
    }
  },

  // コピー
  async copy(sourcePath: string, targetPath: string): Promise<void> {
    try {
      await novelaidFs.copy(sourcePath, targetPath);
    } catch (err) {
      console.warn("copy fallback:", err);
    }
  },

  // メタデータキャッシュ取得
  async getMetadataCache(): Promise<Record<string, any>> {
    try {
      return await novelaidMetadata.getMetadataCache();
    } catch (err) {
      console.warn("getMetadataCache fallback to fs:", err);
      try {
        return await novelaidFs.getMetadataCache();
      } catch (e) {
        console.warn("getMetadataCache fallback to mock:", e);
        return {
        "mock/characters/主人公_ソラ.md": {
          title: "主人公 ソラ",
          name: "ソラ・アルスター",
          reading: "そら あるすたー",
          role: "主人公",
          gender: "男性",
          age: "17歳",
          tags: ["character", "主人公", "風魔法"],
          summary: "空の彼方から落ちてきた謎の少年。風を操る古代魔法の継承者。",
        },
        "mock/characters/魔女_ルナ.md": {
          title: "星詠みの魔女 ルナ",
          name: "ルナ・シルフィード",
          reading: "るな しるふぃーど",
          role: "ヒロイン / 導き手",
          gender: "女性",
          age: "16歳",
          tags: ["character", "ヒロイン", "星魔法"],
          summary: "星の言葉を聞くことができる静謐な少女。ソラの記憶を探す旅を共にする。",
        },
        "mock/settings/世界観_帝国史.md": {
          title: "アルテリア帝国史",
          tags: ["location", "歴史", "帝国", "世界観"],
          summary: "千年の栄華を誇る軍事大国。近年は禁忌の黒魔術を研究していると噂される。",
        },
        "mock/01_プロローグ.md": {
          title: "01_プロローグ",
          tags: ["plot", "第1章", "プロローグ"],
          summary: "青い空の彼方から漆黒の羽根を持つ鳥が舞い降り、日常が崩壊する導入部。",
        },
      };
      }
    }
  },

  // プロジェクトメタデータの一括スキャン
  async scanProjectMetadata(projectPath: string) {
    try {
      const res = await novelaidMetadata.scanProject(projectPath);
      // メタデータスキャン後に形態素解析エンジン（Lindera）辞書へ自動同期
      await this.syncProjectMetadataToMorphology();
      return res;
    } catch (err) {
      console.warn("scanProjectMetadata failed:", err);
      return null;
    }
  },

  // プロジェクトエンティティ（登場人物・用語）取得
  async getProjectEntities(category?: string) {
    try {
      return await novelaidMetadata.getEntities(category);
    } catch (err) {
      console.warn("getProjectEntities failed:", err);
      return [];
    }
  },

  // 作品固有ルビ辞書取得
  async getProjectRubyDictionary() {
    try {
      return await novelaidMetadata.getRubyDictionary();
    } catch (err) {
      console.warn("getProjectRubyDictionary failed:", err);
      return [];
    }
  },

  // 校正エンジン用プロジェクト知識コンテキスト取得
  async getCalibrationContext() {
    try {
      return await novelaidMetadata.getCalibrationContext();
    } catch (err) {
      console.warn("getCalibrationContext failed:", err);
      return { entities: [], rubyDictionary: [] };
    }
  },

  /**
   * プロジェクトメタデータ（人名・地名・用語・ルビ辞書）を形態素解析エンジン（Lindera）の辞書に動的同期する
   */
  async syncProjectMetadataToMorphology(): Promise<void> {
    try {
      const ctx = await this.getCalibrationContext();
      const entriesMap = new Map<string, novelaidCalibration.ProjectDictionaryEntry>();

      const toKatakana = (s?: string | null): string | null => {
        if (!s) return null;
        const cleaned = s.replace(/[\s　]+/g, "").trim();
        if (!cleaned) return null;
        return cleaned.replace(/[\u3041-\u3096]/g, (ch) =>
          String.fromCharCode(ch.charCodeAt(0) + 0x60)
        );
      };

      const normalizeRawRuby = (s?: string | null): string | undefined => {
        if (!s) return undefined;
        const cleaned = s.trim();
        return cleaned ? cleaned : undefined;
      };

      // 1. エンティティ（人名・地名・用語など）
      if (ctx.entities && Array.isArray(ctx.entities)) {
        for (const entity of ctx.entities) {
          let pos = "名詞,固有名詞,一般,*";
          if (entity.category === "character") {
            pos = "名詞,固有名詞,人名,一般";
          } else if (entity.category === "location") {
            pos = "名詞,固有名詞,地域,一般";
          }

          const reading = toKatakana(entity.reading);
          const ruby = normalizeRawRuby(entity.reading);

          // 代表名
          const name = entity.name?.trim();
          if (name && !entriesMap.has(name)) {
            entriesMap.set(name, {
              surface: name,
              pos,
              reading,
              ruby,
            });
          }

          // 別名・愛称（aliases）
          if (Array.isArray(entity.aliases)) {
            for (const alias of entity.aliases) {
              const trimmedAlias = alias?.trim();
              if (trimmedAlias && !entriesMap.has(trimmedAlias)) {
                entriesMap.set(trimmedAlias, {
                  surface: trimmedAlias,
                  pos,
                  reading: null,
                  ruby: undefined,
                });
              }
            }
          }
        }
      }

      // 2. ルビ辞書（カタカナ等の元表記をそのまま保持）
      if (ctx.rubyDictionary && Array.isArray(ctx.rubyDictionary)) {
        for (const rubyEntry of ctx.rubyDictionary) {
          const surface = rubyEntry.surface?.trim();
          if (!surface) continue;

          const reading = toKatakana(rubyEntry.canonicalRuby);
          const ruby = normalizeRawRuby(rubyEntry.canonicalRuby);

          const existing = entriesMap.get(surface);
          if (existing) {
            // エンティティ側で読み・ルビが未設定ならルビ辞書から補完
            if (!existing.reading && reading) {
              existing.reading = reading;
            }
            if (!existing.ruby && ruby) {
              existing.ruby = ruby;
            }
            continue;
          }

          entriesMap.set(surface, {
            surface,
            pos: "名詞,固有名詞,一般,*",
            reading,
            ruby,
          });
        }
      }

      const entries = Array.from(entriesMap.values());
      await novelaidCalibration.updateProjectDictionary(entries);
      console.log(`[calibration] Synced ${entries.length} project dictionary entries to morphology engine.`);
    } catch (err) {
      console.warn("syncProjectMetadataToMorphology failed:", err);
    }
  },
};
