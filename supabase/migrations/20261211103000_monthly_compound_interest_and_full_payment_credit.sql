-- Standard loan payment and recurring monthly interest schedule.
-- Special loans use separate tables/functions and are not affected.

CREATE OR REPLACE FUNCTION public.set_initial_loan_interest_date()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public, pg_catalog
AS $function$
BEGIN
  IF COALESCE(NEW.current_balance, 0) > 0
     AND lower(COALESCE(NEW.loan_status, 'active')) = 'active'
     AND NEW.next_interest_date IS NULL THEN
    NEW.next_interest_date :=
      (COALESCE(NEW.next_payment_date, NEW.first_payment_date)::timestamp
       + interval '8 days');
  END IF;
  RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_set_initial_loan_interest_date ON public.loans;
CREATE TRIGGER trg_set_initial_loan_interest_date
BEFORE INSERT ON public.loans
FOR EACH ROW
EXECUTE FUNCTION public.set_initial_loan_interest_date();

CREATE OR REPLACE FUNCTION public.record_loan_payment(
  p_loan_id uuid,
  p_amount numeric,
  p_payment_date date,
  p_notes text DEFAULT ''
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public, pg_catalog
AS $function$
DECLARE
  v_loan public.loans%ROWTYPE;
  v_new_balance numeric(14,2);
  v_new_total_paid numeric(14,2);
  v_new_status text;
  v_transaction_id uuid;
  v_first_payment date;
  v_last_payment date;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication is required to record a loan payment.';
  END IF;
  IF p_loan_id IS NULL THEN RAISE EXCEPTION 'Loan ID is required.'; END IF;
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RAISE EXCEPTION 'Payment amount must be greater than zero.';
  END IF;
  IF p_payment_date IS NULL THEN RAISE EXCEPTION 'Payment date is required.'; END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found.'; END IF;
  IF lower(COALESCE(v_loan.loan_status, '')) IN ('completed', 'void', 'cancelled') THEN
    RAISE EXCEPTION 'This loan is not available for repayment. Current status: %', v_loan.loan_status;
  END IF;
  IF p_amount > COALESCE(v_loan.current_balance, 0) + 0.01 THEN
    RAISE EXCEPTION 'Payment amount (%) cannot be greater than the current balance (%).',
      p_amount, COALESCE(v_loan.current_balance, 0);
  END IF;

  -- A payment is a full-balance reduction. No interest/principal split.
  v_new_balance := round(greatest(COALESCE(v_loan.current_balance, 0) - p_amount, 0), 2);
  v_new_total_paid := round(COALESCE(v_loan.total_paid, 0) + p_amount, 2);
  v_new_status := CASE WHEN v_new_balance <= 0 THEN 'Completed' ELSE 'Active' END;

  INSERT INTO public.loan_transactions (
    loan_id, transaction_date, transaction_type, description,
    debit, credit, balance, created_by, interest_paid, principal_paid
  ) VALUES (
    p_loan_id,
    p_payment_date::timestamp,
    'Payment',
    CASE WHEN trim(COALESCE(p_notes, '')) = '' THEN 'Loan repayment' ELSE p_notes END,
    0,
    p_amount,
    v_new_balance,
    auth.uid(),
    0,
    p_amount
  )
  RETURNING id INTO v_transaction_id;

  -- Keep the original monthly interest schedule. If an older active loan
  -- has no schedule yet, anchor it to the next scheduled payment date + 8 days.
  IF v_new_balance <= 0 THEN
    UPDATE public.loans
    SET current_balance = 0,
        total_paid = v_new_total_paid,
        loan_status = 'Completed',
        last_payment_date = p_payment_date,
        next_interest_date = NULL,
        next_payment_date = NULL,
        updated_at = now()
    WHERE id = p_loan_id;
  ELSE
    UPDATE public.loans
    SET current_balance = v_new_balance,
        total_paid = v_new_total_paid,
        loan_status = v_new_status,
        first_payment_date = COALESCE(first_payment_date, p_payment_date),
        last_payment_date = p_payment_date,
        next_interest_date = COALESCE(
          next_interest_date,
          COALESCE(next_payment_date, first_payment_date, p_payment_date)::timestamp
            + interval '8 days'
        ),
        updated_at = now()
    WHERE id = p_loan_id;
  END IF;

  SELECT first_payment_date, last_payment_date
  INTO v_first_payment, v_last_payment
  FROM public.loans
  WHERE id = p_loan_id;

  RETURN json_build_object(
    'success', true,
    'loan_id', p_loan_id,
    'transaction_id', v_transaction_id,
    'payment_amount', p_amount,
    'interest_paid', 0,
    'principal_paid', p_amount,
    'payment_date', p_payment_date,
    'new_balance', v_new_balance,
    'total_paid', v_new_total_paid,
    'loan_status', v_new_status,
    'first_payment_date', v_first_payment,
    'last_payment_date', v_last_payment,
    'next_interest_date', (
      SELECT next_interest_date FROM public.loans WHERE id = p_loan_id
    ),
    'next_payment_date', (
      SELECT next_payment_date FROM public.loans WHERE id = p_loan_id
    )
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.apply_due_loan_interest(
  p_as_of timestamp without time zone DEFAULT (CURRENT_TIMESTAMP AT TIME ZONE 'UTC')
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public, pg_catalog
AS $function$
DECLARE
  loan_record record;
  v_rate numeric(8,4);
  v_enabled boolean;
  v_balance numeric(14,2);
  v_interest numeric(14,2);
  v_next_date timestamp without time zone;
  v_new_balance numeric(14,2);
BEGIN
  SELECT COALESCE(tier_1_interest_rate, 40),
         COALESCE(interest_cycle_enabled, true)
  INTO v_rate, v_enabled
  FROM public.system_settings
  ORDER BY updated_at DESC
  LIMIT 1;

  IF NOT COALESCE(v_enabled, true) THEN RETURN; END IF;
  v_rate := COALESCE(v_rate, 40);

  FOR loan_record IN
    SELECT l.*
    FROM public.loans l
    WHERE l.loan_status = 'Active'
      AND COALESCE(l.is_deleted, false) = false
      AND COALESCE(l.current_balance, 0) > 0
      AND l.next_interest_date IS NOT NULL
      AND l.next_interest_date <= p_as_of
    FOR UPDATE OF l
  LOOP
    v_balance := round(COALESCE(loan_record.current_balance, 0), 2);
    v_next_date := loan_record.next_interest_date;

    -- Charge on the first payment date + 8 days, then on the same
    -- calendar day in each following month until the balance is cleared.
    WHILE v_next_date IS NOT NULL
      AND v_next_date <= p_as_of
      AND v_balance > 0
    LOOP
      v_interest := round(
        v_balance * COALESCE(NULLIF(loan_record.interest_rate, 0), v_rate) / 100,
        2
      );
      v_new_balance := round(v_balance + v_interest, 2);

      IF v_interest > 0 THEN
        INSERT INTO public.loan_transactions (
          loan_id, transaction_date, transaction_type, description,
          debit, credit, balance, created_by
        ) VALUES (
          loan_record.id,
          v_next_date,
          'INTEREST',
          'Monthly compounded interest: first charge 8 days after the scheduled first payment date',
          v_interest,
          0,
          v_new_balance,
          NULL
        );
      END IF;

      v_balance := v_new_balance;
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

-- Correct only LN000002's payment entered on 11 December. Preserve the
-- earlier 13 November payment allocation and all other correct loan balances.
UPDATE public.loan_transactions t
SET interest_paid = 0,
    principal_paid = t.credit
FROM public.loans l
WHERE t.loan_id = l.id
  AND l.loan_number = 'LN000002'
  AND upper(COALESCE(t.transaction_type, '')) IN ('PAYMENT', 'REPAYMENT')
  AND t.transaction_date::date = DATE '2026-12-11'
  AND t.credit = 3000;

-- Rebuild LN000002's balance using the corrected full-payment amount.
SELECT public.recalculate_loan_ledger(id)
FROM public.loans
WHERE loan_number = 'LN000002';

-- Initialize missing future schedules without changing any loan balance.
-- If an interest charge already exists, schedule the next monthly anniversary.
DO $schedule$
DECLARE
  r record;
  v_candidate timestamp without time zone;
  v_local_today date := (CURRENT_TIMESTAMP AT TIME ZONE 'Africa/Johannesburg')::date;
BEGIN
  FOR r IN
    SELECT id, next_payment_date, first_payment_date, last_interest_date
    FROM public.loans
    WHERE loan_status = 'Active'
      AND COALESCE(is_deleted, false) = false
      AND COALESCE(current_balance, 0) > 0
      AND next_interest_date IS NULL
  LOOP
    IF r.last_interest_date IS NOT NULL THEN
      v_candidate := r.last_interest_date + interval '1 month';
    ELSE
      v_candidate := COALESCE(r.next_payment_date, r.first_payment_date)::timestamp
                     + interval '8 days';
    END IF;

    -- Do not create retroactive charges for periods before this rollout.
    -- Preserve the balance and resume at the next future monthly due date.
    WHILE v_candidate::date <= v_local_today LOOP
      v_candidate := v_candidate + interval '1 month';
    END LOOP;

    UPDATE public.loans
    SET next_interest_date = v_candidate
    WHERE id = r.id;
  END LOOP;
END;
$schedule$;
