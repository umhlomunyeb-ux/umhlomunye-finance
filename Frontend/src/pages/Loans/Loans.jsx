import { useMemo, useState } from "react";
import {
  Alert, Box, Button, Dialog, DialogActions, DialogContent,
  DialogTitle, List, ListItem, ListItemButton, ListItemText,
  Stack, TextField, Typography,
} from "@mui/material";
import AddCircleOutlineIcon from "@mui/icons-material/AddCircleOutline";
import LoanToolbar from "../../components/loans/LoanToolbar";
import LoanTable from "../../components/loans/LoanTable";
import LoanForm from "./LoanForm";
import { addCustomer, generateCustomerNumber, getCustomers } from "../../services/customerService";

const emptyCustomer = {
  first_name: "", last_name: "", id_number: "", cellphone: "",
  email: "", physical_address: "",
};

export default function Loans() {
  const [search, setSearch] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);
  const [customerDialogOpen, setCustomerDialogOpen] = useState(false);
  const [customerCreateOpen, setCustomerCreateOpen] = useState(false);
  const [customers, setCustomers] = useState([]);
  const [customerSearch, setCustomerSearch] = useState("");
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [loanFormOpen, setLoanFormOpen] = useState(false);
  const [newCustomer, setNewCustomer] = useState(emptyCustomer);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const [customerError, setCustomerError] = useState("");

  async function openNewLoan() {
    setCustomerError("");
    setCustomerSearch("");
    try {
      setCustomers(await getCustomers("active"));
    } catch (error) {
      setCustomerError(error?.message || "Unable to load customers.");
    }
    setCustomerDialogOpen(true);
  }

  function chooseCustomer(customer) {
    setSelectedCustomer(customer);
    setCustomerDialogOpen(false);
    setLoanFormOpen(true);
  }

  function openCreateCustomer() {
    setNewCustomer(emptyCustomer);
    setCustomerError("");
    setCustomerCreateOpen(true);
  }

  function updateNewCustomer(field, value) {
    setNewCustomer((current) => ({ ...current, [field]: value }));
    setCustomerError("");
  }

  async function saveNewCustomer(event) {
    event.preventDefault();
    if (savingCustomer) return;
    const firstName = newCustomer.first_name.trim();
    const lastName = newCustomer.last_name.trim();
    if (!firstName || !lastName) {
      setCustomerError("First name and surname are required.");
      return;
    }
    setSavingCustomer(true);
    setCustomerError("");
    try {
      const customerNumber = await generateCustomerNumber();
      const result = await addCustomer({
        customer_number: customerNumber,
        first_name: firstName,
        last_name: lastName,
        id_number: newCustomer.id_number.trim() || null,
        cellphone: newCustomer.cellphone.trim() || null,
        email: newCustomer.email.trim() || null,
        physical_address: newCustomer.physical_address.trim() || null,
        is_active: true,
        is_deleted: false,
      });
      const created = Array.isArray(result) ? result[0] : result;
      if (!created?.id) throw new Error("Customer was saved but could not be loaded. Please refresh the customer list.");
      setCustomers((current) => [created, ...current]);
      setCustomerCreateOpen(false);
      setNewCustomer(emptyCustomer);
      chooseCustomer(created);
    } catch (error) {
      setCustomerError(error?.message || "Unable to save the customer.");
    } finally {
      setSavingCustomer(false);
    }
  }

  const filteredCustomers = useMemo(() => {
    const query = customerSearch.trim().toLowerCase();
    if (!query) return customers;
    return customers.filter((customer) =>
      [customer.customer_number, customer.first_name, customer.last_name, customer.cellphone, customer.email]
        .some((value) => String(value || "").toLowerCase().includes(query))
    );
  }, [customers, customerSearch]);

  function closeLoanForm() {
    setLoanFormOpen(false);
    setSelectedCustomer(null);
  }

  function handleLoanSaved() {
    setLoanFormOpen(false);
    setSelectedCustomer(null);
    setRefreshKey((current) => current + 1);
  }

  return (
    <>
      <LoanToolbar onAdd={openNewLoan} search={search} onSearchChange={setSearch} />
      <LoanTable refreshKey={refreshKey} search={search} />

      <Dialog open={customerDialogOpen} onClose={() => setCustomerDialogOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Record a New Loan</DialogTitle>
        <DialogContent>
          <Typography color="text.secondary" sx={{ mb: 2 }}>
            Select an existing customer, or create a customer record now. An ID number is optional and is not verified.
          </Typography>
          {customerError && <Alert severity="error" sx={{ mb: 2 }}>{customerError}</Alert>}
          <TextField fullWidth label="Search customers" placeholder="Name, customer number, cellphone or email"
            value={customerSearch} onChange={(event) => setCustomerSearch(event.target.value)} sx={{ mb: 1 }} />
          <List dense sx={{ maxHeight: 300, overflow: "auto" }}>
            {filteredCustomers.map((customer) => (
              <ListItem key={customer.id} disablePadding divider>
                <ListItemButton onClick={() => chooseCustomer(customer)}>
                  <ListItemText primary={`${customer.first_name} ${customer.last_name}`}
                    secondary={`${customer.customer_number || ""} · ${customer.cellphone || "No cellphone"}`} />
                </ListItemButton>
              </ListItem>
            ))}
            {filteredCustomers.length === 0 && <ListItem><ListItemText primary="No matching customers found." /></ListItem>}
          </List>
        </DialogContent>
        <DialogActions sx={{ justifyContent: "space-between", px: 3, pb: 2 }}>
          <Button onClick={() => setCustomerDialogOpen(false)}>Cancel</Button>
          <Button variant="contained" startIcon={<AddCircleOutlineIcon />} onClick={openCreateCustomer}>Add New Customer</Button>
        </DialogActions>
      </Dialog>

      <Dialog open={customerCreateOpen} onClose={() => !savingCustomer && setCustomerCreateOpen(false)} fullWidth maxWidth="sm">
        <Box component="form" onSubmit={saveNewCustomer}>
          <DialogTitle>New Customer</DialogTitle>
          <DialogContent>
            <Typography color="text.secondary" sx={{ mb: 2 }}>
              First name, surname and email are required. ID number is optional and is not verified.
            </Typography>
            {customerError && <Alert severity="error" sx={{ mb: 2 }}>{customerError}</Alert>}
            <Stack spacing={2} sx={{ pt: 1 }}>
              <TextField required fullWidth label="First name" value={newCustomer.first_name} onChange={(event) => updateNewCustomer("first_name", event.target.value)} />
              <TextField required fullWidth label="Surname" value={newCustomer.last_name} onChange={(event) => updateNewCustomer("last_name", event.target.value)} />
              <TextField fullWidth label="ID number (optional)" value={newCustomer.id_number} onChange={(event) => updateNewCustomer("id_number", event.target.value)} />
              <TextField fullWidth label="Cellphone (optional)" value={newCustomer.cellphone} onChange={(event) => updateNewCustomer("cellphone", event.target.value)} />
              <TextField required fullWidth type="email" label="Email address" value={newCustomer.email} onChange={(event) => updateNewCustomer("email", event.target.value)} />
              <TextField fullWidth multiline minRows={2} label="Physical address (optional)" value={newCustomer.physical_address} onChange={(event) => updateNewCustomer("physical_address", event.target.value)} />
            </Stack>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2 }}>
            <Button onClick={() => setCustomerCreateOpen(false)} disabled={savingCustomer}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={savingCustomer}>{savingCustomer ? "Saving..." : "Save Customer & Continue"}</Button>
          </DialogActions>
        </Box>
      </Dialog>

      <LoanForm open={loanFormOpen} customer={selectedCustomer} onClose={closeLoanForm} onSaved={handleLoanSaved} />
    </>
  );
}
