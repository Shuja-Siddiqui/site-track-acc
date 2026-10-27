import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import {
  PurchaserSiteLedgerFilters,
  PurchaserSiteLedgerFilterValues,
} from "@/components/account-reports/purchasersiteledger/filters";
import {
  AccountPayableLedgerTable,
  LedgerTransaction,
} from "@/components/account-reports/accountspayableledger/ledger-table";
import { TransactionBookModal } from "@/components/account-reports/accountspayableledger/transaction-book-modal";
import { Button } from "@/components/ui/button";
import { Printer } from "lucide-react";
import { getDispatchFreightSettlementApDebitCredit } from "@/lib/dispatch-freight-settlement-ledger";

interface LedgerResponse {
  openingBalance: number;
  transactions: LedgerTransaction[];
}

function buildSitePurchaseParams(
  filters: PurchaserSiteLedgerFilterValues,
  withDates: boolean
) {
  const params = new URLSearchParams({
    purchaser_id: filters.purchaser_id,
    site_purchases: "true",
  });
  if (filters.account_receivable_id) {
    params.set("account_receivable_id", filters.account_receivable_id);
  }
  if (withDates) {
    params.set("date_from", filters.date_from);
    params.set("date_to", filters.date_to);
  }
  return params;
}

function mapSitePurchaseTx(tx: any): LedgerTransaction {
  const site = tx.account_receivable_name || "";
  const vendor = tx.account_payable_name || "";
  const invoice = tx.purchase_invoice_number || "";
  const parts = [site, vendor, invoice].filter(Boolean);
  const composed =
    parts.length > 0
      ? parts.join(" · ")
      : tx.description || "Site purchase";

  return {
    id: tx.id,
    date: tx.date ?? null,
    description: composed,
    total_amount: tx.total_amount,
    paid_amount: tx.paid_amount,
    remaining_payment: tx.remaining_payment,
    freight_amount: tx.freight_amount,
    freight_paid: tx.freight_paid,
    freight_source_account_id: tx.freight_source_account_id,
    freight_source_account_name: tx.freight_source_account_name,
    type: tx.type,
    created_at: tx.created_at,
  };
}

function applyPurchaseLedgerDelta(tx: any, balance: number): number {
  const settlement = getDispatchFreightSettlementApDebitCredit(tx);
  if (settlement) {
    return balance + settlement.credit - settlement.debit;
  }

  let debit = 0;
  let credit = 0;
  const invoiceTotal = Number(tx.total_amount ?? 0) || 0;
  const paid = Number(tx.paid_amount ?? 0) || 0;

  if (
    tx.type === "purchase" ||
    tx.type === "advance_purchase_inventory" ||
    tx.type === "payable_advance"
  ) {
    credit = invoiceTotal;
    debit = paid;
  } else if (tx.type === "advance_purchase_payment" || tx.type === "pay_able") {
    debit = paid;
    credit = 0;
  } else if (tx.type === "purchase_return") {
    debit = -paid;
    credit = -invoiceTotal;
  } else {
    if (invoiceTotal > 0) credit = invoiceTotal;
    else if (invoiceTotal < 0) debit = Math.abs(invoiceTotal);
  }

  let next = balance + credit - debit;
  const freightAmount = Number(tx.freight_amount ?? 0) || 0;
  if (freightAmount > 0 && tx.freight_paid !== true) {
    next += freightAmount;
  }
  return next;
}

