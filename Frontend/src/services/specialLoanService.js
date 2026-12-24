import { supabase } from "../lib/supabase";

const fail = (error, fallback) => {
  if (error) throw new Error(error.message || fallback);
};

export async function getSpecialLoans() {
  const { data, error } = await supabase
    .from("special_loans")
    .select("*")
    .order("created_at", { ascending: false });
  fail(error, "Unable to load special loans.");
  const loans = data || [];
  if (!loans.length) return loans;
  const { data: payments, error: paymentError } = await supabase
    .from("special_loan_payments")
    .select("special_loan_id")
    .in("special_loan_id", loans.map((loan) => loan.id));
  fail(paymentError, "Unable to load special-loan payment counts.");
  const paymentCounts = (payments || []).reduce((counts, payment) => {
    counts[payment.special_loan_id] = (counts[payment.special_loan_id] || 0) + 1;
    return counts;
  }, {});
  return loans.map((loan) => ({
    ...loan,
    payment_count: paymentCounts[loan.id] || 0,
  }));
}

export async function createSpecialLoan({
  borrowerName, loanAmount, repaymentAmount, periodMonths, includeInDashboard = true,
}) {
  const loan = Number(loanAmount);
  const repayment = Number(repaymentAmount);
  const months = Number(periodMonths);
  if (!String(borrowerName || "").trim()) throw new Error("Enter the borrower's name.");
  if (!Number.isFinite(loan) || loan <= 0) throw new Error("Loan amount must be greater than zero.");
  if (!Number.isFinite(repayment) || repayment <= 0) throw new Error("Total repayment amount must be greater than zero.");
  if (!Number.isInteger(months) || months <= 0) throw new Error("Period must be a whole number of months.");

  const { data: auth } = await supabase.auth.getUser();
  const { data, error } = await supabase.from("special_loans").insert({
    borrower_name: String(borrowerName).trim(),
    loan_amount: loan,
    repayment_amount: repayment,
    opening_balance: repayment,
    current_balance: repayment,
    total_paid: 0,
    period_months: months,
    include_in_dashboard: Boolean(includeInDashboard),
    created_by: auth?.user?.id || null,
  }).select().single();
  fail(error, "Unable to create special loan.");
  return data;
}

export async function recordSpecialLoanPayment({
  specialLoanId, amount, paymentDate, paymentMethod, referenceNumber, description,
}) {
  if (!specialLoanId) throw new Error("Select a special loan.");
  const value = Number(amount);
  if (!Number.isFinite(value) || value <= 0) throw new Error("Payment must be greater than zero.");
  if (!paymentDate) throw new Error("Payment date is required.");
  const { data, error } = await supabase.rpc("record_special_loan_payment", {
    p_special_loan_id: specialLoanId,
    p_amount: value,
    p_payment_date: paymentDate,
    p_payment_method: paymentMethod || null,
    p_reference_number: referenceNumber || null,
    p_description: description || null,
  });
  fail(error, "Unable to record special-loan payment.");
  return data;
}

export async function getSpecialLoanStatement(specialLoanId) {
  const { data: loan, error: loanError } = await supabase
    .from("special_loans").select("*").eq("id", specialLoanId).single();
  fail(loanError, "Unable to load special loan.");
  const { data: payments, error: paymentError } = await supabase
    .from("special_loan_payments").select("*").eq("special_loan_id", specialLoanId)
    .order("payment_date", { ascending: true }).order("created_at", { ascending: true });
  fail(paymentError, "Unable to load special-loan payment history.");
  let runningBalance = Number(loan.opening_balance || 0);
  const chronologicalPayments = (payments || []).map((payment) => {
    runningBalance = Math.max(0, Math.round((runningBalance - Number(payment.amount || 0)) * 100) / 100);
    return { ...payment, balance_after: runningBalance };
  });
  return {
    loan,
    payments: chronologicalPayments,
    closingBalance: Number(loan.current_balance || 0),
    remainingMonths: loan.loan_status === "Completed"
      ? 0 : Math.max(0, Number(loan.period_months || 0) - chronologicalPayments.length),
    statementDate: new Date().toISOString().slice(0, 10),
  };
}
