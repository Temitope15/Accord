-- Accord database schema (Neon Postgres). Idempotent: safe to run again.
-- Money and reputation live on-chain (AccordEscrow). This database holds text, listings and
-- notifications. Every wallet address is stored lowercase.

-- One row per wallet that has signed in and finished onboarding.
CREATE TABLE IF NOT EXISTS users (
  address       text PRIMARY KEY CHECK (address ~ '^0x[0-9a-f]{40}$'),
  role          text NOT NULL CHECK (role IN ('client', 'freelancer')),
  display_name  text NOT NULL CHECK (char_length(display_name) BETWEEN 1 AND 80),
  headline      text NOT NULL DEFAULT '' CHECK (char_length(headline) <= 120),
  bio           text NOT NULL DEFAULT '' CHECK (char_length(bio) <= 2000),
  skills        text[] NOT NULL DEFAULT '{}',
  -- [{ "title": "...", "url": "https://...", "description": "..." }]
  portfolio     jsonb NOT NULL DEFAULT '[]',
  -- { "website": "...", "github": "...", "linkedin": "...", "x": "..." }
  links         jsonb NOT NULL DEFAULT '{}',
  company       text NOT NULL DEFAULT '' CHECK (char_length(company) <= 80),
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Single-use sign-in nonces (EIP-4361). Expired rows are deleted on each new nonce.
CREATE TABLE IF NOT EXISTS login_nonces (
  nonce       text PRIMARY KEY,
  expires_at  timestamptz NOT NULL,
  used_at     timestamptz
);

CREATE TABLE IF NOT EXISTS jobs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client       text NOT NULL REFERENCES users(address),
  title        text NOT NULL CHECK (char_length(title) BETWEEN 5 AND 120),
  description  text NOT NULL CHECK (char_length(description) BETWEEN 20 AND 5000),
  category     text NOT NULL DEFAULT '',
  skills       text[] NOT NULL DEFAULT '{}',
  -- [{ "title": "...", "criteria": "...", "amount": "<raw tUSD8 units>", "dueInDays": 7 }]
  milestones   jsonb NOT NULL,
  status       text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'hired', 'closed')),
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS jobs_open_idx ON jobs (status, created_at DESC);
CREATE INDEX IF NOT EXISTS jobs_client_idx ON jobs (client);

-- Proposals are visible only to the freelancer who sent them and the job's client (enforced in the API).
CREATE TABLE IF NOT EXISTS proposals (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id        uuid NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  freelancer    text NOT NULL REFERENCES users(address),
  cover_letter  text NOT NULL CHECK (char_length(cover_letter) BETWEEN 20 AND 5000),
  status        text NOT NULL DEFAULT 'submitted'
                CHECK (status IN ('submitted', 'hired', 'declined', 'withdrawn')),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (job_id, freelancer)
);
CREATE INDEX IF NOT EXISTS proposals_freelancer_idx ON proposals (freelancer);

