export interface TicketTier {
  id: string;
  name: string;
  price_cents: number;
  total_quantity: number;
  available_quantity: number;
}

export interface Booking {
  id: string;
  tier_id: string;
  tier_name?: string;
  user_name: string;
  quantity: number;
  total_price_cents: number;
  status: string;
  created_at: string;
}

export function formatUsd(cents: number): string {
  return (
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
    }).format(cents / 100) + " USD"
  );
}
