ALTER TABLE chapa_payment_intents
  RENAME TO payment_intents;

ALTER TABLE payment_intents
  RENAME COLUMN chapa_reference TO provider_reference;

ALTER TABLE payment_intents
  ADD COLUMN payment_provider VARCHAR(16) NOT NULL DEFAULT 'chapa'
    CHECK (payment_provider IN ('chapa', 'arifpay')),
  ADD COLUMN provider_session_id VARCHAR(120),
  ADD COLUMN provider_credential_encrypted TEXT;

DROP INDEX IF EXISTS one_pending_chapa_payment_per_assessment;
ALTER INDEX IF EXISTS chapa_payment_intents_taxpayer_history_idx
  RENAME TO payment_intents_taxpayer_history_idx;

CREATE UNIQUE INDEX one_pending_payment_per_assessment
  ON payment_intents (assessment_id)
  WHERE status = 'pending';

CREATE UNIQUE INDEX payment_intents_provider_session_id_idx
  ON payment_intents (provider_session_id)
  WHERE provider_session_id IS NOT NULL;

