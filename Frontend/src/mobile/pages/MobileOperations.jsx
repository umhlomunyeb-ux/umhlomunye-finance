import { useLocation } from "react-router-dom";
import { Box,Typography } from "@mui/material";
import Loans from "../../pages/Loans/Loans";
import Repayments from "../../pages/Repayments/Repayments";\nimport SpecialLoans from "../../pages/SpecialLoans/SpecialLoans";
import MobileBottomNavigation from "../components/MobileBottomNavigation";

export default function MobileOperations(){
 const location=useLocation();
 const isLoans=location.pathname.startsWith("/mobile/loans");\n const isSpecial=location.pathname.startsWith("/mobile/special-loans");
 return <Box sx={{minHeight:"100dvh",bgcolor:"#f4f6f8",pb:11,overflowX:"hidden"}}>
  <Box sx={{bgcolor:"#102a43",color:"white",px:2,py:2}}>
   <Typography fontWeight={800} fontSize={18}>Umhlomunye Finance</Typography>
   <Typography variant="caption" sx={{opacity:.8}}>{isLoans?"Loan management":isSpecial?"Special loan management":"Record and manage repayments"}</Typography>
  </Box>
  <Box sx={{p:{xs:1,sm:2},maxWidth:1100,mx:"auto",overflowX:"auto"}}>
   {isLoans?<Loans/>:isSpecial?<SpecialLoans/>:<Repayments/>}
  </Box>
  <MobileBottomNavigation/>
 </Box>;
}
