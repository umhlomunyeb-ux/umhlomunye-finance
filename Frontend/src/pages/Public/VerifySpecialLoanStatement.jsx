import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import {
  Alert, Box, CircularProgress, Container, Divider, Paper, Stack,
  Table, TableBody, TableCell, TableHead, TableRow, Typography,
} from "@mui/material";
import { supabase } from "../../lib/supabase";

const money = (value) => `R ${Number(value || 0).toLocaleString("en-ZA", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const date = (value) => value ? new Date(`${value}T00:00:00`).toLocaleDateString("en-ZA") : "—";

function Detail({ label, value }) {
  return <Box sx={{display:"flex",justifyContent:"space-between",gap:2,py:1,borderBottom:"1px solid #edf0f4"}}>
    <Typography variant="body2" color="text.secondary">{label}</Typography>
    <Typography variant="body2" fontWeight={700} textAlign="right">{value ?? "—"}</Typography>
  </Box>;
}

export default function VerifySpecialLoanStatement() {
  const { token } = useParams();
  const [loading,setLoading] = useState(true);
  const [statement,setStatement] = useState(null);
  const [error,setError] = useState("");

  useEffect(() => {
    let active = true;
    async function verify() {
      try {
        setLoading(true); setError(""); setStatement(null);
        if (!token) throw new Error("The verification reference is missing.");
        const {data,error:rpcError} = await supabase.rpc("verify_special_loan_statement",{p_token:token});
        if (rpcError) throw rpcError;
        if (!data || !data.statement_valid) throw new Error("This statement could not be authenticated. The verification reference is invalid.");
        if (active) setStatement(data);
      } catch (e) {
        if (active) setError("This special-loan statement could not be verified. It may be invalid or the verification reference may have been altered.");
        console.error("SPECIAL LOAN STATEMENT VERIFICATION ERROR:",e);
      } finally {
        if (active) setLoading(false);
      }
    }
    verify();
    return () => { active = false; };
  },[token]);

  return <Box sx={{minHeight:"100vh",background:"#f3f5f8",py:{xs:3,md:6}}}>
    <Container maxWidth="md">
      <Paper elevation={3} sx={{overflow:"hidden",borderRadius:3}}>
        <Box sx={{background:"#17365d",color:"#fff",p:3,textAlign:"center"}}>
          <Typography variant="h5" fontWeight={800} letterSpacing={1}>UMHLOMUNYE FINANCE</Typography>
          <Typography variant="body2" sx={{opacity:.9,mt:.5}}>Special Loan Statement Verification</Typography>
        </Box>
        <Box sx={{p:{xs:2,md:4}}}>
          {loading && <Stack alignItems="center" spacing={2} sx={{py:6}}><CircularProgress/><Typography color="text.secondary">Checking statement authenticity directly against our records…</Typography></Stack>}
          {!loading && error && <Stack alignItems="center" spacing={2} sx={{py:4,textAlign:"center"}}>
            <Box sx={{width:64,height:64,borderRadius:"50%",bgcolor:"#fdecec",color:"#c62828",display:"grid",placeItems:"center",fontSize:38,fontWeight:800}}>!</Box>
            <Typography variant="h5" fontWeight={800}>Statement Not Verified</Typography>
            <Alert severity="error">{error}</Alert>
            <Typography variant="body2" color="text.secondary">Do not rely on this document as an authenticated Umhlomunye Finance statement. Contact the Finance office if you need assistance.</Typography>
          </Stack>}
          {!loading && statement && <>
            <Stack alignItems="center" spacing={1} sx={{mb:3,textAlign:"center"}}>
              <Box sx={{width:68,height:68,borderRadius:"50%",bgcolor:"#e8f5e9",color:"#218838",display:"grid",placeItems:"center",fontSize:40,fontWeight:800}}>✓</Box>
              <Typography variant="h5" fontWeight={800} color="success.main">Authentic Statement Confirmed</Typography>
              <Typography color="text.secondary" variant="body2">The statement reference is valid. The details below have been retrieved directly from the Umhlomunye Finance records.</Typography>
            </Stack>
            <Alert severity="success" sx={{mb:3}}>Verification successful — this is a recognised special-loan account and its current ledger information matches the Finance system.</Alert>
            <Typography variant="h6" fontWeight={800} sx={{mb:1}}>Loan Details</Typography>
            <Detail label="Special Loan Number" value={statement.special_loan_number}/>
            <Detail label="Borrower" value={statement.borrower_name}/>
            <Detail label="Loan Date" value={date(statement.start_date)}/>
            <Detail label="Statement Date" value={date(statement.statement_date)}/>
            <Detail label="Loan Status" value={statement.loan_status}/>
            <Detail label="Original Loan Amount" value={money(statement.loan_amount)}/>
            <Detail label="Opening Repayment Balance" value={money(statement.opening_balance)}/>
            <Detail label="Total Payments" value={money(statement.total_paid)}/>
            <Detail label="Closing Outstanding Balance" value={money(statement.current_balance)}/>
            <Detail label="Remaining Period" value={`${statement.remaining_months} months`}/>
            <Divider sx={{my:3}}/>
            <Typography variant="h6" fontWeight={800} sx={{mb:1}}>Payment History</Typography>
            <Box sx={{overflowX:"auto"}}>
              <Table size="small">
                <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Description</TableCell><TableCell align="right">Payment</TableCell><TableCell align="right">Balance After</TableCell></TableRow></TableHead>
                <TableBody>
                  <TableRow><TableCell>{date(statement.start_date)}</TableCell><TableCell>Opening balance</TableCell><TableCell align="right">—</TableCell><TableCell align="right">{money(statement.opening_balance)}</TableCell></TableRow>
                  {(statement.payments||[]).map((payment,index)=><TableRow key={`${payment.payment_date}-${index}`}>
                    <TableCell>{date(payment.payment_date)}</TableCell>
                    <TableCell>{payment.description || payment.payment_method || "Payment"}</TableCell>
                    <TableCell align="right">{money(payment.amount)}</TableCell>
                    <TableCell align="right">{money(payment.balance_after)}</TableCell>
                  </TableRow>)}
                  {(!statement.payments || statement.payments.length===0) && <TableRow><TableCell colSpan={4} align="center">No payments recorded.</TableCell></TableRow>}
                </TableBody>
              </Table>
            </Box>
            <Alert severity="info" sx={{mt:3}}>Special loans do not attract the standard 40% monthly interest. Payments reduce the balance rand-for-rand.</Alert>
          </>}
          <Divider sx={{my:3}}/>
          <Box textAlign="center">
            <Typography fontWeight={800}>UMHLOMUNYE FINANCE</Typography>
            <Typography variant="caption" color="text.secondary">Official online statement verification service</Typography>
          </Box>
        </Box>
      </Paper>
    </Container>
  </Box>;
}
