CREATE OR REPLACE FUNCTION public.run_automated_funding_cycle()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_topups jsonb;
BEGIN
  -- Public loan applications are no longer accepted or processed.
  -- Preserve the separate staff-approved top-up queue.
  v_topups := public.process_loan_top_up_funding_queue();

  RETURN jsonb_build_object(
    'expired_offers_requeued', 0,
    'funding_result', jsonb_build_object(
      'disabled', true,
      'message', 'Public loan application funding is disabled.'
    ),
    'top_up_result', v_topups
  );
END;
$function$;
