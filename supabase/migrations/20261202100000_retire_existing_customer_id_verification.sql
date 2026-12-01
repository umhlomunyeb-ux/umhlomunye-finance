-- Retire manual existing-customer ID verification for the loan-recording platform.
-- Keep existing customer ID data and historical verification metadata intact.
DROP TRIGGER IF EXISTS trg_guard_existing_client_verification_fields ON public.customers;
DROP FUNCTION IF EXISTS public.guard_existing_client_verification_fields();
REVOKE ALL ON FUNCTION public.verify_existing_customer(uuid, text) FROM PUBLIC, anon, authenticated;
DROP FUNCTION IF EXISTS public.verify_existing_customer(uuid, text);
