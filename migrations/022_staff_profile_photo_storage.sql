ALTER TABLE admin_accounts
  ADD COLUMN IF NOT EXISTS profile_photo_data BYTEA,
  ADD COLUMN IF NOT EXISTS profile_photo_mime VARCHAR(64);
