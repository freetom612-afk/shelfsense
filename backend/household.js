// Two-sided household connections. A user creates a single-use invite; whoever accepts it is linked
// to them, and each side can read the other's meal-planning summary (never age, weight, height or email).
const express = require('express');
const { randomBytes, randomUUID } = require('crypto');

const RELS = ['partner', 'roommate', 'family'];
const MAX_LINKS = 5;
const VALID = `used_at IS NULL AND created_at > now() - interval '7 days'`;

function householdRouter(db) {
  const router = express.Router();

  const linkCount = async (userId) => {
    const r = await db.query('SELECT count(*) AS n FROM public.household_links WHERE user_a = $1 OR user_b = $1', [userId]);
    return Number(r.rows[0] ? r.rows[0].n : 0);
  };

  const findInvite = async (token) => {
    const r = await db.query(
      `SELECT i.inviter_id, i.rel, p.display_name FROM public.household_invites i
       LEFT JOIN public.user_profiles p ON p.user_id = i.inviter_id
       WHERE i.token = $1 AND i.used_at IS NULL AND i.created_at > now() - interval '7 days'`, [token]);
    return r.rows[0] || null;
  };

  router.post('/invites', async (req, res) => {
    const rel = req.body && RELS.includes(req.body.rel) ? req.body.rel : 'family';
    const token = randomBytes(18).toString('base64url');
    await db.query(`DELETE FROM public.household_invites WHERE inviter_id = $1 AND NOT (${VALID})`, [req.userId]);
    await db.query('INSERT INTO public.household_invites (token, inviter_id, rel) VALUES ($1, $2, $3)', [token, req.userId, rel]);
    res.json({ token });
  });

  router.get('/invites/:token', async (req, res) => {
    const invite = await findInvite(req.params.token);
    if (!invite) return res.status(404).json({ message: 'INVITE_NOT_FOUND' });
    if (invite.inviter_id === req.userId) return res.status(409).json({ message: 'OWN_INVITE' });
    res.json({ rel: invite.rel, name: invite.display_name || '' });
  });

  router.post('/invites/:token/accept', async (req, res) => {
    const invite = await findInvite(req.params.token);
    if (!invite) return res.status(404).json({ message: 'INVITE_NOT_FOUND' });
    if (invite.inviter_id === req.userId) return res.status(409).json({ message: 'OWN_INVITE' });
    if (await linkCount(req.userId) >= MAX_LINKS || await linkCount(invite.inviter_id) >= MAX_LINKS) {
      return res.status(409).json({ message: 'HOUSEHOLD_FULL' });
    }
    // One statement: the invite is consumed only together with creating the link.
    const r = await db.query(
      `WITH used AS (
         UPDATE public.household_invites SET used_at = now() WHERE token = $1 AND ${VALID} RETURNING inviter_id, rel
       )
       INSERT INTO public.household_links (id, user_a, user_b, rel)
       SELECT $3, LEAST(inviter_id, $2::text), GREATEST(inviter_id, $2::text), rel FROM used
       ON CONFLICT (user_a, user_b) DO UPDATE SET rel = excluded.rel
       RETURNING id`, [req.params.token, req.userId, randomUUID()]);
    if (!r.rows[0]) return res.status(404).json({ message: 'INVITE_NOT_FOUND' });
    res.json({ id: r.rows[0].id });
  });

  router.get('/members', async (req, res) => {
    const r = await db.query(
      `SELECT l.id, l.rel, l.created_at, p.display_name, p.tier, p.calories, p.protein, p.carbs, p.fat,
              p.restrictions, p.dislikes, m.overrides, o.a11y_prefs #>> '{__ss_meta,people}' AS people
       FROM public.household_links l
       CROSS JOIN LATERAL (SELECT CASE WHEN l.user_a = $1 THEN l.user_b ELSE l.user_a END AS id) other
       LEFT JOIN public.user_profiles p ON p.user_id = other.id
       LEFT JOIN public.weekly_menus m ON m.user_id = other.id
       LEFT JOIN public.orna_state o ON o.user_id = other.id
       WHERE l.user_a = $1 OR l.user_b = $1
       ORDER BY l.created_at`, [req.userId]);
    res.json({ members: r.rows });
  });

  router.delete('/members/:id', async (req, res) => {
    await db.query('DELETE FROM public.household_links WHERE id = $1 AND (user_a = $2 OR user_b = $2)', [req.params.id, req.userId]);
    res.sendStatus(204);
  });

  return router;
}

module.exports = { householdRouter };
