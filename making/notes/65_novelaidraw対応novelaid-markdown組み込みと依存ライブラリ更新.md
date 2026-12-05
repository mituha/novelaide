# 第65回：小説向け図表 `novelaidraw` の組み込みと依存ライブラリの計画的アップデート

こんにちは！ 小説執筆用エディター **`novelaide`**（コードネーム: `novelaid-e`）の開発メイキング連載第65回です。

今回は、小説執筆者向けのテキストベース作図ライブラリ **`novelaidraw`** を統合した **`novelaid-markdown@0.8.1`** を `novelaide` へ組み込み、Markdown プレビューと AI チャットの両方で人物相関図・家系図・間取り図・プロット図を描画できるようにした過程を記録します。あわせて、`npm outdated` を用いた依存ライブラリの安全なバージョンアップ判断についても解説します。

---

## 1. きっかけとなったプロンプトと事前設計

組み込み作業に先立ち、まずは `novelaide` での利用実態から `novelaid-markdown` 側へ求める変更点・改善要望を洗い出しました。

> `/plan novelaidrawをnovelaid-markdownに組み込むにあたって、novelaideでのnovelaid-markdownの使用方法などから変更すべき点や、機能追加、改善要望がないか確認してください。なお、実際の作業は別途行います`

この事前調査により、以下の重要な設計ポイントが明らかになり、`novelaid-markdown@0.8.1` 側で先行して対応が行われました。

* **コードブロック内ルビ・傍点の保護**: `novelaidraw` はカクヨム互換のルビ・傍点を DSL 内でネイティブに解釈するため、Markdown プリプロセッサがコードブロックの中身を書き換えないよう保護が必要。
* **テーマ 3 種（`light` / `dark` / `sepia`）の完全連動**: `novelaide` の `EffectiveTheme` と `novelaidraw` の `DiagramTheme` は 3 テーマが完全一致しているため、`NovelaidMarkdown` に `theme` prop を設けて連動させる。
* **Tauri ローカル画像解決（`resolveImageSrc`）**: Electron 版の `nvfs://` ハードコードから脱却し、Tauri の `convertFileSrc` を注入可能にする。
* **AI チャットストリーミング最適化（`isStreaming`）**: ストリーミング中の高頻度更新をデバウンスし、エラー表示のチラつきとレイアウト再計算負荷を抑制する。

その後、公開された `novelaid-markdown@0.8.1` を `novelaide` へ組み込むため、以下のプロンプトで計画と実装を進めました。

> `/plan noveladrawを導入したnovelaid-markdownの組み込み(アップデート)を計画してください。また、合わせて npm outdate を確認し依存ライブラリのバージョンアップも検討してください。`

> `順番に細かく仕様の記載、および、コミットをしながら実装を進めてください`

---

## 2. アーキテクチャとホストアプリ連携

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

1. **CSS の一元読み込み（`src/main.tsx`）**:
   これまで `MarkdownPreview.tsx` でのみ読み込んでいた `novelaid-markdown/index.css` を `src/main.tsx` へ移設しました。これにより、Markdown プレビューを一度も開かずに AI チャットを先に開いた場合でも、ルビ・傍点や `novelaidraw` の操作ツールバーのスタイルが確実に適用されます。
2. **Tauri 環境でのローカル相対パス画像表示（`MarkdownPreview.tsx`）**:
   `@tauri-apps/api/core` の `convertFileSrc` を使った `resolveImageSrc` コールバックを実装し、Markdown 内の相対パス画像（`![設定画](./images/luna.png)` 等）を `asset://` URL へ変換して表示できるようにしました。
3. **AI チャットのストリーミング連携（`MessageMarkdown.tsx` / `ChatMessageList.tsx`）**:
   応答生成中（`isRespondingNow`）および思考中（`isThinkingNow`）のメッセージに `isStreaming={true}` を渡すことで、AI が `novelaidraw` コードブロックを出力している最中の再描画デバウンス（600ms）が効くようにしました。

---

## 3. 組み込み時の学び：`optional` な `peerDependencies` とビルド検証

今回、段階ごとに `npm run build` を回しながら進めたことで、興味深い挙動にすぐ気づくことができました。

`novelaid-markdown@0.8.1` では、ホスト側の環境を軽く保つために `mermaid` / `@terrastruct/d2` / `maplibre-gl` / `react-map-gl` / `novelaidraw-react` が `peerDependenciesMeta` で `optional: true` に変更されました。その結果、`novelaid-markdown` をアップデートした直後に、これまで暗黙的に入っていた 159 個のパッケージが自動削除され、`MapComponent` の静的インポート箇所で Vite ビルドエラーが発生しました。

`novelaide` はこれらの拡張描画機能をすべて公式サポートするホストアプリであるため、`novelaide/package.json` の `dependencies` に `novelaidraw-react` とあわせて `mermaid` / `@terrastruct/d2` / `maplibre-gl` / `react-map-gl` を明示的に宣言することで、依存関係が透明化されビルドもクリーンに通るようになりました。

---

## 4. `npm outdated` に基づくリスク別の依存ライブラリ更新

あわせて実施した `npm outdated` の確認では、すべてのパッケージを一括で上げるのではなく、リスク別に切り分けました。

* **今回更新（低リスクなマイナー／パッチ）**: `vite`（`8.3.5` → `8.4.1`）、`@vitejs/plugin-react`（`6.1.2` → `6.3.1`）、`@types/react`（`19.3.0` → `19.3.3`）、`lucide-react`（`1.61.0` → `1.87.0`）、`playwright`（`1.64.1` → `1.65.2`）。特に Vite 8.4.1 への更新でプロダクションビルド時間が大幅に短縮されました。
* **別途慎重に検証（中〜高リスク）**: Rust クレートとの整合性確認が必要な `@tauri-apps/*` 群、4 マイナーバージョン差のある AI 基盤 `@earendil-works/pi-*`（`1.4.0` → `1.8.0`）、およびメジャー更新となる `typescript`（`6.0.3` → `7.0.2`）は無理に混在させず別枠で検証する方針としました。

---

## 5. まとめと次のステップ

今回のアップデート（`v0.72.0`）により、`novelaide` の設定資料プレビューと AI チャットの両方で、ルビ・傍点対応の人物相関図・家系図・間取り図・プロット図をシームレスに扱えるようになりました。

* 関連仕様書: [プレビュー機能およびスプリットビュー仕様](../../docs/dev/プレビュー機能およびスプリットビュー仕様.md)
* ユーザーマニュアル: [設定資料とMarkdown拡張描画の使い方](../../docs/manual/設定資料とMarkdown拡張描画の使い方.md)

今後は、Tauri ネイティブ保存ダイアログと連携した PNG エクスポート機能や、`novelaidraw` が提供する Monaco Editor インテリセンス API との連携・`.nvd` 単体プレビュー対応へと発展させていく予定です。

[← メイキング連載目次に戻る](./index.md)
