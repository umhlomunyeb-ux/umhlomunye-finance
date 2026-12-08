-- Run the loan-agreement creation trigger with its owner's privileges.
-- Keep the underlying agreement function private; authenticated users must not
-- be able to call it directly. The trigger is invoked automatically on loan insert.
CREATE OR REPLACE FUNCTION public.create_loan_agreement_after_loan_insert()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
BEGIN
  PERFORM public.create_loan_agreement(NEW.id);
  RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_loan_agreement_after_loan_insert()
FROM PUBLIC, anon, authenticated;
