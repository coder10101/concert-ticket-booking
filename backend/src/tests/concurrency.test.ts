import assert from "node:assert/strict";
import crypto from "node:crypto";
import { pool } from "../db/pool";
import { initDb } from "../db/init";
import { BookingError, createBooking } from "../services/bookingService";

const TEST_TIER_ID = "test-race-tier";

async function resetTestTier(quantity: number) {
  await pool.query(`DELETE FROM bookings WHERE tier_id = $1`, [TEST_TIER_ID]);
  await pool.query(
    `INSERT INTO ticket_tiers (id, name, price_cents, total_quantity, available_quantity)
     VALUES ($1, 'Race Test Tier', 10000, $2, $2)
     ON CONFLICT (id)
     DO UPDATE SET total_quantity = $2, available_quantity = $2`,
    [TEST_TIER_ID, quantity],
  );
}

async function cleanupTestTier() {
  await pool.query(`DELETE FROM bookings WHERE tier_id = $1`, [TEST_TIER_ID]);
  await pool.query(`DELETE FROM ticket_tiers WHERE id = $1`, [TEST_TIER_ID]);
}

async function testNoDoubleBookingUnderConcurrency() {
  const INITIAL_TICKETS = 5;
  const CONCURRENT_USERS = 25;

  await resetTestTier(INITIAL_TICKETS);

  // Fire 25 concurrent booking requests at the exact same time for only 5 tickets
  const requests = Array.from({ length: CONCURRENT_USERS }, (_, i) =>
    createBooking({
      tierId: TEST_TIER_ID,
      quantity: 1,
      userName: `User-${i + 1}`,
      idempotencyKey: `race-${crypto.randomUUID()}`,
    }),
  );

  const results = await Promise.allSettled(requests);

  const succeeded = results.filter((r) => r.status === "fulfilled");
  const failed = results.filter((r) => r.status === "rejected");

  assert.equal(
    succeeded.length,
    INITIAL_TICKETS,
    `Expected exactly ${INITIAL_TICKETS} successful bookings, got ${succeeded.length}`,
  );
  assert.equal(
    failed.length,
    CONCURRENT_USERS - INITIAL_TICKETS,
    `Expected ${CONCURRENT_USERS - INITIAL_TICKETS} conflicts, got ${failed.length}`,
  );

  for (const f of failed) {
    assert(f.reason instanceof BookingError);
    assert.equal(f.reason.statusCode, 409);
  }

  // Verify DB state directly: available_quantity must be 0, bookings count must be 5
  const tierRes = await pool.query(
    `SELECT available_quantity FROM ticket_tiers WHERE id = $1`,
    [TEST_TIER_ID],
  );
  const bookingCountRes = await pool.query(
    `SELECT COUNT(*)::int AS count FROM bookings WHERE tier_id = $1`,
    [TEST_TIER_ID],
  );

  assert.equal(tierRes.rows[0].available_quantity, 0);
  assert.equal(bookingCountRes.rows[0].count, INITIAL_TICKETS);

  console.log(
    `PASS [1/3]: Concurrency test — ${CONCURRENT_USERS} concurrent requests for ${INITIAL_TICKETS} tickets -> ${succeeded.length} booked, ${failed.length} rejected (409), 0 remaining.`,
  );
}

async function testConcurrentIdempotency() {
  await resetTestTier(10);
  const sharedKey = `idem-${crypto.randomUUID()}`;

  // Fire 5 simultaneous identical requests with the SAME Idempotency-Key
  const results = await Promise.all(
    Array.from({ length: 5 }, () =>
      createBooking({
        tierId: TEST_TIER_ID,
        quantity: 2,
        userName: "RetryUser",
        idempotencyKey: sharedKey,
      }),
    ),
  );

  const uniqueBookingIds = new Set(results.map((r) => r.booking.id));
  assert.equal(
    uniqueBookingIds.size,
    1,
    "All replays must return the same booking ID",
  );

  const tierRes = await pool.query(
    `SELECT available_quantity FROM ticket_tiers WHERE id = $1`,
    [TEST_TIER_ID],
  );
  assert.equal(
    tierRes.rows[0].available_quantity,
    8,
    "Inventory must only be deducted once (10 - 2 = 8)",
  );

  console.log(
    `PASS [2/3]: Idempotency test — 5 concurrent retries with same key created 1 booking and deducted inventory once.`,
  );
}

async function testPaymentFailureRollback() {
  await resetTestTier(10);

  await assert.rejects(
    () =>
      createBooking({
        tierId: TEST_TIER_ID,
        quantity: 3,
        userName: "DeclinedUser",
        idempotencyKey: `fail-${crypto.randomUUID()}`,
        simulatePaymentFailure: true,
      }),
    (err: unknown) => err instanceof BookingError && err.statusCode === 402,
  );

  const tierRes = await pool.query(
    `SELECT available_quantity FROM ticket_tiers WHERE id = $1`,
    [TEST_TIER_ID],
  );
  assert.equal(
    tierRes.rows[0].available_quantity,
    10,
    "Inventory must roll back cleanly on payment failure",
  );

  console.log(
    `PASS [3/3]: Payment failure rollback test — 402 returned and all 10 tickets remained intact.`,
  );
}

async function main() {
  await initDb();
  try {
    await testNoDoubleBookingUnderConcurrency();
    await testConcurrentIdempotency();
    await testPaymentFailureRollback();
    console.log("\nAll concurrency & consistency tests passed!");
  } finally {
    await cleanupTestTier();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("Test failed:", err);
  process.exit(1);
});
