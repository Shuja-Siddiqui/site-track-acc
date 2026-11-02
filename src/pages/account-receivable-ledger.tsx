import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import { AccountReceivableLedgerFilters, LedgerFilterValues } from "../components/account-reports/accountreceavbleledger/filters";
import { AccountReceivableLedgerTable, LedgerTransaction } from "../components/account-reports/accountreceavbleledger/ledger-table";
import { ReceivableInvoiceViewModal } from "@/components/dailybooks/sale/receivable-invoice-view-modal";
import { getApiUrl } from "@/lib/queryClient";
import {
  attachDispatchPurchaseFreightToSales,
  buildArLedgerTransactionParams,
  computeArOpeningBalanceFromTransactions,
  getArFreightDebitCredit,
  getArLedgerDebitCredit,
  isArLedgerTransaction,
} from "@/lib/ar-ledger-opening-balance";
import { isDispatchFreightSettlementType } from "@/lib/dispatch-freight-settlement-ledger";

interface LedgerResponse {
  openingBalance: number;
  transactions: LedgerTransaction[];
}

interface AccountReceivable {
  id: string;
  name: string;
  number?: string | null;
  initial_balance?: string | number | null;
}

export default function AccountReceivableLedger() {
  const [filters, setFilters] = useState<LedgerFilterValues | null>(null);
  const [trigger, setTrigger] = useState(0);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  // Fetch account receivable details for print header
  const { data: accountReceivableData } = useQuery<{
    success: boolean;
    data: AccountReceivable;
  }>({
    queryKey: ["/api/account-receivables", filters?.account_receivable_id],
    queryFn: async () => {
      if (!filters?.account_receivable_id) return null;
      const response = await fetch(getApiUrl(`/api/account-receivables/${filters.account_receivable_id}`), {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error("Failed to fetch account receivable");
      }
      return await response.json();
    },
    enabled: !!filters?.account_receivable_id,
  });

  const accountReceivable = accountReceivableData?.data;

  const { data: agencyData } = useQuery<{ success: boolean; data: { agency_name: string } }>({
    queryKey: ["/api/agencies", filters?.agency_id],
    queryFn: async () => {
      if (!filters?.agency_id) return null;
      const response = await fetch(getApiUrl(`/api/agencies/${filters.agency_id}`), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch agency");
      return response.json();
    },
    enabled: filters?.report_mode === "agency" && !!filters.agency_id,
  });

  const filtersReady =
    !!filters?.date_from &&
    !!filters.date_to &&
    ((filters.report_mode === "agency" && !!filters.agency_id) ||
      ((filters.report_mode === "site" || filters.report_mode === "agency_site") &&
        !!filters.account_receivable_id));

  const { data, isFetching } = useQuery<LedgerResponse | null>({
    queryKey: ["account-receivable-ledger", filters, trigger],
    queryFn: async () => {
      if (!filters || !filtersReady) {
        return null;
      }

      const params = buildArLedgerTransactionParams(filters, true);
      const resMain = await fetch(getApiUrl(`/api/transactions?${params.toString()}`), {
        credentials: "include",
      });
      if (!resMain.ok) {
        throw new Error("Failed to fetch ledger transactions");
      }
      const mainJson = await resMain.json();
      let mainTx: LedgerTransaction[] = mainJson.data ?? [];

      // Opening balance: calculate from all transactions before date_from
      // Get all transactions for this client (no date filter)
      const paramsAll = buildArLedgerTransactionParams(filters, false);
      const resAll = await fetch(getApiUrl(`/api/transactions?${paramsAll.toString()}`), {
        credentials: "include",
      });
      if (!resAll.ok) {
        throw new Error("Failed to fetch all transactions");
      }
      const allJson = await resAll.json();
      const allTx: any[] = allJson.data ?? [];

      // Attach purchase freight onto paired dispatch sales so Freight shares the sale S# book
      mainTx = attachDispatchPurchaseFreightToSales(mainTx as any[]) as LedgerTransaction[];
      const allTxEnriched = attachDispatchPurchaseFreightToSales(allTx);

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

      const dateFrom = new Date(filters.date_from);
      dateFrom.setHours(0, 0, 0, 0);
      const prevTx = allTxEnriched.filter((tx) => {
        if (!tx.date) return false;
        const txDate = new Date(tx.date);
        txDate.setHours(0, 0, 0, 0);
        return txDate < dateFrom;
      });

      let initialBalance = 0;
      if (filters.company_id && filters.account_receivable_id) {
        const resCompany = await fetch(
          getApiUrl(
            `/api/account-receivables/${filters.account_receivable_id}/company-balances?company_id=${encodeURIComponent(filters.company_id)}`
          ),
          { credentials: "include" }
        );
        if (resCompany.ok) {
          const companyJson = await resCompany.json();
          initialBalance =
            parseFloat(String(companyJson.data?.initial_balance ?? 0)) || 0;
        }
      } else if (filters.company_id && filters.report_mode === "agency" && filters.agency_id) {
        const resSites = await fetch(
          getApiUrl(`/api/account-receivables?agency_id=${filters.agency_id}`),
          { credentials: "include" }
        );
        if (resSites.ok) {
          const sitesJson = await resSites.json();
          for (const ar of sitesJson.data || []) {
            const resCompany = await fetch(
              getApiUrl(
                `/api/account-receivables/${ar.id}/company-balances?company_id=${encodeURIComponent(filters.company_id)}`
              ),
              { credentials: "include" }
            );
            if (resCompany.ok) {
              const companyJson = await resCompany.json();
              initialBalance +=
                parseFloat(String(companyJson.data?.initial_balance ?? 0)) || 0;
            }
          }
        }
      } else if (filters.report_mode === "agency" && filters.agency_id) {
        const resSites = await fetch(
          getApiUrl(`/api/account-receivables?agency_id=${filters.agency_id}`),
          { credentials: "include" }
        );
        if (resSites.ok) {
          const sitesJson = await resSites.json();
          for (const ar of sitesJson.data || []) {
            initialBalance += parseFloat(String(ar.initial_balance ?? 0)) || 0;
          }
        }
      } else if (filters.account_receivable_id) {
        const resAR = await fetch(getApiUrl(`/api/account-receivables/${filters.account_receivable_id}`), {
          credentials: "include",
        });
        if (resAR.ok) {
          const arJson = await resAR.json();
          if (arJson.success && arJson.data?.initial_balance) {
            initialBalance = parseFloat(String(arJson.data.initial_balance)) || 0;
          }
        }
      }

      // Calculate opening balance: initial_balance + AR movements before start_date
      // Purchase / AP-tagged rows are excluded (same rule as ledger table)
      const openingBalance = computeArOpeningBalanceFromTransactions(prevTx, initialBalance);

      return {
        openingBalance,
        transactions: mainTx,
      };
    },
    enabled: !!filtersReady,
  });

  const handleApplyFilters = (values: LedgerFilterValues) => {
    setFilters(values);
    setTrigger((t) => t + 1);
  };

  const handlePrint = () => {
    if (!data || !filters) return;
    const headerName =
      filters.report_mode === "agency"
        ? agencyData?.data?.agency_name || "Agency ledger"
        : accountReceivable?.name;
    if (!headerName) return;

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
        tx.type === 'sale' ||
        tx.type === 'receivable_advance' ||
        tx.type === 'advance_sale_inventory' ||
        tx.type === 'dispatch_sale'
      ) {
        return `S# ${tx.id.substring(0, 6).toUpperCase()}`;
      } else if (
        tx.type === 'receive_able' ||
        tx.type === 'advance_sale_payment'
      ) {
        return `RV${tx.id.substring(0, 5).toUpperCase()}`;
      } else if (tx.type === 'pay_able_client') {
        return `PY${tx.id.substring(0, 5).toUpperCase()}`;
      } else if (
        tx.type === 'sale_return' ||
        tx.type === 'dispatch_sale_return'
      ) {
        return `CN${tx.id.substring(0, 4).toUpperCase()}`;
      }
      return tx.id.substring(0, 8).toUpperCase();
    };

    const getDescription = (tx: LedgerTransaction) => {
      if (tx.description) {
        return tx.description;
      }
      if (
        tx.type === 'sale' ||
        tx.type === 'advance_sale_inventory' ||
        tx.type === 'dispatch_sale'
      ) {
        return tx.type === 'dispatch_sale' ? 'Dispatch Sale' : 'Sold goods';
      } else if (tx.type === 'receivable_advance') {
        return 'Advance Receivable';
      } else if (tx.type === 'advance_sale_payment') {
        return 'Advance Payment from Client';
      } else if (tx.type === 'receive_able') {
        return 'Client paid';
      } else if (tx.type === 'pay_able_client') {
        return 'Paid client';
      } else if (
        tx.type === 'sale_return' ||
        tx.type === 'dispatch_sale_return'
      ) {
        return 'Client returned goods';
      }
      return '-';
    };

    // Calculate rows with running balance (same rules as on-screen AR ledger table)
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
      if (!isArLedgerTransaction(tx)) {
        return;
      }

      const { debit, credit } = getArLedgerDebitCredit(tx);
      if (isDispatchFreightSettlementType(tx.type) && debit === 0 && credit === 0) {
        return;
      }
      running = running + debit - credit;
      rows.push({
        ...tx,
        rowKind: "main",
        debit,
        credit,
        balance: running,
      });

      const freight = getArFreightDebitCredit(tx);
      if (freight) {
        running = running + freight.freightDebit - freight.freightCredit;
        rows.push({
          ...tx,
          id: `${tx.id}-freight`,
          rowKind: "freight",
          date: tx.date,
          parentId: tx.id,
          description:
            freight.freightLabel ||
            (freight.freightPaid
              ? `Freight Paid (${freight.freightAmount.toFixed(2)})`
              : `Freight Remaining (${freight.freightAmount.toFixed(2)})`),
          debit: freight.freightDebit,
          credit: freight.freightCredit,
          balance: running,
        });
      }
    });

        const printContent = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Account Receivable Ledger - ${headerName}</title>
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
            color: #059669;
          }
          .balance-negative {
            color: #dc2626;
          }
        </style>
      </head>
      <body>
        <div class="print-header">
          <h1>${headerName}</h1>
          <div class="date-range">
            Date Range: ${formatDate(filters.date_from)} to ${formatDate(filters.date_to)}
          </div>
        </div>

        <div class="opening-balance">
          <span class="opening-balance-label">Opening Balance:</span>
          <span>${formatBalance(data.openingBalance || 0)}</span>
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
                  No transactions found for the selected filters.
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
                  row.type === "sale_return" ||
                  row.type === "dispatch_sale_return" 
                    ? (() => {
                        const totalAmount = Number((row as any).total_amount ?? 0);
                        if (!totalAmount || totalAmount === 0) return "-";
                        return `-${formatCurrency(Math.abs(row.debit))}`;
                      })()
                    : row.debit > 0 ? formatCurrency(row.debit) : "-"
                }</td>
                <td class="text-right">${
                  row.rowKind === 'freight'
                    ? (row.credit > 0 ? formatCurrency(row.credit) : "-")
                    :
                  row.type === "sale_return" ||
                  row.type === "dispatch_sale_return" 
                    ? (() => {
                        const paidAmount = Number((row as any).paid_amount ?? 0);
                        if (!paidAmount || paidAmount === 0) return "-";
                        return `-${formatCurrency(Math.abs(row.credit))}`;
                      })()
                    : row.credit > 0 ? formatCurrency(row.credit) : "-"
                }</td>
                <td class="text-right balance ${row.balance > 0 ? 'balance-positive' : row.balance < 0 ? 'balance-negative' : ''}">
                  ${formatBalance(row.balance)}
                </td>
              </tr>
            `).join('')}
            <tr style="font-weight: 600; background: #f3f4f6;">
              <td colspan="4">Total received</td>
              <td class="text-right">${formatCurrency(Math.abs(rows.reduce((s, r) => s + (Number(r.credit) || 0), 0)))}</td>
              <td class="text-right">-</td>
            </tr>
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
      <div className="flex-1 overflow-auto p-6" data-testid="account-receivable-ledger-page">
        <div className="max-w-7xl mx-auto space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between no-print">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Account Receivable Ledger</h1>
              <p className="text-muted-foreground">
                Proper ledger view with opening balance and book details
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
            <AccountReceivableLedgerFilters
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

          <AccountReceivableLedgerTable
            openingBalance={data?.openingBalance ?? 0}
            transactions={data?.transactions ?? []}
            isLoading={isFetching}
            dateFrom={filters?.date_from}
            onViewBook={(id: string) => setSelectedTxId(id)}
          />

          <ReceivableInvoiceViewModal
            isOpen={!!selectedTxId}
            receivableId={selectedTxId}
            onClose={() => setSelectedTxId(null)}
          />
        </div>
      </div>
    </>
  );
}

