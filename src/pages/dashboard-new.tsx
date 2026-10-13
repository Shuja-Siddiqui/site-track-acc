import { useQuery } from "@tanstack/react-query";
import { StatCard } from "@/components/dashboard-new/stat-card";
import { LatestTransactions } from "@/components/dashboard-new/latest-transactions";
import { FinancialSummaryCards } from "@/components/dashboard-new/financial-summary-cards";
import { Coins, DollarSign, Package, ShoppingCart, TrendingUp, Warehouse } from "lucide-react";
import { getApiUrl } from "@/lib/queryClient";
import { useAuth } from "@/contexts/auth-context";
import { shouldMaskAccountBalances } from "@/lib/role-access";
import { useRealtimeInvalidation } from "@/hooks/use-realtime-invalidation";

interface TransactionStats {
  totalTransactions: number;
  typeStats: Array<{ type: string; count: number; totalAmount: number }>;
}

/** Realtime → invalidate existing dashboard query keys only (no UX/logic change). */
const DASHBOARD_TRANSACTION_KEYS = [
  ["/api/transactions"],
  ["/api/transactions/stats"],
  ["/api/accounts"],
  ["/api/account-payables"],
  ["/api/account-receivables"],
] as const;

const DASHBOARD_ACCOUNT_KEYS = [["/api/accounts"]] as const;
const DASHBOARD_BATCH_KEYS = [["/api/batch-inventory"]] as const;
const DASHBOARD_AP_KEYS = [["/api/account-payables"]] as const;
const DASHBOARD_AR_KEYS = [["/api/account-receivables"]] as const;

