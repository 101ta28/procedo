# Procedo

Procedo は、手順書（手順＋画像）を **単一ファイル `.prcd`** に保存して扱うデスクトップアプリです。内部は SQLite で、オフライン環境でも編集・閲覧が可能です。

## 主な機能

- `.prcd` 作成/オープン（内部は SQLite）
- Editor/Viewer のモード切替
- 手順の作成・編集・並び替え
- 画像添付（BLOB 保存）、プレビュー/拡大
- Markdown プレビュー（GFM: テーブル/タスクリスト対応）
- 自動保存（設定でオン/オフ）とショートカット
- 最近開いたファイルの再オープン

## 使い方（開発）

### 前提

- Node.js / bun
- Electron（`package.json` に同梱）

### セットアップ

```bash
bun install
```

### 開発起動

```bash
bun run dev
```

### ビルド

```bash
bun run build
```

## better-sqlite3 の再ビルド

Electron の Node バージョン差異でエラーが出る場合は再ビルドします。

```bash
bunx electron-rebuild -f -w better-sqlite3
```

## リポジトリ構成（抜粋）

- `electron/` - main/preload
- `src/` - React UI
- `electron/db/` - SQLite スキーマと操作
- `EXECPLAN.md` - 実行計画
- `docs/PERSONAS.md` - Editor/Viewer ペルソナ

## ショートカット（Editor）

- `Ctrl/Cmd + S`: 手順書と選択中の手順を保存
- `Ctrl/Cmd + O`: `.prcd` を開く
- `Ctrl/Cmd + Shift + N`: `.prcd` を新規作成
- `Ctrl/Cmd + N`: 新規手順の下書きを作成

## 画像ビューア

- Ctrl + ホイールでズーム
- ドラッグで移動
- `0` でフィット、`1` で実寸

## 公開用情報

- 行動規範: `CODE_OF_CONDUCT.md`
- セキュリティ: `SECURITY.md`
- 貢献ガイド: `CONTRIBUTING.md`
- Issue/PR テンプレート: `.github/`
