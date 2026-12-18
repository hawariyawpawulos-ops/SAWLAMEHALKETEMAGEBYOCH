ALTER TABLE bank_transfer_submissions
  ADD COLUMN proof_image BYTEA,
  ADD COLUMN proof_content_type VARCHAR(80),
  ADD CONSTRAINT bank_transfer_proof_image_size_check
    CHECK (proof_image IS NULL OR octet_length(proof_image) BETWEEN 1 AND 5242880),
  ADD CONSTRAINT bank_transfer_proof_image_type_check
    CHECK (
      (proof_image IS NULL AND proof_content_type IS NULL)
      OR (proof_image IS NOT NULL AND proof_content_type IS NOT NULL)
    );
