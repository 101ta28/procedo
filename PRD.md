# PRD.md — 手順書作成アプリケーション（Electron + SQLite）

> 最終更新: 2025-10-27
> 目的: Electron アプリで手順書（ステップ＋画像）を**単一 SQLite ファイル**で安全かつ効率的に作成・編集・配布することを目的とした製品要求文書（PRD）

---

# 1. 製品概要（概要）

**プロダクト名（仮）**: Procedo（プロセド）
**要旨**: 手順書（保守手順・作業手順・マニュアル等）を作成・編集・配布するデスクトップアプリ。すべてのデータ（メタデータ、手順、画像）は単一の SQLite DB ファイル（`.prcd` 等）に格納する。画像は BLOB として格納し、部分更新・高速検索・トランザクション整合性を確保する。

**ターゲットユーザー**:

* 製造・保守現場の作業担当者
* 品質管理者・安全担当
* 大学・研究所の実験手順管理者
* 現場でオフラインで作業することが多い利用者

---

# 2. 目的（Goal）と成功指標（Success Metrics）

**目的**

1. 単一ファイルで手順書を安全に持ち運べるようにする（配布／バックアップが容易）。
2. 画像を多数含む手順書でも**部分更新（差し替え）**が簡単にできる（全体読み書き不要）。
3. UI/UX は現場で素早く編集・参照できること（最小の学習コスト）。

**成功指標**

* MVP リリース後 3 ヶ月で社内 PoC にて 10 件の手順書を移行し、round-trip（import → edit → export → re-import）が 100% 成功すること。
* 画像 50 枚 × 平均 2MB のドキュメントを読み込み、UI が重大にフリーズしない（応答時間 < 2 秒で主要操作が可能）こと。
* ユーザーテストで「ファイルの持ち運びが楽になった」との肯定回答が 80%以上。

---

# 3. スコープ（MVP と非機能要件）

**MVP（必須）**

* 新規 DB ファイル作成、既存 DB ファイルを開く／保存／名前を付けて保存
* ドキュメント（documents）作成・一覧表示
* ステップ（steps）作成・編集・並べ替え（ドラッグ＆ドロップ）
* 画像追加（ドラッグ＆ドロップ／ファイル選択）・差し替え・削除（BLOB格納）
* ステップと画像の紐付け（順序・キャプション）
* 検索（タイトル・タグ・担当）・簡易フィルタ
* Undo/Redo、ローカル自動保存（自動スナップショット）
* エクスポート（JSON / includeImages optional）・インポート（JSON）
* 基本バリデーション（必須項目、schema_version）
* セキュリティ：Electron 標準の推奨設定（contextIsolation: true 等）

**中期（リリース後の拡張）**

* PDF エクスポート（印刷レイアウト）
* 差分表示・バージョン（doc_versions）・承認ワークフロー
* FTS（全文検索）導入、暗号化（SQLCipher）オプション
* 共同編集（ファイルロック or マージ）

---

# 4. 利用者とペルソナ

* **保守担当 太郎（現場作業者）**: 日常的に手順を参照・更新。オフラインで使う。
* **品質管理 花子（管理者）**: 手順をレビューし承認。変更履歴が必要。
* **技術リード 次郎（開発）**: テンプレート管理、アップデート・マイグレーション担当。

---

# 5. ユーザーストーリー（代表）

1. 「私は現場で使いやすい手順書をすぐ作りたい」 → 新規ドキュメントの作成、ステップ追加、画像添付
2. 「私は一部の図だけ差し替えたい」 → 画像差し替え（画像 BLOB を更新）で完了
3. 「手順書をファイル単位で共有したい」 → `.prcd` をメール/ファイルサーバで配布
4. 「手順書を外部に配布する際は軽くしたい」 → 画像除外の JSON エクスポート or gzip 圧縮で配布
5. 「古い手順に戻したい」 → doc_versions からスナップショット復元（将来機能）

---

# 6. 機能要件（詳細）

## ドキュメント管理

* ドキュメント作成/複製/削除/リネーム
* タグ付け、説明、言語、バージョン番号（major/minor）
* ファイル命名ルールの自動適用（例: `<doc_id>_<title>_v<major>.<minor>.prcd`）

## ステップ編集

* ステップの CRUD、順序付け（ordinal）、プレコンディション、担当、所要時間、安全注意、受入基準
* Markdown 対応（description field は Markdown を許容）
* ステップ内での複数画像参照（position, caption, annotation metadata）

## 画像管理

