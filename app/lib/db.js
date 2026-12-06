/**
 * 数据层 · 每个访客一个独立的 SQLite 文件
 * 空间由 lib/als.js 里的 AsyncLocalStorage 决定（请求进来时绑定 uid）
 */
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const als = require('./als');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data');
const SPACES = path.join(DATA_DIR, 'spaces');
fs.mkdirSync(SPACES, { recursive: true });

const now = () => new Date().toISOString();

const SCHEMA = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS items (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  bvid          TEXT,
  url           TEXT NOT NULL,
  title         TEXT,
  uploader      TEXT,
  duration      INTEGER,
  transcript    TEXT,
  summary       TEXT,
  keypoints     TEXT,
  notes         TEXT,
  topic         TEXT,
  shared_at     TEXT,
  source        TEXT,
  trans_flag    INTEGER,
  value_group_id INTEGER,
  used_at       TEXT,
  deleted       INTEGER DEFAULT 0,
  use_note      TEXT,
  shot_path     TEXT,
  shot_colors   TEXT,
  music_from    INTEGER,
  music_to      INTEGER,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS letters (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  seq           INTEGER,
  title         TEXT,
  body          TEXT NOT NULL,
  refs          TEXT,
  recipient     TEXT,
  sent_at       TEXT,
  scheduled_at  TEXT,
  status        TEXT,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memories (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  kind          TEXT NOT NULL,
  content       TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS value_groups (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  name        TEXT NOT NULL,
  sort        INTEGER DEFAULT 0,
  kind        TEXT,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS item_shots (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  item_id     INTEGER NOT NULL,
  path        TEXT NOT NULL,
  colors      TEXT,
  t           INTEGER,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS group_questions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  group_id    INTEGER NOT NULL,
  title       TEXT,
  url         TEXT,
  created_at  TEXT NOT NULL
);
`;

const DEFAULT_GROUPS = ['内容有用', '视觉有用', '音乐有用'];
const DEFAULT_KINDS = ['content', 'visual', 'music'];

function parseRow(row) {
  if (!row) return null;
  let refs = [];
  try {
    refs = row.refs ? JSON.parse(row.refs) : [];
  } catch {
    refs = [];
  }
  return { ...row, refs };
}

function toArray(v) {
  if (Array.isArray(v)) return v;
  if (!v) return [];
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
}

function buildStore(file) {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);

  const q = {
    itemByBvid: db.prepare('SELECT * FROM items WHERE bvid = ?'),
    itemByUrl: db.prepare('SELECT * FROM items WHERE url = ?'),
    insertItem: db.prepare(`INSERT INTO items (bvid, url, title, uploader, duration, transcript, source, created_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?)`),
    updateItemText: db.prepare('UPDATE items SET transcript = ? WHERE id = ?'),
    updateItemDigest: db.prepare('UPDATE items SET summary = ?, keypoints = ?, notes = ? WHERE id = ?'),
    itemsNeedingDigest: db.prepare('SELECT * FROM items WHERE COALESCE(deleted,0)=0 AND (summary IS NULL OR keypoints IS NULL) ORDER BY created_at DESC'),
    recentItems: db.prepare('SELECT * FROM items WHERE COALESCE(deleted,0)=0 ORDER BY created_at DESC LIMIT ?'),
    liveItems: db.prepare('SELECT * FROM items WHERE COALESCE(deleted,0)=0 ORDER BY created_at DESC'),

    insertLetter: db.prepare('INSERT INTO letters (seq, title, body, refs, created_at) VALUES (?, ?, ?, ?, ?)'),
    latestLetter: db.prepare('SELECT * FROM letters ORDER BY id DESC LIMIT 1'),
    allLetters: db.prepare('SELECT * FROM letters ORDER BY id ASC'),
    sentLetters: db.prepare('SELECT * FROM letters WHERE sent_at IS NOT NULL ORDER BY id ASC'),
    unsent: db.prepare('SELECT * FROM letters WHERE sent_at IS NULL'),
    letterById: db.prepare('SELECT * FROM letters WHERE id = ?'),
    markSent: db.prepare('UPDATE letters SET sent_at = ?, recipient = ? WHERE id = ?'),
    nextSeq: db.prepare('SELECT COALESCE(MAX(seq), 0) + 1 AS n FROM letters'),
    setSchedule: db.prepare('UPDATE letters SET scheduled_at = ?, status = ? WHERE id = ?'),

    addMemory: db.prepare('INSERT INTO memories (kind, content, created_at) VALUES (?, ?, ?)'),
    recentMemories: db.prepare('SELECT * FROM memories ORDER BY id DESC LIMIT ?'),

    getSetting: db.prepare('SELECT value FROM settings WHERE key = ?'),
    setSetting: db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'),

    shareItem: db.prepare('UPDATE items SET shared_at = ? WHERE id = ?'),
    setTopic: db.prepare('UPDATE items SET topic = ? WHERE id = ?'),
    setTransFlag: db.prepare('UPDATE items SET trans_flag = ? WHERE id = ?'),
    clearTranscript: db.prepare('UPDATE items SET transcript = NULL, trans_flag = 0 WHERE id = ?'),
    setUseNote: db.prepare('UPDATE items SET use_note = ? WHERE id = ?'),
    setShot: db.prepare('UPDATE items SET shot_path = ?, shot_colors = ? WHERE id = ?'),
    addShot: db.prepare('INSERT INTO item_shots (item_id, path, colors, t, created_at) VALUES (?, ?, ?, ?, ?)'),
    shotsFor: db.prepare('SELECT * FROM item_shots WHERE item_id = ? ORDER BY id'),
    deleteShot: db.prepare('DELETE FROM item_shots WHERE id = ?'),
    setMusicRange: db.prepare('UPDATE items SET music_from = ?, music_to = ? WHERE id = ?'),
    assignGroup: db.prepare('UPDATE items SET value_group_id = ? WHERE id = ?'),
    markUsed: db.prepare('UPDATE items SET used_at = ? WHERE id = ?'),
    softDelete: db.prepare('UPDATE items SET deleted = 1 WHERE id = ?'),

    addGroup: db.prepare('INSERT INTO value_groups (name, sort, kind, created_at) VALUES (?, ?, ?, ?)'),
    allGroups: db.prepare('SELECT * FROM value_groups ORDER BY sort, id'),
    setGroupKind: db.prepare('UPDATE value_groups SET kind = ? WHERE id = ?'),

    addQuestion: db.prepare('INSERT INTO group_questions (group_id, title, url, created_at) VALUES (?, ?, ?, ?)'),
    questionsByGroup: db.prepare('SELECT * FROM group_questions WHERE group_id = ? ORDER BY id'),
    clearQuestions: db.prepare('DELETE FROM group_questions WHERE group_id = ?'),

    topics: db.prepare(`SELECT COALESCE(topic, '未分类') AS topic, COUNT(*) AS n
                        FROM items WHERE shared_at IS NOT NULL AND COALESCE(deleted,0)=0
                        GROUP BY topic ORDER BY n DESC`),
    sharedItems: db.prepare('SELECT * FROM items WHERE shared_at IS NOT NULL AND COALESCE(deleted,0)=0 ORDER BY shared_at DESC'),
    sharedByTopic: db.prepare(`SELECT * FROM items WHERE shared_at IS NOT NULL AND COALESCE(deleted,0)=0
                               AND (? IS NULL OR topic = ?) ORDER BY shared_at DESC LIMIT ?`),
  };

  // 老数据迁移：单图 → 多图表
  try {
    const legacy = db.prepare('SELECT id, shot_path, shot_colors FROM items WHERE shot_path IS NOT NULL').all();
    for (const it of legacy) {
      const n = db.prepare('SELECT COUNT(*) AS n FROM item_shots WHERE item_id = ?').get(it.id).n;
      if (!n) q.addShot.run(it.id, it.shot_path, it.shot_colors, null, now());
    }
  } catch (e) {
    /* 老库没有 shot 列时忽略 */
  }

  // 新空间先给三个默认分区
  if (db.prepare('SELECT COUNT(*) AS n FROM value_groups').get().n === 0) {
    DEFAULT_GROUPS.forEach((n, i) => q.addGroup.run(n, i + 1, DEFAULT_KINDS[i], now()));
  }

  const material = (i) => {
    if (!i) return null;
    return { ...i, keypoints: toArray(i.keypoints), quotes: toArray(i.notes) };
  };

  return {
    db,
    now,
    raw: db,
    addItem({ bvid, url, title, uploader, duration, transcript, source }) {
      const existing = bvid ? q.itemByBvid.get(bvid) : q.itemByUrl.get(url);
      if (existing) {
        if (transcript && !existing.transcript) {
          q.updateItemText.run(transcript, existing.id);
          return { ...existing, transcript, reused: true };
        }
        return { ...existing, reused: true };
      }
      const info = q.insertItem.run(bvid || null, url, title || null, uploader || null, duration || null, transcript || null, source || 'bili', now());
      return { id: Number(info.lastInsertRowid), bvid, url, title, uploader, duration, transcript };
    },
    saveDigest: (id, { summary, keypoints, notes }) => q.updateItemDigest.run(summary, JSON.stringify(keypoints || []), notes || null, id),
    itemsNeedingDigest: () => q.itemsNeedingDigest.all().map(material),
    recentItems: (n = 6) => q.recentItems.all(n).map(material),
    allItems: () => q.liveItems.all().map(material),

    saveLetter(title, body, refs = []) {
      const seq = q.nextSeq.get().n;
      const info = q.insertLetter.run(seq, title || '', body, JSON.stringify(refs), now());
      return { id: Number(info.lastInsertRowid), seq, title, body, refs };
    },
    latestLetter: () => parseRow(q.latestLetter.get()),
    allLetters: () => q.allLetters.all().map(parseRow),
    sentLetters: () => q.sentLetters.all().map(parseRow),
    unsent: () => q.unsent.all().map(parseRow),
    letterById: (id) => parseRow(q.letterById.get(id)),
    markSent: (id, to) => q.markSent.run(now(), to, id),
    setSchedule: (id, at, status = 'scheduled') => q.setSchedule.run(at, status, id),

    addMemory: (kind, content) => q.addMemory.run(kind, content, now()),
    recentMemories: (n = 5) => q.recentMemories.all(n),

    getSetting: (k) => q.getSetting.get(k)?.value,
    setSetting: (k, v) => q.setSetting.run(k, v),

    shareItem: (id) => q.shareItem.run(now(), id),
    setTopic: (id, t) => q.setTopic.run(t, id),
    setTransFlag: (id, ok) => q.setTransFlag.run(ok ? 1 : 0, id),
    clearTranscript: (id) => q.clearTranscript.run(id),
    setUseNote: (id, note) => q.setUseNote.run(note, id),
    setShot: (id, p, colors) => q.setShot.run(p, colors, id),
    addShot(itemId, path, colors, t = null) {
      const info = q.addShot.run(itemId, path, JSON.stringify(colors || []), t, now());
      return { id: Number(info.lastInsertRowid), itemId, path, colors, t };
    },
    shotsFor(itemId) {
      return q.shotsFor.all(itemId).map((s) => {
        let colors = [];
        try { colors = s.colors ? JSON.parse(s.colors) : []; } catch {}
        return { id: s.id, path: s.path, colors, t: s.t };
      });
    },
    deleteShot: (shotId) => q.deleteShot.run(shotId),
    setMusicRange: (id, from, to) => q.setMusicRange.run(from, to, id),
    assignGroup: (itemId, groupId) => q.assignGroup.run(groupId, itemId),
    markUsed: (id) => q.markUsed.run(now(), id),
    softDelete: (id) => q.softDelete.run(id),

    addGroup: (name, sort = 0, kind = 'content') => Number(q.addGroup.run(name, sort, kind, now()).lastInsertRowid),
    allGroups: () => q.allGroups.all(),
    setGroupKind: (id, kind) => q.setGroupKind.run(kind, id),

    addQuestion: (gid, title, url) => q.addQuestion.run(gid, title, url, now()),
    questionsByGroup: (gid) => q.questionsByGroup.all(gid),
    clearQuestions: (gid) => q.clearQuestions.run(gid),

    topics: () => q.topics.all(),
    sharedItems: () => q.sharedItems.all().map(material),
    sharedByTopic: (topic, n = 5) => q.sharedByTopic.all(topic, topic, n).map(material),

    setTranscript(id, text) {
      q.updateItemText.run(text, id);
      q.setTransFlag.run(1, id);
    },
  };
}

const cache = new Map();

function currentSpace() {
  const st = als.getStore();
  return (st && st.uid) || 'demo';
}

function current() {
  const uid = currentSpace();
  if (!cache.has(uid)) {
    const safe = String(uid).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'demo';
    cache.set(uid, buildStore(path.join(SPACES, safe + '.db')));
  }
  return cache.get(uid);
}

// 用代理转发，调用方仍然写 store.allItems() 这样
module.exports = new Proxy(
  {},
  {
    get(_t, key) {
      if (key === 'currentUid') return currentSpace;
      if (key === 'db' || key === 'raw') return current().db;
      if (key === 'buildStore') return buildStore;
      return (...args) => {
        const s = current();
        const fn = s[key];
        if (typeof fn !== 'function') throw new Error('db 没有方法：' + String(key));
        return fn.apply(s, args);
      };
    },
  }
);
