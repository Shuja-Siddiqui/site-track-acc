import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import { AccountPayableLedgerFilters, LedgerFilterValues } from "../components/account-reports/accountspayableledger/filters";
import { AccountPayableLedgerTable, LedgerTransaction } from "../components/account-reports/accountspayableledger/ledger-table";
import { PayableInvoiceViewModal } from "@/components/dailybooks/purchase/payable-invoice-view-modal";
import { getApiUrl } from "@/lib/queryClient";
import {
  getDispatchFreightSettlementApDebitCredit,
  isDispatchFreightSettlementType,
} from "@/lib/dispatch-freight-settlement-ledger";
import { decodeFreightPayer } from "@/lib/freight-payer";

interface LedgerResponse {
  openingBalance: number;
  transactions: LedgerTransaction[];
}

interface AccountPayable {
  id: string;
  name: string;
  number?: string | null;
  initial_balance?: string | number | null;
}

/**
 * Soft client match for AP ledger:
 * - exact account_receivable_id, OR
 * - description / AR name contains the client name (covers PROD rows with null AR id)
 */
function matchesApLedgerClient(
  tx: {
    account_receivable_id?: string | null;
    account_receivable_name?: string | null;
    description?: string | null;
  },
  clientId: string,
  clientName: string
): boolean {
  if (tx.account_receivable_id && tx.account_receivable_id === clientId) {
    return true;
  }
  const needle = clientName.trim().toLowerCase();
  if (!needle) return false;
  const haystacks = [tx.description, tx.account_receivable_name]
    .map((s) => String(s || "").toLowerCase())
    .filter(Boolean);
  return haystacks.some((h) => h.includes(needle));
}

