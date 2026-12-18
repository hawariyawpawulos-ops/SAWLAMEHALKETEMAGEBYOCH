CREATE TABLE IF NOT EXISTS chapa_payment_intents (
  id UUID PRIMARY KEY,
  tx_ref VARCHAR(100) NOT NULL UNIQUE,
  taxpayer_id BIGINT NOT NULL REFERENCES taxpayers(id) ON DELETE RESTRICT,
  assessment_id BIGINT NOT NULL REFERENCES tax_assessments(id) ON DELETE RESTRICT,
  tax_category VARCHAR(100) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  currency VARCHAR(3) NOT NULL DEFAULT 'ETB' CHECK (currency = 'ETB'),
  mode VARCHAR(8) NOT NULL CHECK (mode IN ('test', 'live')),
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'successful', 'failed')),
  chapa_reference VARCHAR(120) UNIQUE,
  checkout_url_encrypted TEXT,
  collection_id BIGINT UNIQUE REFERENCES tax_collections(id) ON DELETE RESTRICT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  verified_at TIMESTAMPTZ,
  CHECK (
    status <> 'successful' OR
    (collection_id IS NOT NULL AND verified_at IS NOT NULL)
  ),
  CHECK (status <> 'pending' OR collection_id IS NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS one_pending_chapa_payment_per_assessment
  ON chapa_payment_intents (assessment_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS chapa_payment_intents_taxpayer_history_idx
  ON chapa_payment_intents (taxpayer_id, created_at DESC);