export default function DashboardNew() {
  // Payment/receipt updates AR/AP row balances — subscribe to those tables directly.
  useRealtimeInvalidation("transactions", DASHBOARD_TRANSACTION_KEYS);
  useRealtimeInvalidation("accounts", DASHBOARD_ACCOUNT_KEYS);
  useRealtimeInvalidation("batch_inventory", DASHBOARD_BATCH_KEYS);
  useRealtimeInvalidation("account_payables", DASHBOARD_AP_KEYS);
  useRealtimeInvalidation("account_receivables", DASHBOARD_AR_KEYS);

  const { user } = useAuth();
  const maskBalances = shouldMaskAccountBalances(user?.role);
  const isPurchaser = user?.role === "purchaser";
  const isSeller = user?.role === "seller";

  const { data: accountsData } = useQuery<{
    success: boolean;
    data: Array<{ balance: string | number | null }>;
  }>({
    queryKey: ["/api/accounts"],
    enabled: !isPurchaser && !isSeller,
  });

  const getAuthHeaders = (): Record<string, string> => {
    const token = localStorage.getItem("accessToken");
    const headers: Record<string, string> = {};
    if (token) headers["Authorization"] = `Bearer ${token}`;
    return headers;
  };

  const { data: depositsData } = useQuery<{
    success: boolean;
    data: Array<{ total_amount: string }>;
  }>({
    queryKey: ["/api/transactions", "deposits"],
    enabled: !isPurchaser && !isSeller && !maskBalances,
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/transactions?type=deposit"), {
        headers: getAuthHeaders(),
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch deposits");
      return response.json();
    },
  });

  const { data: batchesData } = useQuery<{
    success: boolean;
    data: Array<{
      available_quantity: string;
      purchase_price_per_unit: string;
    }>;
  }>({
    queryKey: ["/api/batch-inventory", "valuation"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/batch-inventory?includeExhausted=false"), {
        headers: getAuthHeaders(),
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch batches");
      return response.json();
    },
  });

  const { data: txStatsData } = useQuery<{
    success: boolean;
    data: TransactionStats;
  }>({
    queryKey: ["/api/transactions/stats"],
  });

  const formatCurrency = (amount: string | number) => {
    const numAmount = typeof amount === "string" ? parseFloat(amount) : amount;
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 2,
    }).format(numAmount);
  };

  const capital =
    depositsData?.data?.reduce((sum, deposit) => sum + parseFloat(deposit.total_amount || "0"), 0) || 0;

  const balance =
    accountsData?.data?.reduce((sum, account) => {
      if (account.balance === null || account.balance === undefined) return sum;
      return sum + parseFloat(String(account.balance || "0"));
    }, 0) || 0;

  const inventoryValuation =
    batchesData?.data?.reduce((sum, batch) => {
      const availableQty = parseFloat(batch.available_quantity || "0");
      const purchasePrice = parseFloat(batch.purchase_price_per_unit || "0");
      return sum + availableQty * purchasePrice;
    }, 0) || 0;

  const warehouseUnits =
    batchesData?.data?.reduce((sum, batch) => sum + parseFloat(batch.available_quantity || "0"), 0) || 0;

  const typeStats = txStatsData?.data?.typeStats || [];
  const purchaseCount = typeStats.find((t) => t.type === "payable")?.count || 0;
  const saleCount = typeStats.find((t) => t.type === "receive_able")?.count || 0;
  const purchaseAmount = typeStats.find((t) => t.type === "payable")?.totalAmount || 0;
  const saleAmount = typeStats.find((t) => t.type === "receive_able")?.totalAmount || 0;

  return (
    <div className="max-w-7xl mx-auto space-y-6 p-6">
      <div className="flex flex-col gap-2">
        {isPurchaser ? (
          <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-2">
            <StatCard
              title="Purchases"
              value={String(purchaseCount)}
              bgColor="bg-gradient-to-br from-orange-600 to-orange-700"
              icon={ShoppingCart}
            />
            <StatCard
              title="Sales (linked)"
              value={String(saleCount)}
              bgColor="bg-gradient-to-br from-green-500 to-green-600"
              icon={TrendingUp}
            />
            <StatCard
              title="Warehouse units"
              value={warehouseUnits.toFixed(0)}
              bgColor="bg-gradient-to-br from-slate-600 to-slate-700"
              icon={Warehouse}
            />
            <StatCard
              title="Purchase volume"
              value={formatCurrency(purchaseAmount)}
              bgColor="bg-gradient-to-br from-amber-600 to-amber-700"
              icon={ShoppingCart}
            />
            <StatCard
              title="Sale volume"
              value={formatCurrency(saleAmount)}
              bgColor="bg-gradient-to-br from-emerald-600 to-emerald-700"
              icon={TrendingUp}
            />
            <StatCard
              title="Inventory valuation"
              value={formatCurrency(inventoryValuation)}
              bgColor="bg-gradient-to-br from-purple-600 to-indigo-600"
              icon={Package}
            />
            {/* Freight Paid card hidden for now */}
          </div>
        ) : (
          <div className="w-full lg:w-[100%] grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2">
            <StatCard
              title="Capital"
              value={maskBalances ? "••••••" : formatCurrency(capital)}
              bgColor="bg-gradient-to-br from-orange-600 to-orange-700"
              icon={Coins}
            />
            <StatCard
              title="Balance"
              value={maskBalances ? "••••••" : formatCurrency(balance)}
              bgColor="bg-gradient-to-br from-green-500 to-green-600"
              icon={DollarSign}
            />
            <StatCard
              title="Inventory Valuation"
              value={formatCurrency(inventoryValuation)}
              bgColor="bg-gradient-to-br from-purple-600 to-indigo-600"
              icon={Package}
            />
            {/* Freight Paid card hidden for now */}
          </div>
        )}

        {!isPurchaser && (
          <div className="w-full grid grid-cols-1 md:grid-cols-3 gap-2 ">
            <div className="md:col-span-2">
              <LatestTransactions />
            </div>
            <div>
              <FinancialSummaryCards />
            </div>
          </div>
        )}

        {isPurchaser && (
          <div className="w-full">
            <LatestTransactions />
          </div>
        )}
      </div>
    </div>
  );
}
