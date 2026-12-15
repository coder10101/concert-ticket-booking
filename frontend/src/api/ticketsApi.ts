import type { Booking, TicketTier } from "../types/ticket";

export async function fetchTiers(): Promise<TicketTier[]> {
  const res = await fetch("/api/tickets", { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`Failed to fetch tickets (HTTP ${res.status})`);
  }
  const data = await res.json();
  return data.tiers;
}

export interface CreateBookingPayload {
  tierId: string;
  quantity: number;
  userName: string;
  idempotencyKey: string;
  simulatePaymentFailure: boolean;
}
export async function createBooking(
  payload: CreateBookingPayload,
): Promise<{ booking: Booking; idempotentReplay: boolean }> {
  const res = await fetch("/api/bookings", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Idempotency-Key": payload.idempotencyKey,
    },
    body: JSON.stringify({
      tierId: payload.tierId,
      quantity: payload.quantity,
      userName: payload.userName,
      simulatePaymentFailure: payload.simulatePaymentFailure,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || `Booking failed (HTTP ${res.status})`);
  }
  return data;
}
