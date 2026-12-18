CREATE TABLE bank_transfer_submissions (
  id UUID PRIMARY KEY,
  tx_ref VARCHAR(100) NOT NULL UNIQUE,
  taxpayer_id BIGINT NOT NULL REFERENCES taxpayers(id) ON DELETE RESTRICT,
  assessment_id BIGINT NOT NULL REFERENCES tax_assessments(id) ON DELETE RESTRICT,
  tax_category VARCHAR(100) NOT NULL,
  institution_id VARCHAR(40) NOT NULL,
  institution_name VARCHAR(120) NOT NULL,
  account_name_snapshot VARCHAR(120) NOT NULL,
  account_number_snapshot VARCHAR(40) NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  transfer_reference VARCHAR(120) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected')),
  collection_id BIGINT UNIQUE REFERENCES tax_collections(id) ON DELETE RESTRICT,
  review_note VARCHAR(500),
  reviewed_by BIGINT REFERENCES admin_accounts(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ,
  CHECK (
    (status = 'approved' AND collection_id IS NOT NULL AND reviewed_at IS NOT NULL)
    OR (status <> 'approved' AND collection_id IS NULL)
  )
);

CREATE UNIQUE INDEX one_pending_bank_transfer_per_assessment
  ON bank_transfer_submissions (assessment_id)
  WHERE status = 'pending';

CREATE UNIQUE INDEX bank_transfer_reference_unique_idx
  ON bank_transfer_submissions (institution_id, lower(transfer_reference))
  WHERE status <> 'rejected';

CREATE INDEX bank_transfer_taxpayer_history_idx
  ON bank_transfer_submissions (taxpayer_id, created_at DESC);
