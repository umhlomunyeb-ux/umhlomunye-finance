import { useNavigate } from "react-router-dom";
import { Box, Typography } from "@mui/material";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import Dashboard from "../../pages/Dashboard/Dashboard";
import { supabase } from "../../lib/supabase";
import MobileBottomNavigation from "../components/MobileBottomNavigation";

const isUmhlomunyeFinance = import.meta.env.VITE_APP_CLIENT === "umhlomunye";

export default function MobileDashboard() {
  const navigate = useNavigate();

  async function signOut() {
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Unable to sign out:", error);
      return;
    }
    navigate("/mobile/login", { replace: true });
  }

  return (
    <Box sx={{ minHeight: "100dvh", bgcolor: "#f4f6f9", pb: 8 }}>
      <Box sx={{ px: 2, py: 1.5, bgcolor: "#0B3D91", color: "white", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <Typography fontWeight={800}>Umhlomunye Finance</Typography>
        <Box component="button" onClick={signOut} aria-label="Sign out" sx={{ border: 0, bgcolor: "transparent", color: "white", display: "flex", alignItems: "center", gap: 0.5, font: "inherit", cursor: "pointer" }}>
          <LogoutOutlinedIcon fontSize="small" /> Sign out
        </Box>
      </Box>
      <Box sx={{ p: { xs: 1.5, sm: 2 } }}>
        <Dashboard mobileCardsOnly={isUmhlomunyeFinance} />
      </Box>
      <MobileBottomNavigation />
    </Box>
  );
}
