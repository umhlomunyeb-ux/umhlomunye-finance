grant select on public.loans, public.loan_transactions, public.loan_overdues, public.customers to service_role;
grant select, insert, update on public.documents to service_role;
grant execute on function public.record_document_history(uuid,text,uuid,uuid,jsonb,jsonb,text) to service_role;
