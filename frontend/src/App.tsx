import { useEffect, useState } from "react";
import { fetchTiers } from "./api/ticketsApi";
import { TierCard } from "./components/TierCard";
import "./App.css";
import type { TicketTier } from "./types/ticket";

export default function App() {
  const [tiers, setTiers] = useState<TicketTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [userName, setUserName] = useState("Alice");
  const [refreshing, setRefreshing] = useState(false);

  const loadTiers = async () => {
    setRefreshing(true);
    try {
      const data = await fetchTiers();
      setTiers(data);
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

  const handleBook = (tierId: string, quantity: number) => {
    console.log("handle booking", { tierId, quantity, userName });
  };

  return (
    <div className="container">
      <header className="header">
        <h1>Concert Ticket Booking</h1>
        <p className="subtitle">Global Release • All prices in USD</p>
      </header>
      <section className="user-bar">
        <label>
          Booking as :{" "}
          <input
            type="text"
            value={userName}
            onChange={(e) => setUserName(e.target.value)}
            placeholder="Enter your name"
          />
        </label>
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
        </button>{" "}
      </section>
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
            <TierCard key={tier.id} tier={tier} onBook={handleBook} />
          ))}
        </main>
      )}
    </div>
  );
}
