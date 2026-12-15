import { Router } from "express";
import {
  BookingError,
  createBooking,
  listRecentBookings,
} from "../services/bookingService";

const router = Router();

router.get("/", async (_req, res) => {
  try {
    const bookings = await listRecentBookings();
    res.set("Cache-Control", "no-store");
    res.json({ bookings });
  } catch (err) {
    console.error("Failed to fetch bookings:", err);
    res.status(500).json({ error: "Failed to load bookings" });
  }
});

router.post("/", async (req, res) => {
  const idempotencyKey = req.header("Idempotency-Key")?.trim();
  const { tierId, quantity, userName, simulatePaymentFailure } = req.body ?? {};

  if (!idempotencyKey) {
    return res.status(400).json({
      error: "Missing required Idempotency-Key header.",
      code: "MISSING_IDEMPOTENCY_KEY",
    });
  }

  if (typeof tierId !== "string" || !tierId.trim()) {
    return res.status(400).json({
      error: "tierId is required.",
      code: "INVALID_TIER",
    });
  }

  if (!Number.isInteger(quantity) || quantity < 1) {
    return res.status(400).json({
      error: "quantity must be a whole number >= 1.",
      code: "INVALID_QUANTITY",
    });
  }

  const cleanUserName =
    typeof userName === "string" && userName.trim()
      ? userName.trim()
      : "Guest User";

  try {
    const { booking, idempotentReplay } = await createBooking({
      tierId: tierId.trim(),
      quantity,
      userName: cleanUserName,
      idempotencyKey,
      simulatePaymentFailure: Boolean(simulatePaymentFailure),
    });

    // 200 on idempotent replay, 201 when newly created
    return res.status(idempotentReplay ? 200 : 201).json({
      booking,
      idempotentReplay,
    });
  } catch (err) {
    if (err instanceof BookingError) {
      return res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
    }

    console.error("Unexpected booking error:", err);
    return res.status(500).json({
      error: "Internal server error while processing booking.",
      code: "INTERNAL_ERROR",
    });
  }
});

export default router;
