import { useLocation,useNavigate } from "react-router-dom";
import { Paper,BottomNavigation,BottomNavigationAction } from "@mui/material";
import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";\nimport ReceiptLongOutlinedIcon from "@mui/icons-material/ReceiptLongOutlined";

export default function MobileBottomNavigation(){
 const navigate=useNavigate(),location=useLocation();
 const value=location.pathname.startsWith("/mobile/loans")?"loans":location.pathname.startsWith("/mobile/repayments")?"repayments":location.pathname.startsWith("/mobile/special-loans")?"special":"home";
 return <Paper elevation={8} sx={{position:"fixed",bottom:0,left:0,right:0,zIndex:1200,borderTop:"1px solid",borderColor:"divider"}}><BottomNavigation value={value} onChange={(_,v)=>{
  if(v==="home")navigate("/mobile/preview");
  if(v==="loans")navigate("/mobile/loans");
  if(v==="repayments")navigate("/mobile/repayments");\n  if(v==="special")navigate("/mobile/special-loans");
 }} showLabels sx={{height:64}}>
  <BottomNavigationAction label="Dashboard" value="home" icon={<HomeOutlinedIcon/>}/>
  <BottomNavigationAction label="Loans" value="loans" icon={<AccountBalanceWalletOutlinedIcon/>}/>
  <BottomNavigationAction label="Payments" value="repayments" icon={<PaymentsOutlinedIcon/>}/>\n  <BottomNavigationAction label="Special" value="special" icon={<ReceiptLongOutlinedIcon/>}/>
 </BottomNavigation></Paper>;
}
