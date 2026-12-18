ALTER TABLE public_announcements
  ADD COLUMN IF NOT EXISTS image_paths JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS document_paths JSONB NOT NULL DEFAULT '[]'::jsonb;

UPDATE public_announcements
SET image_paths = CASE
      WHEN image_path IS NOT NULL AND image_paths = '[]'::jsonb
        THEN jsonb_build_array(image_path)
      ELSE image_paths
    END,
    document_paths = CASE
      WHEN document_path IS NOT NULL AND document_paths = '[]'::jsonb
        THEN jsonb_build_array(document_path)
      ELSE document_paths
    END;
