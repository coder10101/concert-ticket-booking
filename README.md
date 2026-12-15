# Concert Ticket Booking App

A full-stack concert ticket booking app built with React + TypeScript on the frontend, Node.js (Express) + TypeScript on the backend, and PostgreSQL for transactional storage.

## Running Locally

You'll need Node.js (v20+) and Docker installed.

### 1. Start PostgreSQL

From the project root:

```bash
docker compose up -d
```

### 2. Start the backend

```bash
cd backend
cp .env.example .env
npm install
npm run dev
```

The server runs on `http://localhost:3001`. On startup it creates the `ticket_tiers` and `bookings` tables if they don't exist and seeds the three tiers (`VIP` at $100, `Front Row` at $50, and `General Admission` at $10).

### 3. Start the frontend

In another terminal:

```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```

Open `http://localhost:5173`. You can change the mock user name at the top or check "Simulate payment failure" to test rollback behavior.

### 4. Run the concurrency tests

```bash
cd backend
npm test
```

This runs three integration tests against Postgres using a temporary test tier (cleaned up afterward so it doesn't touch the seeded data):

- 25 concurrent booking requests competing for 5 tickets (verifies exactly 5 succeed, 20 get `409 Conflict`, and 0 remain)
- 5 concurrent retries with the same `Idempotency-Key` (verifies only 1 booking is created and inventory is deducted once)
- Simulated payment failure (verifies `402` is returned and inventory rolls back cleanly)

---

## API Overview

- `GET /api/health` - checks server and Postgres connectivity
- `GET /api/tickets` - returns all ticket tiers and live remaining counts (`Cache-Control: no-store`)
- `POST /api/bookings` - books tickets inside a transaction. Requires an `Idempotency-Key` header and JSON body `{ tierId, quantity, userName, simulatePaymentFailure }`.

---

## How Double-Booking Is Prevented

The main problem with ticket booking is two users trying to buy the last ticket at the exact same time. If you read `available_quantity` first and update it in a second query, both requests can see `1` remaining and oversell.

To avoid that, `createBooking` in `backend/src/services/bookingService.ts` checks out a dedicated Postgres client (`pool.connect()`) and runs the decrement as a single conditional `UPDATE` inside a `BEGIN / COMMIT` transaction:

```sql
UPDATE ticket_tiers
SET available_quantity = available_quantity - $1
WHERE id = $2 AND available_quantity >= $1
RETURNING id, name, price_cents, available_quantity;
```

Postgres takes a row-level lock on that tier row until the transaction commits or rolls back. If two requests hit the same tier simultaneously, the second one waits for the first transaction to finish and then re-checks `available_quantity >= $1` against the committed value. If there aren't enough tickets left, `rowCount` is `0` and the API returns `409 Conflict`. If the first user's payment fails and rolls back, the waiting request succeeds right away.

Two extra safeguards sit alongside this:

- **Idempotency keys:** The frontend sends a UUID in the `Idempotency-Key` header for each booking attempt, backed by a `UNIQUE` constraint on `bookings.idempotency_key`. If a user double-clicks or a slow mobile network retries a request, the server returns the original booking (`200`) instead of charging them twice. Even simultaneous duplicate requests with the same key are caught via Postgres error `23505`.
- **Database constraint:** `available_quantity` has a `CHECK (available_quantity >= 0)` constraint in Postgres so inventory can't go negative even if a bug were introduced later.

---

## Trade-Offs and Decisions

- **Atomic `UPDATE` vs. optimistic locking:** I chose row-level locking via an atomic `UPDATE` over optimistic locking (version column) because during a concert drop, lots of people hit the same tier at once. Optimistic locking would cause a lot of failed version checks and retry loops, whereas a short row lock handles contention cleanly in one query.
- **Simulated payment inside the transaction:** For this assignment, the simulated payment runs inside the DB transaction so a failed payment automatically rolls back the ticket decrement. I would not do this with a real payment provider like Stripe, because holding a Postgres row lock during a 1-3 second external HTTP call blocks other buyers and ties up DB connections. In production I'd split it into two phases: reserve the tickets in a short transaction with a 5-10 minute expiration (`RESERVED`), call Stripe outside the DB lock, and either confirm via webhook or let a background job release expired holds.
- **Prices in cents:** All prices are stored as integer USD cents (`10000`, `5000`, `1000`) to avoid floating-point issues, and `total_price_cents` is always calculated on the server from `ticket_tiers` rather than trusting anything sent from the client.
- **Global users:** Prices are displayed explicitly in USD, timestamps are stored in UTC (`TIMESTAMPTZ`), and the browser formats confirmation times in the user's local timezone. With a real PSP, local currency conversion or international card restrictions are handled by the card network and issuing bank, returning either success or a decline to our backend.
- **No auth:** Users are mocked with a simple name input as requested, and I kept the UI focused on viewing availability and booking without extra account/history features.

---

## Scaling Design (How I Would Scale This)

Locally this runs as one Node server and one Postgres container. Here is how I would evolve the design to handle production traffic and reliability targets:

### 99.99% Availability (~52 minutes max downtime/year)

- **No single point of failure on the backend:** Since the Node.js API is stateless, I'd run multiple instances across different data centers behind a load balancer. The load balancer would check `/api/health` and stop routing traffic to any instance that crashes.
- **Database redundancy:** Instead of one Postgres server, I'd run a primary database with a standby copy in another zone so if the primary goes down, traffic fails over automatically. I'd also keep automated backups.
- **Safe deployments:** Deploy updates gradually (rolling updates) and keep database changes backward-compatible so new releases don't cause downtime.
- **Static frontend on a CDN:** Serve the built React app from a CDN so the site stays fast and reachable worldwide.

### ~1,000,000 DAU and ~50,000 Peak Concurrent Users (Global)

During a ticket release, most traffic is people refreshing the page to check availability, with short spikes of actual booking requests.

- **Separate reads from writes:** Cache `GET /api/tickets` in an in-memory cache (like Redis) for a second or two, and send read traffic to database read replicas.
- **Handle spikes on checkout:** Put rate limiting and a waiting room / queue in front of checkout during big releases so 50,000 concurrent users don't hit the database at the exact same millisecond.
- **Reduce lock contention on popular tiers:** Right now all bookings for `GA` lock the same single row in `ticket_tiers`. At very high concurrency, that single row becomes a bottleneck. To scale writes, I'd split a large tier into multiple smaller inventory rows (for example, 100 smaller buckets of GA tickets) and pick one at random per request so users aren't all waiting on one lock.
- **Global users:** Serve the frontend and cached catalog reads from servers close to users around the world, while routing booking writes for a concert to a single primary database region. That keeps browsing fast globally while making sure two users in different countries can never book the same ticket.

### Booking Request p95 < 500ms

- **Keep DB transactions short:** I'd reserve the tickets in a quick transaction, call the payment provider outside the lock, and confirm afterward.
- **Connection pooling:** I'd reuse database connections instead of opening a new one per request. 
- **Reject sold-out tiers fast:** Keep a quick sold-out flag/counter in Redis so requests for sold-out tiers return `409` in a few milliseconds without hitting Postgres at all.
- **Indexed queries only:** Every query in the booking path looks up rows by primary key (`ticket_tiers.id`) or unique index (`bookings.idempotency_key`), avoiding slow table scans.
