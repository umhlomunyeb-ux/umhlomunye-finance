import { useNavigate } from "react-router-dom";
import { Box, BottomNavigation, BottomNavigationAction, Paper, Typography } from "@mui/material";
import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import DescriptionOutlinedIcon from "@mui/icons-material/DescriptionOutlined";
import LogoutOutlinedIcon from "@mui/icons-material/LogoutOutlined";
import Dashboard from "../../pages/Dashboard/Dashboard";
import { supabase } from "../../lib/supabase";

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
      <Box sx={{ p: { xs: 1.5, sm: 2 } }}><Dashboard /></Box>
      <Paper elevation={8} sx={{ position: "fixed", bottom: 0, left: 0, right: 0, zIndex: 100, borderTop: "1px solid", borderColor: "divider" }}>
        <BottomNavigation value="home" showLabels onChange={(_, value) => { if (value === "applications") navigate("/mobile/application-review"); }}>
          <BottomNavigationAction label="Dashboard" value="home" icon={<HomeOutlinedIcon />} />
          <BottomNavigationAction label="Application Review" value="applications" icon={<DescriptionOutlinedIcon />} />
        </BottomNavigation>
      </Paper>
    </Box>
  );
}
