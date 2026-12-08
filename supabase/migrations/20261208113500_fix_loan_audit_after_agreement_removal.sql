CREATE OR REPLACE FUNCTION public.audit_loan_changes()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_action text;
  v_description text;
  v_old_data jsonb;
  v_new_data jsonb;
BEGIN
  IF TG_OP = 'INSERT' THEN
    v_action := 'Loan Created';
    v_description := 'Loan ' || COALESCE(NEW.loan_number, NEW.id::text) || ' was created.';
    v_new_data := to_jsonb(NEW);
    PERFORM public.write_audit_log(
      v_action, v_description, 'loan', NEW.id, 'Loans', 'loans', NEW.id,
      NULL, v_new_data, 'system', NULL, NULL, NULL,
      COALESCE(NEW.created_by, auth.uid())
    );
    RETURN NEW;
  ELSIF TG_OP = 'UPDATE' THEN
    IF OLD IS NOT DISTINCT FROM NEW THEN RETURN NEW; END IF;
    IF OLD.loan_status IS DISTINCT FROM NEW.loan_status THEN
      v_action := 'Loan Status Changed';
      v_description := 'Loan ' || COALESCE(NEW.loan_number, NEW.id::text) ||
        ' status changed from ' || COALESCE(OLD.loan_status, 'NULL') ||
        ' to ' || COALESCE(NEW.loan_status, 'NULL') || '.';
    ELSIF OLD.current_balance IS DISTINCT FROM NEW.current_balance
       OR OLD.total_paid IS DISTINCT FROM NEW.total_paid
       OR OLD.last_payment_date IS DISTINCT FROM NEW.last_payment_date THEN
      v_action := 'Loan Balance Updated';
      v_description := 'Loan ' || COALESCE(NEW.loan_number, NEW.id::text) || ' financial balance was updated.';
    ELSIF OLD.interest_amount IS DISTINCT FROM NEW.interest_amount
       OR OLD.next_interest_date IS DISTINCT FROM NEW.next_interest_date
       OR OLD.last_interest_date IS DISTINCT FROM NEW.last_interest_date THEN
      v_action := 'Loan Interest Updated';
      v_description := 'Interest information for loan ' || COALESCE(NEW.loan_number, NEW.id::text) || ' was updated.';
    ELSIF OLD.is_deleted IS DISTINCT FROM NEW.is_deleted THEN
      IF NEW.is_deleted THEN
        v_action := 'Loan Deleted';
        v_description := 'Loan ' || COALESCE(NEW.loan_number, NEW.id::text) || ' was marked as deleted.';
      ELSE
        v_action := 'Loan Restored';
        v_description := 'Loan ' || COALESCE(NEW.loan_number, NEW.id::text) || ' was restored.';
      END IF;
    ELSE
      v_action := 'Loan Updated';
      v_description := 'Loan ' || COALESCE(NEW.loan_number, NEW.id::text) || ' was updated.';
    END IF;
    v_old_data := to_jsonb(OLD) - 'agreement_sent_at' - 'agreement_accepted_at' - 'agreement_version';
    v_new_data := to_jsonb(NEW) - 'agreement_sent_at' - 'agreement_accepted_at' - 'agreement_version';
    PERFORM public.write_audit_log(
      v_action, v_description, 'loan', NEW.id, 'Loans', 'loans', NEW.id,
      v_old_data, v_new_data, 'system', NULL, NULL, NULL,
      COALESCE(NEW.created_by, auth.uid())
    );
    RETURN NEW;
  ELSIF TG_OP = 'DELETE' THEN
    v_action := 'Loan Deleted';
    v_description := 'Loan ' || COALESCE(OLD.loan_number, OLD.id::text) || ' was permanently deleted.';
    v_old_data := to_jsonb(OLD) - 'agreement_sent_at' - 'agreement_accepted_at' - 'agreement_version';
    PERFORM public.write_audit_log(
      v_action, v_description, 'loan', OLD.id, 'Loans', 'loans', OLD.id,
      v_old_data, NULL, 'system', NULL, NULL, NULL, auth.uid()
    );
    RETURN OLD;
  END IF;
  RETURN NULL;
END;
$function$;