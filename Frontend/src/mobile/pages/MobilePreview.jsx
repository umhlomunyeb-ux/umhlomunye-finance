import { useCallback,useEffect,useMemo,useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert,Box,Button,Card,CardContent,CircularProgress,Stack,Typography } from "@mui/material";
import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import PaymentsIcon from "@mui/icons-material/Payments";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import LogoutIcon from "@mui/icons-material/Logout";
import { supabase } from "../../lib/supabase";
import { getCurrentUserProfile } from "../../services/userService";
import { getSystemSettings } from "../../services/settingsService";
import { signOut } from "../../services/authService";
import MobileBottomNavigation from "../components/MobileBottomNavigation";
const money=v=>`R${Number(v||0).toLocaleString("en-ZA",{minimumFractionDigits:2,maximumFractionDigits:2})}`;
function Tile({title,value,subtitle,icon,onClick}){return <Card onClick={onClick} sx={{height:"100%",borderRadius:3,cursor:onClick?"pointer":"default",border:"1px solid",borderColor:"divider"}}><CardContent sx={{p:2}}><Stack direction="row" justifyContent="space-between" alignItems="flex-start" spacing={1}><Box sx={{minWidth:0}}><Typography color="text.secondary" variant="body2">{title}</Typography><Typography variant="h5" fontWeight={800} sx={{mt:1,overflowWrap:"anywhere"}}>{value}</Typography><Typography color="text.secondary" variant="caption">{subtitle}</Typography></Box><Box sx={{bgcolor:"action.hover",borderRadius:2,p:1,display:"flex"}}>{icon}</Box></Stack></CardContent></Card>}
export default function MobilePreview(){
 const navigate=useNavigate();const [loans,setLoans]=useState([]),[transactions,setTransactions]=useState([]),[specialLoans,setSpecialLoans]=useState([]),[specialPayments,setSpecialPayments]=useState([]);
 const [userName,setUserName]=useState("Administrator"),[company,setCompany]=useState("Umhlomunye Finance"),[logo,setLogo]=useState("");
 const [loading,setLoading]=useState(true),[error,setError]=useState("");
 const load=useCallback(async()=>{setError("");try{const results=await Promise.all([
 supabase.from("loans").select("id,principal_amount,current_balance,total_paid,interest_amount,loan_status,is_deleted,created_at").eq("is_deleted",false).order("created_at",{ascending:false}),
 supabase.from("loan_transactions").select("transaction_type,credit,interest_paid,transaction_date").order("transaction_date",{ascending:false}),
 supabase.from("special_loans").select("id,special_loan_number,borrower_name,loan_amount,current_balance,period_months,start_date,created_at,loan_status,include_in_dashboard").eq("loan_status","Active"),
 supabase.from("special_loan_payments").select("special_loan_id,amount,payment_date"),
 ]);
 const [loanResult,transactionResult,specialResult,specialPaymentResult]=results;
 const failures=[];
 if(loanResult.error){console.error("Mobile dashboard loans:",loanResult.error);failures.push("loans");setLoans([]);}else setLoans(loanResult.data||[]);
 if(transactionResult.error){console.error("Mobile dashboard transactions:",transactionResult.error);failures.push("repayments");setTransactions([]);}else setTransactions(transactionResult.data||[]);
 if(specialResult.error){console.error("Mobile special loans:",specialResult.error);failures.push("special loans");setSpecialLoans([]);}else setSpecialLoans(specialResult.data||[]);
 if(specialPaymentResult.error){console.error("Mobile special loan payments:",specialPaymentResult.error);failures.push("special loan payments");setSpecialPayments([]);}else setSpecialPayments(specialPaymentResult.data||[]);
 if(failures.length)setError("Some dashboard information could not be loaded: "+failures.join(", ")+". Other available totals are still displayed.");
 }catch(e){console.error("Mobile dashboard:",e);setError(e?.message||"Unable to load dashboard tiles.");}finally{setLoading(false);}},[]);
 useEffect(()=>{let active=true;Promise.all([getCurrentUserProfile(),getSystemSettings()]).then(([p,s])=>{if(!active)return;setUserName(p?.full_name?.trim()||p?.username||"Administrator");setCompany(s?.company_name||"Umhlomunye Finance");setLogo(s?.company_logo_url||"");}).catch(e=>console.error("Mobile dashboard header:",e));load();const ch=supabase.channel("mobile-lms-dashboard").on("postgres_changes",{event:"*",schema:"public",table:"loans"},load).on("postgres_changes",{event:"*",schema:"public",table:"loan_transactions"},load).subscribe();const timer=setInterval(load,30000);return()=>{active=false;clearInterval(timer);supabase.removeChannel(ch);};},[load]);
 const specialBalance=useMemo(()=>specialLoans.reduce((s,l)=>s+Number(l.current_balance||0),0),[specialLoans]);
 const includedSpecialLoans=useMemo(()=>specialLoans.filter(l=>l.include_in_dashboard),[specialLoans]);
 const includedSpecialLoanIds=useMemo(()=>new Set(includedSpecialLoans.map(l=>l.id)),[includedSpecialLoans]);
 const specialRemainingSummary=useMemo(()=>{const remaining=specialLoans.map(l=>{const start=new Date(l.start_date||l.created_at);const now=new Date();const elapsed=Math.max(0,(now.getFullYear()-start.getFullYear())*12+now.getMonth()-start.getMonth());return Math.max(0,Number(l.period_months||0)-elapsed);});if(!remaining.length)return "0 months";const min=Math.min(...remaining),max=Math.max(...remaining);return min===max?`${min} months`:`${min}–${max} months across active special loans`;},[specialLoans]);
 const active=useMemo(()=>loans.filter(l=>String(l.loan_status||"").toLowerCase()==="active"&&!l.is_deleted),[loans]);
 const totalDisbursed=useMemo(()=>active.reduce((s,l)=>s+Number(l.principal_amount||0),0)+includedSpecialLoans.reduce((s,l)=>s+Number(l.loan_amount||0),0),[active,includedSpecialLoans]);
 const balance=useMemo(()=>active.reduce((s,l)=>s+Number(l.current_balance||0),0)+includedSpecialLoans.reduce((s,l)=>s+Number(l.current_balance||0),0),[active,includedSpecialLoans]);
 const paid=useMemo(()=>{const now=new Date();const month=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;return transactions.filter(t=>String(t.transaction_type||"").toLowerCase()==="payment"&&String(t.transaction_date||"").slice(0,7)===month).reduce((s,t)=>s+Number(t.credit||0),0)+specialPayments.filter(p=>String(p.payment_date||"").slice(0,7)===month&&includedSpecialLoanIds.has(p.special_loan_id)).reduce((s,p)=>s+Number(p.amount||0),0);},[transactions,specialPayments,includedSpecialLoanIds]);
 const interest=useMemo(()=>active.reduce((s,l)=>s+Number(l.interest_amount||0),0),[active]);
 const paymentTransactions=useMemo(()=>transactions.filter(t=>String(t.transaction_type||"").toLowerCase()==="payment"),[transactions]);
 const repaymentsReceived=useMemo(()=>paymentTransactions.reduce((s,t)=>s+Number(t.credit||0),0),[paymentTransactions]);
 const interestCollected=useMemo(()=>{const now=new Date();const month=`${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,"0")}`;return paymentTransactions.filter(t=>String(t.transaction_date||"").slice(0,7)===month).reduce((s,t)=>s+Number(t.interest_paid||0),0);},[paymentTransactions]);
 async function logout(){const {error}=await signOut();if(error)setError(error.message||"Unable to log out.");else navigate("/mobile/login",{replace:true});}
 if(loading)return <Box sx={{minHeight:"100dvh",display:"grid",placeItems:"center"}}><CircularProgress/></Box>;
 return <Box sx={{minHeight:"100dvh",bgcolor:"#f4f6f8",pb:10}}><Box sx={{bgcolor:"#102a43",color:"white",px:2,py:2.5,borderBottomLeftRadius:22,borderBottomRightRadius:22}}><Stack direction="row" alignItems="center" spacing={1.5}>{logo?<Box component="img" src={logo} alt={company} sx={{width:48,height:48,objectFit:"contain",bgcolor:"white",borderRadius:2,p:.5}}/>:<AccountBalanceWalletIcon sx={{fontSize:42}}/>}<Box sx={{flex:1,minWidth:0}}><Typography fontWeight={800} fontSize={18}>{company}</Typography><Typography variant="caption" sx={{opacity:.8}}>Welcome, {userName}</Typography></Box><Button color="inherit" variant="outlined" size="small" startIcon={<LogoutIcon/>} onClick={logout}>Log out</Button></Stack></Box><Box sx={{maxWidth:760,mx:"auto",p:2}}><Typography variant="h5" fontWeight={800} sx={{mb:2,color:"#102a43"}}>Dashboard</Typography>{error&&<Alert severity="error" sx={{mb:2}}>{error}</Alert>}<Box sx={{display:"grid",gridTemplateColumns:{xs:"1fr 1fr",sm:"repeat(2,1fr)"},gap:1.5}}>
 <Tile title="Total Loans" value={active.length+includedSpecialLoans.length} subtitle="Active standard and included special loans" icon={<AccountBalanceWalletIcon/>}/>
 <Tile title="Portfolio Balance" value={money(balance)} subtitle="Outstanding standard and included special-loan balance" icon={<TrendingUpIcon/>}/>
 <Tile title="Total Paid" value={money(paid)} subtitle="Standard and included special-loan payments this month" icon={<PaymentsIcon/>}/>
 <Tile title="Total Principal Disbursed" value={money(totalDisbursed)} subtitle="Total principal issued" icon={<AccountBalanceWalletIcon/>}/>
 <Tile title="Expected Interest" value={money(interest)} subtitle="Expected interest on active loans only" icon={<TrendingUpIcon/>}/>
 <Tile title="Repayments Received" value={money(repaymentsReceived)} subtitle="Payments received from borrowers" icon={<PaymentsIcon/>}/>
 <Tile title="Interest Collected" value={money(interestCollected)} subtitle="Interest collected this month" icon={<TrendingUpIcon/>}/>
 <Tile title="Special Loan Balance" value={money(specialBalance)} subtitle={`Remaining months: ${specialRemainingSummary}`} icon={<AccountBalanceWalletIcon/>} onClick={()=>navigate("/mobile/special-loans")}/>
 </Box></Box><MobileBottomNavigation/></Box>;
}