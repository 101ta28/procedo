# 製品品質の強化（UI/UX・信頼性・設定）

この ExecPlan は「生きた文書」です。`Progress`、`Surprises & Discoveries`、`Decision Log`、`Outcomes & Retrospective` は作業の進行に合わせて常に更新してください。

この計画は `/home/tatsuya/.codex/PLANS.md` に従って維持・更新する必要があります。

## Purpose / Big Picture

Procedo を VSCode・Obsidian・Inkdrop のように「製品として使える体験」に近づけます。ユーザーは、見た目と操作が整った UI で迷わず編集でき、エラーや誤操作時に復旧しやすくなり、さらに好みの設定を保存して自分の作業スタイルに合わせられるようになります。目に見える変化として、設定画面の追加、保存状態やエラーの表示改善、削除や破棄の安全導線、そして UI の密度と読みやすさの向上を提供します。

## Progress

- [x] (2025-03-01T11:30Z) UI/UX・信頼性・設定スコープに合わせて ExecPlan を刷新する。
- [x] (2025-03-01T10:40Z) DB ロックと解除（強制解除含む）を main プロセスに追加する。
- [x] (2025-03-01T10:55Z) 自動バックアップを main 側で実装し、書き込み後にローテーションする。
- [x] (2025-03-01T11:05Z) Editor の入力検証（必須項目/保存可否）を UI に反映する。
- [x] (2025-03-01T11:15Z) 変更破棄（Undo）導線を追加し、最後の保存状態へ戻せるようにする。
- [x] (2025-03-01T12:05Z) 設定の保存/読み込み（meta に保存、UI から編集）を実装する。
- [x] (2025-03-01T12:20Z) UI/UX の磨き込み（設定モーダル、情報階層、読みやすさの改善）を反映する。
- [x] (2025-03-01T12:25Z) 信頼性の磨き込み（削除/解除確認の設定化、エラーの説明強化）を反映する。
- [x] (2025-03-01T13:20Z) UI/UX の再ブラッシュアップとエラーメッセージの自然化を反映する。
- [x] (2025-03-01T14:05Z) エディタ領域の配置を二段構成へ整理し、情報の読みやすさを改善する。
- [x] (2025-03-01T15:00Z) 最近開いたファイルを提示し、クリックで再オープンできる導線を追加する。
- [x] (2025-03-01T16:10Z) 直接パスで開く機能に拡張子/ファイル種別の検証を追加し、誤/悪用を防ぐ。
- [x] (2025-03-01T16:40Z) 画像追加の MIME/サイズ検証と更新系のタイトル検証を追加する。
- [x] (2025-03-01T17:20Z) Viewer のチェックが一時メモであることを明記し、Editor の自動保存オフを強調する。
- [x] (2025-03-01T17:25Z) `.prcd` を開く際のエラーをユーザー向けに翻訳し、拡張子検証を `db:create`/`db:open` にも適用する。
- [x] (2025-03-01T18:10Z) Markdown を GFM 対応に拡張し、リンク/コード/引用/番号付きリストを表示できるようにする。
- [ ] `bun run dev` で設定/保存/削除導線の一連動作を確認する。

## Surprises & Discoveries

まだありません。

## Decision Log

- Decision: ロックは「`.prcd` と同階層の `.lock` ファイル」で管理する。
  Rationale: ユーザーに分かりやすく、復旧時も明示的に扱えるため。
  Date/Author: 2026-01-05 / Codex
- Decision: バックアップは「`.procedo_backups` ディレクトリ」に最大 10 件保持する。
  Rationale: 容量増加を抑えつつ復旧可能性を高めるため。
  Date/Author: 2026-01-05 / Codex
- Decision: ロックは `<dbPath>.lock` に JSON で PID/作成時刻を保存し、自プロセスのロックは再取得不要とする。
  Rationale: 同一プロセスでの再オープン時に不要な解除確認を避けるため。
  Date/Author: 2025-03-01 / Codex
