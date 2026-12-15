import type { TicketTier } from "../types/ticket";

export async function fetchTiers(): Promise<TicketTier[]> {
  const res = await fetch("/api/tickets");
  if (!res.ok) {
    throw new Error(`Failed to fetch tickets (HTTP ${res.status})`);
  }
  const data = await res.json();
  return data.tiers;
}
