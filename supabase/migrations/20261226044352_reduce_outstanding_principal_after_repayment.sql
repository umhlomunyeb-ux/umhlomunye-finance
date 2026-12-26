CREATE OR REPLACE FUNCTION public.recalculate_loan_ledger(p_loan_id uuid)
 RETURNS numeric
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_catalog'
AS $function$
DECLARE
  v_tx record;
  v_balance numeric(14,2):=0;
  v_principal numeric(14,2):=0;
  v_remaining_principal numeric(14,2):=0;
  v_existing_principal numeric(14,2):=0;
  v_total_paid numeric(14,2):=0;
  v_interest_bucket numeric(14,2):=0;
  v_interest_paid numeric(14,2);
  v_principal_paid numeric(14,2);
  v_opening_balance numeric(14,2):=0;
  v_count integer:=0;
  v_status text;
  v_is_payment boolean;
  v_type text;
BEGIN
  IF p_loan_id IS NULL THEN RAISE EXCEPTION 'Loan ID is required.'; END IF;

  SELECT principal_amount INTO v_existing_principal
  FROM public.loans WHERE id=p_loan_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Loan not found.'; END IF;

  -- Cumulative principal advanced, including top-ups; kept separate from the outstanding amount.
  SELECT round(coalesce(sum(
    CASE
      WHEN upper(coalesce(transaction_type,''))='LOAN' THEN debit
      WHEN upper(coalesce(transaction_type,''))='TOP_UP' THEN debit/1.40
      ELSE 0
    END
  ),0),2)
  INTO v_principal
  FROM public.loan_transactions WHERE loan_id=p_loan_id;

  IF coalesce(v_principal,0)<=0 THEN
    v_principal:=coalesce(v_existing_principal,0);
  END IF;
  v_remaining_principal:=v_principal;

  FOR v_tx IN
    SELECT id,transaction_date,transaction_type,debit,credit,balance,
           interest_paid,principal_paid,created_at
    FROM public.loan_transactions
    WHERE loan_id=p_loan_id
    ORDER BY transaction_date ASC,created_at ASC,id ASC
    FOR UPDATE
  LOOP
    v_count:=v_count+1;
    v_type:=upper(coalesce(v_tx.transaction_type,''));
    v_is_payment:=v_type IN ('PAYMENT','REPAYMENT');

    IF v_count=1 THEN
      v_opening_balance:=greatest(round(coalesce(v_tx.balance,0)-coalesce(v_tx.debit,0)+coalesce(v_tx.credit,0),2),0);
      v_balance:=v_opening_balance;
      IF v_type='LOAN' THEN
        v_interest_bucket:=v_opening_balance;
      ELSE
        v_interest_bucket:=greatest(round(v_opening_balance-v_principal,2),0);
      END IF;
    END IF;

    IF v_type='INTEREST' THEN
      v_interest_bucket:=round(v_interest_bucket+coalesce(v_tx.debit,0),2);
    ELSIF v_type='TOP_UP' THEN
      v_interest_bucket:=round(v_interest_bucket+greatest(coalesce(v_tx.debit,0)-(coalesce(v_tx.debit,0)/1.40),0),2);
    END IF;

    IF v_is_payment THEN
      v_interest_paid:=least(coalesce(v_tx.credit,0),greatest(v_interest_bucket,0));
      v_principal_paid:=greatest(round(coalesce(v_tx.credit,0)-v_interest_paid,2),0);
      v_interest_bucket:=greatest(round(v_interest_bucket-v_interest_paid,2),0);
      v_remaining_principal:=greatest(round(v_remaining_principal-v_principal_paid,2),0);
      v_total_paid:=v_total_paid+coalesce(v_tx.credit,0);
    ELSE
      v_interest_paid:=coalesce(v_tx.interest_paid,0);
      v_principal_paid:=coalesce(v_tx.principal_paid,0);
    END IF;

    v_balance:=round(v_balance+coalesce(v_tx.debit,0)-coalesce(v_tx.credit,0),2);

    UPDATE public.loan_transactions
    SET balance=v_balance,
        interest_paid=CASE WHEN v_is_payment THEN v_interest_paid ELSE coalesce(v_tx.interest_paid,0) END,
        principal_paid=CASE WHEN v_is_payment THEN v_principal_paid ELSE coalesce(v_tx.principal_paid,0) END
    WHERE id=v_tx.id
      AND (balance IS DISTINCT FROM v_balance
        OR (v_is_payment AND (interest_paid IS DISTINCT FROM v_interest_paid OR principal_paid IS DISTINCT FROM v_principal_paid)));
  END LOOP;

  IF v_count=0 THEN
    SELECT current_balance INTO v_balance FROM public.loans WHERE id=p_loan_id;
    RETURN coalesce(v_balance,0);
  END IF;

  UPDATE public.loans
  SET principal_amount=greatest(v_remaining_principal,0),
      current_balance=greatest(v_balance,0),
      interest_amount=greatest(v_balance-greatest(v_remaining_principal,0),0),
      total_paid=round(v_total_paid,2),
      loan_status=CASE
        WHEN lower(coalesce(loan_status,'')) IN ('active','completed')
          THEN CASE WHEN v_balance<=0 THEN 'Completed' ELSE 'Active' END
        ELSE loan_status
      END,
      updated_at=now()
  WHERE id=p_loan_id
  RETURNING loan_status INTO v_status;

  RETURN greatest(v_balance,0);
END;
$function$;