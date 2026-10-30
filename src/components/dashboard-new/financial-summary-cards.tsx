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
  getSettlementCompanyOnBillShare,
  isDispatchFreightSettlementType,
} from "@/lib/dispatch-freight-settlement-ledger";
import { useRealtimeInvalidation } from "@/hooks/use-realtime-invalidation";
import { useAuth } from "@/contexts/auth-context";

/** Set false to hide the Freight overview card on the dashboard. */
const SHOW_FREIGHT_OVERVIEW_CARD = false;

const SUMMARY_TX_KEYS = [
  ["/api/transactions"],
  ["/api/transactions/stats"],
  ["/api/account-payables"],
  ["/api/account-receivables"],
  ["/api/dashboard/company-party-balances"],
] as const;
const SUMMARY_AP_KEYS = [["/api/account-payables"]] as const;
const SUMMARY_AR_KEYS = [["/api/account-receivables"]] as const;
const SUMMARY_PARTY_KEYS = [["/api/dashboard/company-party-balances"]] as const;

interface AccountPayable {
  id: string;
  balance: string;
}

interface AccountReceivable {
  id: string;
  balance: string;
}

interface CompanyPartyBalanceRow {
  company_id: string;
  company_name: string;
  ar_balance: number;
  ap_balance: number;
}

