import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert, Box, Button, Card, CardContent, Checkbox, Chip, Dialog, DialogActions,
  DialogContent, DialogTitle, FormControlLabel, Grid, MenuItem, Paper, Stack,
  Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography,
} from "@mui/material";
import AddIcon from "@mui/icons-material/Add";
import PaymentsIcon from "@mui/icons-material/Payments";
import ReceiptLongIcon from "@mui/icons-material/ReceiptLong";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import QRCode from "qrcode";
import {
  createSpecialLoan, getSpecialLoanStatement, getSpecialLoans, recordSpecialLoanPayment,
} from "../../services/specialLoanService";
import { getSystemSettings } from "../../services/settingsService";

const money = (v) => `R${Number(v || 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const today = () => new Date().toISOString().slice(0, 10);
function remainingMonths(loan) {
  if (loan.loan_status === "Completed") return 0;
  return Math.max(0, Number(loan.period_months || 0) - Number(loan.payment_count || 0));
}
function safe(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;" }[c]));
}


async function imageUrlToDataUrl(url) {
  if (!url) return null;
  try {
    let source = url;
    if (!String(url).startsWith("data:image/")) {
      const response = await fetch(url, { mode: "cors", cache: "no-cache" });
      if (!response.ok) throw new Error(`Company logo request failed (${response.status}).`);
      const blob = await response.blob();
      source = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result);
        reader.onerror = () => reject(new Error("Unable to read company logo."));
        reader.readAsDataURL(blob);
      });
    }
    // jsPDF has inconsistent support for SVG/WebP and AUTO format detection.
    // Normalize the uploaded image to PNG before embedding it in the PDF.
    return await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = image.naturalWidth || image.width;
          canvas.height = image.naturalHeight || image.height;
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Unable to prepare company logo for PDF.");
          context.drawImage(image, 0, 0);
          resolve(canvas.toDataURL("image/png"));
        } catch (error) { reject(error); }
      };
      image.onerror = () => reject(new Error("The uploaded company logo could not be decoded."));
      image.src = source;
    });
  } catch (error) {
    console.error("SPECIAL LOAN PDF LOGO LOAD ERROR:", error);
    return null;
  }
}
async function getLogoAccentColor(src) {
  const fallback = [23,37,84];
  if (!src) return fallback;
  try {
    const img = await new Promise((resolve,reject) => {
      const image = new Image(); image.onload=()=>resolve(image); image.onerror=reject; image.src=src;
    });
    const canvas=document.createElement("canvas"); canvas.width=48; canvas.height=48;
    const ctx=canvas.getContext("2d"); if(!ctx) return fallback;
    ctx.drawImage(img,0,0,48,48); const data=ctx.getImageData(0,0,48,48).data;
    let r=0,g=0,b=0,n=0;
    for(let i=0;i<data.length;i+=4){if(data[i+3]<80)continue;if(data[i]>245&&data[i+1]>245&&data[i+2]>245)continue;r+=data[i];g+=data[i+1];b+=data[i+2];n++;}
    if(!n)return fallback;
    const avg=[r,g,b].map(v=>Math.max(20,Math.min(180,Math.round(v/n))));
    return Math.max(...avg)-Math.min(...avg)<18?fallback:avg;
  } catch { return fallback; }
}
async function drawSpecialLoanStatementHeader(pdf, loan) {
  const settings=await getSystemSettings();
  const logo=await imageUrlToDataUrl(settings?.company_logo_url||"");
  const accent=await getLogoAccentColor(logo);
  if(logo){try{pdf.addImage(logo,"PNG",14,10,34,34);}catch(error){console.error("SPECIAL LOAN PDF LOGO DRAW ERROR:",error);}}
  const lines=[settings?.company_name,settings?.company_address,
    settings?.company_phone?`Tel: ${settings.company_phone}`:"",
    settings?.company_whatsapp?`WhatsApp: ${settings.company_whatsapp}`:"",
    settings?.company_email?`Email: ${settings.company_email}`:""].filter(Boolean);
  let y=15;
  lines.forEach((line,i)=>{pdf.setFont("helvetica",i===0?"bold":"normal");pdf.setFontSize(i===0?9:7.8);const wrapped=pdf.splitTextToSize(String(line),100);pdf.text(wrapped,54,y);y+=wrapped.length*3.8+0.8;});
  try{if(!loan.statement_verification_token)throw new Error("This special loan has no verification reference.");const verificationUrl=`${window.location.origin}/verify-special-loan/${loan.statement_verification_token}`;const qr=await QRCode.toDataURL(verificationUrl,{errorCorrectionLevel:"H",margin:1,width:300});pdf.addImage(qr,"PNG",165,10,31,31);pdf.setFont("helvetica","normal");pdf.setFontSize(7);pdf.text("Scan to verify authenticity",180.5,45,{align:"center"});}catch(error){console.error("SPECIAL LOAN QR ERROR:",error);}
  const dividerY=Math.max(51,y+3);pdf.setDrawColor(...accent);pdf.setLineWidth(0.8);pdf.line(14,dividerY,196,dividerY);
  return {contentStartY:dividerY+10,accent};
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
  async function printStatement() {
    if (!statement) return;
    try {
      const {loan,payments,closingBalance,remainingMonths:remaining,statementDate}=statement;
      const pdf=new jsPDF();
      const {contentStartY,accent}=await drawSpecialLoanStatementHeader(pdf, loan);
      pdf.setFont("helvetica","bold");pdf.setFontSize(15);pdf.setTextColor(...accent);
      pdf.text("SPECIAL LOAN STATEMENT",14,contentStartY);
      pdf.setTextColor(0,0,0);pdf.setFont("helvetica","normal");pdf.setFontSize(9);
      const detailsY=contentStartY+9;
      const details=[
        [`Special Loan Number: ${loan.special_loan_number||"-"}`,`Statement Date: ${statementDate}`],
        [`Borrower: ${loan.borrower_name||"-"}`,`Account Status: ${loan.loan_status||"-"}`],
        [`Loan Amount: ${money(loan.loan_amount)}`,`Agreed Repayment: ${money(loan.opening_balance)}`]
      ];
      details.forEach((row,i)=>{pdf.setFont("helvetica","bold");pdf.text(row[0],14,detailsY+i*7);pdf.text(row[1],108,detailsY+i*7);});
      const tableStartY=detailsY+25;
      const rows=[[loan.start_date||"-","Opening balance","-","-",money(loan.opening_balance)],
        ...payments.map(p=>[p.payment_date||"-",p.description||p.payment_method||"Payment",money(p.amount),"-",money(p.balance_after)])];
      autoTable(pdf,{startY:tableStartY,head:[["Date","Description","Payment","Debit","Balance"]],body:rows,
        theme:"grid",styles:{font:"helvetica",fontSize:8,cellPadding:3,lineColor:accent,lineWidth:0.2,textColor:[35,35,35]},
        headStyles:{fillColor:accent,textColor:[255,255,255],fontStyle:"bold"},
        columnStyles:{0:{cellWidth:25},1:{cellWidth:68},2:{halign:"right",cellWidth:28},3:{halign:"right",cellWidth:25},4:{halign:"right",cellWidth:36}}});
      let y=(pdf.lastAutoTable?.finalY||tableStartY+12)+12;
      if(y>245){pdf.addPage();y=22;}
      [["Opening Balance",money(loan.opening_balance)],["Total Paid",money(loan.total_paid)],
       ["Closing Balance",money(closingBalance)],["Remaining Period",`${remaining} months`]].forEach(([label,value],i)=>{
        const x=14+i*46;pdf.setDrawColor(210,215,222);pdf.setFillColor(248,249,251);pdf.roundedRect(x,y,44,22,1.5,1.5,"FD");
        pdf.setFont("helvetica","normal");pdf.setFontSize(7);pdf.setTextColor(95,100,110);pdf.text(label,x+3,y+7);
        pdf.setFont("helvetica","bold");pdf.setFontSize(9);pdf.setTextColor(25,30,40);pdf.text(value,x+3,y+15);
      });
      pdf.setTextColor(100,100,100);pdf.setFont("helvetica","italic");pdf.setFontSize(8);
      pdf.text("No monthly interest is charged on this special loan.",14,y+31);
      pdf.save(`Special-Loan-Statement-${loan.special_loan_number||"account"}.pdf`);
    } catch(e) { setError(e.message||"Unable to generate the special-loan statement."); }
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
        <FormControlLabel control={<Checkbox checked={form.includeInDashboard} onChange={e=>setForm({...form,includeInDashboard:e.target.checked})}/>} label="Include in other dashboard calculations"/>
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
      <DialogTitle sx={{fontWeight:800}}>Special Loan Statement</DialogTitle><DialogContent>
        {statement && <Stack spacing={2} sx={{pt:1}}>
          <Box sx={{pb:1,borderBottom:"2px solid",borderColor:"primary.main"}}><Typography variant="overline" color="text.secondary" fontWeight={700}>UMHLOMUNYE FINANCE</Typography><Typography variant="h6" fontWeight={800}>{statement.loan.borrower_name}</Typography><Typography variant="body2" color="text.secondary">Special Loan {statement.loan.special_loan_number} · Statement as at {statement.statementDate}</Typography></Box>
          <Grid container spacing={2}>
            <Grid item xs={6} md={3}><Paper variant="outlined" sx={{p:1.5,height:"100%"}}><Typography color="text.secondary" variant="caption">Opening Balance</Typography><Typography fontWeight={800}>{money(statement.loan.opening_balance)}</Typography></Paper></Grid>
            <Grid item xs={6} md={3}><Paper variant="outlined" sx={{p:1.5,height:"100%"}}><Typography color="text.secondary" variant="caption">Total Paid</Typography><Typography fontWeight={800}>{money(statement.loan.total_paid)}</Typography></Paper></Grid>
            <Grid item xs={6} md={3}><Paper variant="outlined" sx={{p:1.5,height:"100%"}}><Typography color="text.secondary" variant="caption">Closing Balance</Typography><Typography fontWeight={800}>{money(statement.closingBalance)}</Typography></Paper></Grid>
            <Grid item xs={6} md={3}><Paper variant="outlined" sx={{p:1.5,height:"100%"}}><Typography color="text.secondary" variant="caption">Remaining Period</Typography><Typography fontWeight={800}>{statement.remainingMonths} months</Typography></Paper></Grid>
          </Grid>
          <Table size="small" sx={{"& th":{fontWeight:800,bgcolor:"action.hover"},"& td,& th":{borderBottom:"1px solid",borderColor:"divider"}}}><TableHead><TableRow><TableCell>Date</TableCell><TableCell>Description</TableCell><TableCell align="right">Payment</TableCell><TableCell align="right">Balance After</TableCell></TableRow></TableHead>
            <TableBody><TableRow><TableCell>{statement.loan.start_date}</TableCell><TableCell>Opening balance</TableCell><TableCell align="right">-</TableCell><TableCell align="right">{money(statement.loan.opening_balance)}</TableCell></TableRow>
            {statement.payments.map(p=><TableRow key={p.id}><TableCell>{p.payment_date}</TableCell><TableCell>{p.description||"Payment"}</TableCell><TableCell align="right">{money(p.amount)}</TableCell><TableCell align="right">{money(p.balance_after)}</TableCell></TableRow>)}
            </TableBody>
          </Table>
          <Typography variant="caption" color="text.secondary">No monthly interest is charged on this special loan.</Typography>
        </Stack>}
      </DialogContent><DialogActions><Button onClick={()=>setStatement(null)}>Close</Button><Button variant="contained" onClick={printStatement}>Download PDF</Button></DialogActions>
    </Dialog>
  </Box>;
}
