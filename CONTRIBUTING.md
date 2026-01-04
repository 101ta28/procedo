# Contributing Guide

Procedo への貢献ありがとうございます。以下に開発と投稿のガイドラインを示します。

## 開発環境

- Node.js / bun
- Electron + Vite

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

Electron の Node バージョン差異で起動に失敗する場合は再ビルドします。

```bash
bunx electron-rebuild -f -w better-sqlite3
```

## コーディング規約

- TypeScript / React の既存スタイルに合わせてください
- lint: `bun run lint`

## Issue / PR

- 変更内容の背景と再現手順を明確にしてください
- UI 変更はスクリーンショットがあると助かります
- 小さな PR に分割するとレビューが早くなります
