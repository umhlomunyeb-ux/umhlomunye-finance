import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Alert, Box, Button, Card, CardContent, Stack, TextField, Typography } from "@mui/material";
import AccountBalanceWalletOutlinedIcon from "@mui/icons-material/AccountBalanceWalletOutlined";
import { supabase } from "../../lib/supabase";

export default function MobileLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function signIn(event) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (authError) throw authError;
      navigate("/mobile/dashboard", { replace: true });
    } catch (err) {
      setError(err?.message || "Unable to sign in. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <Box sx={{ minHeight: "100dvh", display: "grid", placeItems: "center", bgcolor: "#f3f6fb", p: 2 }}>
      <Card sx={{ width: "100%", maxWidth: 430, borderRadius: 3, boxShadow: 4 }}>
        <CardContent sx={{ p: 3 }}>
          <Stack component="form" onSubmit={signIn} spacing={2.5}>
            <Stack alignItems="center" spacing={1}>
              <AccountBalanceWalletOutlinedIcon sx={{ fontSize: 42, color: "#0B3D91" }} />
              <Typography variant="h5" fontWeight={800}>Umhlomunye Finance</Typography>
              <Typography color="text.secondary" textAlign="center">Sign in with your existing account</Typography>
            </Stack>
            {error && <Alert severity="error">{error}</Alert>}
            <TextField label="Email address" type="email" autoComplete="username" value={email} onChange={(event) => setEmail(event.target.value)} required fullWidth />
            <TextField label="Password" type="password" autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} required fullWidth />
            <Button type="submit" variant="contained" size="large" disabled={loading} sx={{ minHeight: 50, fontWeight: 700 }}>{loading ? "Signing in…" : "Sign In"}</Button>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}
