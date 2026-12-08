-- Remove unused schema links and per-loan agreement metadata.
ALTER TABLE public.documents
  DROP COLUMN IF EXISTS agreement_id,
  DROP COLUMN IF EXISTS borrowing_id;

ALTER TABLE public.loans
  DROP COLUMN IF EXISTS agreement_acceptance_ip,
  DROP COLUMN IF EXISTS agreement_accepted_at,
  DROP COLUMN IF EXISTS agreement_sent_at,
  DROP COLUMN IF EXISTS agreement_version;
