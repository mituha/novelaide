# システム設計 - GitHub Pages ドキュメント公開仕様書

[← 開発仕様書一覧に戻る](./index.md) ｜ [トップポータル](../index.md)


## 1. 概要

本ドキュメントは、小説執筆デスクトップIDE `novelaide`（コードネーム: `novelaid-e`）における、**GitHub Pages を利用した公式ドキュメント・Webサイト公開アーキテクチャ** の設計仕様を定義するものです。

先行プロジェクト（`novelaid-editor`）での運用実績を踏襲しつつ、プロジェクトの「コンテキスト分離の原則（`GEMINI.md`）」を維持しながらメイキング記事（`making/notes/`）をWeb上で一体公開する動的マージアーキテクチャを採用しています。

---

## 2. 公開サイトの構成とURL体系

- **公開URL**: `https://mituha.github.io/novelaide/`
- **Jekyll テーマ**: `jekyll-theme-cayman`

| URL パス | リポジトリ元ソース | 内容 |
| :--- | :--- | :--- |
| `/` | `docs/index.md` | ドキュメントポータルトップ（概要、目次、最新版ダウンロード） |
| `/manual/` | `docs/manual/` | ユーザーマニュアル（基本操作、小説執筆、プレビュー、AI機能等） |
| `/dev/` | `docs/dev/` | 開発者向け仕様書（アーキテクチャ、プラグイン設計、ビルド手順等） |
| `/notes/` | `making/notes/` | メイキング連載記事（note.com 掲載記事のWebアーカイブ） |

---

## 3. コンテキスト分離と動的マージアーキテクチャ

### 3.1 課題と原則
リポジトリ内では以下の原則に従い、フォルダーが物理的に分離されています：
- `docs/` : 将来的にユーザー向けにも公開するドキュメント（マニュアル、仕様書）
- `making/` : システム構築・運用の記録（執筆コンテキストから完全に隔離）

`making/notes/` をリポジトリ内で `docs/` 配下に移動させると、`making-note-writer` スキルや日々の作業ログ記録の運用ルールが崩れてしまいます。

### 3.2 GitHub Actions による動的マージデプロイ
この課題を解決するため、GitHub Actions ワークフロー（`.github/workflows/pages.yml`）内で、ビルド時に一時ディレクトリ `public_site/` を作成し、そこに `docs/` と `making/notes/` を動的にマージしてデプロイします。

```mermaid
flowchart LR
    subgraph LocalRepo ["ローカルリポジトリ (完全分離)"]
        D["docs/<br/>(index.md, manual/, dev/)"]
        M["making/notes/<br/>(連載記事, images/)"]
    end

    subgraph CI ["GitHub Actions (pages.yml)"]
        P["public_site/<br/>├── index.md<br/>├── manual/<br/>├── dev/<br/>└── notes/ (← making/notes)"]
        J["Jekyll Build"]
    end

    subgraph Pages ["GitHub Pages"]
        Web["https://mituha.github.io/novelaide/<br/>├── manual/<br/>├── dev/<br/>└── notes/"]
    end

    D --> P
    M --> P
    P --> J --> Web
```

### 3.3 ワークフロー仕様 (`.github/workflows/pages.yml`)
- **トリガー**:
  - `main` ブランチへのプッシュ時（対象パス: `docs/**`, `making/notes/**`, `.github/workflows/pages.yml`）
  - 手動実行（`workflow_dispatch`）
- **権限**: `pages: write`, `id-token: write`, `contents: read`
- **ジョブ構成（`build` / `deploy` 2 ジョブ分離）**:
  - 単一ジョブ内で `upload-pages-artifact` 直後に `deploy-pages` を実行すると、GitHub Artifacts API の結果整合性（メタデータ反映遅延）により `No artifacts named "github-pages" were found` エラーが発生することがあるため、公式推奨の 2 ジョブ構成（`build` → `needs: build` の `deploy`）を採用しています。
  - デプロイのみ一時障害で失敗した場合でも、`deploy` ジョブ単体の再実行が可能です。
- **アクション**:
  - `build` ジョブ:
    - `actions/checkout@v7`
    - `actions/configure-pages@v6`
    - `actions/jekyll-build-pages@v1`（ソース: `./public_site`）
    - `actions/upload-pages-artifact@v5`
  - `deploy` ジョブ（`needs: build`）:
    - `actions/deploy-pages@v5`

### 3.4 Mermaid ダイアグラムの自動描画仕様
GitHub Pages の標準ビルド環境（Jekyll / Cayman）では、Markdown 内の Mermaid コードブロック（` ```mermaid `）が標準でレンダリングされないため、レイアウトテンプレート（`docs/_layouts/default.html`）に Mermaid.js CDN（v10）を組み込んでいます。
Kramdown が出力する `<pre><code class="language-mermaid">` を動的に `<div class="mermaid">` に置換して SVG ダイアグラムとして描画し、閲覧者のダーク／ライトテーマ設定や手動切替トグルに連動してダイアグラムの配色（`dark` / `default`）が自動追従します。

---

## 4. 初期設定手順（GitHub リポジトリ設定）

GitHub リポジトリ側で GitHub Pages のデプロイ元を Actions に変更する必要があります：

1. リポジトリの **Settings** タブを開く。
2. 左メニューの **Pages** を選択。
3. **Build and deployment** の **Source** を「`Deploy from a branch`」から「**`GitHub Actions`**」に変更。
4. これにより、ワークフローが成功すると自動的に `https://mituha.github.io/novelaide/` に反映されます。


---

[← 開発仕様書一覧に戻る](./index.md) ｜ [トップポータル](../index.md)