interface CompanyPartyBalancesPayload {
  byCompany: CompanyPartyBalanceRow[];
  arPositive: number;
  arCredit: number;
  apPositive: number;
  apPrepaid: number;
  arCount: number;
  apCount: number;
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
  freight_remaining?: string | number | null;
  freight_source_account_id?: string | null;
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
const AR_FREIGHT_TYPES = new Set([
  "sale",
  "advance_sale_inventory",
  "dispatch_sale",
  "receivable_advance",
]);

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Open freight on one AP bill (vendor unpaid only).
 * Prefer freight_remaining (maintained by payment allocation).
 */
function billOpenApFreight(tx: Transaction): number {
  const remaining = parseFloat(String(tx.remaining_payment ?? 0)) || 0;
  if (remaining <= 0) return 0;
  if (tx.freight_paid === true) return 0;
  if (tx.freight_remaining != null && String(tx.freight_remaining) !== "") {
    return Math.max(0, parseFloat(String(tx.freight_remaining)) || 0);
  }
  const freight = parseFloat(String(tx.freight_amount ?? 0)) || 0;
  if (freight <= 0) return 0;
  return Math.min(freight, remaining);
}

/**
 * Open freight on one AR bill (client still owes reimbursement).
 * Company-paid (freight_paid + source) stays open until freight_remaining clears.
 * Client-paid (paid, no source) is never open on AR.
 */
function billOpenArFreight(tx: Transaction): number {
  const remaining = parseFloat(String(tx.remaining_payment ?? 0)) || 0;
  if (remaining <= 0) return 0;
  const freight = parseFloat(String(tx.freight_amount ?? 0)) || 0;
  if (freight <= 0) return 0;
  const clientPaidDirect =
    tx.freight_paid === true && !tx.freight_source_account_id;
  if (clientPaidDirect) return 0;
  if (tx.freight_remaining != null && String(tx.freight_remaining) !== "") {
    return Math.max(0, parseFloat(String(tx.freight_remaining)) || 0);
  }
  return Math.min(freight, remaining);
}

/**
 * Per-vendor open freight still owed:
 * - billOpen from purchase freight_remaining
 * - minus settlement clear / vendor-share debit
 * - plus company-on-bill (from description; not paid from bank)
 * - plus settlement remaining_payment (open client remittance to vendor)
 *
 * Client remittance must follow remaining_payment — description client share is
 * the original ledger amount and stays after receipts allocate it down.
 */
export function computeOpenApFreight(txs: Transaction[]): number {
  const vendorIds = new Set<string>();

  for (const tx of txs) {
    const apId = tx.account_payable_id;
    if (!apId) continue;
    if (AP_FREIGHT_TYPES.has(tx.type) || isDispatchFreightSettlementType(tx.type)) {
      vendorIds.add(apId);
    }
  }

  let openFreight = 0;
  for (const apId of vendorIds) {
    let billOpen = 0;
    for (const tx of txs) {
      if (tx.account_payable_id !== apId) continue;
      if (!AP_FREIGHT_TYPES.has(tx.type)) continue;
      billOpen += billOpenApFreight(tx);
    }

    let debitTotal = 0;
    let companyOnBill = 0;
    let openClientRemit = 0;
    for (const tx of txs) {
      if (tx.account_payable_id !== apId) continue;
      if (!isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementApDebitCredit(tx);
      if (dc) debitTotal += dc.debit;
      companyOnBill += getSettlementCompanyOnBillShare(tx);
      openClientRemit += Math.max(
        0,
        parseFloat(String(tx.remaining_payment ?? 0)) || 0
      );
    }

    const open =
      Math.max(0, billOpen - debitTotal) + companyOnBill + openClientRemit;
    openFreight += Math.max(0, open);
  }

  return roundMoney(Math.max(0, openFreight));
}

/**
 * Per-client open freight still owed:
 * - billOpen from sale freight_remaining (unallocated)
 * - minus outbound settlement clears (credit on AR)
 * - plus settlement remaining_payment (open client share after receipt FIFO)
 *
 * Do NOT use settlement description client share here — that is the original
 * ledger debit. Receipts zero remaining_payment when freight is recovered;
 * open freight must follow remaining, or Freight (AR) stays inflated.
 */
export function computeOpenArFreight(txs: Transaction[]): number {
  const clientIds = new Set<string>();

  for (const tx of txs) {
    const arId = tx.account_receivable_id;
    if (!arId) continue;
    if (AR_FREIGHT_TYPES.has(tx.type) || isDispatchFreightSettlementType(tx.type)) {
      clientIds.add(arId);
    }
  }

  let openFreight = 0;
  for (const arId of clientIds) {
    let billOpen = 0;
    for (const tx of txs) {
      if (tx.account_receivable_id !== arId) continue;
      if (!AR_FREIGHT_TYPES.has(tx.type)) continue;
      billOpen += billOpenArFreight(tx);
    }

    let creditTotal = 0;
    let openSettlementClient = 0;
    for (const tx of txs) {
      if (tx.account_receivable_id !== arId) continue;
      if (!isDispatchFreightSettlementType(tx.type)) continue;
      const dc = getDispatchFreightSettlementArDebitCredit(tx);
      if (dc) creditTotal += dc.credit;
      openSettlementClient += Math.max(
        0,
        parseFloat(String(tx.remaining_payment ?? 0)) || 0
      );
    }

    const open = Math.max(0, billOpen - creditTotal) + openSettlementClient;
    openFreight += Math.max(0, open);
  }

  return roundMoney(Math.max(0, openFreight));
}

export function FinancialSummaryCards() {
  const { user } = useAuth();
  // Admin (and non-accountant): unchanged global AP/AR masters.
  // Accountant: company-scoped party balances + per-company breakdown.
  const useCompanyPartyScope = user?.role === "accountant";
  /** Profit / Loss card — admin only (hidden from accountant and all other roles). */
  const showProfitLoss = user?.role === "admin";

  useRealtimeInvalidation("transactions", SUMMARY_TX_KEYS);
  useRealtimeInvalidation(
    "account_payables",
    useCompanyPartyScope ? SUMMARY_PARTY_KEYS : SUMMARY_AP_KEYS
  );
  useRealtimeInvalidation(
    "account_receivables",
    useCompanyPartyScope ? SUMMARY_PARTY_KEYS : SUMMARY_AR_KEYS
  );

  const { data: payablesData } = useQuery<{
    success: boolean;
    data: AccountPayable[];
  }>({
    queryKey: ["/api/account-payables"],
    enabled: !useCompanyPartyScope,
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/account-payables"), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch payables");
      return response.json();
    },
  });

