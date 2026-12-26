create or replace function public.record_system_document_history(
  p_document_id uuid,
  p_action text,
  p_previous_document_id uuid default null,
  p_new_document_id uuid default null,
  p_document_snapshot jsonb default null,
  p_notes text default null
)
returns public.document_history
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_history public.document_history;
begin
  if p_action not in ('CREATED','UPDATED','REPLACED','ARCHIVED','RESTORED','DELETED') then
    raise exception 'Invalid document history action: %', p_action;
  end if;

  insert into public.document_history (
    document_id,
    action,
    performed_by,
    performed_at,
    previous_document_id,
    new_document_id,
    document_snapshot,
    notes
  )
  values (
    p_document_id,
    p_action,
    null,
    now(),
    p_previous_document_id,
    p_new_document_id,
    p_document_snapshot,
    coalesce(p_notes, 'Automated statement generation.')
  )
  returning * into v_history;

  return v_history;
end;
$$;

revoke all on function public.record_system_document_history(uuid,text,uuid,uuid,jsonb,text) from public;
revoke all on function public.record_system_document_history(uuid,text,uuid,uuid,jsonb,text) from anon;
revoke all on function public.record_system_document_history(uuid,text,uuid,uuid,jsonb,text) from authenticated;
grant execute on function public.record_system_document_history(uuid,text,uuid,uuid,jsonb,text) to service_role;
