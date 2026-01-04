CREATE TABLE IF NOT EXISTS meta(
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS documents (
  doc_id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  language TEXT DEFAULT 'ja',
  version_major INTEGER DEFAULT 1,
  version_minor INTEGER DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  author TEXT,
  tags TEXT,
  metadata_json TEXT
);

CREATE TABLE IF NOT EXISTS steps (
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

CREATE TABLE IF NOT EXISTS images (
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

CREATE TABLE IF NOT EXISTS step_images (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  step_id TEXT NOT NULL,
  image_id TEXT NOT NULL,
  position INTEGER DEFAULT 0,
  caption TEXT,
  x INTEGER,
  y INTEGER,
  width INTEGER,
  height INTEGER,
  FOREIGN KEY(step_id) REFERENCES steps(step_id) ON DELETE CASCADE,
  FOREIGN KEY(image_id) REFERENCES images(image_id) ON DELETE CASCADE
);
