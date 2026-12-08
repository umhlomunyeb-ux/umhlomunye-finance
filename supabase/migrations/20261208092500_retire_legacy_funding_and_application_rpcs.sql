-- Retire legacy application, funding-reservation and company borrowing RPCs.
DROP FUNCTION IF EXISTS public.approve_loan_application(uuid,uuid) CASCADE;
DROP FUNCTION IF EXISTS public.create_company_borrowing(text,numeric,date,text,text) CASCADE;
DROP FUNCTION IF EXISTS public.repay_company_debt(uuid,numeric,date,text,text) CASCADE;
DROP FUNCTION IF EXISTS public.record_company_debt_repayment(uuid,numeric,date,text,text) CASCADE;
DROP FUNCTION IF EXISTS public.audit_company_debt_repayment_changes() CASCADE;
DROP FUNCTION IF EXISTS public.audit_company_borrowing_changes() CASCADE;
DROP FUNCTION IF EXISTS public.get_public_application_offer(uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.accept_public_loan_offer(uuid,text,boolean,text) CASCADE;
DROP FUNCTION IF EXISTS public.finalize_accepted_public_loan_offer(uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.expire_public_loan_offers() CASCADE;
DROP FUNCTION IF EXISTS public.approve_loan_top_up(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.cancel_unfinished_public_application(uuid,text) CASCADE;
