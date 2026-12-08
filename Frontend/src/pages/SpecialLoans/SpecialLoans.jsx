import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions,
  DialogContent, DialogTitle, FormControlLabel, Grid, MenuItem, Paper, Stack,
  Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import PaymentsIcon from "@mui/icons-material/Payments";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import {
  createSpecialLoan, getSpecialLoanStatement, getSpecialLoans, recordSpecialLoanPayment,
} from "../../services/specialLoanService";

const money = (v) => `R${Number(v || 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);
function remainingMonths(loan) {
  if (loan.loan_status === "Completed") return 0;
  const start = new Date(loan.start_date || loan.created_at);
  const now = new Date();
  const elapsed = Math.max(0, (now.getFullYear() - start.getFullYear()) * 12 + now.getMonth() - start.getMonth());
  return Math.max(0, Number(loan.period_months || 0) - elapsed);
}
function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" }[c]));
}

export default function SpecialLoans() {
  const [loans, setLoans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [createOpen, setCreateOpen] = useState(false);
  const [paymentLoan, setPaymentLoan] = useState(null);
  const [statement, setStatement] = useState(null);
  const [form, setForm] = useState({ borrowerName:"", loanAmount:"", repaymentAmount:"", periodMonths:"", includeInDashboard:true });
  const [payment, setPayment] = useState({ amount:"", paymentDate:today(), paymentMethod:"", referenceNumber:"", description:"" });

  const load = useCallback(async () => {
    try { setError(""); setLoans(await getSpecialLoans()); }
    catch (e) { setError(e.message || "Unable to load special loans."); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const active = useMemo(() => loans.filter((l) => l.loan_status === "Active"), [loans]);
  const totalBalance = useMemo(() => active.reduce((sum,l) => sum + Number(l.current_balance || 0), 0), [active]);

  async function saveLoan() {
    setSaving(true);
    try { await createSpecialLoan(form); setCreateOpen(false); setForm({ borrowerName:"", loanAmount:"", repaymentAmount:"", periodMonths:"", includeInDashboard:true }); await load(); }
    catch (e) { setError(e.message || "Unable to save special loan."); }
    finally { setSaving(false); }
  }
  async function savePayment() {
    if (!paymentLoan) return;
    setSaving(true);
    try { await recordSpecialLoanPayment({ specialLoanId:paymentLoan.id, ...payment }); setPaymentLoan(null); setPayment({ amount:"", paymentDate:today(), paymentMethod:"", referenceNumber:"", description:"" }); await load(); }
    catch (e) { setError(e.message || "Unable to record payment."); }
    finally { setSaving(false); }
  }
  async function showStatement(loan) {
    try { setStatement(await getSpecialLoanStatement(loan.id)); }
    catch (e) { setError(e.message || "Unable to load statement."); }
  }
  function printStatement() {
    if (!statement) return;
    const { loan, payments, closingBalance, remainingMonths:remaining, statementDate } = statement;
    let balance = Number(loan.opening_balance);
    const rows = payments.map((p) => {
      balance = Number(p.balance_after);
      return `<tr><td>${safe(p.payment_date)}</td><td>${safe(p.description || "Payment")}</td><td class="num">${money(p.amount)}</td><td class="num">${money(balance)}</td></tr>`;
    }).join("");
    const win = window.open("", "_blank", "width=950,height=800");
    if (!win) { setError("Allow pop-ups to print the statement."); return; }
    win.document.write(`<!doctype html><html><head><title>Special Loan Statement - ${safe(loan.special_loan_number)}</title><style>
      body{font:13px Arial,sans-serif;color:#222;margin:32px}h1{color:#17365d} .meta{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:20px 0}
      .box{border:1px solid #ddd;padding:12px}.label{color:#666;font-size:11px}.value{font-weight:bold;font-size:16px;margin-top:5px}
      table{width:100%;border-collapse:collapse;margin-top:20px}th,td{padding:10px;border:1px solid #ddd;text-align:left}th{background:#eef2f6}.num{text-align:right}
      .summary{display:flex;gap:12px;margin-top:20px}.summary .box{flex:1}@media print{button{display:none}}
    </style></head><body><h1>UMHLOMUNYE FINANCE</h1><h2>SPECIAL LOAN STATEMENT</h2>
      <p>Statement date: ${safe(statementDate)}</p><div class="meta">
      <div class="box"><div class="label">Borrower</div><div class="value">${safe(loan.borrower_name)}</div></div>
      <div class="box"><div class="label">Special loan number</div><div class="value">${safe(loan.special_loan_number)}</div></div>
      <div class="box"><div class="label">Loan amount</div><div class="value">${money(loan.loan_amount)}</div></div>
      <div class="box"><div class="label">Agreed total repayment</div><div class="value">${money(loan.opening_balance)}</div></div></div>
      <table><thead><tr><th>Date</th><th>Description</th><th class="num">Payment</th><th class="num">Balance after payment</th></tr></thead>
      <tbody><tr><td>${safe(loan.start_date)}</td><td>Opening balance</td><td class="num">-</td><td class="num">${money(loan.opening_balance)}</td></tr>${rows || '<tr><td colspan="4">No payments recorded.</td></tr>'}</tbody></table>
      <div class="summary"><div class="box"><div class="label">Total paid</div><div class="value">${money(loan.total_paid)}</div></div>
      <div class="box"><div class="label">Closing balance</div><div class="value">${money(closingBalance)}</div></div>
      <div class="box"><div class="label">Remaining period</div><div class="value">${remaining} months</div></div></div>
      <p>Account status: <strong>${safe(loan.loan_status)}</strong></p><script>window.onload=()=>window.print()</script></body></html>`);
    win.document.close();
  }

  return <Box sx={{ width:"100%" }}>
    <Stack direction={{xs:"column",sm:"row"}} justifyContent="space-between" alignItems={{sm:"center"}} spacing={2} sx={{mb:3}}>
      <Box><Typography variant="h4" fontWeight={800}>Special Loans</Typography><Typography color="text.secondary">Fixed repayment loans without monthly interest.</Typography></Box>
      <Button variant="contained" startIcon={<AddIcon/>} onClick={()=>setCreateOpen(true)}>Record Special Loan</Button>
    </Stack>
    {error && <Alert severity="error" sx={{mb:2}} onClose={()=>setError("")}>{error}</Alert>}
    <Grid container spacing={2} sx={{mb:3}}>
      <Grid item xs={12} sm={4}><Card><CardContent><Typography color="text.secondary">Active Special Loans</Typography><Typography variant="h5" fontWeight={800}>{active.length}</Typography></CardContent></Card></Grid>
      <Grid item xs={12} sm={4}><Card><CardContent><Typography color="text.secondary">Special Loan Balance</Typography><Typography variant="h5" fontWeight={800}>{money(totalBalance)}</Typography></CardContent></Card></Grid>
      <Grid item xs={12} sm={4}><Card><CardContent><Typography color="text.secondary">Completed Special Loans</Typography><Typography variant="h5" fontWeight={800}>{loans.filter(l=>l.loan_status==="Completed").length}</Typography></CardContent></Card></Grid>
    </Grid>
    <Paper sx={{borderRadius:2,overflow:"hidden"}}><Box sx={{p:2}}><Typography variant="h6" fontWeight={700}>Special Loan Register</Typography></Box>
      <Box sx={{overflowX:"auto"}}><Table size="small"><TableHead><TableRow>{["Reference","Borrower","Loan Amount","Opening Balance","Outstanding Balance","Remaining Months","Status","Actions"].map(x=><TableCell key={x}>{x}</TableCell>)}</TableRow></TableHead>
        <TableBody>{!loading && loans.map((loan)=><TableRow key={loan.id}>
          <TableCell>{loan.special_loan_number}</TableCell><TableCell>{loan.borrower_name}</TableCell><TableCell>{money(loan.loan_amount)}</TableCell><TableCell>{money(loan.opening_balance)}</TableCell><TableCell><b>{money(loan.current_balance)}</b></TableCell><TableCell>{remainingMonths(loan)}</TableCell>
          <TableCell><Chip size="small" label={loan.loan_status} color={loan.loan_status==="Completed"?"success":"primary"}/></TableCell>
          <TableCell><Stack direction="row" spacing={1}><Button size="small" startIcon={<ReceiptLongIcon/>} onClick={()=>showStatement(loan)}>Statement</Button>{loan.loan_status==="Active"&&<Button size="small" startIcon={<PaymentsIcon/>} onClick={()=>setPaymentLoan(loan)}>Payment</Button>}</Stack></TableCell>
        </TableRow>)}
        {!loading && loans.length===0 && <TableRow><TableCell colSpan={8} align="center">No special loans recorded.</TableCell></TableRow>}
        {loading && <TableRow><TableCell colSpan={8} align="center">Loading special loans...</TableCell></TableRow>}
        </TableBody></Table></Box></Paper>

    <Dialog open={createOpen} onClose={()=>setCreateOpen(false)} fullWidth maxWidth="sm">
      <DialogTitle>Record Special Loan</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}>
        <TextField label="Borrower name" value={form.borrowerName} onChange={e=>setForm({...form,borrowerName:e.target.value})} fullWidth/>
        <TextField label="Loan amount (R)" type="number" value={form.loanAmount} onChange={e=>setForm({...form,loanAmount:e.target.value})} fullWidth/>
        <TextField label="Total amount to be repaid (R)" type="number" value={form.repaymentAmount} onChange={e=>setForm({...form,repaymentAmount:e.target.value})} fullWidth/>
        <TextField label="Repayment period (months)" type="number" inputProps={{min:1,step:1}} value={form.periodMonths} onChange={e=>setForm({...form,periodMonths:e.target.value})} fullWidth/>
        <FormControlLabel control={<Checkbox checked={form.includeInDashboard} onChange={e=>setForm({...form,includeInDashboard:e.target.checked})}/>} label="Show in the Special Loans dashboard card"/>
      </Stack></DialogContent><DialogActions><Button onClick={()=>setCreateOpen(false)}>Cancel</Button><Button variant="contained" disabled={saving} onClick={saveLoan}>{saving?"Saving...":"Save Special Loan"}</Button></DialogActions>
    </Dialog>

    <Dialog open={Boolean(paymentLoan)} onClose={()=>setPaymentLoan(null)} fullWidth maxWidth="sm">
      <DialogTitle>Record Special Loan Payment</DialogTitle><DialogContent><Stack spacing={2} sx={{pt:1}}>
        <Typography>{paymentLoan?.borrower_name} · Balance {money(paymentLoan?.current_balance)}</Typography>
        <TextField label="Payment amount (R)" type="number" value={payment.amount} onChange={e=>setPayment({...payment,amount:e.target.value})} fullWidth/>
        <TextField label="Payment date" type="date" value={payment.paymentDate} onChange={e=>setPayment({...payment,paymentDate:e.target.value})} InputLabelProps={{shrink:true}} fullWidth/>
        <TextField select label="Payment method" value={payment.paymentMethod} onChange={e=>setPayment({...payment,paymentMethod:e.target.value})} fullWidth><MenuItem value="Cash">Cash</MenuItem><MenuItem value="EFT">EFT</MenuItem><MenuItem value="Other">Other</MenuItem></TextField>
        <TextField label="Reference number (optional)" value={payment.referenceNumber} onChange={e=>setPayment({...payment,referenceNumber:e.target.value})} fullWidth/>
        <TextField label="Description (optional)" value={payment.description} onChange={e=>setPayment({...payment,description:e.target.value})} fullWidth/>
      </Stack></DialogContent><DialogActions><Button onClick={()=>setPaymentLoan(null)}>Cancel</Button><Button variant="contained" disabled={saving} onClick={savePayment}>Record Payment</Button></DialogActions>
    </Dialog>

    <Dialog open={Boolean(statement)} onClose={()=>setStatement(null)} fullWidth maxWidth="md">
      <DialogTitle>Special Loan Statement</DialogTitle><DialogContent>
        {statement && <Stack spacing={2} sx={{pt:1}}>
          <Typography variant="h6">{statement.loan.borrower_name} · {statement.loan.special_loan_number}</Typography>
          <Grid container spacing={2}>
            <Grid item xs={6} md={3}><Typography color="text.secondary" variant="caption">Opening Balance</Typography><Typography fontWeight={700}>{money(statement.loan.opening_balance)}</Typography></Grid>
            <Grid item xs={6} md={3}><Typography color="text.secondary" variant="caption">Total Paid</Typography><Typography fontWeight={700}>{money(statement.loan.total_paid)}</Typography></Grid>
            <Grid item xs={6} md={3}><Typography color="text.secondary" variant="caption">Closing Balance</Typography><Typography fontWeight={700}>{money(statement.closingBalance)}</Typography></Grid>
            <Grid item xs={6} md={3}><Typography color="text.secondary" variant="caption">Remaining Period</Typography><Typography fontWeight={700}>{statement.remainingMonths} months</Typography></Grid>
          </Grid>
          <Table size="small"><TableHead><TableRow><TableCell>Date</TableCell><TableCell>Description</TableCell><TableCell align="right">Payment</TableCell><TableCell align="right">Balance After</TableCell></TableRow></TableHead>
            <TableBody><TableRow><TableCell>{statement.loan.start_date}</TableCell><TableCell>Opening balance</TableCell><TableCell align="right">-</TableCell><TableCell align="right">{money(statement.loan.opening_balance)}</TableCell></TableRow>
            {statement.payments.map(p=><TableRow key={p.id}><TableCell>{p.payment_date}</TableCell><TableCell>{p.description||"Payment"}</TableCell><TableCell align="right">{money(p.amount)}</TableCell><TableCell align="right">{money(p.balance_after)}</TableCell></TableRow>)}
            </TableBody>
          </Table>
          <Typography variant="caption" color="text.secondary">Statement as at {statement.statementDate}. No monthly interest is charged on this special loan.</Typography>
        </Stack>}
      </DialogContent><DialogActions><Button onClick={()=>setStatement(null)}>Close</Button><Button variant="contained" onClick={printStatement}>Print / Save PDF</Button></DialogActions>
    </Dialog>
  </Box>;
}
