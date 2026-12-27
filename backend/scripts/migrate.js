// Applies the schema and loads the catalog. Safe to run repeatedly (runs before every deploy).
const fs = require('fs');
const path = require('path');
const { Client } = require('pg');

const file = (name) => fs.readFileSync(path.join(__dirname, '..', 'db', name), 'utf8');

async function main() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
  const db = new Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    const { products, dishes } = JSON.parse(file('catalog.json'));
    await db.query('BEGIN');
    await db.query(file('schema.sql'));
    await db.query(file('catalog.sql'));
    for (const [id, p] of Object.entries(products)) {
      await db.query(
        `INSERT INTO public.products (id, name, category, data) VALUES ($1, $2, $3, $4)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, category = excluded.category, data = excluded.data`,
        [id, p.name, p.cat, JSON.stringify(p)]
      );
    }
    for (const [id, d] of Object.entries(dishes)) {
      await db.query(
        `INSERT INTO public.dishes (id, name, type, tiers, kcal, protein, prep_minutes, data)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (id) DO UPDATE SET name = excluded.name, type = excluded.type, tiers = excluded.tiers,
           kcal = excluded.kcal, protein = excluded.protein, prep_minutes = excluded.prep_minutes, data = excluded.data`,
        [id, d.name, d.type, d.tiers, d.kcal, d.protein, d.prep, JSON.stringify(d)]
      );
    }
    await db.query('DELETE FROM public.products WHERE NOT (id = ANY($1))', [Object.keys(products)]);
    await db.query('DELETE FROM public.dishes WHERE NOT (id = ANY($1))', [Object.keys(dishes)]);
    await db.query('COMMIT');
    console.log(`migrated: ${Object.keys(products).length} products, ${Object.keys(dishes).length} dishes`);
  } catch (err) {
    await db.query('ROLLBACK');
    throw err;
  } finally {
    await db.end();
  }
}

main().catch((err) => { console.error(err.code || err.name, err.message); process.exit(1); });
