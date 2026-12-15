import { pool } from "./pool";

export async function initDb() {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS ticket_tiers (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      price_cents INTEGER NOT NULL CHECK (price_cents > 0),
      total_quantity INTEGER NOT NULL CHECK (total_quantity >= 0),
      available_quantity INTEGER NOT NULL
        CHECK (available_quantity >= 0 AND available_quantity <= total_quantity)
    );
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS bookings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      idempotency_key TEXT UNIQUE NOT NULL,
      tier_id TEXT NOT NULL REFERENCES ticket_tiers(id),
      user_name TEXT NOT NULL,
      quantity INTEGER NOT NULL CHECK (quantity > 0),
      total_price_cents INTEGER NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);

  await pool.query(`
    INSERT INTO ticket_tiers (id, name, price_cents, total_quantity, available_quantity)
    VALUES
      ('vip', 'VIP', 10000, 20, 20),
      ('front-row', 'Front Row', 5000, 50, 50),
      ('ga', 'General Admission', 1000, 100, 100)
    ON CONFLICT (id) DO NOTHING;
  `);

  console.log("Database initialized and seeded.");
}