export default function AccountPayableLedger() {
  const [filters, setFilters] = useState<LedgerFilterValues | null>(null);
  const [trigger, setTrigger] = useState(0);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Fetch account payable details for print header
  const { data: accountPayableData } = useQuery<{
    success: boolean;
    data: AccountPayable;
  }>({
    queryKey: ["/api/account-payables", filters?.account_payable_id],
    queryFn: async () => {
      if (!filters?.account_payable_id) return null;
      const response = await fetch(getApiUrl(`/api/account-payables/${filters.account_payable_id}`), {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error("Failed to fetch account payable");
      }
      return await response.json();
    },
    enabled: !!filters?.account_payable_id,
  });

  const accountPayable = accountPayableData?.data;

  const { data, isFetching } = useQuery<LedgerResponse | null>({
    queryKey: ["account-payable-ledger", filters, trigger],
    queryFn: async () => {
      if (!filters?.account_payable_id || !filters.date_from || !filters.date_to) {
        return null;
      }

      // Soft client filter: do not pass account_receivable_id to API (that drops
      // historical rows with null AR id). Match client-side by id or description.
      let clientName = "";
      if (filters.account_receivable_id) {
        const resClient = await fetch(
          getApiUrl(`/api/account-receivables/${filters.account_receivable_id}`),
          { credentials: "include" }
        );
        if (resClient.ok) {
          const clientJson = await resClient.json();
          clientName = String(clientJson?.data?.name || "").trim();
        }
      }

      const params = new URLSearchParams({
        account_payable_id: filters.account_payable_id,
        date_from: filters.date_from,
        date_to: filters.date_to,
      });
      if (filters.report_mode === "purchase") {
        params.set("type", "purchase,purchase_return");
      } else if (filters.report_mode === "product" && filters.product_id) {
        params.set("product_id", filters.product_id);
      } else if (filters.product_id) {
        params.set("product_id", filters.product_id);
      }
      const resMain = await fetch(getApiUrl(`/api/transactions?${params.toString()}`), {
        credentials: "include",
      });
      if (!resMain.ok) {
        throw new Error("Failed to fetch ledger transactions");
      }
      const mainJson = await resMain.json();
      let mainTx: LedgerTransaction[] = mainJson.data ?? [];

      if (filters.account_receivable_id) {
        mainTx = mainTx.filter((tx) =>
          matchesApLedgerClient(
            tx as any,
            filters.account_receivable_id!,
            clientName
          )
        );
      }

      // Sort transactions by date and created_at to ensure chronological order
      mainTx = mainTx.sort((a, b) => {
        const da = a.date ? new Date(a.date).getTime() : 0;
        const db = b.date ? new Date(b.date).getTime() : 0;
        if (da !== db) {
          return da - db; // Sort by date first
        }
        // If dates are the same, sort by created_at
        const ca = (a as any).created_at ? new Date((a as any).created_at).getTime() : 0;
        const cb = (b as any).created_at ? new Date((b as any).created_at).getTime() : 0;
        return ca - cb;
      });

      // Opening balance: calculate from all transactions before date_from
      // Get all transactions for this vendor (no date filter)
      const paramsAll = new URLSearchParams({
        account_payable_id: filters.account_payable_id,
      });
      if (filters.report_mode === "purchase") {
        paramsAll.set("type", "purchase,purchase_return");
      } else if (filters.report_mode === "product" && filters.product_id) {
        paramsAll.set("product_id", filters.product_id);
      } else if (filters.product_id) {
        paramsAll.set("product_id", filters.product_id);
      }
      const resAll = await fetch(getApiUrl(`/api/transactions?${paramsAll.toString()}`), {
        credentials: "include",
      });
      if (!resAll.ok) {
        throw new Error("Failed to fetch all transactions");
      }
      const allJson = await resAll.json();
      let allTx: any[] = allJson.data ?? [];
      if (filters.account_receivable_id) {
        allTx = allTx.filter((tx) =>
          matchesApLedgerClient(tx, filters.account_receivable_id!, clientName)
        );
      }

      // Filter to only transactions before date_from
      const dateFrom = new Date(filters.date_from);
      dateFrom.setHours(0, 0, 0, 0);
      const prevTx = allTx.filter((tx) => {
        if (!tx.date) return false;
        const txDate = new Date(tx.date);
        txDate.setHours(0, 0, 0, 0);
        return txDate < dateFrom;
      });

      // Vendor initial_balance is AP-wide; skip when filtering by client (pair view).
      let initialBalance = 0;
      if (!filters.account_receivable_id) {
        const resAP = await fetch(getApiUrl(`/api/account-payables/${filters.account_payable_id}`), {
          credentials: "include",
        });
        if (resAP.ok) {
          const apJson = await resAP.json();
          if (apJson.success && apJson.data?.initial_balance) {
            initialBalance = parseFloat(String(apJson.data.initial_balance)) || 0;
          }
        }
      }

      // Calculate opening balance: initial_balance + sum of transactions before start_date
      // For A/P: positive balance = we owe vendor, negative = vendor owes us
      let openingBalance = initialBalance;
      if (prevTx.length > 0) {
        // Sort by date ascending, then by created_at
        prevTx.sort((a, b) => {
          const da = a.date ? new Date(a.date).getTime() : 0;
          const db = b.date ? new Date(b.date).getTime() : 0;
          if (da !== db) {
            return da - db; // Sort by date first
          }
          // If dates are the same, sort by created_at
          const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
          const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
          return ca - cb;
        });

        // Calculate running balance from all previous transactions using new semantics
        // Formula: SUM(remaining from purchases + advances) - SUM(paid_amount from payments)
        prevTx.forEach((tx) => {
          let debit = 0;
          let credit = 0;

          const settlement = getDispatchFreightSettlementApDebitCredit(tx);
          if (settlement) {
            debit = settlement.debit;
            credit = settlement.credit;
            openingBalance = openingBalance + credit - debit;
            return;
          }

          if (
            tx.type === "purchase" ||
            tx.type === "Purchase" ||
            tx.type === "PURCHASE" ||
            tx.type === "payable_advance" ||
            tx.type === "advance_purchase_inventory" ||
            tx.type === "dispatch_purchase" ||
            tx.type === "advance_purchase_payment" // Advance payment to vendor
          ) {
            // Purchase/Advance: Credit = total_amount (what we owe), Debit = paid_amount (advance payment)
            // For advance_purchase_payment: Credit = paid_amount (vendor owes us), Debit = 0
            const invoiceTotal = Number(tx.total_amount ?? 0) || 0;
            const advancePayment = Number(tx.paid_amount ?? 0) || 0;
            
            if (tx.type === "advance_purchase_payment") {
              // Advance payment: Debit = paid_amount (reduces what we owe, same as pay_able)
              debit = advancePayment;
              credit = 0;
            } else {
              // Regular purchase: Credit = invoice total, Debit = advance payment
              credit = invoiceTotal;
              debit = advancePayment;
            }
          } else if (tx.type === "pay_able") {
            // Payment: Debit = paid_amount (reduces what we owe)
            const payment = Number(tx.paid_amount ?? 0) || 0;
            debit = payment;
            credit = 0;
          } else if (tx.type === "receive_able_vendor") {
            // Receipt from vendor transaction:
            // DEBIT = -(paid_amount) (NEGATIVE of receipt amount)
            // CREDIT = 0
            // This makes balance less negative (vendor owes us less)
            const receiptAmount = Number(tx.paid_amount ?? 0) || 0;
            debit = -(receiptAmount); // Negative of paid_amount
            credit = 0;
          } else if (
            tx.type === "purchase_return" ||
            tx.type === "dispatch_purchase_return"
          ) {
            // Purchase Return: NEW RULES - Debit = -(paid_amount), Credit = -(total_amount)
            const returnAmount = Number(tx.total_amount ?? 0) || 0;
            const paidAmount = Number(tx.paid_amount ?? 0) || 0;
            debit = -(paidAmount); // Negative of paid_amount
            credit = -(returnAmount); // Negative of total_amount
          } else {
            const amt = Number(tx.total_amount ?? 0) || 0;
            if (amt > 0) {
              credit = amt;
            } else if (amt < 0) {
              debit = Math.abs(amt);
            }
          }

          // For A/P: balance = previous + credit - debit
          openingBalance = openingBalance + credit - debit;

          // Freight on AP opening: only vendor-billed freight increases AP.
          // Company nets zero; client paid is not on AP.
          const freightAmount = Number(tx.freight_amount ?? 0) || 0;
          if (freightAmount > 0 && decodeFreightPayer(tx) === "vendor") {
            openingBalance += freightAmount;
          }
        });
      }

      return {
        openingBalance,
        transactions: mainTx,
      };
    },
    enabled: !!filters?.account_payable_id && !!filters.date_from && !!filters.date_to,
  });

  const handleApplyFilters = (values: LedgerFilterValues) => {
    setFilters(values);
    setTrigger((t) => t + 1);
  };

  const handlePrint = () => {
    if (!data || !accountPayable || !filters) return;

    // Create a new window for printing
    const printWindow = window.open('', '_blank');
    if (!printWindow) return;

    const formatDate = (date: string | null) => {
      if (!date) return "-";
      const d = new Date(date);
      const day = String(d.getDate()).padStart(2, '0');
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const year = d.getFullYear();
      return `${day}/${month}/${year}`;
    };

    const formatCurrency = (amount: number) => {
      if (amount === 0) return "0.00";
      const formatted = new Intl.NumberFormat("en-PK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(Math.abs(amount));
      return formatted;
    };

    const formatBalance = (amount: number) => {
      if (amount === 0) return "0.00";
      const formatted = formatCurrency(amount);
      return amount < 0 ? `(${formatted})` : formatted;
    };

    const getBookReference = (tx: LedgerTransaction) => {
      if (
        tx.type === 'purchase' ||
        tx.type === 'Purchase' ||
        tx.type === 'PURCHASE' ||
        tx.type === 'payable_advance' ||
        tx.type === 'dispatch_purchase' ||
        tx.type === 'advance_purchase_inventory'
      ) {
        return `P# ${tx.id.substring(0, 6).toUpperCase()}`;
      } else if (tx.type === 'pay_able') {
        return `B#${tx.id.substring(0, 5).toUpperCase()}`;
      } else if (tx.type === 'receive_able_vendor') {
        return `RC${tx.id.substring(0, 5).toUpperCase()}`;
      } else if (
        tx.type === 'purchase_return' ||
        tx.type === 'dispatch_purchase_return'
      ) {
        return `PR${tx.id.substring(0, 4).toUpperCase()}`;
      }
      return tx.id.substring(0, 8).toUpperCase();
    };

    const getDescription = (tx: LedgerTransaction) => {
      if (tx.description) {
        return tx.description;
      }
      if (
        tx.type === 'purchase' ||
        tx.type === 'Purchase' ||
        tx.type === 'PURCHASE' ||
        tx.type === 'payable_advance' ||
        tx.type === 'dispatch_purchase' ||
        tx.type === 'advance_purchase_inventory'
      ) {
        if (tx.type === 'payable_advance') return 'Advance Payable';
        if (tx.type === 'dispatch_purchase') return 'Dispatch Purchase';
        return 'Purchase Invoice';
      } else if (tx.type === 'advance_purchase_payment') {
        return 'Advance Payment to Vendor';
      } else if (tx.type === 'pay_able') {
        return 'Paid vendor';
      } else if (tx.type === 'receive_able_vendor') {
        return 'Received from vendor';
      } else if (
        tx.type === 'purchase_return' ||
        tx.type === 'dispatch_purchase_return'
      ) {
        return tx.type === 'dispatch_purchase_return'
          ? 'Dispatch Vendor Return'
          : 'Purchase Return';
      }
      return '-';
    };

    // Calculate rows with running balance
    let running = data.openingBalance || 0;
    const sorted = [...data.transactions].sort((a, b) => {
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      if (da !== db) {
        return da - db;
      }
      const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
      const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return ca - cb;
    });

    const rows: Array<any> = [];
    sorted.forEach((tx) => {
      let debit = 0;
      let credit = 0;

      const settlement = getDispatchFreightSettlementApDebitCredit(tx);
      if (settlement) {
        debit = settlement.debit;
        credit = settlement.credit;
        if (debit === 0 && credit === 0) return;
      } else if (
        tx.type === "purchase" ||
        tx.type === "Purchase" ||
        tx.type === "PURCHASE" ||
        tx.type === "payable_advance" ||
        tx.type === "advance_purchase_inventory" ||
        tx.type === "dispatch_purchase"
      ) {
        const invoiceTotal = Number((tx as any).total_amount ?? 0) || 0;
        const advancePayment = Number((tx as any).paid_amount ?? 0) || 0;
        credit = invoiceTotal;
        debit = advancePayment;
      } else if (tx.type === "advance_purchase_payment") {
        // Advance payment: Debit = paid_amount (reduces what we owe, same as pay_able)
        const advancePayment = Number((tx as any).paid_amount ?? 0) || 0;
        debit = advancePayment;
        credit = 0;
      } else if (tx.type === "pay_able") {
        const payment = Number((tx as any).paid_amount ?? 0) || 0;
        debit = payment;
        credit = 0;
      } else if (tx.type === "receive_able_vendor") {
        // Receipt from vendor transaction:
        // DEBIT = -(paid_amount) (NEGATIVE of receipt amount)
        // CREDIT = 0
        // This makes balance less negative (vendor owes us less)
        const receiptAmount = Number((tx as any).paid_amount ?? 0) || 0;
        debit = -(receiptAmount); // Negative of paid_amount
        credit = 0;
      } else if (
        tx.type === "purchase_return" ||
        tx.type === "dispatch_purchase_return"
      ) {
        // Purchase Return: NEW RULES - Debit = -(paid_amount), Credit = -(total_amount)
        const returnAmount = Number((tx as any).total_amount ?? 0) || 0;
        const paidAmount = Number((tx as any).paid_amount ?? 0) || 0;
        debit = -(paidAmount); // Negative of paid_amount
        credit = -(returnAmount); // Negative of total_amount
      } else {
        const amt = Number((tx as any).total_amount ?? 0) || 0;
        if (amt > 0) {
          credit = amt;
        } else if (amt < 0) {
          debit = Math.abs(amt);
        }
      }

      running = running + credit - debit;
      rows.push({
        ...tx,
        rowKind: "main",
        debit,
        credit,
        balance: running,
      });

      if (isDispatchFreightSettlementType(tx.type)) return;

      const freightAmount = Number((tx as any).freight_amount ?? 0) || 0;
      const freightPaid = (tx as any).freight_paid === true;
      const freightPayer = decodeFreightPayer(tx as any);
      if (freightAmount > 0 && freightPayer) {
        const freightDebit = freightPayer === "company" ? freightAmount : 0;
        const freightCredit = freightPayer === "client" ? 0 : freightAmount;
        running = running + freightCredit - freightDebit;
        const companyAcct =
          freightPayer === "company" && (tx as any).freight_source_account_name
            ? ` — ${(tx as any).freight_source_account_name}${
                (tx as any).freight_source_account_number
                  ? ` (#${(tx as any).freight_source_account_number})`
                  : ""
              }`
            : "";
        rows.push({
          ...tx,
          id: `${tx.id}-freight`,
          rowKind: "freight",
          date: tx.date,
          description:
            freightPayer === "company"
              ? `Freight Paid (${freightAmount.toFixed(2)})${companyAcct}`
              : freightPayer === "client"
                ? `Freight (${freightAmount.toFixed(2)}) — client paid (not on AP)`
                : `Freight Remaining (${freightAmount.toFixed(2)})`,
          debit: freightDebit,
          credit: freightCredit,
          balance: running,
          freight_paid: freightPaid,
          parentId: tx.id,
        });
      }
    });

    const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Account Payable Ledger - ${accountPayable.name}</title>
        <style>
          @media print {
            @page {
              margin: 1cm;
            }
            body {
              margin: 0;
              padding: 0;
            }
            .no-print {
              display: none !important;
            }
          }
          * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
          }
          body {
            font-family: Arial, sans-serif;
            font-size: 12px;
            color: #000;
            padding: 20px;
          }
          .print-header {
            margin-bottom: 20px;
            border-bottom: 2px solid #000;
            padding-bottom: 15px;
          }
          .print-header h1 {
            font-size: 24px;
            font-weight: bold;
            margin-bottom: 10px;
          }
          .print-header .date-range {
            font-size: 14px;
            color: #333;
          }
          .opening-balance {
            margin: 15px 0;
            padding: 10px;
            background-color: #f5f5f5;
            border: 1px solid #ddd;
            border-radius: 4px;
          }
          .opening-balance-label {
            font-weight: bold;
            margin-right: 10px;
          }
          table {
            width: 100%;
            border-collapse: collapse;
            margin-top: 10px;
          }
          th, td {
            padding: 8px;
            text-align: left;
            border: 1px solid #ddd;
          }
          th {
            background-color: #f0f0f0;
            font-weight: bold;
            text-align: left;
          }
          th.text-right, td.text-right {
            text-align: right;
          }
          tbody tr:nth-child(even) {
            background-color: #f9f9f9;
          }
          .debit {
            text-align: right;
          }
          .credit {
            text-align: right;
          }
          .balance {
            text-align: right;
            font-weight: bold;
          }
          .balance-positive {
            color: #dc2626;
          }
          .balance-negative {
            color: #059669;
          }
        </style>
      </head>
      <body>
        <div class="print-header">
          <h1>${accountPayable.name}</h1>
          <div class="date-range">
            Date Range: ${formatDate(filters.date_from)} to ${formatDate(filters.date_to)}
          </div>
        </div>

       

        <table>
          <thead>
            <tr>
              <th>DATE</th>
              <th>BOOKS</th>
              <th>DESCRIPTION</th>
              <th class="text-right">DEBIT</th>
              <th class="text-right">CREDIT</th>
              <th class="text-right">BALANCE</th>
            </tr>
          </thead>
          <tbody>
            ${rows.length === 0 ? `
              <tr>
                <td colspan="6" style="text-align: center; padding: 20px;">
                  <strong style="display:inline-block;padding:10px 14px;border:1px solid #f59e0b;background:#fffbeb;color:#78350f;font-weight:700;">
                    ${filters?.account_receivable_id
                      ? "No transactions for this vendor and client."
                      : "No transactions found for the selected filters."}
                  </strong>
                </td>
              </tr>
            ` : rows.map((row) => `
              <tr>
                <td>${formatDate(row.date)}</td>
                <td>${row.rowKind === 'freight' ? getBookReference({ ...row, id: row.parentId || row.id }) : getBookReference(row)}</td>
                <td>${row.rowKind === 'freight' ? row.description : getDescription(row)}</td>
                <td class="text-right">${
                  row.rowKind === 'freight'
                    ? (row.debit > 0 ? formatCurrency(row.debit) : "-")
                    :
                  row.type === "purchase_return" ||
                  row.type === "dispatch_purchase_return" 
                    ? (Number(row.paid_amount ?? 0) || 0) === 0 
                      ? "-" 
                      : `-${formatCurrency(Math.abs(row.debit))}`
                    : row.debit > 0 ? formatCurrency(row.debit) : "-"
                }</td>
                <td class="text-right">${
                  row.rowKind === 'freight'
                    ? (row.credit > 0 ? formatCurrency(row.credit) : "-")
                    :
                  row.type === "purchase_return" ||
                  row.type === "dispatch_purchase_return" 
                    ? (Number(row.total_amount ?? 0) || 0) === 0 
                      ? "-" 
                      : `-${formatCurrency(Math.abs(row.credit))}`
                    : row.credit > 0 ? formatCurrency(row.credit) : "-"
                }</td>
                <td class="text-right balance ${row.balance > 0 ? 'balance-positive' : row.balance < 0 ? 'balance-negative' : ''}">
                  ${formatBalance(row.balance)}
                </td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </body>
      </html>
    `;

    printWindow.document.write(printContent);
    printWindow.document.close();
    printWindow.focus();

    // Wait for content to load then print
    setTimeout(() => {
      printWindow.print();
    }, 500);
  };

  return (
    <>
      <style>{`
        @media print {
          .no-print {
            display: none !important;
          }
          body {
            padding: 0;
          }
        }
      `}</style>
      <div className="flex-1 overflow-auto p-6" data-testid="account-payable-ledger-page">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between no-print">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Account Payable Ledger</h1>
              <p className="text-muted-foreground">
                Vendor ledger view with opening balance and book details
              </p>
            </div>
            <div className="md:block hidden">
              {data && data.transactions.length > 0 && (
                <Button variant="outline" onClick={handlePrint} className="no-print">
                  <Printer className="h-4 w-4 mr-2" />
                  Print Ledger
                </Button>
              )}
            </div>
          </div>

          <div className="no-print">
            <AccountPayableLedgerFilters
              onApply={handleApplyFilters}
              isLoadingLedger={isFetching}
            />
          </div>
          <div className="md:hidden block w-full">
            {data && data.transactions.length > 0 && (
              <Button variant="outline" onClick={handlePrint} className="no-print w-full">
                <Printer className="h-4 w-4 mr-2 text-primary" />
                Print Ledger
              </Button>
            )}
          </div>

          <AccountPayableLedgerTable
            openingBalance={data?.openingBalance ?? 0}
            transactions={data?.transactions ?? []}
            isLoading={isFetching}
            dateFrom={filters?.date_from}
            emptyMessage={
              filters?.account_receivable_id
                ? "No transactions for this vendor and client."
                : "No transactions found for the selected filters."
            }
            onViewBook={(id: string) => setSelectedTxId(id)}
          />

          <PayableInvoiceViewModal
            isOpen={!!selectedTxId}
            payableId={selectedTxId}
            onClose={() => setSelectedTxId(null)}
          />
        </div>
      </div>
    </>
  );
}


