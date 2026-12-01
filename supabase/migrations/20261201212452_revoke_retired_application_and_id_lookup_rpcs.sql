REVOKE ALL ON FUNCTION public.approve_loan_application(uuid, uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.customer_id_number_exists(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lookup_public_customer_by_id_number(text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.verify_existing_customer(uuid, text) FROM PUBLIC, anon, authenticated;
