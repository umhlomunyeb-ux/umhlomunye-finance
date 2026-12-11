-- Capitalise unpaid interest into remaining principal for standard loans.
-- Payments still reduce the total balance by the full amount received.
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
  FROM public.loan_transactions WHERE loan_id = p_loan_id;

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
        -- Unpaid interest increases principal; any payment above interest reduces it.
        v_principal := greatest(round(v_principal + v_interest_due - COALESCE(v_tx.credit, 0), 2), 0);
      ELSE
        -- Preserve the historical treatment of payments entered before cutover.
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

    UPDATE public.loan_transactions
    SET balance = v_balance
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