export default function PurchaserSiteLedgerPage() {
  const [filters, setFilters] = useState<PurchaserSiteLedgerFilterValues | null>(null);
  const [trigger, setTrigger] = useState(0);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  const { data: companiesForPurchaser } = useQuery({
    queryKey: ["/api/companies", "by-purchaser-all", filters?.purchaser_id],
    queryFn: async () => {
      if (!filters?.purchaser_id) return [] as { company_name: string }[];
      const res = await fetch(getApiUrl("/api/companies"), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to load companies");
      const json = await res.json();
      return (json.data || []).filter(
        (c: { purchaser_id?: string }) => c.purchaser_id === filters.purchaser_id
      );
    },
    enabled: !!filters?.purchaser_id,
  });

  const { data: purchaserRes } = useQuery({
    queryKey: ["/api/purchasers", filters?.purchaser_id],
    queryFn: async () => {
      if (!filters?.purchaser_id) return null;
      const res = await fetch(getApiUrl(`/api/purchasers/${filters.purchaser_id}`), {
        credentials: "include",
      });
      if (!res.ok) return null;
      return res.json();
    },
    enabled: !!filters?.purchaser_id,
  });

  const { data, isFetching } = useQuery<LedgerResponse | null>({
    queryKey: ["purchaser-site-ledger", filters, trigger],
    queryFn: async () => {
      if (!filters?.purchaser_id || !filters.date_from || !filters.date_to) {
        return null;
      }

      const resMain = await fetch(
        getApiUrl(`/api/transactions?${buildSitePurchaseParams(filters, true).toString()}`),
        { credentials: "include" }
      );
      if (!resMain.ok) throw new Error("Failed to fetch site purchases");
      const mainJson = await resMain.json();
      let mainTx: LedgerTransaction[] = (mainJson.data || []).map(mapSitePurchaseTx);

      mainTx = mainTx.sort((a, b) => {
        const da = a.date ? new Date(a.date).getTime() : 0;
        const db = b.date ? new Date(b.date).getTime() : 0;
        if (da !== db) return da - db;
        const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
        const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
        return ca - cb;
      });

      const resAll = await fetch(
        getApiUrl(`/api/transactions?${buildSitePurchaseParams(filters, false).toString()}`),
        { credentials: "include" }
      );
      if (!resAll.ok) throw new Error("Failed to fetch all site purchases");
      const allTx: any[] = (await resAll.json()).data ?? [];

      const dateFrom = new Date(filters.date_from);
      dateFrom.setHours(0, 0, 0, 0);
      const prevTx = allTx.filter((tx) => {
        if (!tx.date) return false;
        const txDate = new Date(tx.date);
        txDate.setHours(0, 0, 0, 0);
        return txDate < dateFrom;
      });

      prevTx.sort((a, b) => {
        const da = a.date ? new Date(a.date).getTime() : 0;
        const db = b.date ? new Date(b.date).getTime() : 0;
        if (da !== db) return da - db;
        const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
        const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
        return ca - cb;
      });

      let openingBalance = 0;
      prevTx.forEach((tx) => {
        openingBalance = applyPurchaseLedgerDelta(tx, openingBalance);
      });

      return { openingBalance, transactions: mainTx };
    },
    enabled: !!filters?.purchaser_id && !!filters.date_from && !!filters.date_to,
  });

  const handlePrint = () => {
    window.print();
  };

  const purchaserName = purchaserRes?.data?.name;
  const companyName =
    purchaserRes?.data?.company_name ||
    (companiesForPurchaser || []).map((c: { company_name: string }) => c.company_name).join(", ") ||
    undefined;

  return (
    <>
      <style>{`
        @media print {
          .no-print { display: none !important; }
        }
      `}</style>
      <div
        className="flex-1 overflow-auto p-4 sm:p-6"
        data-testid="purchaser-site-ledger-page"
      >
        <div className="max-w-7xl mx-auto space-y-6">
          <div className="flex items-center justify-between no-print">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                Purchaser Site / Vendor Ledger
              </h1>
              <p className="text-muted-foreground">
                Site-tagged purchases for{" "}
                {purchaserName ? (
                  <span className="font-medium">{purchaserName}</span>
                ) : (
                  "a purchaser"
                )}
                {companyName ? ` (${companyName})` : ""} with opening balance and book details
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
            <PurchaserSiteLedgerFilters
              onApply={(values) => {
                setFilters(values);
                setTrigger((t) => t + 1);
              }}
              isLoadingLedger={isFetching}
            />
          </div>

          <div className="md:hidden block w-full no-print">
            {data && data.transactions.length > 0 && (
              <Button variant="outline" onClick={handlePrint} className="w-full">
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
            onViewBook={(id: string) => setSelectedTxId(id)}
          />

          <TransactionBookModal
            isOpen={!!selectedTxId}
            transactionId={selectedTxId}
            onClose={() => setSelectedTxId(null)}
          />
        </div>
      </div>
    </>
  );
}
