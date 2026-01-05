import { ipcMain, dialog, app, BrowserWindow } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
const SCHEMA_VERSION = "1.0.0";
const UI_MODE_KEY = "ui_mode";
const SETTINGS_KEY = "settings_json";
const defaultSettings = {
  autoSaveEnabled: true,
  autoSaveDelayMs: 900,
  confirmBeforeDelete: true
};
let currentDb = null;
let currentPath = null;
function getSchemaSql() {
  const appRoot = process.env.APP_ROOT ?? path.join(process.cwd());
  const schemaPath = path.join(appRoot, "electron", "db", "schema.sql");
  return fs.readFileSync(schemaPath, "utf-8");
}
function initializeSchema(db) {
  const schemaSql = getSchemaSql();
  db.exec(schemaSql);
  db.prepare("INSERT OR IGNORE INTO meta(key, value) VALUES(?, ?)").run(
    "schema_version",
    SCHEMA_VERSION
  );
}
function ensureSchemaVersion(db) {
  const metaRow = db.prepare("SELECT name FROM sqlite_master WHERE type = ? AND name = ?").get("table", "meta");
  if (!(metaRow == null ? void 0 : metaRow.name)) {
    initializeSchema(db);
    return;
  }
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get("schema_version");
  if (!(row == null ? void 0 : row.value)) {
    db.prepare("INSERT OR IGNORE INTO meta(key, value) VALUES(?, ?)").run(
      "schema_version",
      SCHEMA_VERSION
    );
    return;
  }
  if (row.value !== SCHEMA_VERSION) {
    throw new Error(`Schema version mismatch: expected ${SCHEMA_VERSION}, got ${row.value}`);
  }
}
function openConnection(dbPath) {
  const db = new Database(dbPath);
  ensureSchemaVersion(db);
  return db;
}
function requireDb() {
  if (!currentDb) {
    throw new Error("Database is not open");
  }
  return currentDb;
}
function nowIso() {
  return (/* @__PURE__ */ new Date()).toISOString();
}
function createDatabase(dbPath) {
  currentDb == null ? void 0 : currentDb.close();
  currentDb = openConnection(dbPath);
  currentPath = dbPath;
  return { dbPath };
}
function openDatabase(dbPath) {
  currentDb == null ? void 0 : currentDb.close();
  currentDb = openConnection(dbPath);
  currentPath = dbPath;
  return { dbPath };
}
function closeDatabase() {
  currentDb == null ? void 0 : currentDb.close();
  currentDb = null;
  currentPath = null;
}
function getCurrentDatabasePath() {
  return currentPath;
}
function getUiMode() {
  const db = requireDb();
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(UI_MODE_KEY);
  return (row == null ? void 0 : row.value) === "viewer" ? "viewer" : "editor";
}
function setUiMode(mode) {
  const db = requireDb();
  db.prepare("INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(UI_MODE_KEY, mode);
}
function normalizeSettings(settings) {
  const delay = Number.isFinite(settings.autoSaveDelayMs) ? settings.autoSaveDelayMs : 900;
  return {
    autoSaveEnabled: Boolean(settings.autoSaveEnabled),
    autoSaveDelayMs: Math.min(5e3, Math.max(400, Math.round(delay))),
    confirmBeforeDelete: Boolean(settings.confirmBeforeDelete)
  };
}
function getSettings() {
  const db = requireDb();
  const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(SETTINGS_KEY);
  if (!(row == null ? void 0 : row.value)) {
    return { ...defaultSettings };
  }
  try {
    const parsed = JSON.parse(row.value);
    return normalizeSettings({ ...defaultSettings, ...parsed });
  } catch (error) {
    return { ...defaultSettings };
  }
}
function updateSettings(patch) {
  const db = requireDb();
  const current = getSettings();
  const next = normalizeSettings({ ...current, ...patch });
  db.prepare("INSERT INTO meta(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(SETTINGS_KEY, JSON.stringify(next));
  return next;
}
function createDocument(input) {
  const db = requireDb();
  const docId = crypto.randomUUID();
  const timestamp = nowIso();
  db.prepare(
    `INSERT INTO documents (
      doc_id, title, description, language, version_major, version_minor,
      created_at, updated_at, author, tags, metadata_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    docId,
    input.title,
    input.description ?? null,
    "ja",
    1,
    0,
    timestamp,
    timestamp,
    null,
    null,
    null
  );
  return { doc_id: docId };
}
function listDocuments() {
  const db = requireDb();
  return db.prepare("SELECT * FROM documents ORDER BY updated_at DESC").all();
}
function getDocument(docId) {
  const db = requireDb();
  const row = db.prepare("SELECT * FROM documents WHERE doc_id = ?").get(docId);
  return row ?? null;
}
function updateDocument(docId, patch) {
  const db = requireDb();
  const existing = getDocument(docId);
  if (!existing) {
    throw new Error("Document not found");
  }
  const nextTitle = patch.title ?? existing.title;
  const nextDescription = patch.description ?? existing.description;
  db.prepare("UPDATE documents SET title = ?, description = ?, updated_at = ? WHERE doc_id = ?").run(
    nextTitle,
    nextDescription,
    nowIso(),
    docId
  );
}
function deleteDocument(docId) {
  const db = requireDb();
  db.prepare("DELETE FROM documents WHERE doc_id = ?").run(docId);
}
function createStep(input) {
  const db = requireDb();
  const stepId = crypto.randomUUID();
  const timestamp = nowIso();
  const nextOrdinal = db.prepare("SELECT COALESCE(MAX(ordinal), -1) + 1 as nextOrdinal FROM steps WHERE doc_id = ?").get(input.doc_id);
  db.prepare(
    `INSERT INTO steps (
      step_id, doc_id, ordinal, title, description, estimated_minutes,
      responsible, preconditions, safety_notes, acceptance_criteria, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    stepId,
    input.doc_id,
    nextOrdinal.nextOrdinal,
    input.title,
    input.description ?? null,
    null,
    null,
    null,
    null,
    null,
    timestamp,
    timestamp
  );
  return { step_id: stepId };
}
function listSteps(docId) {
  const db = requireDb();
  return db.prepare("SELECT * FROM steps WHERE doc_id = ? ORDER BY ordinal ASC").all(docId);
}
function updateStep(stepId, patch) {
  const db = requireDb();
  const existing = db.prepare("SELECT * FROM steps WHERE step_id = ?").get(stepId);
  if (!existing) {
    throw new Error("Step not found");
  }
  const nextTitle = patch.title ?? existing.title;
  const nextDescription = patch.description ?? existing.description;
  const nextOrdinal = patch.ordinal ?? existing.ordinal;
  db.prepare(
    "UPDATE steps SET title = ?, description = ?, ordinal = ?, updated_at = ? WHERE step_id = ?"
  ).run(nextTitle, nextDescription, nextOrdinal, nowIso(), stepId);
}
function deleteStep(stepId) {
  const db = requireDb();
  db.prepare("DELETE FROM steps WHERE step_id = ?").run(stepId);
}
function addImage(input) {
  const db = requireDb();
  const imageId = crypto.randomUUID();
  const timestamp = nowIso();
  const size = input.buffer.length;
  db.prepare(
    `INSERT INTO images (
      image_id, doc_id, filename, mime, width, height, size, sha256, blob, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    imageId,
    input.doc_id,
    input.filename,
    input.mime,
    null,
    null,
    size,
    null,
    input.buffer,
    timestamp,
    timestamp
  );
  return { image_id: imageId, size };
}
function listImages(docId) {
  const db = requireDb();
  return db.prepare(
    "SELECT image_id, doc_id, filename, mime, width, height, size, sha256, created_at, updated_at FROM images WHERE doc_id = ? ORDER BY created_at DESC"
  ).all(docId);
}
function listStepImages(stepId) {
  const db = requireDb();
  return db.prepare(
    `SELECT images.image_id, images.doc_id, images.filename, images.mime, images.width, images.height,
        images.size, images.sha256, images.created_at, images.updated_at,
        step_images.position, step_images.caption
       FROM step_images
       INNER JOIN images ON images.image_id = step_images.image_id
       WHERE step_images.step_id = ?
       ORDER BY step_images.position ASC, images.created_at ASC`
  ).all(stepId);
}
function getImage(imageId) {
  const db = requireDb();
  const row = db.prepare("SELECT * FROM images WHERE image_id = ?").get(imageId);
  if (!row) {
    return null;
  }
  const { blob, ...image } = row;
  return { image, blob };
}
function linkStepImage(input) {
  const db = requireDb();
  const nextPosition = db.prepare("SELECT COALESCE(MAX(position), -1) + 1 as nextPosition FROM step_images WHERE step_id = ?").get(input.step_id);
  db.prepare(
    "INSERT INTO step_images(step_id, image_id, position, caption) VALUES (?, ?, ?, ?)"
  ).run(input.step_id, input.image_id, nextPosition.nextPosition, input.caption ?? null);
}
function unlinkStepImage(input) {
  const db = requireDb();
  db.prepare("DELETE FROM step_images WHERE step_id = ? AND image_id = ?").run(
    input.step_id,
    input.image_id
  );
}
function deleteImage(imageId) {
  const db = requireDb();
  db.prepare("DELETE FROM images WHERE image_id = ?").run(imageId);
}
const LOCK_SUFFIX = ".lock";
const BACKUP_DIR_NAME = ".procedo_backups";
const MAX_BACKUPS = 10;
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
function getLockPath(dbPath) {
  return `${dbPath}${LOCK_SUFFIX}`;
}
async function ensureDbLock(dbPath) {
  const lockPath = getLockPath(dbPath);
  if (fs.existsSync(lockPath)) {
    try {
      const raw = fs.readFileSync(lockPath, "utf-8");
      const payload = JSON.parse(raw);
      if (payload.pid && payload.pid === process.pid) {
        return { ok: true };
      }
    } catch (error) {
    }
    const confirm = await dialog.showMessageBox({
      type: "warning",
      buttons: ["強制解除する", "キャンセル"],
      defaultId: 1,
      cancelId: 1,
      title: "Lock Detected",
      message: "既に別の Procedo がこのファイルを開いています。強制解除しますか？",
      detail: dbPath
    });
    if (confirm.response !== 0) {
      return { ok: false, error: "locked" };
    }
    try {
      fs.unlinkSync(lockPath);
    } catch (error) {
      return { ok: false, error: "failed to remove lock" };
    }
  }
  try {
    const payload = {
      pid: process.pid,
      created_at: (/* @__PURE__ */ new Date()).toISOString()
    };
    fs.writeFileSync(lockPath, JSON.stringify(payload), { encoding: "utf-8", flag: "wx" });
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : "failed to lock" };
  }
}
function releaseDbLock(dbPath) {
  const lockPath = getLockPath(dbPath);
  try {
    if (fs.existsSync(lockPath)) {
      fs.unlinkSync(lockPath);
    }
  } catch (error) {
  }
}
function maybeBackup(dbPath) {
  if (!dbPath) {
    return;
  }
  if (!fs.existsSync(dbPath)) {
    return;
  }
  const backupDir = path.join(path.dirname(dbPath), BACKUP_DIR_NAME);
  try {
    fs.mkdirSync(backupDir, { recursive: true });
  } catch (error) {
    return;
  }
  const ext = path.extname(dbPath);
  const base = path.basename(dbPath, ext);
  const timestamp = (/* @__PURE__ */ new Date()).toISOString().replace(/[:.]/g, "-");
  const backupName = `${base}-${timestamp}${ext || ".prcd"}`;
  const backupPath = path.join(backupDir, backupName);
  try {
    fs.copyFileSync(dbPath, backupPath);
  } catch (error) {
    return;
  }
  try {
    const backups = fs.readdirSync(backupDir).filter((name) => name.startsWith(`${base}-`) && name.endsWith(ext || ".prcd")).map((name) => {
      const full = path.join(backupDir, name);
      const stat = fs.statSync(full);
      return { name, full, mtimeMs: stat.mtimeMs };
    }).sort((a, b) => b.mtimeMs - a.mtimeMs);
    if (backups.length > MAX_BACKUPS) {
      const stale = backups.slice(MAX_BACKUPS);
      for (const item of stale) {
        try {
          fs.unlinkSync(item.full);
        } catch (error) {
        }
      }
    }
  } catch (error) {
  }
}
function registerIpcHandlers() {
  ipcMain.handle("db:create", async () => {
    const result = await dialog.showSaveDialog({
      title: "Create Procedo File",
      defaultPath: path.join(process.cwd(), "procedo.prcd"),
      filters: [{ name: "Procedo File", extensions: ["prcd"] }],
      properties: ["createDirectory"]
    });
    if (result.canceled || !result.filePath) {
      return { ok: false, error: "canceled" };
    }
    if (path.extname(result.filePath).toLowerCase() !== ".prcd") {
      return { ok: false, error: "invalid file type" };
    }
    if (fs.existsSync(result.filePath)) {
      try {
        const stat = fs.statSync(result.filePath);
        if (!stat.isFile()) {
          return { ok: false, error: "invalid file type" };
        }
      } catch (error) {
        return { ok: false, error: "invalid file type" };
      }
      const confirm = await dialog.showMessageBox({
        type: "warning",
        buttons: ["上書きする", "キャンセル"],
        defaultId: 1,
        cancelId: 1,
        title: "Confirm Overwrite",
        message: "既存のファイルを上書きしますか？",
        detail: result.filePath
      });
      if (confirm.response !== 0) {
        return { ok: false, error: "canceled" };
      }
    }
    try {
      const existingPath = getCurrentDatabasePath();
      if (existingPath && existingPath !== result.filePath) {
        releaseDbLock(existingPath);
      }
      const lockResult = await ensureDbLock(result.filePath);
      if (!lockResult.ok) {
        return { ok: false, error: lockResult.error ?? "locked" };
      }
      const { dbPath } = createDatabase(result.filePath);
      const docs = listDocuments();
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || "新規手順書";
        createDocument({ title: baseTitle, description: null });
      }
      return { ok: true, dbPath };
    } catch (error) {
      releaseDbLock(result.filePath);
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("db:open", async () => {
    const result = await dialog.showOpenDialog({
      title: "Open Procedo File",
      defaultPath: process.cwd(),
      filters: [{ name: "Procedo File", extensions: ["prcd"] }],
      properties: ["openFile"]
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, error: "canceled" };
    }
    if (path.extname(result.filePaths[0]).toLowerCase() !== ".prcd") {
      return { ok: false, error: "invalid file type" };
    }
    try {
      const stat = fs.statSync(result.filePaths[0]);
      if (!stat.isFile()) {
        return { ok: false, error: "invalid file type" };
      }
    } catch (error) {
      return { ok: false, error: "invalid file type" };
    }
    try {
      const existingPath = getCurrentDatabasePath();
      if (existingPath && existingPath !== result.filePaths[0]) {
        releaseDbLock(existingPath);
      }
      const lockResult = await ensureDbLock(result.filePaths[0]);
      if (!lockResult.ok) {
        return { ok: false, error: lockResult.error ?? "locked" };
      }
      const { dbPath } = openDatabase(result.filePaths[0]);
      const docs = listDocuments();
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || "新規手順書";
        createDocument({ title: baseTitle, description: null });
      }
      return { ok: true, dbPath };
    } catch (error) {
      releaseDbLock(result.filePaths[0]);
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("db:open_path", async (_event, input) => {
    if (!(input == null ? void 0 : input.path)) {
      return { ok: false, error: "path is required" };
    }
    if (path.extname(input.path).toLowerCase() !== ".prcd") {
      return { ok: false, error: "invalid file type" };
    }
    if (!fs.existsSync(input.path)) {
      return { ok: false, error: "file not found" };
    }
    try {
      const stat = fs.statSync(input.path);
      if (!stat.isFile()) {
        return { ok: false, error: "invalid file type" };
      }
    } catch (error) {
      return { ok: false, error: "invalid file type" };
    }
    try {
      const existingPath = getCurrentDatabasePath();
      if (existingPath && existingPath !== input.path) {
        releaseDbLock(existingPath);
      }
      const lockResult = await ensureDbLock(input.path);
      if (!lockResult.ok) {
        return { ok: false, error: lockResult.error ?? "locked" };
      }
      const { dbPath } = openDatabase(input.path);
      const docs = listDocuments();
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || "新規手順書";
        createDocument({ title: baseTitle, description: null });
      }
      return { ok: true, dbPath };
    } catch (error) {
      releaseDbLock(input.path);
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("ui:get_mode", async () => {
    try {
      return { ok: true, mode: getUiMode() };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("ui:set_mode", async (_event, input) => {
    if (!(input == null ? void 0 : input.mode)) {
      return { ok: false, error: "mode is required" };
    }
    try {
      setUiMode(input.mode);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("settings:get", async () => {
    try {
      const settings = getSettings();
      return { ok: true, settings };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("settings:update", async (_event, input) => {
    if (!(input == null ? void 0 : input.patch)) {
      return { ok: false, error: "patch is required" };
    }
    try {
      const settings = updateSettings(input.patch);
      maybeBackup(getCurrentDatabasePath());
      return { ok: true, settings };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("doc:create", async (_event, input) => {
    var _a;
    if (!((_a = input == null ? void 0 : input.title) == null ? void 0 : _a.trim())) {
      return { ok: false, error: "title is required" };
    }
    try {
      const { doc_id } = createDocument({ title: input.title.trim(), description: input.description });
      maybeBackup(getCurrentDatabasePath());
      return { ok: true, doc_id };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("doc:list", async () => {
    try {
      const docs = listDocuments();
      return { ok: true, docs };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("doc:get", async (_event, input) => {
    if (!(input == null ? void 0 : input.doc_id)) {
      return { ok: false, error: "doc_id is required" };
    }
    try {
      const doc = getDocument(input.doc_id);
      return { ok: true, doc };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle(
    "doc:update",
    async (_event, input) => {
      if (!(input == null ? void 0 : input.doc_id) || !input.patch) {
        return { ok: false, error: "doc_id and patch are required" };
      }
      if (typeof input.patch.title === "string" && input.patch.title.trim() === "") {
        return { ok: false, error: "title is required" };
      }
      try {
        updateDocument(input.doc_id, input.patch);
        maybeBackup(getCurrentDatabasePath());
        return { ok: true };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
      }
    }
  );
  ipcMain.handle("doc:delete", async (_event, input) => {
    if (!(input == null ? void 0 : input.doc_id)) {
      return { ok: false, error: "doc_id is required" };
    }
    try {
      deleteDocument(input.doc_id);
      maybeBackup(getCurrentDatabasePath());
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle(
    "step:create",
    async (_event, input) => {
      var _a;
      if (!(input == null ? void 0 : input.doc_id)) {
        return { ok: false, error: "doc_id is required" };
      }
      if (!((_a = input == null ? void 0 : input.title) == null ? void 0 : _a.trim())) {
        return { ok: false, error: "title is required" };
      }
      try {
        const { step_id } = createStep({
          doc_id: input.doc_id,
          title: input.title.trim(),
          description: input.description
        });
        maybeBackup(getCurrentDatabasePath());
        return { ok: true, step_id };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
      }
    }
  );
  ipcMain.handle("step:list", async (_event, input) => {
    if (!(input == null ? void 0 : input.doc_id)) {
      return { ok: false, error: "doc_id is required" };
    }
    try {
      const steps = listSteps(input.doc_id);
      return { ok: true, steps };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle(
    "step:update",
    async (_event, input) => {
      if (!(input == null ? void 0 : input.step_id) || !input.patch) {
        return { ok: false, error: "step_id and patch are required" };
      }
      if (typeof input.patch.title === "string" && input.patch.title.trim() === "") {
        return { ok: false, error: "title is required" };
      }
      try {
        updateStep(input.step_id, input.patch);
        maybeBackup(getCurrentDatabasePath());
        return { ok: true };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
      }
    }
  );
  ipcMain.handle("step:delete", async (_event, input) => {
    if (!(input == null ? void 0 : input.step_id)) {
      return { ok: false, error: "step_id is required" };
    }
    try {
      deleteStep(input.step_id);
      maybeBackup(getCurrentDatabasePath());
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle(
    "image:add",
    async (_event, input) => {
      if (!(input == null ? void 0 : input.doc_id)) {
        return { ok: false, error: "doc_id is required" };
      }
      if (!(input == null ? void 0 : input.filename) || !(input == null ? void 0 : input.mime) || !(input == null ? void 0 : input.buffer)) {
        return { ok: false, error: "filename, mime, buffer are required" };
      }
      if (!input.mime.startsWith("image/")) {
        return { ok: false, error: "invalid image type" };
      }
      try {
        const data = Buffer.from(new Uint8Array(input.buffer));
        if (data.length === 0) {
          return { ok: false, error: "empty image" };
        }
        if (data.length > MAX_IMAGE_BYTES) {
          return { ok: false, error: "image too large" };
        }
        const { image_id, size } = addImage({
          doc_id: input.doc_id,
          filename: input.filename,
          mime: input.mime,
          buffer: data
        });
        maybeBackup(getCurrentDatabasePath());
        return { ok: true, image_id, size };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
      }
    }
  );
  ipcMain.handle("image:list", async (_event, input) => {
    if (!(input == null ? void 0 : input.doc_id)) {
      return { ok: false, error: "doc_id is required" };
    }
    try {
      const images = listImages(input.doc_id);
      return { ok: true, images };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("step_image:list", async (_event, input) => {
    if (!(input == null ? void 0 : input.step_id)) {
      return { ok: false, error: "step_id is required" };
    }
    try {
      const images = listStepImages(input.step_id);
      return { ok: true, images };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle(
    "step_image:link",
    async (_event, input) => {
      if (!(input == null ? void 0 : input.step_id) || !(input == null ? void 0 : input.image_id)) {
        return { ok: false, error: "step_id and image_id are required" };
      }
      try {
        linkStepImage({ step_id: input.step_id, image_id: input.image_id, caption: input.caption });
        maybeBackup(getCurrentDatabasePath());
        return { ok: true };
      } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
      }
    }
  );
  ipcMain.handle("step_image:unlink", async (_event, input) => {
    if (!(input == null ? void 0 : input.step_id) || !(input == null ? void 0 : input.image_id)) {
      return { ok: false, error: "step_id and image_id are required" };
    }
    try {
      unlinkStepImage({ step_id: input.step_id, image_id: input.image_id });
      maybeBackup(getCurrentDatabasePath());
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("image:get", async (_event, input) => {
    if (!(input == null ? void 0 : input.image_id)) {
      return { ok: false, error: "image_id is required" };
    }
    try {
      const result = getImage(input.image_id);
      if (!result) {
        return { ok: false, error: "image not found" };
      }
      return { ok: true, image: result.image, buffer: result.blob };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
  ipcMain.handle("image:delete", async (_event, input) => {
    if (!(input == null ? void 0 : input.image_id)) {
      return { ok: false, error: "image_id is required" };
    }
    try {
      deleteImage(input.image_id);
      maybeBackup(getCurrentDatabasePath());
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : "unknown error" };
    }
  });
}
const __dirname$1 = path.dirname(fileURLToPath(import.meta.url));
process.env.APP_ROOT = path.join(__dirname$1, "..");
const VITE_DEV_SERVER_URL = process.env["VITE_DEV_SERVER_URL"];
const MAIN_DIST = path.join(process.env.APP_ROOT, "dist-electron");
const RENDERER_DIST = path.join(process.env.APP_ROOT, "dist");
process.env.VITE_PUBLIC = VITE_DEV_SERVER_URL ? path.join(process.env.APP_ROOT, "public") : RENDERER_DIST;
let win;
function createWindow() {
  win = new BrowserWindow({
    icon: path.join(process.env.VITE_PUBLIC, "electron-vite.svg"),
    webPreferences: {
      preload: path.join(__dirname$1, "preload.mjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  if (VITE_DEV_SERVER_URL) {
    win.loadURL(VITE_DEV_SERVER_URL);
  } else {
    win.loadFile(path.join(RENDERER_DIST, "index.html"));
  }
}
app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    const dbPath = getCurrentDatabasePath();
    if (dbPath) {
      releaseDbLock(dbPath);
    }
    closeDatabase();
    app.quit();
    win = null;
  }
});
app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    createWindow();
  }
});
app.on("before-quit", () => {
  const dbPath = getCurrentDatabasePath();
  if (dbPath) {
    releaseDbLock(dbPath);
  }
  closeDatabase();
});
app.whenReady().then(() => {
  registerIpcHandlers();
  createWindow();
});
export {
  MAIN_DIST,
  RENDERER_DIST,
  VITE_DEV_SERVER_URL
};