-- Links an on-chain contract id to its job and stores the canonical terms whose hash is on-chain.
CREATE TABLE IF NOT EXISTS contracts (
  chain_id     bigint PRIMARY KEY,           -- AccordEscrow contract id
  job_id       uuid NOT NULL REFERENCES jobs(id),
  proposal_id  uuid REFERENCES proposals(id),
  client       text NOT NULL,
  freelancer   text NOT NULL,
  terms        jsonb NOT NULL,
  terms_hash   text NOT NULL,
  hire_tx      text NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS contracts_client_idx ON contracts (client);
CREATE INDEX IF NOT EXISTS contracts_freelancer_idx ON contracts (freelancer);

-- Text behind each hash the escrow stores (submissions, comments, reasons, rulings, feedback).
CREATE TABLE IF NOT EXISTS notes (
  hash         text PRIMARY KEY,             -- keccak256 of the canonical JSON body
  contract_id  bigint NOT NULL,
  author       text NOT NULL,
  kind         text NOT NULL,
  body         jsonb NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notes_contract_idx ON notes (contract_id);

CREATE TABLE IF NOT EXISTS notifications (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient   text NOT NULL,
  kind        text NOT NULL,
  title       text NOT NULL,
  link        text NOT NULL DEFAULT '',
  read_at     timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_recipient_idx ON notifications (recipient, created_at DESC);

-- Notification rules enforced by the database itself (re-created on every migrate, so edits apply).
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS dedupe_key text UNIQUE;
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_recipient_chk;
ALTER TABLE notifications ADD CONSTRAINT notifications_recipient_chk CHECK (recipient ~ '^0x[0-9a-f]{40}$');
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_kind_chk;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_chk CHECK (kind IN (
  'proposal_received', 'hired', 'contract_accepted', 'work_submitted', 'changes_requested', 'milestone_paid',
  'milestone_rejected', 'offer_received', 'sent_to_arbitration', 'ruling_made', 'contract_ended', 'feedback_received',
  'proposal_declined'));
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_title_chk;
ALTER TABLE notifications ADD CONSTRAINT notifications_title_chk CHECK (char_length(title) BETWEEN 1 AND 200);
-- Internal paths only: a notification can never send someone to another site.
ALTER TABLE notifications DROP CONSTRAINT IF EXISTS notifications_link_chk;
ALTER TABLE notifications ADD CONSTRAINT notifications_link_chk
  CHECK (link = '' OR (link ~ '^/' AND link !~ '^//' AND strpos(link, chr(92)) = 0));
CREATE INDEX IF NOT EXISTS notifications_unread_idx ON notifications (recipient) WHERE read_at IS NULL;

-- Jobs & proposals: prices, delivery time and the budget filter. Amounts are raw tUSD8 units (6 decimals).
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS budget numeric(30,0) NOT NULL DEFAULT 0;
ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_budget_chk;
ALTER TABLE jobs ADD CONSTRAINT jobs_budget_chk CHECK (budget > 0);
ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_client_chk;
ALTER TABLE jobs ADD CONSTRAINT jobs_client_chk CHECK (client ~ '^0x[0-9a-f]{40}$');
ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_milestones_chk;
ALTER TABLE jobs ADD CONSTRAINT jobs_milestones_chk
  CHECK (jsonb_typeof(milestones) = 'array' AND jsonb_array_length(milestones) BETWEEN 1 AND 10);
CREATE INDEX IF NOT EXISTS jobs_budget_idx ON jobs (budget);

ALTER TABLE proposals ADD COLUMN IF NOT EXISTS price numeric(30,0) NOT NULL DEFAULT 0;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS delivery_days int NOT NULL DEFAULT 1;
ALTER TABLE proposals ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE proposals DROP CONSTRAINT IF EXISTS proposals_price_chk;
ALTER TABLE proposals ADD CONSTRAINT proposals_price_chk CHECK (price > 0);
ALTER TABLE proposals DROP CONSTRAINT IF EXISTS proposals_delivery_chk;
ALTER TABLE proposals ADD CONSTRAINT proposals_delivery_chk CHECK (delivery_days BETWEEN 1 AND 365);
CREATE INDEX IF NOT EXISTS proposals_job_idx ON proposals (job_id, status);

-- Contracts: one row per on-chain contract, written only after the hire tx is verified.
ALTER TABLE contracts DROP CONSTRAINT IF EXISTS contracts_parties_chk;
ALTER TABLE contracts ADD CONSTRAINT contracts_parties_chk
  CHECK (client ~ '^0x[0-9a-f]{40}$' AND freelancer ~ '^0x[0-9a-f]{40}$' AND client <> freelancer);
CREATE UNIQUE INDEX IF NOT EXISTS contracts_hire_tx_idx ON contracts (hire_tx);

-- Every escrow event we've verified from a tx receipt, once per (tx, log index). Feeds the activity list and
-- makes re-syncing a tx harmless (no duplicate notifications).
CREATE TABLE IF NOT EXISTS contract_events (
  tx_hash      text NOT NULL CHECK (tx_hash ~ '^0x[0-9a-f]{64}$'),
  log_index    int NOT NULL,
  contract_id  bigint NOT NULL REFERENCES contracts(chain_id),
  kind         text NOT NULL,
  milestone    int,
  data         jsonb NOT NULL DEFAULT '{}',
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tx_hash, log_index)
);
CREATE INDEX IF NOT EXISTS contract_events_contract_idx ON contract_events (contract_id, created_at);

ALTER TABLE notes DROP CONSTRAINT IF EXISTS notes_hash_chk;
ALTER TABLE notes ADD CONSTRAINT notes_hash_chk CHECK (hash ~ '^0x[0-9a-f]{64}$');

-- Each job pays in one currency, and each currency has its own escrow: 'tusd8' (QDay's test stablecoin) or
-- 'sandbox' (Accord sandbox dollars, mintable by anyone for trying big contracts). Contracts from the sandbox
-- escrow are keyed as 1000000000 + their escrow id, so contract ids never collide.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'tusd8';
ALTER TABLE jobs DROP CONSTRAINT IF EXISTS jobs_currency_chk;
ALTER TABLE jobs ADD CONSTRAINT jobs_currency_chk CHECK (currency IN ('tusd8', 'sandbox'));
