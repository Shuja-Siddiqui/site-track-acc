import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { StatCard } from "@/components/dashboard-new/stat-card";
import {
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownLeft,
  Truck,
} from "lucide-react";
import { getApiUrl } from "@/lib/queryClient";
import {
  getDispatchFreightSettlementApDebitCredit,
  getDispatchFreightSettlementArDebitCredit,
  isDispatchFreightSettlementType,
} from "@/lib/dispatch-freight-settlement-ledger";
import { useRealtimeInvalidation } from "@/hooks/use-realtime-invalidation";

/** Set false to hide the Freight overview card on the dashboard. */
const SHOW_FREIGHT_OVERVIEW_CARD = true;

const SUMMARY_TX_KEYS = [
  ["/api/transactions"],
  ["/api/transactions/stats"],
  ["/api/account-payables"],
  ["/api/account-receivables"],
] as const;
const SUMMARY_AP_KEYS = [["/api/account-payables"]] as const;
const SUMMARY_AR_KEYS = [["/api/account-receivables"]] as const;

interface AccountPayable {
  id: string;
  balance: string;
}

interface AccountReceivable {
  id: string;
  balance: string;
}

interface Transaction {
  id: string;
  type: string;
  profit_loss?: string | number | null;
  total_amount?: string;
  paid_amount?: string | number | null;
  remaining_payment?: string | number | null;
  freight_amount?: string | number | null;
  freight_paid?: boolean | null;
  account_payable_id?: string | null;
  account_receivable_id?: string | null;
  description?: string | null;
  date?: string | null;
  created_at?: string | null;
}

const AP_FREIGHT_TYPES = new Set([
  "purchase",
  "advance_purchase_inventory",
  "dispatch_purchase",
  "payable_advance",
]);
const AP_PAYMENT_TYPES = new Set(["pay_able"]);
const AR_FREIGHT_TYPES = new Set([
  "sale",
  "advance_sale_inventory",
  "dispatch_sale",
  "receivable_advance",
]);
const AR_RECEIPT_TYPES = new Set(["receive_able"]);

