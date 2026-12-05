# 第66回：GitHub Pages デプロイ失敗の謎解き —— Artifacts API の結果整合性と 2 ジョブ分離

こんにちは！ 小説執筆用エディター **`novelaide`** の開発メイキング連載第66回です。

前回の第65回記事をリポジトリへプッシュした直後、公式ドキュメントサイトを公開している GitHub Actions のワークフロー（`pages.yml`）がエラーで停止しました。一見すると「ビルドやアップロードに失敗したのでは？」と思えるエラーメッセージでしたが、ログを 1 行ずつ追っていくと、**クラウド API 特有の「結果整合性（レースコンディション）」**という意外な原因が浮かび上がりました。

---

## 1. 発生したエラーと入力したプロンプト

GitHub Actions の `Deploy to GitHub Pages` ステップで発生したエラーは以下のとおりです。

> `/plan github actionsでエラーが出ています。まず、原因を調査してください。`  
> `Error: No artifacts named "github-pages" were found for this workflow run. Ensure artifacts are uploaded with actions/upload-artifact@v4 or later.`

メッセージだけを見ると「`github-pages` という名前のアーティファクトがアップロードされていない」ように見えます。そこで `gh` CLI を使って失敗した実行ログ全体を取得し、各ステップのタイムスタンプを確認しました。

---

## 2. ログから見えた意外な真相（わずか 0.5 秒の罠）

ログを精査すると、Jekyll による HTML 生成も、アーティファクトのアップロードも **どちらも 100% 成功していた** ことが分かりました。

```text
03:43:45.014Z  [Build with Jekyll]       done in 1.747 seconds.（第65回含む全HTML生成成功）
03:43:47.111Z  [Upload artifact]         Artifact github-pages has been successfully uploaded!
                                         Final size is 16520029 bytes. Artifact ID is 15914010285
03:43:47.127Z  [Upload artifact]         完了
03:43:47.134Z  [Deploy to GitHub Pages]  開始（アップロード完了からわずか 7ms 後）
03:43:47.455Z  [Deploy to GitHub Pages]  Fetching artifact metadata for "github-pages"
03:43:47.666Z  [Deploy to GitHub Pages]  Found 0 artifact(s)  <-- ここでエラー！
```

犯人は **単一ジョブ内での直列実行** でした。

従来の `.github/workflows/pages.yml` は、1 つの `deploy` ジョブの中で「ビルド → アップロード → デプロイ」を連続実行していました。そのため、アップロード完了から **わずか 0.5 秒後** に `deploy-pages` が GitHub Artifacts API を照会してしまい、GitHub 側のメタデータ反映（結果整合性）が追いつかず `Found 0 artifact(s)` が返ってきていたのです。

さらにログ末尾には、使用していた古いアクションバージョン（`checkout@v4` / `configure-pages@v4` / `upload-pages-artifact@v3` / `deploy-pages@v4`）に対する **Node.js 20 非推奨警告** も出力されていました。

---

## 3. 恒久対策：`build` / `deploy` 2 ジョブ分離と最新アクション移行

GitHub Pages 公式が推奨するアーキテクチャに合わせ、ワークフローを 2 つのジョブへ分離しました。

```mermaid
flowchart LR
  subgraph BuildJob["build ジョブ"]
    B1["actions/checkout@v7"] --> B2["actions/configure-pages@v6"]
    B2 --> B3["docs/ + making/notes/ マージ"]
    B3 --> B4["actions/jekyll-build-pages@v1"]
    B4 --> B5["actions/upload-pages-artifact@v5"]
  end

  subgraph DeployJob["deploy ジョブ (needs: build)"]
    D1["actions/deploy-pages@v5"]
  end

  BuildJob -->|"ジョブ切替・ランナー起動で自然な待機時間"| DeployJob
```

### この構成による 3 つのメリット
1. **結果整合性エラーの根本回避**：`build` ジョブ完了後に別ランナーで `deploy` ジョブが起動する間に数秒の自然なバッファが入るため、アップロード直後の空振り参照が起きなくなります。
2. **デプロイ単体の再実行が可能**：万一 GitHub Pages API 側の一時障害でデプロイだけ失敗しても、Jekyll ビルドをやり直さず `deploy` ジョブだけをリトライできます。
3. **Node.js 24 ランナー完全対応**：各アクションを最新メジャーバージョン（`checkout@v7`・`configure-pages@v6`・`upload-pages-artifact@v5`・`deploy-pages@v5`）へ更新し、非推奨警告もあわせて解消しました。

---

## 4. まとめ

エラーメッセージの表面だけを鵜呑みにせず、タイムスタンプ単位で実行ログを確認したことで「アップロード失敗ではなく、早すぎる参照による結果整合性エラー」という本質に辿り着くことができました。

* 関連仕様書：[GitHub Pages ドキュメント公開仕様書](../../docs/dev/GitHubPages公開仕様.md)

次回以降も、`novelaide` の機能拡張（`novelaidraw` のエディター補完連携や Tauri ネイティブ保存ダイアログ連携など）を進めていきます。

[← メイキング連載目次に戻る](./index.md)
