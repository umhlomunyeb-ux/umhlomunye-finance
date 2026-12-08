alter table public.special_loans
  add column if not exists statement_verification_token uuid not null default gen_random_uuid();

create unique index if not exists special_loans_statement_verification_token_uidx
  on public.special_loans(statement_verification_token);

create or replace function public.verify_special_loan_statement(p_token uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select jsonb_build_object(
    'special_loan_number', sl.special_loan_number,
    'borrower_name', sl.borrower_name,
    'loan_amount', sl.loan_amount,
    'opening_balance', sl.opening_balance,
    'total_paid', sl.total_paid,
    'current_balance', sl.current_balance,
    'period_months', sl.period_months,
    'remaining_months', greatest(0, sl.period_months - coalesce(pc.payment_count, 0)),
    'loan_status', sl.loan_status,
    'start_date', sl.start_date,
    'statement_date', current_date,
    'payments', coalesce((
      select jsonb_agg(jsonb_build_object(
        'payment_date', p.payment_date,
        'amount', p.amount,
        'payment_method', p.payment_method,
        'reference_number', p.reference_number,
        'description', p.description,
        'balance_after', p.balance_after
      ) order by p.payment_date, p.created_at)
      from public.special_loan_payments p
      where p.special_loan_id = sl.id
    ), '[]'::jsonb),
    'statement_valid', true
  )
  from public.special_loans sl
  left join lateral (
    select count(*)::integer as payment_count
    from public.special_loan_payments p
    where p.special_loan_id = sl.id
  ) pc on true
  where sl.statement_verification_token = p_token;
$$;

revoke all on function public.verify_special_loan_statement(uuid) from public;
grant execute on function public.verify_special_loan_statement(uuid) to anon, authenticated;