- Decision: バックアップのローテーションは同一ファイル名プレフィックスごとに最大 10 件保持する。
  Rationale: 同じバックアップディレクトリ内で他ファイルの履歴を誤って削除しないため。
  Date/Author: 2025-03-01 / Codex
- Decision: 設定は SQLite の `meta` テーブルに JSON を保存し、ファイルごとに保存する。
  Rationale: 既存の `meta` を活用し、ファイル単位で設定を持たせることで管理を単純化できるため。
  Date/Author: 2025-03-01 / Codex
- Decision: UI は温かみのあるニュートラル + ティールの配色で統一する。
  Rationale: 編集画面の緊張感を下げつつ、操作の重点を色で示せるため。
  Date/Author: 2025-03-01 / Codex
- Decision: 最近開いたファイルはローカルストレージに保存し、空状態で再オープン導線を出す。
  Rationale: アプリ再起動後の導線を軽くし、日常的な作業の開始を短縮するため。
  Date/Author: 2025-03-01 / Codex
- Decision: `db:open_path` は `.prcd` の拡張子とファイル種別の検証を必須とする。
  Rationale: 任意ファイルへのアクセスや誤ったファイル指定を防ぐため。
  Date/Author: 2025-03-01 / Codex
- Decision: `image:add` は MIME とサイズ上限を検証し、空データを拒否する。
  Rationale: 任意データの保存や過大な負荷を避けるため。
  Date/Author: 2025-03-01 / Codex
- Decision: `doc:update` / `step:update` は空タイトルを拒否する。
  Rationale: 不正な入力で UI バリデーションを回避されるのを防ぐため。
  Date/Author: 2025-03-01 / Codex
- Decision: Viewer のチェックは保存されない旨を明記する。
  Rationale: 進捗が保存されると誤解するリスクを減らすため。
  Date/Author: 2025-03-01 / Codex
- Decision: Markdown は自前レンダラーで GFM の主要要素（コードブロック、番号付きリスト、取り消し線、引用、リンク）に対応する。
  Rationale: 依存追加を避けつつ UI の期待値を満たすため。
  Date/Author: 2025-03-01 / Codex

## Outcomes & Retrospective

未完了。

## Context and Orientation

本リポジトリは Electron + React 構成です。DB 操作は `electron/db/index.ts`、IPC は `electron/ipc/index.ts`、起動やクリーンアップは `electron/main.ts` にあります。UI の状態管理と保存導線は `src/App.tsx` に集約されています。`.prcd` は SQLite の単一ファイルで、`better-sqlite3` で同期的に操作しています。設定は `meta` テーブルに JSON を保存する方針で、UI から読み書きします。

この計画で使う用語:
「ロック」は同じ `.prcd` の二重起動を防ぐためのロックファイルです。「バックアップ」は `.prcd` のコピーを一定数保持し復旧可能性を高めることです。「設定」は UI/UX・安全確認・保存挙動に関するユーザー選択値です。「製品品質」は、見た目の整合性、状態の分かりやすさ、誤操作時の安心感、設定の持続性が揃っている状態を指します。

## Plan of Work

まず設定保存の土台を作ります。`electron/db/index.ts` に設定 JSON の読み書きを追加し、`electron/ipc/index.ts` から `settings:get` と `settings:update` を公開します。`electron/preload.ts` と `src/vite-env.d.ts` にも定義を追加し、レンダラーが型安全に設定を取得/更新できるようにします。

次に UI/UX を磨きます。`src/App.tsx` に設定モーダル（画面右上の「設定」ボタンから開く）を追加し、保存/自動保存/確認ダイアログのオンオフや遅延設定を変更できるようにします。見た目の統一感を高めるため、`src/App.css` にモーダル、説明文、グループ化された項目、ステータス表示の改善を追加します。

最後に信頼性の導線を整理します。削除/解除/破棄の確認を設定で制御し、エラー時のメッセージを具体化します。保存不可時は状態を明確に表示し、誤操作のリカバリが視覚的に分かるように整えます。

## Concrete Steps

作業ディレクトリは `/home/tatsuya/procedo` です。

