create or replace function public.verify_statement_generator_token(p_token text)
returns boolean
language sql
security definer
set search_path = pg_catalog, vault
as $$
  select exists (
    select 1
    from vault.decrypted_secrets
    where name = 'UMHLOMUNYE_STATEMENT_GENERATOR_SECRET'
      and decrypted_secret = p_token
      and length(trim(decrypted_secret)) > 0
  );
$$;

revoke all on function public.verify_statement_generator_token(text) from public;
revoke all on function public.verify_statement_generator_token(text) from anon;
revoke all on function public.verify_statement_generator_token(text) from authenticated;
grant execute on function public.verify_statement_generator_token(text) to service_role;
