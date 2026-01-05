# OSS公開プラン（Procedo）

## 現状まとめ

Procedo は Electron + React + SQLite（better-sqlite3）で動作するデスクトップアプリです。`.prcd` 単一ファイルに手順書・手順・画像（BLOB）を保存し、Editor/Viewer の両モードを備えています。Editor では手順の作成・編集・並び替え、画像添付、Markdown プレビュー、ショートカット、簡易自動保存を提供し、Viewer では進捗/チェック、画像拡大、閲覧導線に最適化しています。

## OSS公開に向けた改善方針

公開後に第三者が迷わず使えるよう、以下を整備します。

1. **リポジトリの基本ドキュメント**  
   README を製品仕様に合わせて刷新し、セットアップ、開発、運用の入口を明確化する。
2. **コミュニティ/運用の明文化**  
   CONTRIBUTING、CODE_OF_CONDUCT、SECURITY、LICENSE を追加する。
3. **Issue/PR の運用整備**  
   Issue テンプレートと PR テンプレートを用意し、再現手順や期待/実際の差分が書きやすい形にする。
4. **開発・配布の補助情報**  
   Electron 依存（better-sqlite3 の rebuild など）を明記し、初回セットアップで詰まらないようにする。

## 実装計画（このファイルの更新と並行で進める）

- [x] README を Procedo 仕様に置き換え、導線を整理する。
- [x] LICENSE を追加する（MIT）。
- [x] CODE_OF_CONDUCT を追加する。
- [x] CONTRIBUTING を追加する（bun 前提）。
- [x] SECURITY を追加する（報告手順と連絡先の明記）。
- [x] .github/ISSUE_TEMPLATE を追加する。
- [x] .github/pull_request_template.md を追加する。

## 進行中メモ

この PLANS.md は実装と同時に更新します。実装が完了した項目はチェックを入れます。