1) 設定保存の土台:
   - `electron/db/index.ts` に `getSettings()` と `updateSettings(patch)` を追加し、`meta` の `settings_json` に JSON を保存する。
   - `electron/ipc/index.ts` に `settings:get` と `settings:update` を追加する。
   - `electron/preload.ts` と `src/vite-env.d.ts` に設定 API を公開する。

2) 設定 UI:
   - `src/App.tsx` に設定モーダルを追加し、設定の読み込みと保存を行う。
   - 設定項目は「自動保存の有効化」「自動保存の遅延」「削除/解除の確認の有効化」を含む。
   - 状態表示（保存不可/設定反映）を UI に反映する。

3) 信頼性の導線:
   - 削除、解除、変更破棄の確認ダイアログは設定で制御する。
   - 失敗時のメッセージをユーザーが理解しやすい文言にする。

## Validation and Acceptance

`bun run dev` を実行し、以下を確認します。
1) 設定画面から自動保存や確認ダイアログの設定を変更し、保存後に再起動しても反映される。
2) 自動保存オフ時は保存状態が明確に表示され、手動保存が必要であることが分かる。
3) 削除/解除/破棄の確認が設定に応じて表示/非表示になる。
4) エラー時のメッセージが具体的で、次の行動が分かる。

## Idempotence and Recovery

ロックファイルが残った場合は強制解除で復旧できるようにします。バックアップは重複して作成されても安全で、古いものから削除されます。Undo は UI の状態を戻すだけで DB 破壊を行わないため、繰り返し実行しても安全です。

## Artifacts and Notes

想定されるロック警告例:
  - “既に別の Procedo がこのファイルを開いています。強制解除しますか？”

## Interfaces and Dependencies

追加する関数（例）:
- `electron/ipc/index.ts`
  - `ensureDbLock(dbPath: string): Promise<{ ok: boolean; error?: string }>`
  - `releaseDbLock(dbPath: string): void`
  - `maybeBackup(dbPath: string): void`
  - `getSettings(): { ok: boolean; settings?: AppSettings; error?: string }`
  - `updateSettings(input: { patch: Partial<AppSettings> }): { ok: boolean; settings?: AppSettings; error?: string }`
  - `db:open_path` (IPC): `dbOpenPath({ path })` で指定パスを直接開く。
 - `electron/db/index.ts`
  - `getSettings(): AppSettings`
  - `updateSettings(patch: Partial<AppSettings>): AppSettings`
 - `src/App.tsx`
  - `AppSettings` を state に保持し、設定モーダルから更新する。

UI で利用する状態:
- `src/App.tsx` の `lastSavedDocRef` / `lastSavedStepRef` を Undo で利用する。

変更メモ: 本 ExecPlan は UI/UX・信頼性・設定の強化にスコープを拡張した。

## Plan Update Notes

2025-03-01: UI/UX・信頼性・設定のスコープに合わせて全体を刷新し、設定保存/設定 UI/信頼性導線に関する作業計画と受け入れ条件を追加した。製品品質向上に焦点を合わせるため。  
2025-03-01: `settings_json` を用いた設定保存方針と関連する IPC/DB インターフェースを明記した。実装の一貫性を保つため。
2025-03-01: 設定保存/設定 UI/確認導線の実装完了を Progress に反映した。実装状況と計画を一致させるため。
2025-03-01: エラーメッセージの言い回しと UI の視認性改善を追加で反映した。製品らしい読みやすさを高めるため。
2025-03-01: エディタの配置を 2 カラム + 2 段構成に整理し、編集と画像の視線移動を減らす変更を追記した。
2025-03-01: 最近開いたファイルの一覧と再オープン導線を追加した。実用性向上のため。
2025-03-01: `db:open_path` の入力検証を追加した。セキュリティと誤操作防止のため。
2025-03-01: 画像 MIME/サイズ検証とタイトル検証を追加した。悪用や破損を防ぐため。
2025-03-01: Viewer と Editor の誤解ポイントに対する注意喚起を追加し、`.prcd` の拡張子検証を強化した。
2025-03-01: Markdown 表示を GFM 対応に拡張した。
