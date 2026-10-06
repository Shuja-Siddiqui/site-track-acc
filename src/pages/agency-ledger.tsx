import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AgencyLedgerFilters, AgencyLedgerFilterValues } from "@/components/account-reports/agencyledger/filters";
import {
  AccountReceivableLedgerTable,
  LedgerTransaction,
} from "@/components/account-reports/accountreceavbleledger/ledger-table";
import { TransactionBookModal } from "@/components/account-reports/accountreceavbleledger/transaction-book-modal";
import { getApiUrl } from "@/lib/queryClient";
import { buildArLedgerTransactionParams } from "@/lib/ar-ledger-opening-balance";

interface LedgerResponse {
  openingBalance: number;
  transactions: LedgerTransaction[];
}

export default function AgencyLedgerPage() {
  const [filters, setFilters] = useState<AgencyLedgerFilterValues | null>(null);
  const [trigger, setTrigger] = useState(0);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  const { data: agencyMeta } = useQuery({
    queryKey: ["/api/agencies", filters?.agency_id],
    queryFn: async () => {
      if (!filters?.agency_id) return null;
      const res = await fetch(getApiUrl(`/api/agencies/${filters.agency_id}`), { credentials: "include" });
      if (!res.ok) throw new Error("Failed to fetch agency");
      return res.json();
    },
    enabled: !!filters?.agency_id,
  });

  const { data, isFetching } = useQuery<LedgerResponse | null>({
    queryKey: ["agency-ledger", filters, trigger],
    queryFn: async () => {
      if (!filters?.agency_id || !filters.date_from || !filters.date_to) return null;

      const ledgerFilters = {
        report_mode: "agency" as const,
        agency_id: filters.agency_id,
        product_id: filters.product_id,
        date_from: filters.date_from,
        date_to: filters.date_to,
      };

      const params = buildArLedgerTransactionParams(ledgerFilters, true);
      const resMain = await fetch(getApiUrl(`/api/transactions?${params.toString()}`), {
        credentials: "include",
      });
      if (!resMain.ok) throw new Error("Failed to fetch ledger transactions");
      const mainJson = await resMain.json();
      let mainTx: LedgerTransaction[] = mainJson.data ?? [];
      mainTx = mainTx.sort((a, b) => {
        const da = a.date ? new Date(a.date).getTime() : 0;
        const db = b.date ? new Date(b.date).getTime() : 0;
        if (da !== db) return da - db;
        const ca = (a as any).created_at ? new Date((a as any).created_at).getTime() : 0;
        const cb = (b as any).created_at ? new Date((b as any).created_at).getTime() : 0;
        return ca - cb;
      });

      const paramsAll = buildArLedgerTransactionParams(ledgerFilters, false);
      const resAll = await fetch(getApiUrl(`/api/transactions?${paramsAll.toString()}`), {
        credentials: "include",
      });
      if (!resAll.ok) throw new Error("Failed to fetch all transactions");
      const allTx: any[] = (await resAll.json()).data ?? [];

      const dateFrom = new Date(filters.date_from);
      dateFrom.setHours(0, 0, 0, 0);
      const prevTx = allTx.filter((tx) => {
        if (!tx.date) return false;
        const txDate = new Date(tx.date);
        txDate.setHours(0, 0, 0, 0);
        return txDate < dateFrom;
      });

      let initialBalance = 0;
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

      let openingBalance = initialBalance;
      if (prevTx.length > 0) {
        prevTx.sort((a, b) => {
          const da = a.date ? new Date(a.date).getTime() : 0;
          const db = b.date ? new Date(b.date).getTime() : 0;
          if (da !== db) return da - db;
          const ca = a.created_at ? new Date(a.created_at).getTime() : 0;
          const cb = b.created_at ? new Date(b.created_at).getTime() : 0;
          return ca - cb;
        });

        prevTx.forEach((tx) => {
          let debit = 0;
          let credit = 0;
          if (
            tx.type === "sale" ||
            tx.type === "receivable_advance" ||
            tx.type === "advance_sale_inventory" ||
            tx.type === "advance_sale_payment"
          ) {
            if (tx.type === "advance_sale_payment") {
              credit = Number(tx.paid_amount ?? 0) || 0;
            } else {
              debit = Number(tx.total_amount ?? 0) || 0;
              credit = Number(tx.paid_amount ?? 0) || 0;
            }
          } else if (tx.type === "receive_able") {
            credit = Number(tx.paid_amount ?? 0) || 0;
          } else if (tx.type === "pay_able_client") {
            debit = Number(tx.paid_amount ?? 0) || 0;
          } else if (tx.type === "sale_return") {
            debit = -(Number(tx.total_amount ?? 0) || 0);
            credit = -(Number(tx.paid_amount ?? 0) || 0);
          }
          openingBalance = openingBalance + debit - credit;
          const freightAmount = Number(tx.freight_amount ?? 0) || 0;
          if (freightAmount > 0 && tx.freight_paid !== true) {
            openingBalance += freightAmount;
          }
        });
      }

      return { openingBalance, transactions: mainTx };
    },
    enabled: !!filters?.agency_id && !!filters.date_from && !!filters.date_to,
  });

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-6">
      <div className="max-w-7xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Agency Ledger</h1>
          <p className="text-muted-foreground">
            Combined A/R activity for all sites linked to{" "}
            {agencyMeta?.data?.agency_name ? (
              <span className="font-medium">{agencyMeta.data.agency_name}</span>
            ) : (
              "an agency"
            )}
          </p>
        </div>

        <AgencyLedgerFilters
          onApply={(values) => {
            setFilters(values);
            setTrigger((t) => t + 1);
          }}
          isLoadingLedger={isFetching}
        />

        <AccountReceivableLedgerTable
          openingBalance={data?.openingBalance ?? 0}
          transactions={data?.transactions ?? []}
          isLoading={isFetching}
          dateFrom={filters?.date_from}
          onViewBook={(id) => setSelectedTxId(id)}
        />

        <TransactionBookModal
          isOpen={!!selectedTxId}
          transactionId={selectedTxId}
          onClose={() => setSelectedTxId(null)}
        />
      </div>
    </div>
  );
}
