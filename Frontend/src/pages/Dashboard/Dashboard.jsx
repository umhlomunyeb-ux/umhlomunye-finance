import {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

import { useNavigate } from "react-router-dom";

import {
  Alert,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Divider,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";

import AccountBalanceWalletIcon from "@mui/icons-material/AccountBalanceWallet";
import PaymentsIcon from "@mui/icons-material/Payments";
import TrendingUpIcon from "@mui/icons-material/TrendingUp";
import ScheduleIcon from "@mui/icons-material/Schedule";

import { supabase } from "../../lib/supabase";

import {
  isOfflineMode,
  localApiUrl,
} from "../../config/appMode";

import { getCurrentUserProfile } from "../../services/userService";
import { getSystemSettings } from "../../services/settingsService";

function money(value) {
  return `R${Number(value || 0).toLocaleString(
    "en-ZA",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
}

function formatDate(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleDateString(
    "en-ZA",
    {
      year: "numeric",
      month: "short",
      day: "2-digit",
    }
  );
}

function formatDateTime(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString(
    "en-ZA",
    {
      year: "numeric",
      month: "short",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    }
  );
}

function getCustomerName(loan) {
  if (!loan?.customers) {
    return "Unknown customer";
  }

  return (
    `${loan.customers.first_name || ""} ${
      loan.customers.last_name || ""
    }`.trim() ||
    "Unknown customer"
  );
}

function StatCard({
  title,
  value,
  subtitle,
  icon,
}) {
  return (
    <Card
      elevation={2}
      sx={{
        height: "100%",
        width: "100%",
        borderRadius: 3,
        display: "flex",
        flexDirection: "column",
      }}
    >
      <CardContent
        sx={{
          flex: 1,
          display: "flex",
          alignItems: "center",
        }}
      >
        <Stack
          direction="row"
          justifyContent="space-between"
          alignItems="flex-start"
          spacing={2}
          sx={{
            width: "100%",
          }}
        >
          <Box>
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ mb: 1 }}
            >
              {title}
            </Typography>

            <Typography
              variant="h5"
              fontWeight={700}
              sx={{ mb: 0.5 }}
            >
              {value}
            </Typography>

            {subtitle && (
              <Typography
                variant="caption"
                color="text.secondary"
              >
                {subtitle}
              </Typography>
            )}
          </Box>

          {icon && (
            <Box
              sx={{
                width: 46,
                height: 46,
                minWidth: 46,
                borderRadius: 2,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                bgcolor:
                  "action.hover",
              }}
            >
              {icon}
            </Box>
          )}
        </Stack>
      </CardContent>
    </Card>
  );
}

export default function Dashboard() {
  const navigate = useNavigate();

  const [loans, setLoans] =
    useState([]);

  const [transactions, setTransactions] =
    useState([]);

  const [specialLoans, setSpecialLoans] = useState([]);
  const [specialPayments, setSpecialPayments] = useState([]);

  const [loading, setLoading] =
    useState(true);

  const [error, setError] =
    useState("");

  const [lastUpdated, setLastUpdated] =
    useState(null);

  const [refreshing, setRefreshing] =
    useState(false);

  const [userName, setUserName] =
    useState("User");

  useEffect(() => {
    let mounted = true;

    async function loadHeaderInformation() {
      try {
        const [
          profile,
          settings,
        ] = await Promise.all([
          getCurrentUserProfile(),
          getSystemSettings(),
        ]);

        if (!mounted) return;

        const fullName =
          profile?.full_name?.trim();

        setUserName(
          fullName ||
            profile?.username ||
            "User"
        );

        // Settings are intentionally loaded here
        // so the existing header information flow
        // remains available without hard-coded
        // company identity.
        void settings;
      } catch (err) {
        console.error(
          "DASHBOARD HEADER ERROR:",
          err
        );

        if (!mounted) return;

        setUserName("User");
      }
    }

    loadHeaderInformation();

    return () => {
      mounted = false;
    };
  }, []);

  const loadDashboard =
    useCallback(async () => {
      try {
        setError("");

        if (isOfflineMode) {
          const token =
            localStorage.getItem(
              "lms_local_auth_token"
            );

          const response =
            await fetch(
              `${localApiUrl}/api/dashboard`,
              {
                method: "GET",
                headers: {
                  Authorization:
                    `Bearer ${token}`,
                },
              }
            );

          let data = null;

          try {
            data =
              await response.json();
          } catch {
            data = null;
          }

          if (!response.ok) {
            throw new Error(
              data?.error ||
                data?.message ||
                `Unable to load dashboard data (${response.status}).`
            );
          }

          setLoans(
            Array.isArray(data?.loans)
              ? data.loans
              : []
          );

          setTransactions(
            Array.isArray(
              data?.transactions
            )
              ? data.transactions
              : []
          );

          setLastUpdated(new Date());
          return;
        }

        const [
          loansResult,
          transactionsResult,
          specialLoansResult,
          specialPaymentsResult,
        ] = await Promise.all([
          supabase
            .from("loans")
            .select(`
              *,
              customers (
                customer_number,
                first_name,
                last_name
              )
            `)
            .eq(
              "is_deleted",
              false
            )
            .order(
              "created_at",
              {
                ascending: false,
              }
            ),

          supabase
            .from(
              "loan_transactions"
            )
            .select("*")
            .order(
              "transaction_date",
              {
                ascending: false,
              }
            ),

          supabase.from("special_loans").select("id,special_loan_number,borrower_name,loan_amount,current_balance,period_months,start_date,created_at,loan_status,include_in_dashboard").eq("loan_status", "Active"),

          supabase.from("special_loan_payments").select("special_loan_id,amount,payment_date"),
        ]);

        if (loansResult.error) {
          throw loansResult.error;
        }

        if (specialLoansResult.error) throw specialLoansResult.error;
        if (specialPaymentsResult.error) throw specialPaymentsResult.error;

        if (
          transactionsResult.error
        ) {
          throw transactionsResult.error;
        }

        setLoans(
          loansResult.data || []
        );

        setTransactions(
          transactionsResult.data ||
            []
        );
        setSpecialLoans(specialLoansResult.data || []);
        setSpecialPayments(specialPaymentsResult.data || []);

        setLastUpdated(new Date());


      } catch (err) {
        console.error(
          "DASHBOARD ERROR:",
          err
        );

        setError(
          err.message ||
            "Unable to load dashboard data."
        );
      } finally {
        setLoading(false);
      }
    }, []);

  const refreshDashboard = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadDashboard();
    } finally {
      setRefreshing(false);
    }
  }, [loadDashboard]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const refreshInterval =
      setInterval(() => {
        loadDashboard();
      }, 30000);

    return () => {
      clearInterval(
        refreshInterval
      );
    };
  }, [loadDashboard]);

  useEffect(() => {
    const handleVisibilityChange =
      () => {
        if (
          document.visibilityState ===
          "visible"
        ) {
          loadDashboard();
        }
      };

    document.addEventListener(
      "visibilitychange",
      handleVisibilityChange
    );

    return () => {
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange
      );
    };
  }, [loadDashboard]);

  useEffect(() => {
    if (isOfflineMode) {
      return undefined;
    }

    const channel =
      supabase
        .channel(
          "dashboard-loan-realtime"
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table: "loans",
          },
          () => {
            loadDashboard();
          }
        )
        .on(
          "postgres_changes",
          {
            event: "*",
            schema: "public",
            table:
              "loan_transactions",
          },
          () => {
            loadDashboard();
          }
        )
        .subscribe();

    return () => {
      supabase.removeChannel(
        channel
      );
    };
  }, [loadDashboard]);

  const activeLoans =
    useMemo(
      () =>
        loans.filter(
          (loan) =>
            String(
              loan.loan_status
            ).toLowerCase() ===
              "active" &&
            !loan.is_deleted
        ),
      [loans]
    );

  const specialLoanBalance = useMemo(() => specialLoans.reduce((sum, loan) => sum + Number(loan.current_balance || 0), 0), [specialLoans]);
  const includedSpecialLoans = useMemo(() => specialLoans.filter((loan) => loan.include_in_dashboard), [specialLoans]);
  const includedSpecialLoanIds = useMemo(() => new Set(includedSpecialLoans.map((loan) => loan.id)), [includedSpecialLoans]);

  const specialRemainingSummary = useMemo(() => {
    const paymentCounts = specialPayments.reduce((counts, payment) => {
      counts[payment.special_loan_id] = (counts[payment.special_loan_id] || 0) + 1;
      return counts;
    }, {});
    const remaining = specialLoans.map((loan) =>
      Math.max(0, Number(loan.period_months || 0) - (paymentCounts[loan.id] || 0))
    );
    if (!remaining.length) return "0 months";
    const min = Math.min(...remaining);
    const max = Math.max(...remaining);
    return min === max ? `${min} months` : `${min}–${max} months across active special loans`;
  }, [specialLoans, specialPayments]);

  const totalDisbursed =
    useMemo(
      () =>
        activeLoans.reduce(
          (sum, loan) =>
            sum +
            Number(
              loan.principal_amount ||
                0
            ),
          0
        ),
      [activeLoans]
    ) + includedSpecialLoans.reduce((sum, loan) => sum + Number(loan.loan_amount || 0), 0);

  const activeBalance =
    useMemo(
      () =>
        activeLoans.reduce(
          (sum, loan) =>
            sum +
            Number(
              loan.current_balance ||
                0
            ),
          0
        ),
      [activeLoans]
    ) + includedSpecialLoans.reduce((sum, loan) => sum + Number(loan.current_balance || 0), 0);

  const totalPaid =
    useMemo(() => {
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
      return transactions
        .filter((transaction) =>
          String(transaction.transaction_type || "").toLowerCase() === "payment" &&
          String(transaction.transaction_date || "").slice(0, 7) === currentMonth
        )
        .reduce((sum, transaction) => sum + Number(transaction.credit || 0), 0)
        + specialPayments.filter((payment) => String(payment.payment_date || "").slice(0, 7) === currentMonth && includedSpecialLoanIds.has(payment.special_loan_id))
          .reduce((sum, payment) => sum + Number(payment.amount || 0), 0);
    }, [transactions, specialPayments, includedSpecialLoanIds]);

  const totalInterest =
    useMemo(
      () =>
        activeLoans.reduce(
          (sum, loan) =>
            sum +
            Number(
              loan.interest_amount ||
                0
            ),
          0
        ),
      [activeLoans]
    );

  const interestCollected =
    useMemo(() => {
      const now = new Date();
      const currentMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

      return transactions
        .filter((transaction) =>
          String(transaction.transaction_type || "").toLowerCase() === "payment" &&
          String(transaction.transaction_date || "").slice(0, 7) === currentMonth
        )
        .reduce(
          (sum, transaction) =>
            sum + Number(transaction.interest_paid || 0),
          0
        );
    }, [transactions]);

  const repaymentTransactions =
    useMemo(
      () =>
        transactions
          .filter(
            (transaction) =>
              String(
                transaction.transaction_type ||
                  ""
              ).toLowerCase() ===
              "payment"
          )
          .slice(0, 10),
      [transactions]
    );

  const upcomingPayments =
    useMemo(() => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      const lastDay = new Date(today);
      lastDay.setDate(lastDay.getDate() + 7);

      const getPaymentDate = (value) => {
        if (!value) return null;

        // Payment dates are stored as date-only values.
        const datePart = String(value).slice(0, 10);
        const [year, month, day] = datePart.split("-").map(Number);

        if (!year || !month || !day) return null;

        return new Date(year, month - 1, day);
      };

      return activeLoans
        .filter((loan) => {
          const paymentDate = getPaymentDate(
            loan.next_payment_date || loan.first_payment_date
          );

          return (
            paymentDate &&
            paymentDate >= today &&
            paymentDate <= lastDay &&
            Number(loan.current_balance || 0) > 0
          );
        })
        .sort((a, b) =>
          getPaymentDate(
            a.next_payment_date || a.first_payment_date
          ) -
          getPaymentDate(
            b.next_payment_date || b.first_payment_date
          )
        );
    }, [activeLoans]);

  if (loading) {
    return (
      <Box
        sx={{
          minHeight: "70vh",
          display: "flex",
          alignItems: "center",
          justifyContent:
            "center",
        }}
      >
        <Stack
          alignItems="center"
          spacing={2}
        >
          <CircularProgress />

          <Typography color="text.secondary">
            Loading dashboard...
          </Typography>
        </Stack>
      </Box>
    );
  }

  return (
    <Box sx={{ width: "100%" }}>
      {/* HEADER */}
      <Stack
        direction={{
          xs: "column",
          md: "row",
        }}
        justifyContent="space-between"
        alignItems={{
          xs: "flex-start",
          md: "center",
        }}
        spacing={2}
        sx={{ mb: 3 }}
      >
        <Box>
          <Typography
            variant="h4"
            fontWeight={800}
            sx={{ mb: 0.5 }}
          >
            Welcome, {userName}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            {lastUpdated
              ? `Last updated: ${lastUpdated.toLocaleString("en-ZA", { dateStyle: "medium", timeStyle: "short" })}`
              : "Dashboard data has not refreshed yet"}
          </Typography>
        </Box>
        <Button
          variant="outlined"
          onClick={refreshDashboard}
          disabled={refreshing}
          startIcon={refreshing ? <CircularProgress size={16} /> : undefined}
        >
          {refreshing ? "Refreshing..." : "Refresh"}
        </Button>
      </Stack>

      {/* ERROR */}
      {error && (
        <Alert
          severity="error"
          sx={{
            mb: 3,
            borderRadius: 2,
          }}
        >
          {error}
        </Alert>
      )}

      {/* DASHBOARD STATISTICS */}
      <Box
        sx={{
          width: "100%",
          display: "grid",
          gridTemplateColumns: {
            xs: "1fr",
            sm: "repeat(2, minmax(0, 1fr))",
            md: "repeat(4, minmax(0, 1fr))",
          },
          gridTemplateRows: {
            xs: "auto",
            sm: "auto",
            md: "repeat(2, minmax(190px, 1fr))",
          },
          gap: 2.5,
          mb: 3,
          alignItems: "stretch",
        }}
      >
        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Total Loans"
            value={activeLoans.length + includedSpecialLoans.length}
            subtitle="Active standard and included special loans"
            icon={
              <AccountBalanceWalletIcon />
            }
          />
        </Box>

        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Portfolio Balance"
            value={money(
              activeBalance
            )}
            subtitle="Outstanding standard and included special-loan balance"
            icon={
              <TrendingUpIcon />
            }
          />
        </Box>

        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Total Paid"
            value={money(totalPaid)}
            subtitle="Standard and included special-loan payments this month"
            icon={
              <PaymentsIcon />
            }
          />
        </Box>

        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Total Principal Disbursed"
            value={money(
              totalDisbursed
            )}
            subtitle="Total principal issued"
          />
        </Box>

        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Expected Interest"
            value={money(
              totalInterest
            )}
            subtitle="Expected interest on active loans only"
          />
        </Box>

        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Interest Collected"
            value={money(
              interestCollected
            )}
            subtitle="Interest collected this month"
          />
        </Box>
      </Box>

      <Card elevation={2} sx={{ borderRadius: 3, mb: 3, cursor: "pointer" }} onClick={() => navigate("/special-loans")}>
        <CardContent>
          <Typography variant="h6" fontWeight={700}>Special Loan Balance</Typography>
          <Typography variant="h4" fontWeight={800} sx={{ mt: 1 }}>{money(specialLoanBalance)}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Remaining months: {specialRemainingSummary}</Typography>
          <Button size="small" sx={{ mt: 1 }} onClick={(event) => { event.stopPropagation(); navigate("/special-loans"); }}>Manage Special Loans</Button>
        </CardContent>
      </Card>

      {/* UPCOMING PAYMENTS */}
      <Card
        elevation={2}
        sx={{
          borderRadius: 3,
          mb: 3,
        }}
      >
        <CardContent>
          <Stack
            direction="row"
            justifyContent="space-between"
            alignItems="center"
            sx={{ mb: 2 }}
          >
            <Box>
              <Typography
                variant="h6"
                fontWeight={700}
              >
                Upcoming Payments (Next 7 Days)
              </Typography>

              <Typography
                variant="body2"
                color="text.secondary"
              >
                Loans scheduled for the next
                interest calculation
              </Typography>
            </Box>

            <ScheduleIcon color="action" />
          </Stack>

          <Divider
            sx={{ mb: 2 }}
          />

          {upcomingPayments.length ===
          0 ? (
            <Typography
              color="text.secondary"
              sx={{ py: 3 }}
            >
              No payments are due within the next 7 days.
            </Typography>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <strong>
                        Loan
                      </strong>
                    </TableCell>

                    <TableCell>
                      <strong>
                        Customer
                      </strong>
                    </TableCell>

                    <TableCell>
                      <strong>
                        Payment Date
                      </strong>
                    </TableCell>

                    <TableCell align="right">
                      <strong>
                        Balance
                      </strong>
                    </TableCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {upcomingPayments.map(
                    (loan) => (
                      <TableRow
                        key={loan.id}
                        hover
                        sx={{
                          cursor:
                            "pointer",
                        }}
                        onClick={() =>
                          navigate(
                            `/loans/${loan.id}`
                          )
                        }
                      >
                        <TableCell>
                          <Typography fontWeight={600}>
                            {loan.loan_number ||
                              "-"}
                          </Typography>
                        </TableCell>

                        <TableCell>
                          {getCustomerName(
                            loan
                          )}
                        </TableCell>

                        <TableCell>
                          {formatDateTime(
                            (loan.next_payment_date || loan.first_payment_date)
                          )}
                        </TableCell>

                        <TableCell align="right">
                          {money(
                            loan.current_balance
                          )}
                        </TableCell>
                      </TableRow>
                    )
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      {/* RECENT REPAYMENTS */}
      <Card
        elevation={2}
        sx={{
          borderRadius: 3,
        }}
      >
        <CardContent>
          <Box sx={{ mb: 2 }}>
            <Typography
              variant="h6"
              fontWeight={700}
            >
              Recent Repayments
            </Typography>

            <Typography
              variant="body2"
              color="text.secondary"
            >
              Latest payment transactions
            </Typography>
          </Box>

          <Divider
            sx={{ mb: 2 }}
          />

          {repaymentTransactions.length ===
          0 ? (
            <Typography
              color="text.secondary"
              sx={{ py: 3 }}
            >
              No recent repayments.
            </Typography>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <strong>
                        Date
                      </strong>
                    </TableCell>

                    <TableCell>
                      <strong>
                        Loan
                      </strong>
                    </TableCell>

                    <TableCell>
                      <strong>
                        Description
                      </strong>
                    </TableCell>

                    <TableCell align="right">
                      <strong>
                        Amount
                      </strong>
                    </TableCell>

                    <TableCell align="right">
                      <strong>
                        Balance
                      </strong>
                    </TableCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {repaymentTransactions.map(
                    (
                      transaction
                    ) => {
                      const loan =
                        loans.find(
                          (item) =>
                            item.id ===
                            transaction.loan_id
                        );

                      return (
                        <TableRow
                          key={
                            transaction.id
                          }
                          hover
                          sx={{
                            cursor:
                              loan
                                ? "pointer"
                                : "default",
                          }}
                          onClick={() => {
                            if (loan) {
                              navigate(
                                `/loans/${loan.id}`
                              );
                            }
                          }}
                        >
                          <TableCell>
                            {formatDateTime(
                              transaction.transaction_date
                            )}
                          </TableCell>

                          <TableCell>
                            <Typography fontWeight={600}>
                              {loan?.loan_number ||
                                transaction.loan_id?.slice(
                                  0,
                                  8
                                ) ||
                                "-"}
                            </Typography>
                          </TableCell>

                          <TableCell>
                            {transaction.description ||
                              "Payment"}
                          </TableCell>

                          <TableCell align="right">
                            {money(
                              transaction.credit
                            )}
                          </TableCell>

                          <TableCell align="right">
                            {money(
                              transaction.balance
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    }
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </CardContent>
      </Card>

      {/* ENGINE INFORMATION */}
      <Alert
        severity="info"
        sx={{
          mt: 3,
          borderRadius: 2,
        }}
      >
        {isOfflineMode
          ? "Loan balances and interest are calculated by the local LMS loan engine. The dashboard only displays the database values."
          : "Loan balances and interest are calculated by the Supabase loan engine. The dashboard only displays the database values."}
      </Alert>
    </Box>
  );
}