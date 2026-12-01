-- Replace staff top-up approval requests with direct ledger recording.
-- Staff must already have paid the additional amount to the customer.
CREATE OR REPLACE FUNCTION public.apply_loan_top_up(
  p_loan_id uuid,
  p_amount numeric
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_loan public.loans%rowtype;
  v_customer public.customers%rowtype;
  v_amount numeric(14,2);
  v_new_principal numeric(14,2);
  v_new_balance numeric(14,2);
  v_balance_increase numeric(14,2);
  v_remaining_months integer;
  v_monthly numeric(14,2);
  v_total numeric(14,2);
  v_tx uuid;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'You must be logged in to record a top-up.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.users u
    WHERE u.id = auth.uid()
      AND coalesce(u.is_active, false) = true
      AND coalesce(u.is_deleted, false) = false
  ) THEN
    RAISE EXCEPTION 'Only an active staff member can record a loan top-up.';
  END IF;

  v_amount := round(coalesce(p_amount, 0), 2);
  IF p_loan_id IS NULL OR v_amount <= 0 THEN
    RAISE EXCEPTION 'Select a loan and enter a valid top-up amount.';
  END IF;

  SELECT * INTO v_loan
  FROM public.loans
  WHERE id = p_loan_id AND coalesce(is_deleted, false) = false
  FOR UPDATE;

  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found.'; END IF;
  IF lower(coalesce(v_loan.loan_status, '')) <> 'active' THEN
    RAISE EXCEPTION 'Only active loans can be topped up.';
  END IF;

  SELECT * INTO v_customer
  FROM public.customers
  WHERE id = v_loan.customer_id
  FOR UPDATE;

  IF NOT FOUND
     OR coalesce(v_customer.is_blacklisted, false)
     OR coalesce(v_customer.is_deleted, false) THEN
    RAISE EXCEPTION 'This customer cannot receive a top-up.';
  END IF;

  -- Add the additional principal and its standard 40% interest.
  -- This records money already given to the customer; it creates no request
  -- and deliberately creates no bank transaction.
  v_new_principal := round(coalesce(v_loan.principal_amount, 0) + v_amount, 2);
  v_balance_increase := round(v_amount * 1.40, 2);
  v_new_balance := round(coalesce(v_loan.current_balance, 0) + v_balance_increase, 2);
  v_remaining_months := CASE WHEN v_new_principal >= 5000 THEN 2 ELSE 1 END;

  IF v_remaining_months = 2 THEN
    v_monthly := round((v_new_principal * 1.40 * 1.40) / 2.40, 2);
  ELSE
    v_monthly := round(v_new_principal * 1.40, 2);
  END IF;

  v_total := round(coalesce(v_loan.total_paid, 0) + (v_monthly * v_remaining_months), 2);

  INSERT INTO public.loan_transactions (
    loan_id, transaction_date, transaction_type, description,
    debit, credit, balance, created_by
  ) VALUES (
    v_loan.id, now(), 'TOP_UP',
    'Staff-recorded top-up: additional principal R' ||
      to_char(v_amount, 'FM999999999990.00') || ' plus 40% interest',
    v_balance_increase, 0, v_new_balance, auth.uid()
  )
  RETURNING id INTO v_tx;

  UPDATE public.loans
  SET principal_amount = v_new_principal,
      current_balance = v_new_balance,
      interest_amount = greatest(v_new_balance - v_new_principal, 0),
      interest_rate = 40,
      term_months = v_remaining_months,
      monthly_repayment = v_monthly,
      total_repayment = v_total,
      updated_at = now()
  WHERE id = v_loan.id;

  RETURN jsonb_build_object(
    'success', true,
    'loan_id', v_loan.id,
    'ledger_transaction_id', v_tx,
    'additional_principal', v_amount,
    'interest_added', v_balance_increase - v_amount,
    'principal_amount', v_new_principal,
    'current_balance', v_new_balance,
    'term_months', v_remaining_months,
    'monthly_repayment', v_monthly,
    'total_repayment', v_total,
    'bank_balance_changed', false
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.apply_loan_top_up(uuid, numeric) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.apply_loan_top_up(uuid, numeric) TO authenticated;

-- Retire the request/approval workflow. Keep old rows for audit history.
REVOKE ALL ON FUNCTION public.request_loan_top_up(uuid, numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.approve_loan_top_up(uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reject_loan_top_up(uuid, text) FROM PUBLIC, anon, authenticated;

-- Retire credit-limit increase requests without deleting their history.
REVOKE ALL ON FUNCTION public.review_credit_limit_increase_request(uuid, boolean, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON TABLE public.credit_limit_increase_requests FROM PUBLIC, anon, authenticated;
DROP POLICY IF EXISTS "Active admins can view credit limit increase requests" ON public.credit_limit_increase_requests;
DROP POLICY IF EXISTS "Active admins can update credit limit increase requests" ON public.credit_limit_increase_requests;
