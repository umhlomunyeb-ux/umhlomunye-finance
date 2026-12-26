CREATE OR REPLACE FUNCTION public.recalculate_loan_ledger(p_loan_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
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
  v_is_payment boolean;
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
    SELECT id, transaction_date, transaction_type, debit, credit,
           interest_paid, principal_paid, balance
    FROM public.loan_transactions
    WHERE loan_id = p_loan_id
    ORDER BY transaction_date ASC NULLS FIRST, created_at ASC, id ASC
    FOR UPDATE
  LOOP
    v_count := v_count + 1;
    v_is_payment := upper(coalesce(v_tx.transaction_type, '')) IN ('PAYMENT', 'REPAYMENT');

    IF v_count = 1 THEN
      -- Preserve the opening amount encoded by the first ledger snapshot.
      v_balance := round(
        coalesce(v_tx.balance, 0)
        - coalesce(v_tx.debit, 0)
        + CASE WHEN v_is_payment THEN 0 ELSE coalesce(v_tx.credit, 0) END,
        2
      );
    END IF;

    IF upper(coalesce(v_tx.transaction_type, '')) = 'INTEREST' THEN
      v_interest_amount := round(greatest(v_balance, 0) * v_interest_rate / 100, 2);
      UPDATE public.loan_transactions
      SET debit = v_interest_amount,
          description = coalesce(nullif(description, ''), 'Interest recalculated on transaction date')
      WHERE id = v_tx.id
        AND debit IS DISTINCT FROM v_interest_amount;
      v_tx.debit := v_interest_amount;
    END IF;

    -- Repayments allocated entirely to interest do not reduce the balance.
    -- Only the explicitly allocated principal_paid portion reduces principal.
    IF v_is_payment THEN
      v_balance := round(
        v_balance + coalesce(v_tx.debit, 0) - coalesce(v_tx.principal_paid, 0),
        2
      );
      v_total_paid := v_total_paid + coalesce(v_tx.credit, 0);
      v_first_payment := least(coalesce(v_first_payment, v_tx.transaction_date::date), v_tx.transaction_date::date);
      v_last_payment := greatest(coalesce(v_last_payment, v_tx.transaction_date::date), v_tx.transaction_date::date);
    ELSE
      v_balance := round(v_balance + coalesce(v_tx.debit, 0) - coalesce(v_tx.credit, 0), 2);
    END IF;

    UPDATE public.loan_transactions
    SET balance = v_balance
    WHERE id = v_tx.id
      AND balance IS DISTINCT FROM v_balance;
  END LOOP;

  IF v_count = 0 THEN
    SELECT current_balance INTO v_balance
    FROM public.loans
    WHERE id = p_loan_id;
    RETURN coalesce(v_balance, 0);
  END IF;

  UPDATE public.loans
  SET current_balance = v_balance,
      interest_amount = greatest(v_balance - coalesce(principal_amount, 0), 0),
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

-- Correct the legacy top-up ledger entry to include 40% interest.
UPDATE public.loan_transactions
SET debit = 2100.00,
    description = 'Staff-recorded top-up: additional principal R1500.00 plus 40% interest'
WHERE id = '3ad342b6-8aa8-40b8-a087-f49d7d7c2b8b'
  AND upper(coalesce(transaction_type, '')) = 'TOP_UP';

-- Recalculate the four affected loans with interest-only payments preserved.
SELECT public.recalculate_loan_ledger(l.id)
FROM public.loans l
WHERE l.loan_number IN ('LN000002', 'LN000004', 'LN000006', 'LN000010');
