// Personal cookbook: per-user favorite dishes, 1-5 ratings, personal notes, and cook counter.
// All routes are scoped to req.userId taken from a verified Neon Auth JWT.
const express = require('express');
const fs = require('fs');
const path = require('path');

const DISH_ID_RE = /^[a-z0-9-]{2,64}$/;
const MAX_NOTE_LEN = 300;
const MAX_COOKED = 999;

const catalogPath = path.join(__dirname, 'db', 'catalog.json');
const catalogData = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
const VALID_DISH_IDS = new Set(Object.keys(catalogData.dishes || {}));

const isPlainObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const cleanText = (v, maxLen) =>
  String(v == null ? '' : v).replace(/[\u0000-\u001F<>]/g, '').trim().slice(0, maxLen);

function validateDishId(raw) {
  if (typeof raw !== 'string') return null;
  const id = raw.trim();
  if (!DISH_ID_RE.test(id) || !VALID_DISH_IDS.has(id)) return null;
  return id;
}

function validateEntryPatch(body) {
  if (!isPlainObject(body)) return { ok: false, error: 'INVALID_BODY' };
  const patch = {};
  let hasAny = false;

  if (body.favorite !== undefined) {
    if (typeof body.favorite !== 'boolean') return { ok: false, error: 'INVALID_FAVORITE' };
    patch.favorite = body.favorite;
    hasAny = true;
  }

  if (body.rating !== undefined) {
    if (body.rating === null) {
      patch.rating = null;
    } else if (typeof body.rating === 'number' && Number.isInteger(body.rating) && body.rating >= 1 && body.rating <= 5) {
      patch.rating = body.rating;
    } else {
      return { ok: false, error: 'INVALID_RATING' };
    }
    hasAny = true;
  }

  if (body.note !== undefined) {
    if (body.note !== null && typeof body.note !== 'string') return { ok: false, error: 'INVALID_NOTE' };
    patch.note = body.note === null ? '' : cleanText(body.note, MAX_NOTE_LEN);
    hasAny = true;
  }

  if (body.incrementCooked !== undefined) {
    if (typeof body.incrementCooked !== 'boolean') return { ok: false, error: 'INVALID_COOKED' };
    patch.incrementCooked = body.incrementCooked;
    hasAny = true;
  }

  if (!hasAny) return { ok: false, error: 'EMPTY_PATCH' };
  return { ok: true, patch };
}

function normalizeRow(r) {
  return {
    dish_id: String(r.dish_id),
    favorite: !!r.favorite,
    rating: r.rating == null ? null : Number(r.rating),
    note: String(r.note || ''),
    cooked_count: Math.max(0, Number(r.cooked_count) || 0),
    last_cooked_at: r.last_cooked_at || null,
    updated_at: r.updated_at || null
  };
}

function computeSummary(entries) {
  const list = Array.isArray(entries) ? entries : [];
  let favoritesCount = 0;
  let ratedCount = 0;
  let ratingSum = 0;
  let notesCount = 0;
  let totalCooked = 0;

  for (const e of list) {
    if (e.favorite) favoritesCount++;
    if (e.rating != null && e.rating >= 1 && e.rating <= 5) {
      ratedCount++;
      ratingSum += Number(e.rating);
    }
    if (e.note && String(e.note).trim()) notesCount++;
    totalCooked += Math.max(0, Number(e.cooked_count) || 0);
  }

  return {
    totalEntries: list.length,
    favoritesCount,
    ratedCount,
    avgRating: ratedCount ? Math.round((ratingSum / ratedCount) * 10) / 10 : null,
    notesCount,
    totalCooked
  };
}

async function listEntries(db, userId) {
  const res = await db.query(
    `SELECT dish_id, favorite, rating, note, cooked_count, last_cooked_at, updated_at
     FROM public.cookbook_entries
     WHERE user_id = $1
     ORDER BY favorite DESC, updated_at DESC, dish_id ASC`,
    [userId]
  );
  return (res.rows || []).map(normalizeRow);
}

function cookbookRouter(db) {
  const router = express.Router();

  router.get('/', async (req, res) => {
    const entries = await listEntries(db, req.userId);
    res.json({ entries, summary: computeSummary(entries) });
  });

  router.put('/:dishId', async (req, res) => {
    const dishId = validateDishId(req.params.dishId);
    if (!dishId) return res.status(400).json({ message: 'INVALID_DISH_ID' });

    const check = validateEntryPatch(req.body);
    if (!check.ok) return res.status(400).json({ message: check.error });
    const patch = check.patch;

    const existingRes = await db.query(
      `SELECT dish_id, favorite, rating, note, cooked_count, last_cooked_at, updated_at
       FROM public.cookbook_entries
       WHERE user_id = $1 AND dish_id = $2`,
      [req.userId, dishId]
    );
    const cur = existingRes.rows && existingRes.rows[0] ? normalizeRow(existingRes.rows[0]) : {
      dish_id: dishId,
      favorite: false,
      rating: null,
      note: '',
      cooked_count: 0,
      last_cooked_at: null
    };

    const next = {
      favorite: patch.favorite !== undefined ? patch.favorite : cur.favorite,
      rating: patch.rating !== undefined ? patch.rating : cur.rating,
      note: patch.note !== undefined ? patch.note : cur.note,
      cooked_count: patch.incrementCooked ? Math.min(MAX_COOKED, cur.cooked_count + 1) : cur.cooked_count,
      last_cooked_at: patch.incrementCooked ? new Date().toISOString() : cur.last_cooked_at
    };

    if (!next.favorite && next.rating == null && !next.note && next.cooked_count === 0) {
      await db.query(
        'DELETE FROM public.cookbook_entries WHERE user_id = $1 AND dish_id = $2',
        [req.userId, dishId]
      );
      const entries = await listEntries(db, req.userId);
      return res.json({ entry: null, deleted: true, summary: computeSummary(entries) });
    }

    const upsertRes = await db.query(
      `INSERT INTO public.cookbook_entries (user_id, dish_id, favorite, rating, note, cooked_count, last_cooked_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       ON CONFLICT (user_id, dish_id) DO UPDATE SET
         favorite = excluded.favorite,
         rating = excluded.rating,
         note = excluded.note,
         cooked_count = excluded.cooked_count,
         last_cooked_at = excluded.last_cooked_at
       RETURNING dish_id, favorite, rating, note, cooked_count, last_cooked_at, updated_at`,
      [req.userId, dishId, next.favorite, next.rating, next.note, next.cooked_count, next.last_cooked_at]
    );
    const entry = upsertRes.rows && upsertRes.rows[0] ? normalizeRow(upsertRes.rows[0]) : { dish_id: dishId, ...next };
    const entries = await listEntries(db, req.userId);
    res.json({ entry, summary: computeSummary(entries) });
  });

  router.delete('/:dishId', async (req, res) => {
    const dishId = validateDishId(req.params.dishId);
    if (!dishId) return res.status(400).json({ message: 'INVALID_DISH_ID' });

    const delRes = await db.query(
      'DELETE FROM public.cookbook_entries WHERE user_id = $1 AND dish_id = $2',
      [req.userId, dishId]
    );
    const entries = await listEntries(db, req.userId);
    res.json({ deleted: (delRes.rowCount || 0) > 0, summary: computeSummary(entries) });
  });

  return router;
}

module.exports = { cookbookRouter, validateDishId, validateEntryPatch, computeSummary, VALID_DISH_IDS };
