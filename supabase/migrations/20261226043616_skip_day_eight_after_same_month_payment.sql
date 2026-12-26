-- Charge recurring interest immediately after a repayment when that
-- interest month has not already been charged. If no repayment arrives
-- before the scheduled date, apply_due_loan_interest keeps the 8-day rule.
-- This migration changes functions only; it does not rewrite loan records.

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
  v_interest_transaction_id uuid;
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
  v_rate numeric(8,4);
  v_enabled boolean;
  v_interest numeric(14,2) := 0;
  v_charge_immediately boolean := false;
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

  SELECT COALESCE(tier_1_interest_rate, 40), COALESCE(interest_cycle_enabled, true)
  INTO v_rate, v_enabled
  FROM public.system_settings
  ORDER BY updated_at DESC
  LIMIT 1;
  v_rate := COALESCE(NULLIF(v_loan.interest_rate, 0), v_rate, 40);

  INSERT INTO public.loan_transactions (
    loan_id, transaction_date, transaction_type, description,
    debit, credit, balance, created_by, interest_paid, principal_paid
  ) VALUES (
    p_loan_id, p_payment_date::timestamp, 'Payment',
    CASE WHEN trim(COALESCE(p_notes, '')) = '' THEN 'Loan repayment' ELSE p_notes END,
    0, p_amount,
    round(greatest(COALESCE(v_loan.current_balance, 0) - p_amount, 0), 2),
    auth.uid(), 0, 0
  ) RETURNING id INTO v_transaction_id;

  -- Rebuild allocations from the payment first. Any immediate interest
  -- is then posted as a separate debit after the payment transaction.
  PERFORM public.recalculate_loan_ledger(p_loan_id);

  SELECT current_balance, total_paid, loan_status, first_payment_date,
         last_payment_date, next_interest_date, next_payment_date, principal_amount
  INTO v_balance, v_total_paid, v_status, v_first_payment,
       v_last_payment, v_next_interest_date, v_next_payment_date, v_remaining_principal
  FROM public.loans WHERE id = p_loan_id FOR UPDATE;

  -- A scheduled charge already recorded in this calendar month wins:
  -- do not charge a second time. Otherwise the payment triggers interest
  -- immediately on the remaining principal, unless the balance is zero.
  v_charge_immediately :=
    COALESCE(v_enabled, true)
    AND COALESCE(v_balance, 0) > 0
    AND COALESCE(v_remaining_principal, 0) > 0
    AND (
      v_loan.last_interest_date IS NULL
      OR date_trunc('month', v_loan.last_interest_date)
         IS DISTINCT FROM date_trunc('month', p_payment_date::timestamp)
    );

  IF v_charge_immediately THEN
    v_interest := round(v_remaining_principal * v_rate / 100, 2);

    IF v_interest > 0 THEN
      INSERT INTO public.loan_transactions (
        loan_id, transaction_date, transaction_type, description,
        debit, credit, balance, created_by
      ) VALUES (
        p_loan_id, p_payment_date::timestamp, 'INTEREST',
        'Immediate monthly interest after repayment; scheduled 8-day charge skipped for this month',
        v_interest, 0, round(v_balance + v_interest, 2), NULL
      ) RETURNING id INTO v_interest_transaction_id;

      PERFORM public.recalculate_loan_ledger(p_loan_id);

      SELECT current_balance, total_paid, loan_status, first_payment_date,
             last_payment_date, next_interest_date, next_payment_date, principal_amount
      INTO v_balance, v_total_paid, v_status, v_first_payment,
           v_last_payment, v_next_interest_date, v_next_payment_date, v_remaining_principal
      FROM public.loans WHERE id = p_loan_id FOR UPDATE;

      -- Move the scheduled date past the month charged immediately.
      -- If the payment was recorded after an overdue date but the scheduled
      -- job had not run, skip missed dates rather than double-charging.
      IF v_next_interest_date IS NOT NULL THEN
        WHILE date_trunc('month', v_next_interest_date) <= date_trunc('month', p_payment_date::timestamp) LOOP
          v_next_interest_date := v_next_interest_date + interval '1 month';
        END LOOP;
      ELSE
        v_next_interest_date :=
          (COALESCE(v_loan.next_payment_date, v_loan.first_payment_date, p_payment_date)::timestamp
            + interval '8 days');
        WHILE date_trunc('month', v_next_interest_date) <= date_trunc('month', p_payment_date::timestamp) LOOP
          v_next_interest_date := v_next_interest_date + interval '1 month';
        END LOOP;
      END IF;

      UPDATE public.loans
      SET last_interest_date = p_payment_date::timestamp,
          next_interest_date = v_next_interest_date,
          updated_at = now()
      WHERE id = p_loan_id;
    END IF;
  END IF;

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
  ELSE
    SELECT current_balance, total_paid, loan_status, first_payment_date,
           last_payment_date, next_interest_date, next_payment_date, principal_amount
    INTO v_balance, v_total_paid, v_status, v_first_payment,
         v_last_payment, v_next_interest_date, v_next_payment_date, v_remaining_principal
    FROM public.loans WHERE id = p_loan_id;
  END IF;

  SELECT interest_paid, principal_paid
  INTO v_interest_paid, v_principal_paid
  FROM public.loan_transactions WHERE id = v_transaction_id;

  RETURN json_build_object(
    'success', true, 'loan_id', p_loan_id, 'transaction_id', v_transaction_id,
    'payment_amount', p_amount, 'interest_paid', COALESCE(v_interest_paid, 0),
    'principal_paid', COALESCE(v_principal_paid, 0), 'immediate_interest_charged', v_interest,
    'interest_transaction_id', v_interest_transaction_id, 'payment_date', p_payment_date,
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
      -- Defensive idempotency: if this loan already had an interest
      -- transaction in the scheduled date's month, skip that month.
      IF loan_record.last_interest_date IS NULL
         OR date_trunc('month', loan_record.last_interest_date)
            IS DISTINCT FROM date_trunc('month', v_next_date) THEN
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
          loan_record.last_interest_date := v_next_date;
        END IF;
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

REVOKE ALL ON FUNCTION public.record_loan_payment(uuid, numeric, date, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_loan_payment(uuid, numeric, date, text) TO authenticated;
