import { pool } from "../db/pool";

export interface CreateBookingInput {
  tierId: string;
  quantity: number;
  userName: string;
  idempotencyKey: string;
  simulatePaymentFailure?: boolean;
}

export interface BookingRecord {
  id: string;
  idempotency_key: string;
  tier_id: string;
  user_name: string;
  quantity: number;
  total_price_cents: number;
  status: string;
  created_at: string;
}

export class BookingError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public code: string,
  ) {
    super(message);
    this.name = "BookingError";
  }
}

/**
 * payment processor like Stripe or PayPal would be called here to charge the user in USD
 **/
async function simulatePayment(
  _amountCents: number,
  shouldFail: boolean,
): Promise<void> {
  // delay to simulate network latency and processing time
  await new Promise((resolve) => setTimeout(resolve, 40));

  if (shouldFail) {
    throw new BookingError(
      "Simulated payment failed. No tickets were charged or deducted.",
      402,
      "PAYMENT_FAILED",
    );
  }
}

export async function createBooking(
  input: CreateBookingInput,
): Promise<{ booking: BookingRecord; idempotentReplay: boolean }> {
  const {
    tierId,
    quantity,
    userName,
    idempotencyKey,
    simulatePaymentFailure = false,
  } = input;

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // IDEMPOTENCY CHECK (Prevents Double-Charge)
    const existingResult = await client.query<BookingRecord>(
      `SELECT * FROM bookings WHERE idempotency_key = $1`,
      [idempotencyKey],
    );

    if (existingResult.rows.length > 0) {
      await client.query("ROLLBACK");
      return { booking: existingResult.rows[0], idempotentReplay: true };
    }

    // CONCURRENCY CONTROL (Prevents Double-Booking)
    const updateResult = await client.query<{
      id: string;
      name: string;
      price_cents: number;
      available_quantity: number;
    }>(
      `UPDATE ticket_tiers
       SET available_quantity = available_quantity - $1
       WHERE id = $2 AND available_quantity >= $1
       RETURNING id, name, price_cents, available_quantity`,
      [quantity, tierId],
    );

    if (updateResult.rowCount === 0) {
      // check for the tier existence or if there are enough tickets or not
      const tierCheck = await client.query<{ available_quantity: number }>(
        `SELECT available_quantity FROM ticket_tiers WHERE id = $1`,
        [tierId],
      );

      if (tierCheck.rows.length === 0) {
        throw new BookingError(
          `Ticket tier '${tierId}' not found.`,
          404,
          "TIER_NOT_FOUND",
        );
      }

      const remaining = tierCheck.rows[0].available_quantity;
      throw new BookingError(
        remaining === 0
          ? "This ticket tier is sold out."
          : `Only ${remaining} ticket(s) remaining in this tier.`,
        409,
        "INSUFFICIENT_TICKETS",
      );
    }

    const tier = updateResult.rows[0];

    // compute total price on the server
    const totalPriceCents = tier.price_cents * quantity;

    // Simulate payment processing
    await simulatePayment(totalPriceCents, simulatePaymentFailure);

    // persist the confirmed booking
    const insertResult = await client.query<BookingRecord>(
      `INSERT INTO bookings (
         idempotency_key, tier_id, user_name, quantity, total_price_cents, status
       )
       VALUES ($1, $2, $3, $4, $5, 'CONFIRMED')
       RETURNING *`,
      [idempotencyKey, tierId, userName, quantity, totalPriceCents],
    );

    await client.query("COMMIT");

    return { booking: insertResult.rows[0], idempotentReplay: false };
  } catch (err: unknown) {
    await client.query("ROLLBACK");

    // handle unique constraint violation for idempotency key
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code: string }).code === "23505"
    ) {
      const existing = await pool.query<BookingRecord>(
        `SELECT * FROM bookings WHERE idempotency_key = $1`,
        [idempotencyKey],
      );
      if (existing.rows.length > 0) {
        return { booking: existing.rows[0], idempotentReplay: true };
      }
    }

    throw err;
  } finally {
    client.release();
  }
}

export async function listRecentBookings(limit = 20) {
  const result = await pool.query(
    `SELECT
       b.id,
       b.tier_id,
       t.name AS tier_name,
       b.user_name,
       b.quantity,
       b.total_price_cents,
       b.status,
       b.created_at
     FROM bookings b
     JOIN ticket_tiers t ON t.id = b.tier_id
     ORDER BY b.created_at DESC
     LIMIT $1`,
    [limit],
  );
  return result.rows;
}
