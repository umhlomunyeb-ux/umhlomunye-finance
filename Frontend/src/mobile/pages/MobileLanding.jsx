import { useContext } from "react";
import { Navigate } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext";

export default function MobileLanding() {
  const { user, loading } = useContext(AuthContext);
  if (loading) return null;
  return <Navigate to={user ? "/mobile/dashboard" : "/mobile/login"} replace />;
}
