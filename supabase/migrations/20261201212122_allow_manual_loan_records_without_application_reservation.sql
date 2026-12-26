CREATE OR REPLACE FUNCTION public.guard_loan_funding_reservation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
  v_reservation public.loan_funding_reservations%ROWTYPE;
BEGIN
  -- Staff-recorded loans are entered directly into the loan ledger and
  -- intentionally have no application or funding-reservation reference.
  IF NEW.application_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Keep the existing reservation protection for any legacy or
  -- application-linked loan creation.
  SELECT r.*
  INTO v_reservation
  FROM public.loan_funding_reservations AS r
  JOIN public.bank_accounts AS b ON b.id = r.bank_account_id
  WHERE r.application_id = NEW.application_id
    AND r.reservation_status = 'RESERVED'
    AND r.reserved_amount >= NEW.principal_amount
    AND (r.expires_at IS NULL OR r.expires_at > now())
    AND b.is_active = true
    AND b.is_verified = true
  FOR UPDATE OF r;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Funding is locked: a valid reservation backed by a verified active company bank account is required.';
  END IF;

  RETURN NEW;
END;
$function$;
