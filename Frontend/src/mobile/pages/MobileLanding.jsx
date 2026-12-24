import { useContext } from "react";
import { Navigate } from "react-router-dom";
import { Box, CircularProgress } from "@mui/material";
import { AuthContext } from "../../context/AuthContext";

export default function MobileLanding() {
  const { user, loading } = useContext(AuthContext);
  if (loading) {
    return <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center" }}><CircularProgress /></Box>;
  }
  return <Navigate to={user ? "/mobile/dashboard" : "/mobile/login"} replace />;
}
