create or replace function public.verify_statement_generator_token(p_token text)
returns boolean
language sql
security definer
set search_path = pg_catalog, vault
as $$
  select coalesce(
    current_setting('request.jwt.claim.role', true) = 'service_role'
    and exists (
      select 1
      from vault.decrypted_secrets
      where name = 'UMHLOMUNYE_STATEMENT_GENERATOR_SECRET'
        and decrypted_secret = p_token
        and length(trim(decrypted_secret)) > 0
    ),
    false
  );
$$;

revoke all on function public.verify_statement_generator_token(text) from public;
revoke all on function public.verify_statement_generator_token(text) from anon;
revoke all on function public.verify_statement_generator_token(text) from authenticated;
grant execute on function public.verify_statement_generator_token(text) to service_role;

create or replace function public.process_loan_statement_generation_responses(p_limit integer default 50)
returns json
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
    v_queue record;
    v_processed integer := 0;
    v_completed integer := 0;
    v_failed integer := 0;
    v_pending integer := 0;
    v_http record;
    v_document_exists boolean;
    v_error text;
begin
    for v_queue in
        select id, loan_id, last_request_id, attempt_count
        from public.loan_statement_generation_queue
        where status = 'PROCESSING'
          and last_request_id is not null
        order by processing_started_at asc
        limit greatest(least(coalesce(p_limit, 50), 200), 1)
        for update skip locked
    loop
        v_processed := v_processed + 1;

        select id, status_code, content, timed_out, error_msg, created
        into v_http
        from net._http_response
        where id = v_queue.last_request_id
        limit 1;

        if not found then
            v_pending := v_pending + 1;
            continue;
        end if;

        if v_http.error_msg is not null
           or coalesce(v_http.timed_out, false) = true
           or coalesce(v_http.status_code, 0) < 200
           or coalesce(v_http.status_code, 0) >= 300
        then
            v_error := coalesce(
                v_http.error_msg,
                case
                    when coalesce(v_http.timed_out, false)
                        then 'Statement generator HTTP request timed out.'
                    else 'Statement generator returned HTTP status '
                        || coalesce(v_http.status_code::text, 'unknown')
                        || ': ' || coalesce(v_http.content::text, '')
                end
            );

            update public.loan_statement_generation_queue
            set status = 'FAILED',
                failed_at = now(),
                last_error = v_error,
                updated_at = now()
            where id = v_queue.id;

            v_failed := v_failed + 1;
            continue;
        end if;

        select exists (
            select 1
            from public.documents
            where loan_id = v_queue.loan_id
              and document_type in ('Statement', 'Loan Statement')
              and document_path is not null
              and is_archived = false
              and deleted_at is null
        )
        into v_document_exists;

        if v_document_exists then
            update public.loan_statement_generation_queue
            set status = 'COMPLETED',
                completed_at = coalesce(completed_at, now()),
                failed_at = null,
                last_error = null,
                updated_at = now()
            where id = v_queue.id;

            v_completed := v_completed + 1;
        else
            update public.loan_statement_generation_queue
            set status = 'FAILED',
                failed_at = now(),
                last_error = 'Statement generator returned success, but no active Statement document was found.',
                updated_at = now()
            where id = v_queue.id;

            v_failed := v_failed + 1;
        end if;
    end loop;

    return json_build_object(
        'processed', v_processed,
        'completed', v_completed,
        'failed', v_failed,
        'pending', v_pending,
        'processed_at', now()
    );
end;
$function$;
