CREATE OR REPLACE FUNCTION public.reject_transactions_for_void_or_deleted_loans()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_status text;
  v_is_deleted boolean;
BEGIN
  SELECT loan_status, coalesce(is_deleted, false)
    INTO v_status, v_is_deleted
  FROM public.loans
  WHERE id = NEW.loan_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found for this transaction.';
  END IF;

  IF v_is_deleted OR lower(coalesce(v_status, '')) IN ('void', 'cancelled') THEN
    RAISE EXCEPTION 'Transactions cannot be added to a voided, cancelled or deleted loan.';
  END IF;

  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_reject_transactions_for_void_or_deleted_loans
ON public.loan_transactions;

CREATE TRIGGER trg_reject_transactions_for_void_or_deleted_loans
BEFORE INSERT ON public.loan_transactions
FOR EACH ROW
EXECUTE FUNCTION public.reject_transactions_for_void_or_deleted_loans();

REVOKE ALL ON FUNCTION public.reject_transactions_for_void_or_deleted_loans()
FROM PUBLIC, anon, authenticated;