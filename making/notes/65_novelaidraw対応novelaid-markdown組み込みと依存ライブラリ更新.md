# 第65回：小説向け図表 `novelaidraw` の組み込みと依存ライブラリの計画的アップデート

こんにちは！ 小説執筆用エディター **`novelaide`** の開発メイキング連載第65回です。

今回は、小説執筆に特化したテキストベース作図ライブラリ **`novelaidraw`** を統合した **`novelaid-markdown@0.8.1`** を `novelaide` へ組み込み、Markdown プレビューと AI チャットの両方で **人物相関図・家系図・間取り図・プロット図** を描画できるようにした過程を記録します。

> **関連シリーズのご案内**  
> 今回組み込んだ **`novelaidraw`** 自体の設計・開発メイキングは、別シリーズとして note で連載しています。パーサーやレイアウトエンジンの詳しい開発経緯に興味がある方は、こちらもあわせてご覧ください！  
> 👉 **[小説執筆者向け作図ライブラリ `novelaidraw` メイキング連載（note）](https://note.com/mituha/n/nf0bfff06fd42)**

---

## 1. 執筆者向けガイド：`novelaide` で描ける小説専用の 4 大図表

これまで `novelaide` の設定資料（Markdown）では Mermaid やレーダーチャート、地図表示が使えましたが、小説執筆の現場では「人物同士の複雑な関係性」「一族の血縁や養子・故人」「ミステリーや室内シーンの間取りとドアの開閉」「複数視点の時系列プロットとアリバイ確認」といった、**小説ならではの表現**を汎用図表ツールだけで綺麗に描くのは大変でした。

そこで誕生した小説専用の作図記法 **`novelaidraw`** を、`novelaide` の Markdown プレビューおよび AI 執筆パートナーのチャット画面にネイティブ統合しました。

### 小説執筆者に寄り添う共通の特徴
* **カクヨム互換のルビ・傍点にネイティブ対応**：人物名や肩書、関係ラベル、吹き出し注釈の中にそのまま `漢字《よみ》` や `《《強調》》` と書けます。
* **共通の吹き出し注釈（`note`）**：どの図表でも特定の人物や部屋に対して補足メモを吹き出しとして添えられます。
* **アプリテーマとの自動連動**：`novelaide` のテーマ（ダーク／ライト／セピア）に合わせて図の配色も自動で切り替わります（図ごとに `theme: sepia` のように個別指定することも可能）。
* **操作ツールバー内蔵**：図の右上に表示されるボタンから、ズーム／パン操作の ON・OFF 切り替え、高解像度 PNG 保存、SVG のクリップボードコピーがワンクリックで行えます。さらにプロット図や人物相関図では **「表示切替」** バーを開いて、元の文章を書き換えずにスイムレーン ↔ シーン図、縦 ↔ 横、人物別 ↔ 場所別などをその場で見比べられます。

### 1-1. 人物相関図（`relation`）
登場人物同士の関係性や勢力・組織グループを整理できます。自然な広がりで見渡せる全方位配置（`organic`）と、上下・左右に揃う階層配置（`layered`）を切り替え可能です。

````markdown
```novelaidraw
---
title: 主要キャラクター相関図
---
relation
leo "神代玲央《かみしろれお》" [role: "主人公"]
luna "ルナ" [role: "ヒロイン"]
enemy "帝国特務隊" [role: "敵対組織"]

leo <--> luna : "絶対の信頼"
enemy -.-> luna : "《《秘密》》の追跡"
note for luna "古代魔導の継承者"
```
````

### 1-2. 家系図（`family`）
長編ファンタジーや歴史・群像劇で混乱しがちな血縁関係を一目で把握できます。通常の婚姻だけでなく、再婚・養子縁組・故人表現など、物語の設定整理に必要な表現に対応しています。

````markdown
```novelaidraw
---
title: アルテミス家 家系図
---
family
king "先代国王" [status: "deceased"]
queen "王妃"
luna "ルナ" [role: "第一王女"]

king = queen
king + queen -> luna
```
````

### 1-3. 間取り図・フロアプラン（`floor`）
ミステリーの現場検証や、室内での立ち位置・動線確認に便利な間取り図をテキストから生成できます。部屋同士の接続、ドアの開閉方向や施錠状態、窓の配置、さらに室内の 9 方位（中央・北・南東など）への家具・人物配置まで記述できます。

````markdown
```novelaidraw
---
title: 秘密研究所の見取り図
---
floor
room study "書斎" [size: "medium"]
room hall "廊下" [size: "small"]
study -- hall [door: "locked"]
item desk "古びた机" in study [pos: "N"]
```
````

### 1-4. プロット図（`plot`）
複数キャラクターの視点や場所ごとの出来事を時系列に並べる **スイムレーン図** と、場面の流れを追う **シーン図** の 2 モードに対応しています。実日付を書くと曜日が自動で補完され、同じ時刻に同一人物が異なる場所へ登場してしまうような **アリバイ矛盾を自動検出して警告表示** する機能も備えています。

````markdown
```novelaidraw
---
title: 第1章 タイムライン
view: swimlane
---
plot
@2026-10-12 09:00
# 図書館での邂逅 [who: leo, luna, where: "中央図書館"]
@2026-10-12 18:30
# 夜の襲撃 [who: leo, enemy, where: "旧市街"]
```
````

> **AI 執筆パートナーとの組み合わせも強力！**  
> チャットで「これまでの登場人物から `novelaidraw` の人物相関図を作って」と頼むだけで、チャット画面上にそのまま相関図が描画されます。

---

## 2. きっかけとなったプロンプトと事前設計

組み込み作業に先立ち、まずは `novelaide` での利用実態から `novelaid-markdown` 側へ求める変更点・改善要望を洗い出しました。

> `/plan novelaidrawをnovelaid-markdownに組み込むにあたって、novelaideでのnovelaid-markdownの使用方法などから変更すべき点や、機能追加、改善要望がないか確認してください。なお、実際の作業は別途行います`

この事前調査により、以下の重要な設計ポイントが明らかになり、`novelaid-markdown@0.8.1` 側で先行して対応が行われました。

* **コードブロック内ルビ・傍点の保護**：`novelaidraw` はルビ・傍点を DSL 内でネイティブに解釈するため、Markdown プリプロセッサがコードブロックの中身を HTML タグへ書き換えないよう保護が必要。
* **強制再マウントと `<pre>` 干渉の解消**：編集やストリーミングのたびに図コンポーネントが再マウントされる問題（`key={currentCode}`）と、`<pre>` ラッパーの CSS 干渉を解消。
* **テーマ 3 種（`light` / `dark` / `sepia`）の完全連動**：`novelaide` の `EffectiveTheme` と `novelaidraw` の `DiagramTheme` を `NovelaidMarkdown` の `theme` prop 経由で同期。
* **Tauri ローカル画像解決（`resolveImageSrc`）**：Electron 版の `nvfs://` ハードコードから脱却し、Tauri の `convertFileSrc` を注入可能にする。
* **AI チャットストリーミング最適化（`isStreaming`）**：ストリーミング中の高頻度更新をデバウンス（600ms）し、エラー表示のチラつきと描画負荷を抑制する。

その後、公開された `novelaid-markdown@0.8.1` を `novelaide` へ組み込むため、以下のプロンプトで計画と実装を進めました。

> `/plan noveladrawを導入したnovelaid-markdownの組み込み(アップデート)を計画してください。また、合わせて npm outdate を確認し依存ライブラリのバージョンアップも検討してください。`

> `順番に細かく仕様の記載、および、コミットをしながら実装を進めてください`

---

## 3. アーキテクチャとホストアプリ連携

`novelaide` 側での新しい連携構成は以下のとおりです。

```mermaid
flowchart LR
  subgraph Host["novelaide (v0.72.0)"]
    Main["main.tsx<br/>(index.css 一元読み込み)"]
    Theme["ThemeContext<br/>(effectiveTheme)"]
    Preview["MarkdownPreview.tsx<br/>(resolveImageSrc: convertFileSrc)"]
    Chat["ChatMessageList.tsx / MessageMarkdown.tsx<br/>(isStreaming 連携)"]
  end

  subgraph Lib["novelaid-markdown (v0.8.1)"]
    Renderer["NovelaidMarkdown"]
    Plugin["NovelaidrawComponent<br/>(動的 import / デバウンス)"]
  end

  subgraph Draw["novelaidraw-react (v0.12.0)"]
    Diagram["NovelaidrawDiagram<br/>(ズーム・パン / PNG・SVG出力)"]
  end

  Theme -->|"theme"| Preview
  Theme -->|"theme"| Chat
  Preview -->|"theme, resolveImageSrc"| Renderer
  Chat -->|"theme, isStreaming"| Renderer
  Renderer --> Plugin
  Plugin -->|"遅延ロード"| Diagram
```

### 実装のハイライト

1. **CSS の一元読み込み（`src/main.tsx`）**：
   これまで `MarkdownPreview.tsx` でのみ読み込んでいた `novelaid-markdown/index.css` を `src/main.tsx` へ移設しました。Markdown プレビューを一度も開かずに AI チャットを先に開いた場合でも、ルビ・傍点や `novelaidraw` 操作ツールバーのスタイルが確実に適用されます。
2. **Tauri 環境でのローカル相対パス画像表示（`MarkdownPreview.tsx`）**：
   `@tauri-apps/api/core` の `convertFileSrc` を使った `resolveImageSrc` コールバックを実装し、Markdown 内の相対パス画像（`![設定画](./images/luna.png)` 等）を `asset://` URL へ変換して表示できるようにしました。
3. **AI チャットのストリーミング連携（`MessageMarkdown.tsx` / `ChatMessageList.tsx`）**：
   応答生成中（`isRespondingNow`）および思考中（`isThinkingNow`）のメッセージに `isStreaming={true}` を渡し、AI が `novelaidraw` コードブロックを出力している最中の再描画デバウンスを有効化しました。

---

## 4. 組み込み時の学び：`optional` な `peerDependencies` と依存ライブラリ更新

今回、段階ごとに `npm run build` を回しながら進めたことで、`novelaid-markdown@0.8.1` の依存変更にも即座に対応できました。

`novelaid-markdown@0.8.1` では、ホスト側の環境を軽く保つために `mermaid` / `@terrastruct/d2` / `maplibre-gl` / `react-map-gl` / `novelaidraw-react` が `peerDependenciesMeta` で `optional: true` に変更されました。その結果、アップデート直後にこれまで暗黙的に入っていたパッケージが自動除外され、`MapComponent` の静的インポート箇所で Vite ビルドエラーが発生しました。

`novelaide` はこれらの拡張描画機能をすべて公式サポートするホストアプリであるため、`package.json` の `dependencies` へ明示的に宣言することで依存関係が透明化され、ビルドもクリーンに通るようになりました。

あわせて実施した `npm outdated` の確認では、すべてを一括更新するのではなくリスク別に切り分けました。

* **今回更新（低リスクなマイナー／パッチ）**：`vite`（`8.3.5` → `8.4.1`）、`@vitejs/plugin-react`（`6.1.2` → `6.3.1`）、`@types/react`（`19.3.0` → `19.3.3`）、`lucide-react`（`1.61.0` → `1.87.0`）、`playwright`（`1.64.1` → `1.65.2`）。特に Vite 8.4.1 への更新でプロダクションビルド時間が大幅に短縮されました。
* **別途慎重に検証（中〜高リスク）**：Rust クレートとの整合性確認が必要な `@tauri-apps/*` 群、4 マイナーバージョン差のある AI 基盤 `@earendil-works/pi-*`（`1.4.0` → `1.8.0`）、メジャー更新の `typescript`（`6.0.3` → `7.0.2`）は無理に混在させず別枠で検証する方針としました。

---

## 5. まとめと次のステップ

今回のアップデート（`v0.72.0`）により、`novelaide` の設定資料プレビューと AI チャットの両方で、ルビ・傍点対応の人物相関図・家系図・間取り図・プロット図をシームレスに扱えるようになりました。

* 関連仕様書：[プレビュー機能およびスプリットビュー仕様](../../docs/dev/プレビュー機能およびスプリットビュー仕様.md)
* ユーザーマニュアル：[設定資料とMarkdown拡張描画の使い方](../../docs/manual/設定資料とMarkdown拡張描画の使い方.md)
* 関連シリーズ：[小説執筆者向け作図ライブラリ `novelaidraw` メイキング連載（note）](https://note.com/mituha/n/nf0bfff06fd42)

次回は、今回の記事公開プッシュ直後に遭遇した **GitHub Pages デプロイ失敗（Artifacts API の結果整合性の罠）の原因究明と 2 ジョブ分離修正** について記録します。

[← メイキング連載目次に戻る](./index.md)
