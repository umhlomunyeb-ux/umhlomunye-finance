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
  v_transaction_id uuid;
  v_balance numeric(14,2);
  v_total_paid numeric(14,2);
  v_status text;
  v_first_payment date;
  v_last_payment date;
  v_next_interest_date timestamp without time zone;
  v_next_payment_date date;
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
    round(greatest(COALESCE(v_loan.current_balance, 0) - p_amount, 0), 2),
    auth.uid(),
    0,
    p_amount
  )
  RETURNING id INTO v_transaction_id;

  -- Rebuild in transaction_date order so backdated payments affect the
  -- balance and any later interest charges from the date entered by staff.
  PERFORM public.recalculate_loan_ledger(p_loan_id);

  SELECT current_balance, total_paid, loan_status, first_payment_date,
         last_payment_date, next_interest_date, next_payment_date
  INTO v_balance, v_total_paid, v_status, v_first_payment,
       v_last_payment, v_next_interest_date, v_next_payment_date
  FROM public.loans
  WHERE id = p_loan_id
  FOR UPDATE;

  IF COALESCE(v_balance, 0) <= 0 THEN
    UPDATE public.loans
    SET current_balance = 0,
        loan_status = 'Completed',
        next_interest_date = NULL,
        next_payment_date = NULL,
        updated_at = now()
    WHERE id = p_loan_id;
    v_balance := 0;
    v_status := 'Completed';
    v_next_interest_date := NULL;
    v_next_payment_date := NULL;
  END IF;

  RETURN json_build_object(
    'success', true,
    'loan_id', p_loan_id,
    'transaction_id', v_transaction_id,
    'payment_amount', p_amount,
    'interest_paid', 0,
    'principal_paid', p_amount,
    'payment_date', p_payment_date,
    'new_balance', v_balance,
    'total_paid', v_total_paid,
    'loan_status', v_status,
    'first_payment_date', v_first_payment,
    'last_payment_date', v_last_payment,
    'next_interest_date', v_next_interest_date,
    'next_payment_date', v_next_payment_date
  );
END;
$function$;