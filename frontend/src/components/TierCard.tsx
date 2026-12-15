import { useState } from "react";
import { type TicketTier, formatUsd } from "../types/ticket";

interface TierCardProps {
  tier: TicketTier;
  onBook: (tierId: string, quantity: number) => void;
  disabled?: boolean;
  isBooking?: boolean;
}

const TIER_BADGES: Record<string, string> = {
  vip: "Best Experience",
  "front-row": "Closest to Stage",
  ga: "Standard Entry",
};

export function TierCard({
  tier,
  onBook,
  disabled = false,
  isBooking = false,
}: TierCardProps) {
  const [quantity, setQuantity] = useState(1);
  const isSoldOut = tier.available_quantity === 0;
  const percentRemaining =
    tier.total_quantity > 0
      ? Math.round((tier.available_quantity / tier.total_quantity) * 100)
      : 0;
  const isLowStock = !isSoldOut && percentRemaining <= 25;

  const safeQuantity = isSoldOut
    ? 0
    : Math.min(quantity, tier.available_quantity);

  const decrement = () => setQuantity(Math.max(1, safeQuantity - 1));
  const increment = () =>
    setQuantity(Math.min(tier.available_quantity, safeQuantity + 1));

  return (
    <div className={`tier-card tier-${tier.id} ${isSoldOut ? "sold-out" : ""}`}>
      <div className="tier-top">
        <span className="tier-badge">{TIER_BADGES[tier.id] ?? "Ticket"}</span>
        <span className="tier-price">
          {formatUsd(tier.price_cents)}
          <small> / ticket</small>
        </span>
      </div>

      <h2 className="tier-name">{tier.name}</h2>

      <div className="availability-block">
        <div className="availability-text">
          <span className={isLowStock ? "low-stock" : ""}>
            {isSoldOut
              ? "Sold Out"
              : isLowStock
                ? `Only ${tier.available_quantity} left!`
                : `${tier.available_quantity} available`}
          </span>
          <span className="availability-total">of {tier.total_quantity}</span>
        </div>
        <div className="progress-track">
          <div
            className={`progress-fill ${isLowStock ? "low" : ""}`}
            style={{ width: `${percentRemaining}%` }}
          />
        </div>
      </div>

      <div className="tier-controls">
        <span className="qty-label">Quantity</span>
        <div className="stepper">
          <button
            type="button"
            className="stepper-btn"
            onClick={decrement}
            disabled={isSoldOut || disabled || safeQuantity <= 1}
            aria-label="Decrease quantity"
          >
            −
          </button>
          <span className="stepper-value">{safeQuantity}</span>
          <button
            type="button"
            className="stepper-btn"
            onClick={increment}
            disabled={
              isSoldOut || disabled || safeQuantity >= tier.available_quantity
            }
            aria-label="Increase quantity"
          >
            +
          </button>
        </div>
      </div>

      <div className="tier-footer">
        <div className="subtotal-row">
          <span>Total</span>
          <strong>{formatUsd(tier.price_cents * safeQuantity)}</strong>
        </div>

        <button
          className="book-btn"
          disabled={isSoldOut || disabled}
          onClick={() => onBook(tier.id, safeQuantity)}
        >
          {isSoldOut
            ? "Sold Out"
            : isBooking
              ? "Processing..."
              : `Book ${safeQuantity} ${safeQuantity === 1 ? "Ticket" : "Tickets"}`}
        </button>
      </div>
    </div>
  );
}