/** Stable oldest-first key (created_at has time; date alone collides same-day). */
function billSortKey(tx: Transaction): string {
  const ts = tx.created_at || tx.date || "";
  return `${ts}|${tx.id}`;
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

type PartyFreightRow = {
  bills: Array<{ remaining: number; freight: number; freightPaid: boolean; sortKey: string }>;
  paid: number;
};

/**
 * Per-vendor: bill freight after pay_able FIFO, then settlement
 * (max(0, billOpen − clear) + company on bill), then soak leftover payments.
 */
export function computeOpenApFreight(txs: Transaction[]): number {
  const byVendor = new Map<string, PartyFreightRow>();

  const ensure = (apId: string): PartyFreightRow => {
    let row = byVendor.get(apId);
    if (!row) {
      row = { bills: [], paid: 0 };
      byVendor.set(apId, row);
    }
    return row;
  };

  for (const tx of txs) {
    const apId = tx.account_payable_id;
    if (!apId) continue;

    if (AP_FREIGHT_TYPES.has(tx.type)) {
      ensure(apId).bills.push({
        remaining: parseFloat(String(tx.remaining_payment ?? 0)) || 0,
        freight: parseFloat(String(tx.freight_amount ?? 0)) || 0,
        freightPaid: tx.freight_paid === true,
        sortKey: billSortKey(tx),
      });
    } else if (AP_PAYMENT_TYPES.has(tx.type)) {
      ensure(apId).paid += parseFloat(String(tx.paid_amount ?? 0)) || 0;
    } else if (isDispatchFreightSettlementType(tx.type)) {
      ensure(apId); // include vendors that only have settlements
    }
  }

  let openFreight = 0;
  for (const [apId, row] of byVendor) {
    let pool = Math.max(0, row.paid);
    let billOpen = 0;
    const bills = [...row.bills].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    for (const bill of bills) {
      const rem = Math.max(0, bill.remaining);
      const settled = Math.min(rem, pool);
      pool -= settled;
      const openRem = rem - settled;
      if (openRem <= 0) continue;
      if (!bill.freightPaid && bill.freight > 0) {
        billOpen += Math.min(bill.freight, openRem);
      }
    }

    let debitTotal = 0;
    let creditTotal = 0;
    for (const tx of txs) {
      if (tx.account_payable_id !== apId) continue;
      if (!isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementApDebitCredit(tx);
      if (!dc) continue;
      debitTotal += dc.debit;
      creditTotal += dc.credit;
    }

    // debit = form clear / vendor share; credit = company on vendor bill
    let open = Math.max(0, billOpen - debitTotal) + creditTotal;
    open -= Math.min(open, pool);
    openFreight += Math.max(0, open);
  }

  return roundMoney(Math.max(0, openFreight));
}

type ClientFreightRow = {
  bills: Array<{ remaining: number; freight: number; freightPaid: boolean; sortKey: string }>;
  received: number;
};

/**
 * Per-client: sale freight after receive_able FIFO, then settlement
 * (billOpen + client − clear), then soak leftover receipts.
 */
export function computeOpenArFreight(txs: Transaction[]): number {
  const byClient = new Map<string, ClientFreightRow>();

  const ensure = (arId: string): ClientFreightRow => {
    let row = byClient.get(arId);
    if (!row) {
      row = { bills: [], received: 0 };
      byClient.set(arId, row);
    }
    return row;
  };

  for (const tx of txs) {
    const arId = tx.account_receivable_id;
    if (!arId) continue;

    if (AR_FREIGHT_TYPES.has(tx.type)) {
      ensure(arId).bills.push({
        remaining: parseFloat(String(tx.remaining_payment ?? 0)) || 0,
        freight: parseFloat(String(tx.freight_amount ?? 0)) || 0,
        freightPaid: tx.freight_paid === true,
        sortKey: billSortKey(tx),
      });
    } else if (AR_RECEIPT_TYPES.has(tx.type)) {
      ensure(arId).received += parseFloat(String(tx.paid_amount ?? 0)) || 0;
    } else if (isDispatchFreightSettlementType(tx.type)) {
      ensure(arId); // include clients that only have settlements
    }
  }

  let openFreight = 0;
  for (const [arId, row] of byClient) {
    let pool = Math.max(0, row.received);
    let billOpen = 0;
    const bills = [...row.bills].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    for (const bill of bills) {
      const rem = Math.max(0, bill.remaining);
      const settled = Math.min(rem, pool);
      pool -= settled;
      const openRem = rem - settled;
      if (openRem <= 0) continue;
      if (!bill.freightPaid && bill.freight > 0) {
        billOpen += Math.min(bill.freight, openRem);
      }
    }

    let debitTotal = 0;
    let creditTotal = 0;
    for (const tx of txs) {
      if (tx.account_receivable_id !== arId) continue;
      if (!isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementArDebitCredit(tx);
      if (!dc) continue;
      debitTotal += dc.debit;
      creditTotal += dc.credit;
    }

    // Ledger net: arDelta = client − clear. Apply on top of bill freight after receipts.
    // (Do not use max(0,bill−clear)+client — that re-adds client share after receipts
    // already cleared the same freight on the sale remaining.)
    let open = Math.max(0, billOpen + debitTotal - creditTotal);
    open -= Math.min(open, pool);
    openFreight += Math.max(0, open);
  }

  return roundMoney(Math.max(0, openFreight));
}

export function FinancialSummaryCards() {
  // Payables/Receivables cards need AP/AR balance + tx freight — refetch on those table changes.
  useRealtimeInvalidation("transactions", SUMMARY_TX_KEYS);
  useRealtimeInvalidation("account_payables", SUMMARY_AP_KEYS);
  useRealtimeInvalidation("account_receivables", SUMMARY_AR_KEYS);

  const { data: payablesData } = useQuery<{
    success: boolean;
    data: AccountPayable[];
  }>({
    queryKey: ['/api/account-payables'],
    queryFn: async () => {
      const response = await fetch(getApiUrl('/api/account-payables'), { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to fetch payables');
      return response.json();
    },
  });

  const { data: receivablesData } = useQuery<{
    success: boolean;
    data: AccountReceivable[];
  }>({
    queryKey: ['/api/account-receivables'],
    queryFn: async () => {
      const response = await fetch(getApiUrl('/api/account-receivables'), { credentials: 'include' });
      if (!response.ok) throw new Error('Failed to fetch receivables');
      return response.json();
    },
  });

  const { data: transactionsData } = useQuery<{
    success: boolean;
    data: Transaction[];
  }>({
    queryKey: ['/api/transactions', 'profit-loss'],
    queryFn: async () => {
      const token = localStorage.getItem('accessToken');
      const headers: Record<string, string> = {};
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
      const response = await fetch(getApiUrl('/api/transactions?limit=10000'), {
        headers,
        credentials: 'include',
      });
      if (!response.ok) throw new Error('Failed to fetch transactions');
      return response.json();
    },
  });

  const { data: txStatsData } = useQuery<{
    success: boolean;
    data: {
      freightPaidGross?: number;
      freightRecovered?: number;
      freightPaidTotal?: number;
    };
  }>({
    queryKey: ["/api/transactions/stats"],
    enabled: SHOW_FREIGHT_OVERVIEW_CARD,
    queryFn: async () => {
      const token = localStorage.getItem("accessToken");
      const headers: Record<string, string> = {};
      if (token) {
        headers["Authorization"] = `Bearer ${token}`;
      }
      const response = await fetch(getApiUrl("/api/transactions/stats"), {
        headers,
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch transaction stats");
      return response.json();
    },
  });

  const formatCurrency = (amount: string | number) => {
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: 'PKR',
      minimumFractionDigits: 2,
    }).format(numAmount);
  };

  /** Narrow card columns — amount only (Rs implied by Freight title). */
  const formatCompact = (amount: string | number) => {
    const numAmount = typeof amount === "string" ? parseFloat(amount) : amount;
    return new Intl.NumberFormat("en-PK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(numAmount);
  };

  // Split: freight only applies to positive AP/AR books.
  // Cross-credits (negative AP = vendor prepaid, negative AR = client credit)
  // inflate the card total but must NOT be mixed into Freight.
  const positiveAp = payablesData?.data?.reduce((sum, payable) => {
    const balance = parseFloat(payable.balance || "0");
    return sum + (balance > 0 ? balance : 0);
  }, 0) || 0;
  const vendorPrepaid = payablesData?.data?.reduce((sum, payable) => {
    const balance = parseFloat(payable.balance || "0");
    return sum + (balance < 0 ? Math.abs(balance) : 0);
  }, 0) || 0;
  const positiveAr = receivablesData?.data?.reduce((sum, receivable) => {
    const balance = parseFloat(receivable.balance || "0");
    return sum + (balance > 0 ? balance : 0);
  }, 0) || 0;
  const clientCredit = receivablesData?.data?.reduce((sum, receivable) => {
    const balance = parseFloat(receivable.balance || "0");
    return sum + (balance < 0 ? Math.abs(balance) : 0);
  }, 0) || 0;

  // Unpaid freight (UI only): cap by positive AP/AR only — never by vendor/client credits
  const { apFreight, arFreight } = useMemo(() => {
    const txs = transactionsData?.data || [];
    const openAp = computeOpenApFreight(txs);
    const openAr = computeOpenArFreight(txs);
    return {
      apFreight: roundMoney(Math.min(openAp, Math.max(0, positiveAp))),
      arFreight: roundMoney(Math.min(openAr, Math.max(0, positiveAr))),
    };
  }, [transactionsData?.data, positiveAp, positiveAr]);

  // Actual = (positive book − its freight) + cross-credit (prepaid/overpay)
  const apActual = Math.max(
    0,
    roundMoney(Math.max(0, positiveAp - apFreight) + clientCredit)
  );
  const arActual = Math.max(
    0,
    roundMoney(Math.max(0, positiveAr - arFreight) + vendorPrepaid)
  );

  const profitLoss = useMemo(() => {
    if (!transactionsData?.data || transactionsData.data.length === 0) {
      return 0;
    }

    return transactionsData.data.reduce((sum, transaction) => {
      if (transaction.profit_loss !== null &&
          transaction.profit_loss !== undefined &&
          transaction.profit_loss !== '') {
        const profitValue = String(transaction.profit_loss).trim();
        if (profitValue) {
          const profit = parseFloat(profitValue);
          if (!isNaN(profit)) {
            return sum + profit;
          }
        }
      }
      return sum;
    }, 0);
  }, [transactionsData?.data]);

  const isProfit = profitLoss > 0;
  const profitLossFormatted = formatCurrency(Math.abs(profitLoss));

  const freightPaidGross = Number(txStatsData?.data?.freightPaidGross || 0);
  const freightRecovered = Number(txStatsData?.data?.freightRecovered || 0);
  const freightPaidTotal = Number(txStatsData?.data?.freightPaidTotal || 0);

  const payablesCount = payablesData?.data?.length || 0;
  const receivablesCount = receivablesData?.data?.length || 0;

  return (
    <div className="h-full flex flex-col gap-2">
      <div className="flex-1 min-h-0">
        <StatCard
          title={isProfit ? "Profit" : "Loss"}
          value={profitLossFormatted}
          bgColor=""
          textColor={isProfit ? "text-green-600" : "text-red-600"}
          icon={isProfit ? TrendingUp : TrendingDown}
        />
      </div>

      {SHOW_FREIGHT_OVERVIEW_CARD && (
        <div className="flex-1 min-h-0">
          <StatCard
            title="Freight"
            titleTooltip="Overall freight cost vs what clients reimburse you. Separate from open Freight on Payables/Receivables."
            value={formatCurrency(freightPaidTotal)}
            bgColor=""
            textColor="text-black"
            icon={Truck}
            metrics={[
              {
                label: "Net",
                value: formatCompact(freightPaidTotal),
                tooltip:
                  "Company freight expense left after client recovery (Paid − Recovered, not below zero). Zero means freight was a pass-through.",
              },
              {
                label: "Paid",
                value: formatCompact(freightPaidGross),
                tooltip:
                  "Freight the business took on — company cash freight, vendor freight on purchases, and settlement losses.",
              },
              {
                label: "Recovered",
                value: formatCompact(freightRecovered),
                tooltip:
                  "Freight billed to clients on sales / client dispatch (they reimburse you via receipt).",
              },
            ]}
          />
        </div>
      )}

      <div className="flex-1 min-h-0">
        <StatCard
          title="Payables"
          value={formatCurrency(apActual)}
          change="Actual"
          secondaryValue={formatCurrency(apFreight)}
          secondaryLabel="Freight (AP)"
          bgColor=""
          textColor="text-black"
          icon={ArrowUpRight}
        />
      </div>

      <div className="flex-1 min-h-0">
        <StatCard
          title="Receivables"
          value={formatCurrency(arActual)}
          change="Actual"
          secondaryValue={formatCurrency(arFreight)}
          secondaryLabel="Freight (AR)"
          bgColor=""
          textColor="text-black"
          icon={ArrowDownLeft}
        />
      </div>

      <div className="flex-1 min-h-0 flex gap-2">
        <div className="flex-1">
          <StatCard
            title="# A/P"
            value={payablesCount.toString()}
            bgColor=""
            textColor="text-black"
          />
        </div>
        <div className="flex-1">
          <StatCard
            title="# A/R"
            value={receivablesCount.toString()}
            bgColor=""
            textColor="text-black"
          />
        </div>
      </div>
    </div>
  );
}
