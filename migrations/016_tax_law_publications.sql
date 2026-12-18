ALTER TABLE public_announcements
  DROP CONSTRAINT IF EXISTS public_announcements_category_check;

ALTER TABLE public_announcements
  ADD CONSTRAINT public_announcements_category_check
  CHECK (category IN ('notice', 'event', 'update', 'law', 'publication'));

ALTER TABLE public_announcements
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

INSERT INTO public_announcements (title, body, category, document_path, created_at, updated_at)
SELECT
  seed.title,
  seed.body,
  'law',
  seed.document_path,
  seed.created_at,
  seed.created_at
FROM (
  VALUES
    (
      'የፌደራል የገቢ ግብር አዋጅ',
      'Federal Income Tax Proclamation (official tax-law PDF).',
      '/assets/pdf/tax-law.pdf',
      NOW()
    ),
    (
      'ፌዯራሌ ነጋሪት ጋዜጣ',
      'Federal Negarit Gazeta official tax declaration (Document 1).',
      '/assets/pdf/declaretion-1.pdf',
      NOW() - INTERVAL '1 second'
    ),
    (
      'FEDERAL NEGARIT GAZETA-2',
      'Federal Negarit Gazeta official tax declaration (Document 2).',
      '/assets/pdf/declaretion-2.pdf',
      NOW() - INTERVAL '2 seconds'
    ),
    (
      'FEDERAL NEGARIT GAZETA-3',
      'Federal Negarit Gazeta official tax declaration (Document 3).',
      '/assets/pdf/declaretion-3.pdf',
      NOW() - INTERVAL '3 seconds'
    ),
    (
      'FEDERAL NEGARIT GAZETA 4',
      'Federal Negarit Gazeta official tax declaration (Document 4).',
      '/assets/pdf/declaretion-4.pdf',
      NOW() - INTERVAL '4 seconds'
    )
) AS seed(title, body, document_path, created_at)
WHERE NOT EXISTS (
  SELECT 1
  FROM public_announcements existing
  WHERE existing.document_path = seed.document_path
);
