import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { StatCard } from "@/components/dashboard-new/stat-card";
import { TrendingUp, TrendingDown, ArrowUpRight, ArrowDownLeft } from "lucide-react";
import { getApiUrl } from "@/lib/queryClient";
import {
  getSettlementClientShare,
  getSettlementCompanyOnBillShare,
  isDispatchOutboundFreightSettlement,
  isDispatchReturnFreightSettlement,
  parseDispatchFreightSettlementShares,
} from "@/lib/dispatch-freight-settlement-ledger";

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
  description?: string | null;
  date?: string | null;
  created_at?: string | null;
}

/** Unpaid freight still sitting in remaining (vendor AP / client AR). */
function outstandingFreightFromTx(tx: Transaction): number {
  if (tx.freight_paid === true) return 0;
  const freight = parseFloat(String(tx.freight_amount ?? 0)) || 0;
  if (freight <= 0) return 0;
  const remaining = parseFloat(String(tx.remaining_payment ?? 0)) || 0;
  if (remaining <= 0) return 0;
  return Math.min(freight, remaining);
}

const AP_FREIGHT_TYPES = new Set([
  "purchase",
  "advance_purchase_inventory",
  "payable_advance",
]);
const AP_PAYMENT_TYPES = new Set(["pay_able"]);
const AR_FREIGHT_TYPES = new Set([
  "sale",
  "advance_sale_inventory",
  "receivable_advance",
]);

/** Stable oldest-first key (created_at has time; date alone collides same-day). */
function apBillSortKey(tx: Transaction): string {
  const ts = tx.created_at || tx.date || "";
  return `${ts}|${tx.id}`;
}

/**
 * After applying vendor payments FIFO to purchase remainings, how much of the
 * still-open purchase freight is unpaid (before settlement clears).
 */
function apOpenFreightAfterPayments(txs: Transaction[]): number {
  const byVendor = new Map<
    string,
    {
      bills: Array<{ remaining: number; freight: number; freightPaid: boolean; sortKey: string }>;
      paid: number;
    }
  >();

  for (const tx of txs) {
    const apId = tx.account_payable_id;
    if (!apId) continue;
    if (AP_FREIGHT_TYPES.has(tx.type)) {
      const row = byVendor.get(apId) || { bills: [], paid: 0 };
      row.bills.push({
        remaining: parseFloat(String(tx.remaining_payment ?? 0)) || 0,
        freight: parseFloat(String(tx.freight_amount ?? 0)) || 0,
        freightPaid: tx.freight_paid === true,
        sortKey: apBillSortKey(tx),
      });
      byVendor.set(apId, row);
    } else if (AP_PAYMENT_TYPES.has(tx.type)) {
      const row = byVendor.get(apId) || { bills: [], paid: 0 };
      row.paid += parseFloat(String(tx.paid_amount ?? 0)) || 0;
      byVendor.set(apId, row);
    }
  }

  let openFreight = 0;
  for (const row of byVendor.values()) {
    let pool = Math.max(0, row.paid);
    const bills = [...row.bills].sort((a, b) => a.sortKey.localeCompare(b.sortKey));
    for (const bill of bills) {
      const rem = Math.max(0, bill.remaining);
      const settled = Math.min(rem, pool);
      pool -= settled;
      const openRem = rem - settled;
      if (openRem <= 0) continue;
      const unpaidFrt =
        !bill.freightPaid && bill.freight > 0
          ? Math.min(bill.freight, openRem)
          : 0;
      openFreight += unpaidFrt;
    }
  }
  return openFreight;
}

function roundMoney(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * UI-only: unpaid freight left on AP after settlement clears.
 * Does not change posting — only dashboard card display.
 */
function computeOpenApFreight(txs: Transaction[]): number {
  let open = apOpenFreightAfterPayments(txs);

  for (const tx of txs) {
    if (isDispatchOutboundFreightSettlement(tx.type)) {
      const cleared = parseFloat(String(tx.total_amount ?? 0)) || 0;
      open -= cleared;
      open += getSettlementCompanyOnBillShare(tx);
    } else if (isDispatchReturnFreightSettlement(tx.type)) {
      open += getSettlementCompanyOnBillShare(tx);
      const shares = parseDispatchFreightSettlementShares(tx.description);
      if (shares && shares.vendor > 0) open -= shares.vendor;
    }
  }

  return roundMoney(Math.max(0, open));
}

/**
 * UI-only: unpaid freight left on AR after settlement clears.
 */
function computeOpenArFreight(txs: Transaction[]): number {
  let open = 0;
  for (const tx of txs) {
    if (AR_FREIGHT_TYPES.has(tx.type)) {
      open += outstandingFreightFromTx(tx);
    }
  }

  for (const tx of txs) {
    if (isDispatchOutboundFreightSettlement(tx.type)) {
      const cleared = parseFloat(String(tx.total_amount ?? 0)) || 0;
      open -= cleared;
      open += getSettlementClientShare(tx);
    } else if (isDispatchReturnFreightSettlement(tx.type)) {
      open += getSettlementClientShare(tx);
    }
  }

  return roundMoney(Math.max(0, open));
}

export function FinancialSummaryCards() {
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

  const formatCurrency = (amount: string | number) => {
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: 'PKR',
      minimumFractionDigits: 2,
    }).format(numAmount);
  };

  // Payables: positive AP balances + negative AR balances (as absolute)
  const totalPayables = (payablesData?.data?.reduce((sum, payable) => {
    const balance = parseFloat(payable.balance || '0');
    return sum + (balance > 0 ? balance : 0);
  }, 0) || 0) + (receivablesData?.data?.reduce((sum, receivable) => {
    const balance = parseFloat(receivable.balance || '0');
    return sum + (balance < 0 ? Math.abs(balance) : 0);
  }, 0) || 0);

  // Receivables: positive AR balances + negative AP balances (as absolute)
  const totalReceivables = (receivablesData?.data?.reduce((sum, receivable) => {
    const balance = parseFloat(receivable.balance || '0');
    return sum + (balance > 0 ? balance : 0);
  }, 0) || 0) + (payablesData?.data?.reduce((sum, payable) => {
    const balance = parseFloat(payable.balance || '0');
    return sum + (balance < 0 ? Math.abs(balance) : 0);
  }, 0) || 0);

  // Unpaid freight left after settlement clears (UI display only)
  const { apFreight, arFreight } = useMemo(() => {
    const txs = transactionsData?.data || [];
    return {
      apFreight: computeOpenApFreight(txs),
      arFreight: computeOpenArFreight(txs),
    };
  }, [transactionsData?.data]);

  // Actual = live balance − freight still unpaid/uncleared
  const apActual = Math.max(0, roundMoney(totalPayables - apFreight));
  const arActual = Math.max(0, roundMoney(totalReceivables - arFreight));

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
