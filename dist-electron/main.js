import { ipcMain, dialog, app, BrowserWindow } from "electron";
import { fileURLToPath } from "node:url";
import path from "node:path";
import Database from "better-sqlite3";
import crypto from "node:crypto";
import fs from "node:fs";
const SCHEMA_VERSION = "1.0.0";
const UI_MODE_KEY = "ui_mode";
let currentDb = null;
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
  return { dbPath };
}
function openDatabase(dbPath) {
  currentDb == null ? void 0 : currentDb.close();
  currentDb = openConnection(dbPath);
  return { dbPath };
}
function closeDatabase() {
  currentDb == null ? void 0 : currentDb.close();
  currentDb = null;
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
    if (fs.existsSync(result.filePath)) {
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
      const { dbPath } = createDatabase(result.filePath);
      const docs = listDocuments();
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || "新規手順書";
        createDocument({ title: baseTitle, description: null });
      }
      return { ok: true, dbPath };
    } catch (error) {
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
    try {
      const { dbPath } = openDatabase(result.filePaths[0]);
      const docs = listDocuments();
      if (docs.length === 0) {
        const baseTitle = path.basename(dbPath, path.extname(dbPath)) || "新規手順書";
        createDocument({ title: baseTitle, description: null });
      }
      return { ok: true, dbPath };
    } catch (error) {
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
  ipcMain.handle("doc:create", async (_event, input) => {
    var _a;
    if (!((_a = input == null ? void 0 : input.title) == null ? void 0 : _a.trim())) {
      return { ok: false, error: "title is required" };
    }
    try {
      const { doc_id } = createDocument({ title: input.title.trim(), description: input.description });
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
      try {
        updateDocument(input.doc_id, input.patch);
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
      try {
        updateStep(input.step_id, input.patch);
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
      try {
        const data = Buffer.from(new Uint8Array(input.buffer));
        const { image_id, size } = addImage({
          doc_id: input.doc_id,
          filename: input.filename,
          mime: input.mime,
          buffer: data
        });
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
