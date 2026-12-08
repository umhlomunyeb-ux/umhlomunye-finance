import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Table, TableBody, TableCell, TableHead, TableRow, Paper, Button,
  Stack, Chip, CircularProgress, Typography, Dialog, DialogTitle,
  DialogContent, DialogActions, TextField, Alert, MenuItem,
} from "@mui/material";

import { getLoans, voidLoan, deleteLoan } from "../../services/loanService";
import { adminUpdateLoan } from "../../services/loanEditService";
import RecordPayment from "../../pages/Repayments/RecordPayment";
import { applyLoanTopUp } from "../../services/loanTopUpService";

export default function LoanTable({ refreshKey, search = "" }) {
  const navigate = useNavigate();
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [topUpOpen, setTopUpOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [editForm, setEditForm] = useState({ principal_amount: "", term_months: 1, first_payment_date: "", next_payment_date: "", notes: "" });
  const [selectedLoan, setSelectedLoan] = useState(null);
  const [topUpAmount, setTopUpAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [actionDialog, setActionDialog] = useState({ open: false, type: "", loan: null, reason: "" });

  useEffect(() => { loadData(); }, [refreshKey]);

  async function loadData() {
    try {
      setLoading(true);
      const loanRows = await getLoans();
      setLoans(loanRows || []);
    } catch (err) {
      console.error(err);
      setError(err?.message || "Unable to load loans.");
    } finally {
      setLoading(false);
    }
  }

  function handlePaymentClick(loan) {
    setSelectedLoan(loan);
    setPaymentOpen(true);
  }

  function handlePaymentClose() {
    setPaymentOpen(false);
    setSelectedLoan(null);
  }

  function openEdit(loan) {
    setSelectedLoan(loan);
    setEditForm({
      principal_amount: String(loan.principal_amount ?? ""),
      term_months: Number(loan.term_months) === 2 ? 2 : 1,
      first_payment_date: loan.first_payment_date || "",
      next_payment_date: loan.next_payment_date || loan.first_payment_date || "",
      notes: loan.notes || "",
    });
    setError("");
    setEditOpen(true);
  }

  async function submitEdit() {
    if (!selectedLoan) return;
    try {
      setBusy(true);
      setError("");
      await adminUpdateLoan(selectedLoan.id, editForm);
      setEditOpen(false);
      setMessage("Loan details updated. Any principal change has been recorded as a separate ledger adjustment; payment history and bank transactions were preserved.");
      await loadData();
    } catch (err) {
      setError(err?.message || "Unable to update loan details.");
    } finally {
      setBusy(false);
    }
  }

  function openTopUp(loan) {
    setSelectedLoan(loan);
    setTopUpAmount("");
    setError("");
    setTopUpOpen(true);
  }

  function openLoanAction(type, loan) {
    setError("");
    setActionDialog({ open: true, type, loan, reason: "" });
  }

  async function confirmLoanAction() {
    const { type, loan, reason } = actionDialog;
    if (!loan) return;
    try {
      setBusy(true);
      setError("");
      if (type === "void") {
        await voidLoan(loan.id, reason);
        setMessage(loan.loan_number + " has been voided. Its history remains available and it is excluded from active balances.");
      } else {
        await deleteLoan(loan.id, reason);
        setMessage(loan.loan_number + " has been deleted from the active loan list. Its financial history has been retained.");
      }
      setActionDialog({ open: false, type: "", loan: null, reason: "" });
      await loadData();
    } catch (err) {
      setError(err?.message || ("Unable to " + type + " loan."));
    } finally {
      setBusy(false);
    }
  }
  async function submitTopUp() {
    const amount = Number(topUpAmount);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter a valid top-up amount.");
      return;
    }
    try {
      setBusy(true);
      setError("");
      await applyLoanTopUp(selectedLoan.id, amount);
      setTopUpOpen(false);
      setMessage("Top-up amount added to the loan ledger. No approval request was created and the bank balance was not changed.");
      await loadData();
    } catch (err) {
      setError(err?.message || "Unable to record the top-up.");
    } finally {
      setBusy(false);
    }
  }


  const searchTerm = search.trim().toLowerCase();
  const filteredLoans = loans.filter((loan) => {
    // Fully repaid loans remain available in statements and history, but leave the main loan list automatically.
    if (String(loan.loan_status || "").toLowerCase() === "completed") return false;
    if (!searchTerm) return true;
    const customer = loan.customers || {};
    const values = [
      loan.loan_number, customer.customer_number, customer.first_name,
      customer.last_name, `${customer.first_name || ""} ${customer.last_name || ""}`,
    ];
    return values.some((value) => String(value || "").toLowerCase().includes(searchTerm));
  }).sort((a, b) => {
    // Keep voided loans visible, but always place them after all other loans.
    const aVoided = ["void", "voided"].includes(String(a.loan_status || "").toLowerCase());
    const bVoided = ["void", "voided"].includes(String(b.loan_status || "").toLowerCase());
    return Number(aVoided) - Number(bVoided);
  });

  if (loading) return <CircularProgress />;



  return (
    <>
      {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError("")}>{error}</Alert>}
      {message && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setMessage("")}>{message}</Alert>}
      <Paper sx={{ p: 2, mb: 3 }}>
        <Table>
          <TableHead><TableRow>
            <TableCell>Loan No</TableCell><TableCell>Customer</TableCell>
            <TableCell align="right">Principal</TableCell><TableCell align="right">Interest %</TableCell>
            <TableCell align="right">Balance</TableCell><TableCell>Status</TableCell>
            <TableCell>First Payment</TableCell><TableCell align="center">Actions</TableCell>
          </TableRow></TableHead>
          <TableBody>
            {filteredLoans.length === 0 ? (
              <TableRow><TableCell colSpan={8} align="center"><Typography sx={{ py: 3 }}>
                {searchTerm ? "No loans found matching your search." : "No loans found."}
              </Typography></TableCell></TableRow>
            ) : filteredLoans.map((loan) => (
              <TableRow key={loan.id}>
                <TableCell>{loan.loan_number}</TableCell>
                <TableCell>{loan.customers?.customer_number}<br />{loan.customers?.first_name} {loan.customers?.last_name}</TableCell>
                <TableCell align="right">R{Number(loan.principal_amount).toFixed(2)}</TableCell>
                <TableCell align="right">{loan.interest_rate}%</TableCell>
                <TableCell align="right">R{Number(loan.current_balance).toFixed(2)}</TableCell>
                <TableCell><Chip label={loan.loan_status} color={loan.loan_status === "Active" ? "success" : "default"} size="small" /></TableCell>
                <TableCell>{loan.first_payment_date || "—"}</TableCell>
                <TableCell>
                  <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
                    <Button size="small" variant="outlined" onClick={() => navigate(`/loans/${loan.id}`)}>View</Button>
                    {loan.loan_status === "Active" && <>
                      <Button size="small" variant="contained" onClick={() => handlePaymentClick(loan)}>Payment</Button>
                      <Button size="small" color="warning" onClick={() => openEdit(loan)}>Edit</Button>
                      <Button size="small" variant="outlined" onClick={() => openTopUp(loan)}>Top Up</Button>
                      <Button size="small" color="error" variant="outlined" onClick={() => openLoanAction("void", loan)}>Void</Button>
                    </>}
                    <Button size="small" color="error" onClick={() => openLoanAction("delete", loan)}>Delete</Button>
                  </Stack>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Paper>


      <Dialog open={actionDialog.open} onClose={() => !busy && setActionDialog({ open: false, type: "", loan: null, reason: "" })} maxWidth="xs" fullWidth>
        <DialogTitle>{actionDialog.type === "void" ? "Void loan" : "Delete loan"}</DialogTitle>
        <DialogContent>
          <Alert severity={actionDialog.type === "void" ? "warning" : "error"} sx={{ mb: 2 }}>
            {actionDialog.type === "void"
              ? "This marks the loan as void and removes it from active balances. The loan and all its transaction history remain in the system."
              : "This hides the loan from normal loan lists. It does not permanently erase the loan, repayments, documents or audit history."}
          </Alert>
          <Typography sx={{ mb: 1 }}>
            {actionDialog.loan?.loan_number} — {actionDialog.loan?.customers?.first_name} {actionDialog.loan?.customers?.last_name}
          </Typography>
          <TextField fullWidth multiline minRows={2} label={actionDialog.type === "void" ? "Reason for voiding (required)" : "Reason for deletion (optional)"}
            value={actionDialog.reason} onChange={(event) => setActionDialog((v) => ({ ...v, reason: event.target.value }))} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setActionDialog({ open: false, type: "", loan: null, reason: "" })} disabled={busy}>Cancel</Button>
          <Button color="error" variant="contained" onClick={confirmLoanAction}
            disabled={busy || (actionDialog.type === "void" && !actionDialog.reason.trim())}>
            {busy ? "Processing..." : actionDialog.type === "void" ? "Confirm void" : "Confirm delete"}
          </Button>
        </DialogActions>
      </Dialog>
      <Dialog open={editOpen} onClose={() => !busy && setEditOpen(false)} maxWidth="sm" fullWidth>
        <DialogTitle>Edit loan — {selectedLoan?.loan_number}</DialogTitle>
        <DialogContent>
          <Alert severity="info" sx={{ mb: 2 }}>
            Changes are saved with an audit record. Principal changes create a separate loan-ledger adjustment; historical payments and bank transactions are not rewritten.
          </Alert>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <TextField fullWidth type="number" label="Principal amount (R)" value={editForm.principal_amount}
              onChange={(event) => { const amount = Number(event.target.value); setEditForm((v) => ({ ...v, principal_amount: event.target.value, term_months: amount >= 5000 ? 2 : 1 })); }}
              inputProps={{ min: "0.01", step: "0.01" }} />
            <TextField select fullWidth disabled label="Repayment term (based on principal)" value={editForm.term_months}
              onChange={(event) => setEditForm((v) => ({ ...v, term_months: Number(event.target.value) }))}>
              <MenuItem value={1}>1 month</MenuItem>
              <MenuItem value={2}>2 months</MenuItem>
            </TextField>
            <TextField fullWidth type="date" label="First payment date" value={editForm.first_payment_date}
              onChange={(event) => setEditForm((v) => ({ ...v, first_payment_date: event.target.value }))}
              InputLabelProps={{ shrink: true }} />
            <TextField fullWidth type="date" label="Next payment date" value={editForm.next_payment_date}
              onChange={(event) => setEditForm((v) => ({ ...v, next_payment_date: event.target.value }))}
              InputLabelProps={{ shrink: true }} />
            <TextField fullWidth multiline minRows={2} label="Loan notes" value={editForm.notes}
              onChange={(event) => setEditForm((v) => ({ ...v, notes: event.target.value }))} />
            <Typography variant="caption" color="text.secondary">Interest remains fixed at 40% per month. The revised instalment is recalculated from the edited principal and selected term.</Typography>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={submitEdit} variant="contained" disabled={busy || !editForm.principal_amount || !editForm.first_payment_date || !editForm.next_payment_date}>
            {busy ? "Saving..." : "Save changes"}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={topUpOpen} onClose={() => !busy && setTopUpOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle>Add loan top-up</DialogTitle>
        <DialogContent>
          <Typography variant="body2" sx={{ mb: 2 }}>
            {selectedLoan?.loan_number} — current balance R{Number(selectedLoan?.current_balance || 0).toFixed(2)}.
            Enter the additional amount already given to the customer. It will be recorded immediately in the loan ledger.
          </Typography>
          <TextField autoFocus fullWidth type="number" label="Top-up amount (R)" value={topUpAmount}
            onChange={(event) => setTopUpAmount(event.target.value)} inputProps={{ min: 1, step: "0.01" }} />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTopUpOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={submitTopUp} variant="contained" disabled={busy}>Add to loan</Button>
        </DialogActions>
      </Dialog>

      <RecordPayment open={paymentOpen} loan={selectedLoan} onClose={handlePaymentClose}
        onSaved={async () => { await loadData(); }} />
    </>
  );
}