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

async function querySummary(db, userId) {
  const res = await db.query(
    `SELECT
       COUNT(*)::int AS total_entries,
       COUNT(*) FILTER (WHERE favorite)::int AS favorites_count,
       COUNT(rating)::int AS rated_count,
       ROUND(AVG(rating)::numeric, 1)::float AS avg_rating,
       COUNT(*) FILTER (WHERE note <> '')::int AS notes_count,
       COALESCE(SUM(cooked_count), 0)::int AS total_cooked
     FROM public.cookbook_entries
     WHERE user_id = $1`,
    [userId]
  );
  const r = (res.rows && res.rows[0]) || {};
  return {
    totalEntries: Number(r.total_entries) || 0,
    favoritesCount: Number(r.favorites_count) || 0,
    ratedCount: Number(r.rated_count) || 0,
    avgRating: r.avg_rating == null ? null : Number(r.avg_rating),
    notesCount: Number(r.notes_count) || 0,
    totalCooked: Number(r.total_cooked) || 0
  };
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

    const hasFav = patch.favorite !== undefined;
    const favVal = hasFav ? patch.favorite : false;
    const hasRating = patch.rating !== undefined;
    const ratingVal = hasRating ? patch.rating : null;
    const hasNote = patch.note !== undefined;
    const noteVal = hasNote ? patch.note : '';
    const incCooked = !!patch.incrementCooked;
    const nowIso = incCooked ? new Date().toISOString() : null;

    const upsertRes = await db.query(
      `INSERT INTO public.cookbook_entries (user_id, dish_id, favorite, rating, note, cooked_count, last_cooked_at)
       VALUES ($1, $2, $4::boolean, $6::integer, $8::text, CASE WHEN $9::boolean THEN 1 ELSE 0 END, $10::timestamptz)
       ON CONFLICT (user_id, dish_id) DO UPDATE SET
         favorite = CASE WHEN $3::boolean THEN $4::boolean ELSE public.cookbook_entries.favorite END,
         rating = CASE WHEN $5::boolean THEN $6::integer ELSE public.cookbook_entries.rating END,
         note = CASE WHEN $7::boolean THEN $8::text ELSE public.cookbook_entries.note END,
         cooked_count = CASE WHEN $9::boolean THEN LEAST(999, public.cookbook_entries.cooked_count + 1) ELSE public.cookbook_entries.cooked_count END,
         last_cooked_at = CASE WHEN $9::boolean THEN $10::timestamptz ELSE public.cookbook_entries.last_cooked_at END
       RETURNING dish_id, favorite, rating, note, cooked_count, last_cooked_at, updated_at`,
      [req.userId, dishId, hasFav, favVal, hasRating, ratingVal, hasNote, noteVal, incCooked, nowIso]
    );
    const entry = upsertRes.rows && upsertRes.rows[0] ? normalizeRow(upsertRes.rows[0]) : {
      dish_id: dishId,
      favorite: favVal,
      rating: ratingVal,
      note: noteVal,
      cooked_count: incCooked ? 1 : 0,
      last_cooked_at: nowIso,
      updated_at: null
    };

    if (!entry.favorite && entry.rating == null && !entry.note && entry.cooked_count === 0) {
      const pruneRes = await db.query(
        `DELETE FROM public.cookbook_entries
         WHERE user_id = $1 AND dish_id = $2
           AND favorite = false AND rating IS NULL AND note = '' AND cooked_count = 0`,
        [req.userId, dishId]
      );
      if ((pruneRes.rowCount || 0) > 0) {
        return res.json({ entry: null, deleted: true, summary: await querySummary(db, req.userId) });
      }
    }

    res.json({ entry, summary: await querySummary(db, req.userId) });
  });

  router.delete('/:dishId', async (req, res) => {
    const dishId = validateDishId(req.params.dishId);
    if (!dishId) return res.status(400).json({ message: 'INVALID_DISH_ID' });

    const delRes = await db.query(
      'DELETE FROM public.cookbook_entries WHERE user_id = $1 AND dish_id = $2',
      [req.userId, dishId]
    );
    res.json({ deleted: (delRes.rowCount || 0) > 0, summary: await querySummary(db, req.userId) });
  });

  return router;
}

module.exports = { cookbookRouter, validateDishId, validateEntryPatch, computeSummary, querySummary, VALID_DISH_IDS };
