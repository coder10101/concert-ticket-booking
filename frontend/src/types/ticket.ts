export interface TicketTier {
  id: string;
  name: string;
  price_cents: number;
  total_quantity: number;
  available_quantity: number;
}

export function formatUsd(cents: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
  }).format(cents / 100);
}
