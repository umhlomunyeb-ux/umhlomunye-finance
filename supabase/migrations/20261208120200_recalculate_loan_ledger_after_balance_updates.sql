CREATE OR REPLACE FUNCTION public.recalculate_loan_ledger_after_loan_balance_update()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
BEGIN
  -- The ledger recalculation itself updates loans.current_balance.
  -- Ignore that nested update to prevent recursion.
  IF pg_trigger_depth() > 1 THEN
    RETURN NEW;
  END IF;

  PERFORM public.recalculate_loan_ledger(NEW.id);
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.recalculate_loan_ledger_after_loan_balance_update() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_recalculate_loan_ledger_after_balance_update
  ON public.loans;

CREATE TRIGGER trg_recalculate_loan_ledger_after_balance_update
AFTER UPDATE OF current_balance ON public.loans
FOR EACH ROW
WHEN (OLD.current_balance IS DISTINCT FROM NEW.current_balance)
EXECUTE FUNCTION public.recalculate_loan_ledger_after_loan_balance_update();