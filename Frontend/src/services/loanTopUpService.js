import { supabase } from "../lib/supabase";

export async function applyLoanTopUp(loanId, amount) {
  if (!loanId) throw new Error("Select a loan.");
  const numericAmount = Number(amount);
  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    throw new Error("Enter a valid top-up amount.");
  }

  const { data, error } = await supabase.rpc("apply_loan_top_up", {
    p_loan_id: loanId,
    p_amount: numericAmount,
  });
  if (error) throw error;
  return data;
}
