import { useEffect, useState } from "react";
import { createBooking, fetchTiers } from "./api/ticketsApi";
import { TierCard } from "./components/TierCard";
import { formatUsd } from "./types/ticket";
import type { TicketTier } from "./types/ticket";
import "./App.css";

interface FeedbackBanner {
  type: "success" | "error";
  message: string;
}

export default function App() {
  const [tiers, setTiers] = useState<TicketTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userName, setUserName] = useState("Alice");
  const [refreshing, setRefreshing] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);
  const [bookingTierId, setBookingTierId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<FeedbackBanner | null>(null);
  const [simulatePaymentFailure, setSimulatePaymentFailure] = useState(false);

  const loadTiers = async () => {
    setRefreshing(true);
    try {
      const data = await fetchTiers();
      setTiers(data);
      setLastUpdated(new Date());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load tickets");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    async function fetchInitialTiers() {
      try {
        const data = await fetchTiers();
        if (!cancelled) {
          setTiers(data);
          setLastUpdated(new Date());
          setError(null);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err instanceof Error ? err.message : "Unable to load tickets",
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    fetchInitialTiers();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleBook = async (tierId: string, quantity: number) => {
    setBookingTierId(tierId);
    setFeedback(null);

    try {
      const idempotencyKey = crypto.randomUUID();
      const { booking } = await createBooking({
        tierId,
        quantity,
        userName: userName.trim() || "Guest User",
        idempotencyKey,
        simulatePaymentFailure,
      });

      const tierName =
        tiers.find((t) => t.id === booking.tier_id)?.name ?? booking.tier_id;
      const localTime = new Date(booking.created_at).toLocaleTimeString();

      setFeedback({
        type: "success",
        message: `Booked ${booking.quantity}x ${tierName} for ${
          booking.user_name
        } (${formatUsd(booking.total_price_cents)}) at ${localTime}. Confirmation #${booking.id.slice(
          0,
          8,
        )}`,
      });
    } catch (err) {
      setFeedback({
        type: "error",
        message: err instanceof Error ? err.message : "Booking failed",
      });
    } finally {
      setBookingTierId(null);
      await loadTiers();
    }
  };

  return (
    <div className="container">
      <header className="header">
        <h1>Concert Ticket Booking</h1>
        <p className="subtitle">Global Release • All prices in USD</p>
      </header>

      <section className="user-bar">
        <div className="user-controls">
          <label>
            Booking as:
            <input
              type="text"
              value={userName}
              onChange={(e) => setUserName(e.target.value)}
              placeholder="Enter your name"
            />
          </label>

          <label className="checkbox-label">
            <input
              type="checkbox"
              checked={simulatePaymentFailure}
              onChange={(e) => setSimulatePaymentFailure(e.target.checked)}
            />
            Simulate payment failure
          </label>
        </div>

        <div className="refresh-group">
          {lastUpdated && (
            <span className="last-updated">
              Updated {lastUpdated.toLocaleTimeString()}
            </span>
          )}
          <button
            type="button"
            className="refresh-btn"
            onClick={loadTiers}
            disabled={refreshing}
            aria-label="Refresh ticket availability"
            title="Refresh availability"
          >
            <svg
              className={`refresh-icon ${refreshing ? "spinning" : ""}`}
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M21 12a9 9 0 1 1-2.64-6.36" />
              <polyline points="21 3 21 9 15 9" />
            </svg>
            <span>{refreshing ? "Refreshing..." : "Refresh"}</span>
          </button>
        </div>
      </section>

      {feedback && (
        <div className={`feedback-banner ${feedback.type}`} role="status">
          <span>{feedback.message}</span>
          <button
            type="button"
            className="dismiss-btn"
            onClick={() => setFeedback(null)}
            aria-label="Dismiss message"
          >
            ×
          </button>
        </div>
      )}

      {loading && (
        <div className="loader-box">
          <span className="spinner" />
          <span>Loading available tickets...</span>
        </div>
      )}

      {error && <p className="error-banner">{error}</p>}

      {!loading && !error && (
        <main className="tier-grid">
          {tiers.map((tier) => (
            <TierCard
              key={tier.id}
              tier={tier}
              onBook={handleBook}
              disabled={bookingTierId !== null}
              isBooking={bookingTierId === tier.id}
            />
          ))}
        </main>
      )}
    </div>
  );
}
