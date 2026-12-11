-- Standard-loan payment allocation: legacy entries retain their historical
-- balance treatment; payments recorded from 11 Dec 2026 onward reduce the
-- balance by the full cash amount, with interest paid first.

CREATE OR REPLACE FUNCTION public.recalculate_loan_ledger(p_loan_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_tx record;
  v_balance numeric(14,2) := 0;
  v_principal numeric(14,2) := 0;
  v_total_paid numeric(14,2) := 0;
  v_first_payment date;
  v_last_payment date;
  v_count integer := 0;
  v_status text;
  v_is_payment boolean;
  v_interest_due numeric(14,2);
  v_interest_paid numeric(14,2);
  v_principal_paid numeric(14,2);
BEGIN
  IF p_loan_id IS NULL THEN RAISE EXCEPTION 'Loan ID is required.'; END IF;
  PERFORM 1 FROM public.loans WHERE id = p_loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found.'; END IF;

  SELECT round(COALESCE(SUM(
    CASE
      WHEN upper(COALESCE(transaction_type, '')) = 'LOAN' THEN COALESCE(debit, 0)
      WHEN upper(COALESCE(transaction_type, '')) = 'TOP_UP' THEN COALESCE(debit, 0) / 1.40
      ELSE 0
    END
  ), 0), 2)
  INTO v_principal
  FROM public.loan_transactions
  WHERE loan_id = p_loan_id;

  FOR v_tx IN
    SELECT id, transaction_date, transaction_type, debit, credit,
           interest_paid, principal_paid, balance, created_at
    FROM public.loan_transactions
    WHERE loan_id = p_loan_id
    ORDER BY transaction_date ASC NULLS FIRST, created_at ASC, id ASC
    FOR UPDATE
  LOOP
    v_count := v_count + 1;
    v_is_payment := upper(COALESCE(v_tx.transaction_type, '')) IN ('PAYMENT', 'REPAYMENT');

    IF v_count = 1 THEN
      v_balance := round(
        COALESCE(v_tx.balance, 0) - COALESCE(v_tx.debit, 0)
        + CASE WHEN v_is_payment THEN 0 ELSE COALESCE(v_tx.credit, 0) END, 2
      );
    END IF;

    IF v_is_payment THEN
      IF v_tx.created_at >= TIMESTAMPTZ '2026-12-11 00:00:00+00' THEN
        v_interest_due := round(greatest(v_balance - v_principal, 0), 2);
        v_interest_paid := least(COALESCE(v_tx.credit, 0), v_interest_due);
        v_principal_paid := greatest(COALESCE(v_tx.credit, 0) - v_interest_paid, 0);

        UPDATE public.loan_transactions
        SET interest_paid = v_interest_paid, principal_paid = v_principal_paid
        WHERE id = v_tx.id;

        v_balance := round(v_balance + COALESCE(v_tx.debit, 0) - COALESCE(v_tx.credit, 0), 2);
        v_principal := greatest(round(v_principal - v_principal_paid, 2), 0);
      ELSE
        v_principal_paid := COALESCE(v_tx.principal_paid, 0);
        v_balance := round(v_balance + COALESCE(v_tx.debit, 0) - v_principal_paid, 2);
        v_principal := greatest(round(v_principal - v_principal_paid, 2), 0);
      END IF;

      v_total_paid := v_total_paid + COALESCE(v_tx.credit, 0);
      v_first_payment := least(COALESCE(v_first_payment, v_tx.transaction_date::date), v_tx.transaction_date::date);
      v_last_payment := greatest(COALESCE(v_last_payment, v_tx.transaction_date::date), v_tx.transaction_date::date);
    ELSE
      v_balance := round(v_balance + COALESCE(v_tx.debit, 0) - COALESCE(v_tx.credit, 0), 2);
    END IF;

    UPDATE public.loan_transactions SET balance = v_balance
    WHERE id = v_tx.id AND balance IS DISTINCT FROM v_balance;
  END LOOP;

  IF v_count = 0 THEN
    SELECT current_balance INTO v_balance FROM public.loans WHERE id = p_loan_id;
    RETURN COALESCE(v_balance, 0);
  END IF;

  UPDATE public.loans
  SET principal_amount = v_principal,
      current_balance = greatest(v_balance, 0),
      interest_amount = greatest(v_balance - v_principal, 0),
      total_paid = round(v_total_paid, 2),
      first_payment_date = COALESCE(v_first_payment, first_payment_date),
      last_payment_date = COALESCE(v_last_payment, last_payment_date),
      loan_status = CASE
        WHEN lower(COALESCE(loan_status, '')) IN ('active', 'completed')
          THEN CASE WHEN v_balance <= 0 THEN 'Completed' ELSE 'Active' END
        ELSE loan_status
      END,
      updated_at = now()
  WHERE id = p_loan_id
  RETURNING loan_status INTO v_status;

  RETURN greatest(v_balance, 0);
END;
$function$;

CREATE OR REPLACE FUNCTION public.record_loan_payment(
  p_loan_id uuid, p_amount numeric, p_payment_date date, p_notes text DEFAULT ''
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_transaction_id uuid;
  v_balance numeric(14,2);
  v_total_paid numeric(14,2);
  v_status text;
  v_first_payment date;
  v_last_payment date;
  v_next_interest_date timestamp without time zone;
  v_next_payment_date date;
  v_interest_paid numeric(14,2);
  v_principal_paid numeric(14,2);
  v_remaining_principal numeric(14,2);
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Authentication is required to record a loan payment.'; END IF;
  IF p_loan_id IS NULL THEN RAISE EXCEPTION 'Loan ID is required.'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN RAISE EXCEPTION 'Payment amount must be greater than zero.'; END IF;
  IF p_payment_date IS NULL THEN RAISE EXCEPTION 'Payment date is required.'; END IF;

  SELECT * INTO v_loan FROM public.loans WHERE id = p_loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found.'; END IF;
  IF lower(COALESCE(v_loan.loan_status, '')) IN ('completed', 'void', 'cancelled') THEN
    RAISE EXCEPTION 'This loan is not available for repayment. Current status: %', v_loan.loan_status;
  END IF;
  IF p_amount > COALESCE(v_loan.current_balance, 0) + 0.01 THEN
    RAISE EXCEPTION 'Payment amount (%) cannot be greater than the current balance (%).',
      p_amount, COALESCE(v_loan.current_balance, 0);
  END IF;

  INSERT INTO public.loan_transactions (
    loan_id, transaction_date, transaction_type, description,
    debit, credit, balance, created_by, interest_paid, principal_paid
  ) VALUES (
    p_loan_id, p_payment_date::timestamp, 'Payment',
    CASE WHEN trim(COALESCE(p_notes, '')) = '' THEN 'Loan repayment' ELSE p_notes END,
    0, p_amount, round(greatest(COALESCE(v_loan.current_balance, 0) - p_amount, 0), 2),
    auth.uid(), 0, 0
  ) RETURNING id INTO v_transaction_id;

  PERFORM public.recalculate_loan_ledger(p_loan_id);

  SELECT current_balance, total_paid, loan_status, first_payment_date,
         last_payment_date, next_interest_date, next_payment_date, principal_amount
  INTO v_balance, v_total_paid, v_status, v_first_payment,
       v_last_payment, v_next_interest_date, v_next_payment_date, v_remaining_principal
  FROM public.loans WHERE id = p_loan_id FOR UPDATE;

  SELECT interest_paid, principal_paid
  INTO v_interest_paid, v_principal_paid
  FROM public.loan_transactions WHERE id = v_transaction_id;

  IF COALESCE(v_balance, 0) <= 0 THEN
    UPDATE public.loans
    SET current_balance = 0, principal_amount = 0, loan_status = 'Completed',
        next_interest_date = NULL, next_payment_date = NULL, updated_at = now()
    WHERE id = p_loan_id;
    v_balance := 0;
    v_remaining_principal := 0;
    v_status := 'Completed';
    v_next_interest_date := NULL;
    v_next_payment_date := NULL;
  END IF;

  RETURN json_build_object(
    'success', true, 'loan_id', p_loan_id, 'transaction_id', v_transaction_id,
    'payment_amount', p_amount, 'interest_paid', COALESCE(v_interest_paid, 0),
    'principal_paid', COALESCE(v_principal_paid, 0), 'payment_date', p_payment_date,
    'new_balance', v_balance, 'remaining_principal', v_remaining_principal,
    'total_paid', v_total_paid, 'loan_status', v_status,
    'first_payment_date', v_first_payment, 'last_payment_date', v_last_payment,
    'next_interest_date', v_next_interest_date, 'next_payment_date', v_next_payment_date
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_due_loan_interest(
  p_as_of timestamp without time zone DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  loan_record record;
  v_rate numeric(8,4);
  v_enabled boolean;
  v_principal numeric(14,2);
  v_balance numeric(14,2);
  v_interest numeric(14,2);
  v_next_date timestamp without time zone;
BEGIN
  SELECT COALESCE(tier_1_interest_rate, 40), COALESCE(interest_cycle_enabled, true)
  INTO v_rate, v_enabled
  FROM public.system_settings ORDER BY updated_at DESC LIMIT 1;

  IF NOT COALESCE(v_enabled, true) THEN RETURN; END IF;
  v_rate := COALESCE(v_rate, 40);

  FOR loan_record IN
    SELECT l.* FROM public.loans l
    WHERE l.loan_status = 'Active'
      AND COALESCE(l.is_deleted, false) = false
      AND COALESCE(l.current_balance, 0) > 0
      AND l.next_interest_date IS NOT NULL
      AND l.next_interest_date <= p_as_of
    FOR UPDATE OF l
  LOOP
    v_balance := round(COALESCE(loan_record.current_balance, 0), 2);
    v_principal := round(COALESCE(loan_record.principal_amount, 0), 2);
    v_next_date := loan_record.next_interest_date;

    WHILE v_next_date IS NOT NULL AND v_next_date <= p_as_of AND v_principal > 0 LOOP
      v_interest := round(v_principal * COALESCE(NULLIF(loan_record.interest_rate, 0), v_rate) / 100, 2);
      IF v_interest > 0 THEN
        v_balance := round(v_balance + v_interest, 2);
        INSERT INTO public.loan_transactions (
          loan_id, transaction_date, transaction_type, description,
          debit, credit, balance, created_by
        ) VALUES (
          loan_record.id, v_next_date, 'INTEREST',
          'Monthly interest calculated on remaining principal',
          v_interest, 0, v_balance, NULL
        );
      END IF;
      v_next_date := v_next_date + interval '1 month';
    END LOOP;

    UPDATE public.loans
    SET current_balance = v_balance,
        interest_amount = greatest(v_balance - COALESCE(principal_amount, 0), 0),
        last_interest_date = CASE
          WHEN v_next_date IS DISTINCT FROM loan_record.next_interest_date
          THEN v_next_date - interval '1 month'
          ELSE last_interest_date
        END,
        next_interest_date = CASE WHEN v_balance <= 0 THEN NULL ELSE v_next_date END,
        loan_status = CASE WHEN v_balance <= 0 THEN 'Completed' ELSE 'Active' END,
        next_payment_date = CASE WHEN v_balance <= 0 THEN NULL ELSE next_payment_date END,
        updated_at = now()
    WHERE id = loan_record.id;
  END LOOP;
END;
$function$;

-- Correct the 11 December LN000002 payment without rewriting older entries.
UPDATE public.loan_transactions t
SET interest_paid = 3000.00, principal_paid = 0.00
FROM public.loans l
WHERE t.loan_id = l.id AND l.loan_number = 'LN000002'
  AND t.transaction_date::date = DATE '2026-12-11'
  AND lower(COALESCE(t.transaction_type, '')) = 'payment'
  AND t.credit = 3000.00;

SELECT public.recalculate_loan_ledger(l.id)
FROM public.loans l WHERE l.loan_number = 'LN000002';