* 画像追加（複数選択 / ドラッグ＆ドロップ） → Main に buffer で送信、images テーブルへ BLOB 保存
* 画像差し替え・削除（履歴は doc_versions にスナップショット保存）
* サムネイル生成（Main で生成しキャッシュする）
* 画像プロパティ（mime, filename, size, width, height, sha256）を保持
* 画像上に注釈（座標・矩形・コメントを step_images に保存）

## インポート／エクスポート

* JSON エクスポート（includeImages: true/false）: 画像は Base64 に変換して出力（軽量時は false 推奨）
* JSON インポート: AJV によるバリデーション（schema_version の互換性チェック）
* round-trip の検証（エクスポート→インポートで差分なし）

## 検索

* documents.title, steps.title, steps.description, documents.tags に対する検索
* 高速化のためのインデックス（SQLite index / 追加で FTS5）

## バリデーション

* 起動時に meta.schema_version を確認、古い場合はマイグレーション
* 画像サイズチェック（単一・合計）と MIME 検査（マジックバイト）

---

# 7. 非機能要件（NFR）

* **パフォーマンス**: 画像 50 枚 × 2MB のドキュメントを読み込み、主要操作の応答 < 2s（サムネイル表示を含む）
* **信頼性**: DB 操作はトランザクションで行い、途中失敗でデータ破壊しない
* **セキュリティ**: Electron のベストプラクティスを厳守。任意コード実行のリスク排除。
* **可用性**: オフライン動作をサポート（ローカル DB）
* **保守性**: schema_version によるマイグレーションが可能であること

---

# 8. データモデル要約（DDL 抜粋）

（PRD 用要約。詳細は付録に完全 DDL を置く）

```sql
-- meta (schema_version等)
CREATE TABLE meta(key TEXT PRIMARY KEY, value TEXT NOT NULL);

-- documents
CREATE TABLE documents (
  doc_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  language TEXT DEFAULT 'ja',
  version_major INTEGER DEFAULT 1,
  version_minor INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  author TEXT,
  tags TEXT,            -- JSON array string
  metadata_json TEXT
);

-- steps
CREATE TABLE steps (
  step_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL,
  title TEXT NOT NULL,
  description TEXT,
  estimated_minutes INTEGER,
  responsible TEXT,
  preconditions TEXT,
  safety_notes TEXT,
  acceptance_criteria TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(doc_id) REFERENCES documents(doc_id) ON DELETE CASCADE
);

-- images
CREATE TABLE images (
  image_id TEXT PRIMARY KEY,
  doc_id TEXT NOT NULL,
  filename TEXT NOT NULL,
  mime TEXT NOT NULL,
  width INTEGER,
  height INTEGER,
  size INTEGER,
  sha256 TEXT,
  blob BLOB NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY(doc_id) REFERENCES documents(doc_id) ON DELETE CASCADE
);

-- step_images (relation)
CREATE TABLE step_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  step_id TEXT NOT NULL,
  image_id TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  caption TEXT,
  x INTEGER, y INTEGER, width INTEGER, height INTEGER,
  FOREIGN KEY(step_id) REFERENCES steps(step_id) ON DELETE CASCADE,
  FOREIGN KEY(image_id) REFERENCES images(image_id) ON DELETE CASCADE
);
```

---

# 9. IPC（Main ⇄ Renderer）インターフェース一覧（主要）

* `db:create` (args: { path, initialDoc? }) → { ok, dbPath, doc_id? }
* `db:open` (args: { path }) → { ok, docs: [ { doc_id, title, ... } ] }
* `doc:create` (args: { doc }) → { ok, doc_id }
* `doc:list` (args: { filter? }) → { docs }
* `doc:get` (args: { doc_id }) → { doc }
* `doc:update` (args: { doc_id, patch }) → { ok }
* `step:create` / `step:update` / `step:delete` → { ok, step_id }
* `steps:list` (args: { doc_id }) → { steps }
* `image:add` (args: { doc_id, filename, mime, buffer }) → { ok, image_id, size, sha256, width, height }
* `image:get` (args: { image_id }) → { filename, mime, buffer }
* `image:update` / `image:delete` → { ok }
* `step_image:link` / `step_image:unlink` → { ok }
* `export:json` (args: { doc_id, includeImages }) → { ok, pathOrBuffer }
* `import:json` (args: { buffer }) → { ok, doc_id }
* `validate:doc` (args: { doc_id }) → { ok, errors: [] }
* `db:backup` / `db:restore` → { ok, path }

> すべての IPC は Main 側で入力検証を行い、Renderer 側は最小権限で動作すること（`contextIsolation: true`）。

---

# 10. UI/UX（高レベル・ワイヤー概念）

