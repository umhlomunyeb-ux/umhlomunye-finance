CREATE OR REPLACE FUNCTION public.recalculate_loan_ledger(p_loan_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $function$
DECLARE
  v_tx record;
  v_balance numeric(14,2) := 0;
  v_total_paid numeric(14,2) := 0;
  v_first_payment date;
  v_last_payment date;
  v_count integer := 0;
  v_status text;
  v_interest_rate numeric(8,4);
  v_interest_amount numeric(14,2);
BEGIN
  IF p_loan_id IS NULL THEN
    RAISE EXCEPTION 'Loan ID is required.';
  END IF;

  SELECT coalesce(nullif(interest_rate, 0), 40)
  INTO v_interest_rate
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Loan not found.';
  END IF;

  FOR v_tx IN
    SELECT id, transaction_date, transaction_type, debit, credit, balance
    FROM public.loan_transactions
    WHERE loan_id = p_loan_id
    ORDER BY transaction_date ASC NULLS FIRST, created_at ASC, id ASC
    FOR UPDATE
  LOOP
    v_count := v_count + 1;

    -- Preserve the opening balance encoded in the earliest ledger snapshot.
    IF v_count = 1 THEN
      v_balance := round(
        coalesce(v_tx.balance, 0)
        - coalesce(v_tx.debit, 0)
        + coalesce(v_tx.credit, 0),
        2
      );
    END IF;

    -- Recalculate dated interest using the balance immediately before the charge.
    IF upper(coalesce(v_tx.transaction_type, '')) = 'INTEREST' THEN
      v_interest_amount := round(greatest(v_balance, 0) * v_interest_rate / 100, 2);
      UPDATE public.loan_transactions
      SET debit = v_interest_amount
      WHERE id = v_tx.id
        AND debit IS DISTINCT FROM v_interest_amount;
      v_tx.debit := v_interest_amount;
    END IF;

    v_balance := round(v_balance + coalesce(v_tx.debit, 0) - coalesce(v_tx.credit, 0), 2);

    UPDATE public.loan_transactions
    SET balance = v_balance
    WHERE id = v_tx.id
      AND balance IS DISTINCT FROM v_balance;

    IF upper(coalesce(v_tx.transaction_type, '')) IN ('PAYMENT', 'REPAYMENT') THEN
      v_total_paid := v_total_paid + coalesce(v_tx.credit, 0);
      v_first_payment := least(coalesce(v_first_payment, v_tx.transaction_date::date), v_tx.transaction_date::date);
      v_last_payment := greatest(coalesce(v_last_payment, v_tx.transaction_date::date), v_tx.transaction_date::date);
    END IF;
  END LOOP;

  IF v_count = 0 THEN
    SELECT current_balance INTO v_balance
    FROM public.loans
    WHERE id = p_loan_id;
    RETURN coalesce(v_balance, 0);
  END IF;

  UPDATE public.loans
  SET current_balance = v_balance,
      total_paid = round(v_total_paid, 2),
      first_payment_date = coalesce(v_first_payment, first_payment_date),
      last_payment_date = coalesce(v_last_payment, last_payment_date),
      loan_status = CASE
        WHEN lower(coalesce(loan_status, '')) IN ('active', 'completed')
          THEN CASE WHEN v_balance <= 0 THEN 'Completed' ELSE 'Active' END
        ELSE loan_status
      END,
      updated_at = now()
  WHERE id = p_loan_id
  RETURNING loan_status INTO v_status;

  RETURN v_balance;
END;
$function$;

REVOKE ALL ON FUNCTION public.recalculate_loan_ledger(uuid) FROM PUBLIC, anon, authenticated;

DO $backfill$
DECLARE r record;
BEGIN
  FOR r IN
    SELECT DISTINCT loan_id
    FROM public.loan_transactions
    WHERE upper(coalesce(transaction_type, '')) = 'INTEREST'
  LOOP
    PERFORM public.recalculate_loan_ledger(r.loan_id);
  END LOOP;
END;
$backfill$;