  const { data: receivablesData } = useQuery<{
    success: boolean;
    data: AccountReceivable[];
  }>({
    queryKey: ["/api/account-receivables"],
    enabled: !useCompanyPartyScope,
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/account-receivables"), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch receivables");
      return response.json();
    },
  });

  const { data: partyBalancesRes } = useQuery<{
    success: boolean;
    data: CompanyPartyBalancesPayload;
    scoped?: boolean;
  }>({
    queryKey: ["/api/dashboard/company-party-balances"],
    enabled: useCompanyPartyScope,
    queryFn: async () => {
      const token = localStorage.getItem("accessToken");
      const headers: Record<string, string> = {};
      if (token) headers["Authorization"] = `Bearer ${token}`;
      const response = await fetch(getApiUrl("/api/dashboard/company-party-balances"), {
        headers,
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch company party balances");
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
      freightBilledIncome?: number;
    };
  }>({
    // Profit card (admin) + optional freight overview — skip for other roles.
    queryKey: ["/api/transactions/stats"],
    enabled: showProfitLoss || SHOW_FREIGHT_OVERVIEW_CARD,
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

  const party = partyBalancesRes?.data;
  const positiveAp = useCompanyPartyScope
    ? party?.apPositive ?? 0
    : payablesData?.data?.reduce((sum, payable) => {
        const balance = parseFloat(payable.balance || "0");
        return sum + (balance > 0 ? balance : 0);
      }, 0) || 0;
  const vendorPrepaid = useCompanyPartyScope
    ? party?.apPrepaid ?? 0
    : payablesData?.data?.reduce((sum, payable) => {
        const balance = parseFloat(payable.balance || "0");
        return sum + (balance < 0 ? Math.abs(balance) : 0);
      }, 0) || 0;
  const positiveAr = useCompanyPartyScope
    ? party?.arPositive ?? 0
    : receivablesData?.data?.reduce((sum, receivable) => {
        const balance = parseFloat(receivable.balance || "0");
        return sum + (balance > 0 ? balance : 0);
      }, 0) || 0;
  const clientCredit = useCompanyPartyScope
    ? party?.arCredit ?? 0
    : receivablesData?.data?.reduce((sum, receivable) => {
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

  const goodsProfitLoss = useMemo(() => {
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

  const freightPaidGross = Number(txStatsData?.data?.freightPaidGross || 0);
  const freightRecovered = Number(txStatsData?.data?.freightRecovered || 0);
  const freightPaidTotal = Number(txStatsData?.data?.freightPaidTotal || 0);
  const freightBilledIncome = roundMoney(
    Number(txStatsData?.data?.freightBilledIncome) >= 0
      ? Number(txStatsData?.data?.freightBilledIncome)
      : Math.max(0, freightRecovered - freightPaidGross)
  );

  // Goods margin (sale PL) + freight overcharge income (bill client > cost)
  const profitLoss = roundMoney(goodsProfitLoss + freightBilledIncome);

  const isProfit = profitLoss > 0;
  const profitLossFormatted = formatCurrency(Math.abs(profitLoss));

  const payablesCount = useCompanyPartyScope
    ? party?.apCount ?? 0
    : payablesData?.data?.length || 0;
  const receivablesCount = useCompanyPartyScope
    ? party?.arCount ?? 0
    : receivablesData?.data?.length || 0;

  return (
    <div className="h-full flex flex-col gap-2">
      {showProfitLoss && (
        <div className="flex-1 min-h-0">
          <StatCard
            title={isProfit ? "Profit" : "Loss"}
            titleTooltip={
              freightBilledIncome > 0.005
                ? `Goods margin ${formatCurrency(goodsProfitLoss)} + freight income ${formatCurrency(freightBilledIncome)} (client billed above freight cost).`
                : "Sum of sale goods margins and freight settlement P/L. Freight overcharge (bill > cost) adds as freight income."
            }
            value={profitLossFormatted}
            bgColor=""
            textColor={isProfit ? "text-green-600" : "text-red-600"}
            icon={isProfit ? TrendingUp : TrendingDown}
            {...(freightBilledIncome > 0.005
              ? {
                  change: "Incl. freight",
                  secondaryValue: formatCurrency(freightBilledIncome),
                  secondaryLabel: "Freight income",
                }
              : {})}
          />
        </div>
      )}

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
