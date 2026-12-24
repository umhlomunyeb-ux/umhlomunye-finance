import { useCallback, useEffect, useMemo, useState } from "react";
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
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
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
import CloseIcon from "@mui/icons-material/Close";

import { supabase } from "../../lib/supabase";
import { getCurrentUserProfile } from "../../services/userService";
import { getSystemSettings } from "../../services/settingsService";

function money(value) {
  return `R${Number(value || 0).toLocaleString("en-ZA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function formatDate(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleDateString("en-ZA", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
}

function formatDateTime(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return value;

  return date.toLocaleString("en-ZA", {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

async function fetchAllRows(queryFactory) {
  const pageSize = 1000;
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await queryFactory().range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

function isInCurrentCalendarMonth(value) {
  if (!value) return false;
  const date = new Date(value);
  const now = new Date();
  return !Number.isNaN(date.getTime()) &&
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth();
}

function getCustomerName(loan) {
  if (!loan?.customers) return "Unknown customer";

  return (
    `${loan.customers.first_name || ""} ${
      loan.customers.last_name || ""
    }`.trim() || "Unknown customer"
  );
}

function StatCard({ title, value, subtitle, icon, onClick }) {
  return (
    <Card
      component="div"
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onClick?.();
        }
      }}
      aria-label={`View source records for ${title}`}
      elevation={2}
      sx={{
        textAlign: "left",
        color: "inherit",
        font: "inherit",
        border: 0,
        cursor: "pointer",
        transition: "transform 160ms ease, box-shadow 160ms ease",
        "&:hover": { transform: "translateY(-2px)", boxShadow: 5 },
        "&:focus-visible": { outline: "3px solid", outlineColor: "primary.main", outlineOffset: 2 },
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
          sx={{ width: "100%" }}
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
                bgcolor: "action.hover",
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

export default function Dashboard({ mobileCardsOnly = false } = {}) {
  const navigate = useNavigate();

  const [loans, setLoans] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [applications, setApplications] = useState([]);
  const [selectedCard, setSelectedCard] = useState(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [userName, setUserName] = useState("User");
  const [companyName, setCompanyName] =
    useState("Company");

  useEffect(() => {
    let mounted = true;

    async function loadHeaderInformation() {
      try {
        const [profile, settings] =
          await Promise.all([
            getCurrentUserProfile(),
            getSystemSettings(),
          ]);

        if (!mounted) return;

        const fullName =
          profile?.full_name?.trim();

        setUserName(
          fullName || profile?.username || "User"
        );

        setCompanyName(
          settings?.company_name ||
            "Company"
        );
      } catch (err) {
        console.error(
          "DASHBOARD HEADER ERROR:",
          err
        );

        if (!mounted) return;

        setUserName("User");
        setCompanyName("Company");
      }
    }

    loadHeaderInformation();

    return () => {
      mounted = false;
    };
  }, []);

  const loadDashboard = useCallback(
    async () => {
      try {
        setError("");

        const [
          loanRows,
          transactionRows,
          applicationRows,
        ] = await Promise.all([
          fetchAllRows(() =>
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
              .eq("is_deleted", false)
              .order("created_at", { ascending: false })
          ),

          fetchAllRows(() =>
            supabase
              .from("loan_transactions")
              .select("*")
              .order("transaction_date", { ascending: false })
          ),

          fetchAllRows(() =>
            supabase
              .from("loan_applications")
              .select("*")
              .eq("status", "PENDING")
              .order("created_at", { ascending: false })
          ),
        ]);

        setLoans(loanRows || []);
        setTransactions(transactionRows || []);
        setApplications(applicationRows || []);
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
    },
    []
  );

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    const refreshInterval =
      setInterval(() => {
        loadDashboard();
      }, 30000);

    return () => {
      clearInterval(refreshInterval);
    };
  }, [loadDashboard]);

  useEffect(() => {
    const handleVisibilityChange = () => {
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
    const channel = supabase
      .channel("dashboard-loan-realtime")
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
          table: "loan_transactions",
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
          table: "loan_applications",
        },
        () => {
          loadDashboard();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadDashboard]);

  const activeLoans = useMemo(
    () =>
      loans.filter(
        (loan) =>
          String(
            loan.loan_status
          ).toLowerCase() === "active" &&
          !loan.is_deleted
      ),
    [loans]
  );

  const activeLoanIds = useMemo(
    () => new Set(activeLoans.map((loan) => loan.id)),
    [activeLoans]
  );

  const totalDisbursed = useMemo(
    () =>
      activeLoans.reduce(
        (sum, loan) =>
          sum + Number(loan.principal_amount || 0),
        0
      ),
    [activeLoans]
  );

  const activeBalance = useMemo(
    () =>
      activeLoans.reduce(
        (sum, loan) =>
          sum +
          Number(
            loan.current_balance || 0
          ),
        0
      ),
    [activeLoans]
  );

  const paymentTransactions = useMemo(
    () =>
      transactions.filter(
        (transaction) =>
          String(transaction.transaction_type || "").toLowerCase() === "payment" &&
          activeLoanIds.has(transaction.loan_id)
      ),
    [transactions, activeLoanIds]
  );

  const currentMonthPaymentTransactions = useMemo(
    () => paymentTransactions.filter((transaction) => isInCurrentCalendarMonth(transaction.transaction_date)),
    [paymentTransactions]
  );

  const totalPaid = useMemo(
    () =>
      currentMonthPaymentTransactions.reduce(
        (sum, transaction) => sum + Number(transaction.credit || 0),
        0
      ),
    [currentMonthPaymentTransactions]
  );

  const totalInterest = useMemo(
    () =>
      activeLoans.reduce(
        (sum, loan) =>
          sum + Number(loan.interest_amount || 0),
        0
      ),
    [activeLoans]
  );

  const interestCollected = useMemo(
    () =>
      currentMonthPaymentTransactions.reduce(
        (sum, transaction) =>
          sum + Number(transaction.interest_paid || 0),
        0
      ),
    [currentMonthPaymentTransactions]
  );

  const repaymentTransactions = useMemo(
    () => paymentTransactions.slice(0, 10),
    [paymentTransactions]
  );

  const upcomingInterest = useMemo(() => {
    const now = new Date();

    return activeLoans
      .filter((loan) => {
        if (!loan.next_interest_date) {
          return false;
        }

        const interestDate = new Date(
          loan.next_interest_date
        );

        return interestDate >= now;
      })
      .sort(
        (a, b) =>
          new Date(
            a.next_interest_date
          ) -
          new Date(
            b.next_interest_date
          )
      )
      .slice(0, 10);
  }, [activeLoans]);

  const selectedCardDetails = useMemo(() => {
    if (!selectedCard) return null;

    const loanCards = {
      totalLoans: {
        title: "Total Loans",
        value: activeLoans.length,
        formula: "Count loans whose status is Active and which are not deleted.",
        source: "public.loans — loan_status = Active; is_deleted = false",
        rows: activeLoans,
      },
      portfolioBalance: {
        title: "Portfolio Balance",
        value: money(activeBalance),
        formula: "Sum current_balance for loans whose status is Active.",
        source: "public.loans — is_deleted = false; loan_status = Active",
        rows: activeLoans,
      },
      principalDisbursed: {
        title: "Total Principal Disbursed",
        value: money(totalDisbursed),
        formula: "Sum principal_amount for active loans only. Repayments do not reduce principal_amount.",
        source: "public.loans — loan_status = Active; is_deleted = false",
        rows: activeLoans,
      },
      contractedInterest: {
        title: "Contracted Interest",
        value: money(totalInterest),
        formula: "Sum interest_amount for active loans only.",
        source: "public.loans — loan_status = Active; is_deleted = false",
        rows: activeLoans,
      },
    };

    if (loanCards[selectedCard]) {
      return { ...loanCards[selectedCard], kind: "loans" };
    }

    if (selectedCard === "pendingApplications") {
      return {
        title: "Pending Applications",
        value: applications.length,
        formula: "Count all loan applications whose status is PENDING.",
        source: "public.loan_applications — status = PENDING",
        rows: applications,
        kind: "applications",
      };
    }

    if (selectedCard === "totalPaid") {
      return {
        title: "Total Paid",
        value: money(totalPaid),
        formula: "Sum the credit amount on Payment transactions dated in the current calendar month. This is the total cash received, not principal_amount or loan balance.",
        source: "public.loan_transactions — transaction_type = Payment; transaction_date in the current calendar month",
        rows: currentMonthPaymentTransactions,
        kind: "transactions",
      };
    }

    if (selectedCard === "interestCollected") {
      return {
        title: "Interest Collected",
        value: money(interestCollected),
        formula: "Sum interest_paid on Payment transactions dated in the current calendar month only. Interest charged to a loan is not counted as interest received.",
        source: "public.loan_transactions — transaction_type = Payment; transaction_date in the current calendar month",
        rows: currentMonthPaymentTransactions,
        kind: "transactions",
      };
    }

    return null;
  }, [selectedCard, loans, activeLoans, activeBalance, totalDisbursed, totalInterest, totalPaid, currentMonthPaymentTransactions, interestCollected, applications]);

  if (loading) {
    return (
      <Box
        sx={{
          minHeight: "70vh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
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
      {!mobileCardsOnly && <>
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
        </Box>
      </Stack>

      </>}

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

      {/* =======================================================
          DASHBOARD STATISTICS

          DESKTOP:
          4 columns x 2 rows

          Columns 1-3:
          Six equal statistic cards

          Column 4:
          Pending Applications spans both rows
          ======================================================= */}

      <Box
        sx={{
          width: "100%",
          display: "grid",
          gridTemplateColumns: mobileCardsOnly
            ? { xs: "repeat(2, minmax(0, 1fr))", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(3, minmax(0, 1fr))" }
            : { xs: "1fr", sm: "repeat(2, minmax(0, 1fr))", md: "repeat(4, minmax(0, 1fr))" },
          gridTemplateRows: {
            xs: "auto",
            sm: "auto",
            md: "repeat(2, minmax(190px, 1fr))",
          },
          gap: mobileCardsOnly ? 1.25 : 2.5,
          mb: 3,
          alignItems: "stretch",
        }}
      >
        {/* ROW 1 - CARD 1 */}
        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Total Loans"
            value={activeLoans.length}
            subtitle="Active loans only"
            icon={<AccountBalanceWalletIcon />}
            onClick={() => setSelectedCard("totalLoans")}
          />
        </Box>

        {/* ROW 1 - CARD 2 */}
        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Portfolio Balance"
            value={money(activeBalance)}
            subtitle="Outstanding active balance"
            icon={<TrendingUpIcon />}
            onClick={() => setSelectedCard("portfolioBalance")}
          />
        </Box>

        {/* ROW 1 - CARD 3 */}
        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Total Paid"
            value={money(totalPaid)}
            subtitle="All recorded repayments"
            icon={<PaymentsIcon />}
            onClick={() => setSelectedCard("totalPaid")}
          />
        </Box>

        {/* PENDING APPLICATIONS
            CARD 4 - SPANS BOTH ROWS */}
        <Box
          sx={{
            display: mobileCardsOnly ? "none" : "flex",
            minWidth: 0,

            gridColumn: {
              xs: "auto",
              sm: "auto",
              md: "4",
            },

            gridRow: {
              xs: "auto",
              sm: "auto",
              md: "1 / span 2",
            },
          }}
        >
          <Card
            elevation={2}
            role="button"
            tabIndex={0}
            onClick={() => setSelectedCard("pendingApplications")}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setSelectedCard("pendingApplications");
              }
            }}
            sx={{
              cursor: "pointer",
              "&:hover": { boxShadow: 5 },
              "&:focus-visible": { outline: "3px solid", outlineColor: "primary.main", outlineOffset: 2 },
              borderRadius: 3,
              width: "100%",
              height: "100%",
              display: "flex",
              flexDirection: "column",
            }}
          >
            <CardContent
              sx={{
                flex: 1,
                display: "flex",
                flexDirection: "column",
                minHeight: 0,
              }}
            >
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
                    Pending Applications
                  </Typography>

                  <Typography
                    variant="body2"
                    color="text.secondary"
                  >
                    Applications awaiting review
                  </Typography>
                </Box>

                <Chip
                  label={applications.length}
                  color="warning"
                />
              </Stack>

              <Divider sx={{ mb: 2 }} />

              {applications.length === 0 ? (
                <Box
                  sx={{
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    textAlign: "center",
                    py: 3,
                  }}
                >
                  <Typography color="text.secondary">
                    No pending applications.
                  </Typography>
                </Box>
              ) : (
                <Stack
                  spacing={1.5}
                  sx={{
                    flex: 1,
                    overflowY: "auto",
                    minHeight: 0,
                  }}
                >
                  {applications
                    .slice(0, 6)
                    .map((application) => (
                      <Paper
                        key={application.id}
                        variant="outlined"
                        sx={{
                          p: 1.5,
                          cursor: "pointer",
                          transition:
                            "all 0.2s ease",
                          "&:hover": {
                            bgcolor:
                              "action.hover",
                          },
                        }}
                        onClick={(event) => {
                          event.stopPropagation();
                          navigate(`/applications/${application.id}`);
                        }}
                      >
                        <Typography fontWeight={700}>
                          {application.application_number ||
                            application.id?.slice(
                              0,
                              8
                            )}
                        </Typography>

                        <Typography
                          variant="body2"
                          color="text.secondary"
                        >
                          {application.first_name ||
                            application.full_name ||
                            "Applicant"}
                        </Typography>

                        <Typography
                          variant="caption"
                          color="text.secondary"
                        >
                          {formatDate(
                            application.created_at
                          )}
                        </Typography>
                      </Paper>
                    ))}
                </Stack>
              )}

              <Button
                fullWidth
                sx={{ mt: 2 }}
                variant="outlined"
                onClick={(event) => {
                  event.stopPropagation();
                  navigate("/applications");
                }}
              >
                Review Applications
              </Button>
            </CardContent>
          </Card>
        </Box>

        {/* ROW 2 - CARD 1 */}
        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Total Principal Disbursed"
            value={money(totalDisbursed)}
            subtitle="Principal issued on active loans"
            onClick={() => setSelectedCard("principalDisbursed")}
          />
        </Box>

        {/* ROW 2 - CARD 2 */}
        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Contracted Interest"
            value={money(totalInterest)}
            subtitle="Contracted interest on active loans"
            onClick={() => setSelectedCard("contractedInterest")}
          />
        </Box>

        {/* ROW 2 - CARD 3 */}
        <Box
          sx={{
            display: "flex",
            minWidth: 0,
          }}
        >
          <StatCard
            title="Interest Collected"
            value={money(interestCollected)}
            subtitle="Interest received through repayments"
            onClick={() => setSelectedCard("interestCollected")}
          />
        </Box>
      </Box>

      {!mobileCardsOnly && <>
      {/* UPCOMING INTEREST */}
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
                Upcoming Interest Processing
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

          <Divider sx={{ mb: 2 }} />

          {upcomingInterest.length === 0 ? (
            <Typography
              color="text.secondary"
              sx={{ py: 3 }}
            >
              No upcoming interest processing.
            </Typography>
          ) : (
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>
                      <strong>Loan</strong>
                    </TableCell>

                    <TableCell>
                      <strong>Customer</strong>
                    </TableCell>

                    <TableCell>
                      <strong>Interest Date</strong>
                    </TableCell>

                    <TableCell align="right">
                      <strong>Balance</strong>
                    </TableCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {upcomingInterest.map(
                    (loan) => (
                      <TableRow
                        key={loan.id}
                        hover
                        sx={{
                          cursor: "pointer",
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
                          {getCustomerName(loan)}
                        </TableCell>

                        <TableCell>
                          {formatDateTime(
                            loan.next_interest_date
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
        sx={{ borderRadius: 3 }}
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

          <Divider sx={{ mb: 2 }} />

          {repaymentTransactions.length === 0 ? (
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
                      <strong>Date</strong>
                    </TableCell>

                    <TableCell>
                      <strong>Loan</strong>
                    </TableCell>

                    <TableCell>
                      <strong>Description</strong>
                    </TableCell>

                    <TableCell align="right">
                      <strong>Amount</strong>
                    </TableCell>

                    <TableCell align="right">
                      <strong>Balance</strong>
                    </TableCell>
                  </TableRow>
                </TableHead>

                <TableBody>
                  {repaymentTransactions.map(
                    (transaction) => {
                      const loan =
                        activeLoans.find(
                          (item) =>
                            item.id ===
                            transaction.loan_id
                        );

                      return (
                        <TableRow
                          key={transaction.id}
                          hover
                          sx={{
                            cursor: loan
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
        Loan balances and interest are calculated
        by the Supabase loan engine. The dashboard
        only displays the database values.
      </Alert>
      </>}
      <Dialog
        open={Boolean(selectedCardDetails)}
        onClose={() => setSelectedCard(null)}
        fullWidth
        maxWidth="lg"
      >
        <DialogTitle sx={{ pr: 7 }}>
          {selectedCardDetails?.title} — source details
          <IconButton
            aria-label="Close source details"
            onClick={() => setSelectedCard(null)}
            sx={{ position: "absolute", right: 12, top: 12 }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          {selectedCardDetails && (
            <Stack spacing={2}>
              <Box>
                <Typography variant="overline" color="text.secondary">Displayed value</Typography>
                <Typography variant="h5" fontWeight={800}>{selectedCardDetails.value}</Typography>
              </Box>
              <Alert severity="info">
                <Typography variant="body2"><strong>Source:</strong> {selectedCardDetails.source}</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}><strong>Calculation:</strong> {selectedCardDetails.formula}</Typography>
                <Typography variant="body2" sx={{ mt: 0.5 }}><strong>Records returned:</strong> {selectedCardDetails.rows.length}</Typography>
              </Alert>
              {selectedCardDetails.rows.length === 0 ? (
                <Typography color="text.secondary" sx={{ py: 3, textAlign: "center" }}>
                  No source records were returned for this card.
                </Typography>
              ) : selectedCardDetails.kind === "applications" ? (
                <TableContainer sx={{ maxHeight: 480 }}>
                  <Table stickyHeader size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Application</TableCell>
                        <TableCell>Applicant</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell>Submitted</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {selectedCardDetails.rows.map((application) => (
                        <TableRow key={application.id} hover>
                          <TableCell>
                            <Button size="small" onClick={() => navigate(`/applications/${application.id}`)}>
                              {application.application_number || application.id?.slice(0, 8)}
                            </Button>
                          </TableCell>
                          <TableCell>{application.first_name || application.full_name || "Applicant"}</TableCell>
                          <TableCell>{application.status || "PENDING"}</TableCell>
                          <TableCell>{formatDateTime(application.created_at)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : selectedCardDetails.kind === "loans" ? (
                <TableContainer sx={{ maxHeight: 480 }}>
                  <Table stickyHeader size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Loan</TableCell>
                        <TableCell>Customer</TableCell>
                        <TableCell>Status</TableCell>
                        <TableCell align="right">Principal</TableCell>
                        <TableCell align="right">Contracted interest</TableCell>
                        <TableCell align="right">Outstanding balance</TableCell>
                        <TableCell align="right">Total paid</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {selectedCardDetails.rows.map((loan) => (
                        <TableRow key={loan.id} hover>
                          <TableCell>
                            <Button size="small" onClick={() => navigate(`/loans/${loan.id}`)}>
                              {loan.loan_number || loan.id?.slice(0, 8)}
                            </Button>
                          </TableCell>
                          <TableCell>{getCustomerName(loan)}</TableCell>
                          <TableCell>{loan.loan_status || "-"}</TableCell>
                          <TableCell align="right">{money(loan.principal_amount)}</TableCell>
                          <TableCell align="right">{money(loan.interest_amount)}</TableCell>
                          <TableCell align="right">{money(loan.current_balance)}</TableCell>
                          <TableCell align="right">{money(loan.total_paid)}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </TableContainer>
              ) : (
                <TableContainer sx={{ maxHeight: 480 }}>
                  <Table stickyHeader size="small">
                    <TableHead>
                      <TableRow>
                        <TableCell>Date</TableCell>
                        <TableCell>Loan</TableCell>
                        <TableCell>Transaction</TableCell>
                        <TableCell>Description</TableCell>
                        <TableCell align="right">Debit</TableCell>
                        <TableCell align="right">Credit</TableCell>
                        <TableCell align="right">Interest received</TableCell>
                        <TableCell align="right">Balance</TableCell>
                      </TableRow>
                    </TableHead>
                    <TableBody>
                      {selectedCardDetails.rows.map((transaction) => {
                        const loan = loans.find((item) => item.id === transaction.loan_id);
                        return (
                          <TableRow key={transaction.id} hover>
                            <TableCell>{formatDateTime(transaction.transaction_date)}</TableCell>
                            <TableCell>
                              {loan ? (
                                <Button size="small" onClick={() => navigate(`/loans/${loan.id}`)}>
                                  {loan.loan_number || loan.id.slice(0, 8)}
                                </Button>
                              ) : transaction.loan_id?.slice(0, 8) || "-"}
                            </TableCell>
                            <TableCell>{transaction.transaction_type || "-"}</TableCell>
                            <TableCell>{transaction.description || "-"}</TableCell>
                            <TableCell align="right">{money(transaction.debit)}</TableCell>
                            <TableCell align="right">{money(transaction.credit)}</TableCell>
                            <TableCell align="right">{money(transaction.interest_paid)}</TableCell>
                            <TableCell align="right">{money(transaction.balance)}</TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </TableContainer>
              )}
            </Stack>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setSelectedCard(null)}>Close</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
