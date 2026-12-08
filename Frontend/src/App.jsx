import { Suspense } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

import Login from "./pages/Login/Login";
import Dashboard from "./pages/Dashboard/Dashboard";
import Customers from "./pages/Customers/Customers";
import Loans from "./pages/Loans/Loans";
import Repayments from "./pages/Repayments/Repayments";
import Statements from "./pages/Statements/Statements";
import Reports from "./pages/Reports/Reports";
import Settings from "./pages/Settings/Settings";
import Documents from "./pages/Documents/Documents";
import LoanProfile from "./pages/Loans/LoanProfile";
import ProtectedRoute from "./routes/ProtectedRoute";
import MainLayout from "./components/layout/MainLayout";

import CustomerInformationUpdate from "./pages/Public/CustomerInformationUpdate";


import CustomerProfile from "./pages/Customers/CustomerProfile";
import { Toaster } from "react-hot-toast";
import VerifyStatement from "./pages/Public/VerifyStatement";
import TestEmail from "./pages/TestEmail";



import MobileLanding from "./mobile/pages/MobileLanding";
import MobilePreview from "./mobile/pages/MobilePreview";
import MobileLogin from "./mobile/pages/MobileLogin";
import MobileAdminRoute from "./routes/MobileAdminRoute";


export default function App() {
  return (
    <>
      <Toaster position="top-right" />

      <BrowserRouter>
        <Routes>
          {/* PUBLIC */}
          <Route path="/" element={<Login />} />
          <Route path="/login" element={<Login />} />
          <Route path="/update-information/:token" element={<CustomerInformationUpdate />} />

          <Route
            path="/sign-agreement/:token"
            element={<SignAgreement />}
          />

          <Route
            path="/sign-agreement/offline/:agreementId"
            element={<SignAgreement />}
          />

          <Route
            path="/verify-statement/:token"
            element={<VerifyStatement />}
          />

<Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </>
  );
}
