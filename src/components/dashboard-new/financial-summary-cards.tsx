import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { StatCard } from "@/components/dashboard-new/stat-card";
import { TrendingUp, TrendingDown, ArrowUpRight, ArrowDownLeft } from "lucide-react";
import { getApiUrl } from "@/lib/queryClient";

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
  remaining_payment?: string | number | null;
  freight_amount?: string | number | null;
  freight_paid?: boolean | null;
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
const AR_FREIGHT_TYPES = new Set([
  "sale",
  "advance_sale_inventory",
  "receivable_advance",
]);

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

  // Freight still owed to vendors (AP) vs still collectible from clients (AR)
  const { apFreight, arFreight } = useMemo(() => {
    const txs = transactionsData?.data || [];
    let ap = 0;
    let ar = 0;
    for (const tx of txs) {
      const frt = outstandingFreightFromTx(tx);
      if (frt <= 0) continue;
      if (AP_FREIGHT_TYPES.has(tx.type)) ap += frt;
      else if (AR_FREIGHT_TYPES.has(tx.type)) ar += frt;
    }
    return {
      apFreight: Math.round(ap * 100) / 100,
      arFreight: Math.round(ar * 100) / 100,
    };
  }, [transactionsData?.data]);

  const apActual = Math.max(0, Math.round((totalPayables - apFreight) * 100) / 100);
  const arActual = Math.max(0, Math.round((totalReceivables - arFreight) * 100) / 100);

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
