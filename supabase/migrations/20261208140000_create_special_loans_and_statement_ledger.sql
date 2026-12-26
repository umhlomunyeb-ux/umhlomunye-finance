create sequence if not exists public.special_loan_number_seq start 1;
create or replace function public.next_special_loan_number()
returns text language sql volatile set search_path = public
as $$ select 'SPL' || lpad(nextval('public.special_loan_number_seq')::text, 6, '0'); $$;
create table if not exists public.special_loans (
 id uuid primary key default gen_random_uuid(),
 special_loan_number text not null unique default public.next_special_loan_number(),
 borrower_name text not null,
 loan_amount numeric(14,2) not null check (loan_amount > 0),
 repayment_amount numeric(14,2) not null check (repayment_amount > 0),
 opening_balance numeric(14,2) not null check (opening_balance > 0),
 current_balance numeric(14,2) not null check (current_balance >= 0),
 total_paid numeric(14,2) not null default 0 check (total_paid >= 0),
 period_months integer not null check (period_months > 0),
 include_in_dashboard boolean not null default true,
 loan_status text not null default 'Active' check (loan_status in ('Active','Completed')),
 start_date date not null default current_date,
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now()
);
create table if not exists public.special_loan_payments (
 id uuid primary key default gen_random_uuid(),
 special_loan_id uuid not null references public.special_loans(id) on delete restrict,
 payment_date date not null default current_date,
 amount numeric(14,2) not null check (amount > 0),
 payment_method text, reference_number text, description text,
 balance_after numeric(14,2) not null check (balance_after >= 0),
 created_by uuid references auth.users(id) on delete set null,
 created_at timestamptz not null default now()
);
create index if not exists special_loans_status_dashboard_idx on public.special_loans (loan_status, include_in_dashboard);
create index if not exists special_loan_payments_loan_date_idx on public.special_loan_payments (special_loan_id, payment_date, created_at);
alter table public.special_loans enable row level security;
alter table public.special_loan_payments enable row level security;
create policy "Active administrators can view special loans" on public.special_loans for select to authenticated using (public.current_user_is_active_admin());
create policy "Active administrators can create special loans" on public.special_loans for insert to authenticated with check (public.current_user_is_active_admin());
create policy "Active administrators can update special loans" on public.special_loans for update to authenticated using (public.current_user_is_active_admin()) with check (public.current_user_is_active_admin());
create policy "Active administrators can view special loan payments" on public.special_loan_payments for select to authenticated using (public.current_user_is_active_admin());
create policy "Active administrators can create special loan payments" on public.special_loan_payments for insert to authenticated with check (public.current_user_is_active_admin());
create or replace function public.record_special_loan_payment(p_special_loan_id uuid,p_amount numeric,p_payment_date date,p_payment_method text default null,p_reference_number text default null,p_description text default null)
returns public.special_loans language plpgsql security invoker set search_path = public
as $$
declare v_loan public.special_loans%rowtype; v_balance numeric(14,2);
begin
 if not public.current_user_is_active_admin() then raise exception 'Only active administrators may record special-loan payments.'; end if;
 if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be greater than zero.'; end if;
 if p_payment_date is null then raise exception 'Payment date is required.'; end if;
 select * into v_loan from public.special_loans where id=p_special_loan_id for update;
 if not found then raise exception 'Special loan not found.'; end if;
 if v_loan.loan_status <> 'Active' or v_loan.current_balance <= 0 then raise exception 'This special loan is already completed.'; end if;
 if p_amount > v_loan.current_balance then raise exception 'Payment cannot exceed the outstanding special-loan balance of %.',v_loan.current_balance; end if;
 v_balance:=round(v_loan.current_balance-p_amount,2);
 insert into public.special_loan_payments(special_loan_id,payment_date,amount,payment_method,reference_number,description,balance_after,created_by)
 values(p_special_loan_id,p_payment_date,round(p_amount,2),p_payment_method,p_reference_number,p_description,v_balance,auth.uid());
 update public.special_loans set current_balance=v_balance,total_paid=round(total_paid+p_amount,2),loan_status=case when v_balance=0 then 'Completed' else 'Active' end,updated_at=now()
 where id=p_special_loan_id returning * into v_loan;
 return v_loan;
end; $$;
revoke all on function public.record_special_loan_payment(uuid,numeric,date,text,text,text) from public,anon;
grant execute on function public.record_special_loan_payment(uuid,numeric,date,text,text,text) to authenticated;
grant select,insert,update on public.special_loans to authenticated;
grant select,insert on public.special_loan_payments to authenticated;
grant usage,select on sequence public.special_loan_number_seq to authenticated;