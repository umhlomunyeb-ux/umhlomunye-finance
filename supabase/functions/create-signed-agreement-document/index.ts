import "jsr:@supabase/functions-js/edge-runtime.d.ts";

Deno.serve((_request: Request) => {
  return new Response(
    JSON.stringify({
      success: false,
      error: "Loan agreement processing has been discontinued.",
      code: "WORKFLOW_RETIRED",
    }),
    {
      status: 410,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    },
  );
});
