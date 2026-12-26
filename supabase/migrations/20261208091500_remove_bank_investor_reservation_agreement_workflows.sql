-- Retire bank, investor, loan-funding reservation and loan-agreement workflows.
-- Preserve customers, loans, loan_transactions (including repayments/top-ups),
-- statement generation, and statement verification.
--
-- The user explicitly authorised deletion of all bank/investor/reservation/
-- agreement records after being shown the affected record counts.

DROP TRIGGER IF EXISTS trg_sync_loan_transaction_to_bank ON public.loan_transactions;
DROP TRIGGER IF EXISTS loans_consume_funding_reservation ON public.loans;
DROP TRIGGER IF EXISTS loans_require_verified_funding_reservation ON public.loans;
DROP TRIGGER IF EXISTS trg_create_loan_agreement_after_insert ON public.loans;

DROP TABLE IF EXISTS public.investor_repayments CASCADE;
DROP TABLE IF EXISTS public.investor_interest_charges CASCADE;
DROP TABLE IF EXISTS public.investor_funding_requests CASCADE;
DROP TABLE IF EXISTS public.company_debt_repayments CASCADE;
DROP TABLE IF EXISTS public.company_borrowings CASCADE;
DROP TABLE IF EXISTS public.investors CASCADE;
DROP TABLE IF EXISTS public.loan_funding_bookings CASCADE;
DROP TABLE IF EXISTS public.loan_funding_reservations CASCADE;
DROP TABLE IF EXISTS public.loan_agreement_tokens CASCADE;
DROP TABLE IF EXISTS public.loan_agreements CASCADE;
DROP TABLE IF EXISTS public.loan_top_up_requests CASCADE;
DROP TABLE IF EXISTS public.bank_transactions CASCADE;
DROP TABLE IF EXISTS public.bank_accounts CASCADE;

-- Agreement workflow functions.
DROP FUNCTION IF EXISTS public.create_loan_agreement_after_loan_insert() CASCADE;
DROP FUNCTION IF EXISTS public.create_loan_agreement(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.generate_agreement_number() CASCADE;
DROP FUNCTION IF EXISTS public.set_agreement_number() CASCADE;
DROP FUNCTION IF EXISTS public.accept_loan_agreement(uuid,text,text,inet,text) CASCADE;
DROP FUNCTION IF EXISTS public.verify_loan_agreement(text) CASCADE;
DROP FUNCTION IF EXISTS public.create_signed_agreement_document(uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.audit_loan_agreement_changes() CASCADE;
DROP FUNCTION IF EXISTS public.get_agreement_for_signing(uuid) CASCADE;

-- Bank workflow functions.
DROP FUNCTION IF EXISTS public.create_initial_bank_balance(text,text,numeric,date,text) CASCADE;
DROP FUNCTION IF EXISTS public.add_bank_money(numeric,date,text,text) CASCADE;
DROP FUNCTION IF EXISTS public.audit_bank_account_changes() CASCADE;
DROP FUNCTION IF EXISTS public.audit_bank_transaction_changes() CASCADE;
DROP FUNCTION IF EXISTS public.set_bank_transaction_balance_after() CASCADE;
DROP FUNCTION IF EXISTS public.sync_loan_transaction_to_bank() CASCADE;
DROP FUNCTION IF EXISTS public.verify_company_bank_account(uuid,text,text,text,numeric,boolean) CASCADE;

-- Reservation, funding queue and investor workflow functions.
DROP FUNCTION IF EXISTS public.guard_loan_funding_reservation() CASCADE;
DROP FUNCTION IF EXISTS public.consume_loan_funding_reservation() CASCADE;
DROP FUNCTION IF EXISTS public.create_public_funding_booking(uuid,text,text,date) CASCADE;
DROP FUNCTION IF EXISTS public.cancel_public_funding_booking(uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.get_company_funding_position() CASCADE;
DROP FUNCTION IF EXISTS public.process_funding_queue() CASCADE;
DROP FUNCTION IF EXISTS public.run_automated_funding_cycle() CASCADE;
DROP FUNCTION IF EXISTS public.get_admin_funding_queue_summary() CASCADE;
DROP FUNCTION IF EXISTS public.create_investor(text,text,text,text) CASCADE;
DROP FUNCTION IF EXISTS public.capture_investor_funding_shortfall() CASCADE;
DROP FUNCTION IF EXISTS public.claim_investor_funding_alert(uuid) CASCADE;
DROP FUNCTION IF EXISTS public.complete_investor_funding_alert(uuid,boolean,text) CASCADE;
DROP FUNCTION IF EXISTS public.record_investor_funding_received(uuid,uuid,numeric,date,text) CASCADE;
DROP FUNCTION IF EXISTS public.record_investor_repayment(uuid,numeric,date,text,text) CASCADE;
DROP FUNCTION IF EXISTS public.apply_due_investor_interest() CASCADE;
DROP FUNCTION IF EXISTS public.process_loan_top_up_funding_queue() CASCADE;
DROP FUNCTION IF EXISTS public.notify_mobile_on_investor_funding_request() CASCADE;
DROP FUNCTION IF EXISTS public.notify_mobile_on_top_up_funding_request() CASCADE;
DROP FUNCTION IF EXISTS public.decline_investor_funding_request(uuid,text) CASCADE;
DROP FUNCTION IF EXISTS public.create_company_borrowing_with_agreement(text,numeric,date,text,text,text,uuid,numeric,date) CASCADE;
DROP FUNCTION IF EXISTS public.prepare_public_application_funding(uuid,text) CASCADE;
