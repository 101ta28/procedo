# Repository Guidelines

## Project Structure & Module Organization
- `src/`: React + TypeScript の UI。`src/App.tsx` が主要コンポーネントで、`src/main.tsx` がエントリです。
- `electron/`: Electron の main/preload/IPC。`electron/main.ts` が起動点、`electron/preload.ts` が bridge、`electron/ipc/index.ts` がハンドラ集約です。
- `electron/db/`: SQLite のスキーマと操作。`.prcd` は単一 SQLite ファイルです。
- `docs/`: ペルソナや仕様補助（`docs/PERSONAS.md`）。

## Build, Test, and Development Commands
- `bun run dev`: 開発起動（Electron + Vite）。
- `bun run build`: `tsc` → `vite build` → `electron-builder` の順でビルド。
- `bun run preview`: Vite ビルド成果物の確認。
- `bun run lint`: ESLint 実行。

## Coding Style & Naming Conventions
- 既存のコードスタイルに合わせ、ESLint の指摘を優先してください。
- React コンポーネントは `PascalCase`、関数/変数は `camelCase`。
- CSS は `src/App.css` に集約し、既存クラスの命名規則に合わせます。

## UI/UX 方針
- Editor と Viewer は用途が異なるため、UI と操作フローを分けて最適化します。
- Editor: 作成・更新・自動保存・未保存表示の一貫性を重視。
- Viewer: 読みやすさ、Markdown 表示、画像の拡大確認を優先。
 - 画像モーダルは固定サイズでヘッダーを上部に固定し、操作ボタンがスクロールで移動しないようにします。
 - Markdown は GFM の主要機能（テーブル/タスクリスト/コードブロック/引用/取り消し線/リンク）を想定します。

## Testing Guidelines
- 現在はテスト未導入です。追加する場合は `src/` 配下に `*.test.tsx` で配置します。

## Commit & Pull Request Guidelines
- 1行目は簡潔な要約。PR には目的・変更点・動作確認手順を記載。
- UI 変更はスクリーンショット添付を推奨。

## Security & Configuration Tips
- `electron/preload.ts` で公開する API は最小限に保ち、IPC を絞り込みます。
- 依存の再ビルドが必要な場合は `bunx electron-rebuild -f -w better-sqlite3` を使用します。