* レイアウト（3カラム）

  * 左: ドキュメント一覧／検索／タグフィルタ
  * 中央: ステップツリー + ステップエディタ（選択時に編集フォーム表示）
  * 右: 画像パネル（サムネイル一覧、ドラッグでステップへドロップ）、選択画像のプレビュー＋アノテーション
* トップバー: 新規・開く・保存・検証・エクスポート・ヘルプ
* モーダル: インポート結果、バリデーションエラー、承認ダイアログ
* 印刷/PDF: 印刷用レイアウト切替ボタン

---

# 11. 受け入れ基準（Acceptance Criteria）

1. DB の新規作成 → ステップ追加 → 画像追加 → 保存 → 再起動 → ファイルを開く の一連操作が成功すること。
2. `export:json(includeImages=true)` → `import:json` の round-trip で、`documents/steps/images` の内容が保持されること（sha256 一致）。
3. 画像差し替え後、画像 BLOB が更新され、参照ステップの表示が更新されること。
4. 画像 50 枚 × 各平均 2MB のファイルを読み込めること（UI 操作で致命的な遅延が生じないこと）。
5. schema_version が一致しない DB を開いた際に、適切なマイグレーション手順またはエラーメッセージが表示されること。

---

# 12. マイルストーン & ロードマップ（例）

* Week 0–2: プロジェクトセットアップ（Electron テンプレ、better-sqlite3）、DB スキーマ実装、IPC 基盤
* Week 3–4: ドキュメント／ステップ CRUD、画像追加（BLOB）実装、基本 UI（3カラム）
* Week 5–6: エクスポート/インポート、バリデーション、サムネイル生成、基本自動保存
* Week 7–8: 検索、インデックス、簡易 PDF、ストレステスト（画像大量）
* Week 9: QA、ユーザーテスト、フィードバック反映、MVP リリース準備

---

# 13. リスクと緩和策

* **大容量画像でメモリ不足** → サムネイル遅延生成と逐次ロード、Main 側でのストリーミング処理により回避。
* **DB ファイルの同時編集問題（同時に複数人が同ファイルを開く）** → 初期は非対応（ファイルロックで警告）、後でロック／マージ戦略を実装。
* **ネイティブモジュールビルド（sharp 等）の安定性** → electron-rebuild を CI に組み込む。代替は pure-JS かブラウザCanvas。
* **脆弱な IPC による攻撃** → 引数検証、最小権限、CSP を厳格化。

---

# 14. 依存関係

* Electron（最新安定）
* better-sqlite3（Main）または sqlite3（選択）
* sharp（サムネイル・画像メタ取得、任意）
* ajv（JSON バリデーション）
* フロントフレームワーク: Vue 3 / React（どちらか選択）
* bundler: Vite（推奨）
* CI: GitHub Actions（ビルド、electron-rebuild のジョブ含む）

---

# 15. テストプラン（概略）

* 単体テスト: DB 操作ラッパー（insert/get/update/delete）
* 結合テスト: Main IPC エンドポイント（mock buffer で画像処理）
* E2E: Electron 起動後の UI 操作（spectron / playwright）で新規作成→保存→再起動→開くの検証
* ストレステスト: 画像大量（50–200 枚）を含むドキュメントのロード／保存時間測定

---

# 16. ドキュメント（付録／出力物）

* PRD.md（本ファイル）
* DB_Schema.sql（DDL とマイグレーションスクリプト）
* IPC_SPEC.md（各 IPC の詳細引数・戻り値）
* JSON_Schema.json（AJV 用の export/import スキーマ）
* UI_Wireframes.pdf（主要画面ワイヤー）
* DEPLOY.md（ビルド・署名・配布手順）

---

# 17. 付録（サンプル JSON スニペットと注意点）

**サンプル export JSON（画像含む） 抜粋**

```json
{
  "schema_version": "1.0.0",
  "doc": {
    "doc_id": "KIT-XXX-001",
    "title": "装置 保守手順",
    "version_major": 1,
    "version_minor": 0,
    "author": "山田太郎"
  },
  "steps": [
    {
      "step_id": "S01",
      "ordinal": 0,
      "title": "電源を切る",
      "description": "主電源をOFFにする。",
      "images": ["img_001"]
    }
  ],
  "images": [
    {
      "image_id": "img_001",
      "filename": "panel_front.jpg",
      "mime": "image/jpeg",
      "size": 234567,
      "sha256": "ab12cd34...",
      "data_base64": "/9j/4AAQSkZJRgABAQ..."
    }
  ]
}
```

**注意点**

* Export の images に Base64 を含めるとファイルサイズが大きくなる。転送時は gzip 圧縮推奨。
* Import の際は `sha256` 検証を行い、破損を検出する。
