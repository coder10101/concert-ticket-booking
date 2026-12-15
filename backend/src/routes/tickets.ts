import { Router } from "express";
import { pool } from "../db/pool";

const router = Router();

router.get("/", async (_req, res) => {
  try {
    const result = await pool.query(`
      SELECT id, name, price_cents, total_quantity, available_quantity
      FROM ticket_tiers
      ORDER BY price_cents DESC
    `);
    res.set("Cache-Control", "no-store");
    res.json({ tiers: result.rows });
  } catch (err) {
    console.error("Failed to fetch tickets:", err);
    res.status(500).json({ error: "Failed to load ticket tiers" });
  }
});

export default router;
