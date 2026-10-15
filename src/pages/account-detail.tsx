import { useState, useMemo } from "react";
import { useRoute, useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ArrowLeft, Edit, Trash2, TrendingUp, TrendingDown, DollarSign, ExternalLink, Search, Filter, Eye } from "lucide-react";
import { AccountFormModal } from "@/components/accounts/account-form-modal";
import { AccountDeleteModal } from "@/components/accounts/account-delete-modal";
import { AccountTransactionSlipModal } from "@/components/accounts/account-transaction-slip-modal";
import { CopyableId } from "@/components/ui/copyable-id";
import type { Account } from "@shared/schema";
import { useAuth } from "@/contexts/auth-context";
import { shouldMaskAccountBalances } from "@/lib/role-access";

interface Transaction {
  id: string;
  type: string;
  total_amount?: string | number | null;
  amount?: number | string; // Keep for backward compatibility
  description?: string | null;
  created_at: string;
  updated_at?: string;
  source_account_id?: string | null;
  destination_account_id?: string | null;
  source_account_name?: string | null;
  source_account_number?: string | null;
  source_account_type?: string | null;
  destination_account_name?: string | null;
  destination_account_number?: string | null;
  destination_account_type?: string | null;
  opening_balance?: string | number | null;
  closing_balance?: string | number | null;
  mode_of_payment?: string | null;
  paid_amount?: string | number | null;
  remaining_payment?: string | number | null;
  profit_loss?: string | number | null;
  user_id?: string | null;
  date?: string | null;
  account_payable_id?: string | null;
  account_receivable_id?: string | null;
  purchaser_id?: string | null;
  purchase_invoice_number?: string | null;
  payment_invoice_number?: string | null;
  receipt_invoice_number?: string | null;
  sale_invoice_number?: string | null;
  /** Synthetic freight cash rows from purchase/sale */
  row_kind?: "primary" | "freight" | "freight_recovered";
  row_key?: string;
  parent_transaction_id?: string;
  freight_amount?: string | number | null;
  freight_paid?: boolean | null;
}

export default function AccountDetail() {
  const { user } = useAuth();
  const maskBalances = shouldMaskAccountBalances(user?.role);
  const [, params] = useRoute("/accounts/:id");
  const [, setLocation] = useLocation();
  const id = params?.id;
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [typeFilter, setTypeFilter] = useState("all");
  /** API returns oldest→newest; newest flips the list for table view */
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [selectedTransaction, setSelectedTransaction] = useState<Transaction | null>(null);
  const [isTransactionViewOpen, setIsTransactionViewOpen] = useState(false);

  const { data: accountResponse, isLoading: accountLoading } = useQuery<{
    success: boolean;
    data: Account;
  }>({
    queryKey: [`/api/accounts/${id}`],
    enabled: !!id,
  });

  const { data: transactionsResponse, isLoading: transactionsLoading } = useQuery<{
    success: boolean;
    data: Transaction[];
  }>({
    queryKey: [`/api/accounts/${id}/transactions`],
    enabled: !!id,
  });

  const account = accountResponse?.data;
  const transactions = transactionsResponse?.data || [];

  // Filter + sort for table view (balances on each row stay correct either way)
  const filteredTransactions = useMemo(() => {
    const filtered = transactions.filter((transaction) => {
      const matchesSearch = searchTerm === "" || 
        transaction.id.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (transaction.description && transaction.description.toLowerCase().includes(searchTerm.toLowerCase())) ||
        transaction.type.toLowerCase().includes(searchTerm.toLowerCase()) ||
        (transaction.source_account_name && transaction.source_account_name.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (transaction.destination_account_name && transaction.destination_account_name.toLowerCase().includes(searchTerm.toLowerCase()));
      
      const matchesType = typeFilter === "all" || transaction.type === typeFilter;
      
      return matchesSearch && matchesType;
    });
    // API is oldest→newest; reverse for newest-first table view
    return sortOrder === "newest" ? [...filtered].reverse() : filtered;
  }, [transactions, searchTerm, typeFilter, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const currentPage = Math.min(page, totalPages);

  const paginatedTransactions = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredTransactions.slice(start, start + pageSize);
  }, [filteredTransactions, currentPage, pageSize]);

  const formatCurrency = (amount: number | string | null | undefined) => {
    if (maskBalances) return '••••••';
    if (amount === null || amount === undefined) return 'Rs 0.00';
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
    if (isNaN(numAmount)) return 'Rs 0.00';
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: 'PKR',
      minimumFractionDigits: 2,
    }).format(numAmount);
  };

  const toNumber = (value: string | number | null | undefined): number | null => {
    if (value === null || value === undefined || value === "") return null;
    const n = typeof value === "string" ? parseFloat(value) : Number(value);
    return Number.isFinite(n) ? n : null;
  };

  /** Pending / invoice / stated total (e.g. 1000 pending on a payment). */
  const getTotalAmount = (transaction: Transaction): number | null => {
    return toNumber(transaction.total_amount ?? transaction.amount);
  };

  /** Cash actually moved (e.g. 200 paid against 1000 pending). */
  const getPaidAmount = (transaction: Transaction): number | null => {
    return toNumber(transaction.paid_amount);
  };

  /** Cash flow summaries: prefer paid_amount, fall back to total. */
  const getTransactionAmount = (transaction: Transaction): number => {
    return getPaidAmount(transaction) ?? getTotalAmount(transaction) ?? 0;
  };

  const getTransactionTypeColor = (type: string) => {
    const colorMap: Record<string, string> = {
      'deposit': 'bg-green-50 border-green-200 text-green-800',
      'transfer': 'bg-blue-50 border-blue-200 text-blue-800',
      'transfer_in': 'bg-emerald-50 border-emerald-200 text-emerald-800',
      'transfer_out': 'bg-orange-50 border-orange-200 text-orange-800',
      'purchase': 'bg-purple-50 border-purple-200 text-purple-800',
      'purchase_return': 'bg-purple-50 border-purple-200 text-purple-800',
      'sale': 'bg-indigo-50 border-indigo-200 text-indigo-800',
      'sale_return': 'bg-indigo-50 border-indigo-200 text-indigo-800',
      'dispatch_purchase': 'bg-violet-50 border-violet-200 text-violet-800',
      'dispatch_sale': 'bg-violet-50 border-violet-200 text-violet-800',
      'dispatch_purchase_return': 'bg-violet-50 border-violet-200 text-violet-800',
      'dispatch_sale_return': 'bg-violet-50 border-violet-200 text-violet-800',
      'advance_inventory': 'bg-cyan-50 border-cyan-200 text-cyan-800',
      'advance_account_receivable_payment': 'bg-teal-50 border-teal-200 text-teal-800',
      'advance_account_payable_payment': 'bg-teal-50 border-teal-200 text-teal-800',
      'advance_account_receivable_inventory': 'bg-cyan-50 border-cyan-200 text-cyan-800',
      'asset_purchase': 'bg-amber-50 border-amber-200 text-amber-800',
      'loan': 'bg-yellow-50 border-yellow-200 text-yellow-800',
      'loan_return': 'bg-yellow-50 border-yellow-200 text-yellow-800',
      'other_expense': 'bg-red-50 border-red-200 text-red-800',
      'lost_and_damage': 'bg-red-50 border-red-200 text-red-800',
      'pay_able': 'bg-orange-50 border-orange-200 text-orange-900',
      'receive_able': 'bg-teal-50 border-teal-200 text-teal-900',
      'freight_paid': 'bg-sky-50 border-sky-200 text-sky-800',
      'freight_recovered': 'bg-emerald-50 border-emerald-200 text-emerald-800',
      'payroll': 'bg-slate-50 border-slate-200 text-slate-800',
      'fixed_expense': 'bg-stone-50 border-stone-200 text-stone-800',
      'fixed_utility': 'bg-zinc-50 border-zinc-200 text-zinc-800',
      'miscellaneous': 'bg-neutral-50 border-neutral-200 text-neutral-800',
    };
    return colorMap[type] || 'bg-gray-50 border-gray-200 text-gray-800';
  };

  const getTransactionTypeBadgeColor = (type: string) => {
    const colorMap: Record<string, string> = {
      'deposit': 'bg-green-100 text-green-800 border-green-200',
      'transfer': 'bg-blue-100 text-blue-800 border-blue-200',
      'transfer_in': 'bg-emerald-100 text-emerald-800 border-emerald-200',
      'transfer_out': 'bg-orange-100 text-orange-800 border-orange-200',
      'purchase': 'bg-purple-100 text-purple-800 border-purple-200',
      'purchase_return': 'bg-purple-100 text-purple-800 border-purple-200',
      'sale': 'bg-indigo-100 text-indigo-800 border-indigo-200',
      'sale_return': 'bg-indigo-100 text-indigo-800 border-indigo-200',
      'dispatch_purchase': 'bg-violet-100 text-violet-800 border-violet-200',
      'dispatch_sale': 'bg-violet-100 text-violet-800 border-violet-200',
      'dispatch_purchase_return': 'bg-violet-100 text-violet-800 border-violet-200',
      'dispatch_sale_return': 'bg-violet-100 text-violet-800 border-violet-200',
      'advance_inventory': 'bg-cyan-100 text-cyan-800 border-cyan-200',
      'advance_account_receivable_payment': 'bg-teal-100 text-teal-800 border-teal-200',
      'advance_account_payable_payment': 'bg-teal-100 text-teal-800 border-teal-200',
      'advance_account_receivable_inventory': 'bg-cyan-100 text-cyan-800 border-cyan-200',
      'asset_purchase': 'bg-amber-100 text-amber-800 border-amber-200',
      'loan': 'bg-yellow-100 text-yellow-800 border-yellow-200',
      'loan_return': 'bg-yellow-100 text-yellow-800 border-yellow-200',
      'other_expense': 'bg-red-100 text-red-800 border-red-200',
      'lost_and_damage': 'bg-red-100 text-red-800 border-red-200',
      'pay_able': 'bg-rose-100 text-rose-800 border-rose-200',
      'receive_able': 'bg-pink-100 text-pink-800 border-pink-200',
      'freight_paid': 'bg-sky-100 text-sky-800 border-sky-200',
      'freight_recovered': 'bg-emerald-100 text-emerald-800 border-emerald-200',
      'payroll': 'bg-slate-100 text-slate-800 border-slate-200',
      'fixed_expense': 'bg-stone-100 text-stone-800 border-stone-200',
      'fixed_utility': 'bg-zinc-100 text-zinc-800 border-zinc-200',
      'miscellaneous': 'bg-neutral-100 text-neutral-800 border-neutral-200',
    };
    return colorMap[type] || 'bg-muted text-muted-foreground border-border';
  };

  const getTransactionTypeIcon = (type: string) => {
    const iconMap: Record<string, string> = {
      deposit: "💰",
      transfer: "🔄",
      transfer_in: "⬇️",
      transfer_out: "⬆️",
      purchase: "🛒",
      purchase_return: "↩️",
      sale: "💼",
      sale_return: "↩️",
      dispatch_purchase: "🚚",
      dispatch_sale: "🚚",
      dispatch_purchase_return: "↩️",
      dispatch_sale_return: "↩️",
      advance_inventory: "📦",
      advance_account_receivable_payment: "💳",
      advance_account_payable_payment: "💳",
      advance_account_receivable_inventory: "📦",
      asset_purchase: "🏗️",
      loan: "🏦",
      loan_return: "↩️",
      other_expense: "💸",
      lost_and_damage: "❌",
      pay_able: "📤",
      receive_able: "📥",
      freight_paid: "🚚",
      freight_recovered: "↩️",
      payroll: "👤",
      fixed_expense: "🏢",
      fixed_utility: "⚡",
      miscellaneous: "📎",
    };
    return iconMap[type] || "📄";
  };

  const getTransactionTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      deposit: "Deposit",
      transfer: "Transfer",
      transfer_in: "Transfer In",
      transfer_out: "Transfer Out",
      purchase: "Purchase",
      purchase_return: "Purchase Return",
      sale: "Sale",
      sale_return: "Sale Return",
      dispatch_purchase: "Dispatch Purchase",
      dispatch_sale: "Dispatch Sale",
      dispatch_purchase_return: "Dispatch Purchase Return",
      dispatch_sale_return: "Dispatch Sale Return",
      advance_inventory: "Advance Inventory",
      advance_account_receivable_payment: "AR Advance",
      advance_account_payable_payment: "AP Advance",
      advance_account_receivable_inventory: "AR Inventory",
      asset_purchase: "Asset Purchase",
      loan: "Loan",
      loan_return: "Loan Return",
      other_expense: "Other Expense",
      lost_and_damage: "Lost & Damage",
      pay_able: "Payable",
      receive_able: "Receivable",
      freight_paid: "Freight Paid",
      freight_recovered: "Freight Recovered",
      payroll: "Payroll",
      fixed_expense: "Fixed Expense",
      fixed_utility: "Fixed Utility",
      miscellaneous: "Miscellaneous",
    };
    return labels[type] || type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  };

  /**
   * Table shows a short label; full system note stays on the slip (click row).
   * e.g. "Note: 509 lake city (Account Receivable) balance at time of receipt…" → "509 lake city"
   */
  const getShortDescription = (transaction: Transaction): string => {
    const raw = (transaction.description || "").trim();
    if (!raw) return "—";

    if (
      transaction.type === "freight_paid" ||
      transaction.type === "freight_recovered" ||
      transaction.row_kind === "freight" ||
      transaction.row_kind === "freight_recovered"
    ) {
      const oneLine = raw.replace(/\s+/g, " ");
      return oneLine.length > 72 ? `${oneLine.slice(0, 72).trimEnd()}…` : oneLine;
    }

    const balanceNote = raw.match(
      /^Note:\s*(.+?)\s*\((?:Account Receivable|Account Payable)\)\s*balance at time of (?:receipt|payment)/i
    );
    if (balanceNote?.[1]) {
      return balanceNote[1].trim();
    }

    const oneLine = raw.replace(/\s+/g, " ");
    if (oneLine.length <= 64) return oneLine;
    return `${oneLine.slice(0, 64).trimEnd()}…`;
  };

  const formatDate = (date: string) => {
    return new Date(date).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  /** Compact table date: one line, no wrap. */
  const formatTableDate = (date: string) => {
    const d = new Date(date);
    const datePart = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
    });
    return { datePart, timePart };
  };



  const handleEdit = () => {
    if (account) {
      setSelectedAccount(account);
      setIsEditModalOpen(true);
    }
  };

  const handleDelete = () => {
    if (account) {
      setSelectedAccount(account);
      setIsDeleteModalOpen(true);
    }
  };

  const handleAccountClick = (accountId: string) => {
    setLocation(`/accounts/${accountId}`);
  };

  const renderAccountLink = (
    accountId: string | null | undefined,
    accountName: string | null | undefined
  ) => {
    if (!accountId || !accountName) {
      return <span className="text-sm text-muted-foreground whitespace-nowrap">—</span>;
    }
    return (
      <button
        type="button"
        onClick={() => handleAccountClick(accountId)}
        className="text-sm text-blue-600 hover:text-blue-800 hover:underline inline-flex items-center gap-1 transition-colors whitespace-nowrap"
        title={`View ${accountName} details`}
      >
        <span>{accountName}</span>
        <ExternalLink className="w-3 h-3 flex-shrink-0" />
      </button>
    );
  };

  const handleViewTransaction = (transaction: Transaction) => {
    setSelectedTransaction(transaction);
    setIsTransactionViewOpen(true);
  };

  const handleCloseModals = () => {
    setIsEditModalOpen(false);
    setIsDeleteModalOpen(false);
    setIsTransactionViewOpen(false);
    setSelectedAccount(null);
    setSelectedTransaction(null);
  };

  if (accountLoading) {
    return (
      <div className="flex-1 overflow-auto p-6">
        <div className="space-y-6">
          <Skeleton className="h-8 w-64" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-32" />
            ))}
          </div>
          <Skeleton className="h-96" />
        </div>
      </div>
    );
  }

  if (!account) {
    return (
      <div className="flex-1 overflow-auto p-6">
        <div className="text-center py-12">
          <h3 className="text-lg font-medium text-foreground mb-2">Account not found</h3>
          <p className="text-muted-foreground mb-4">The account you're looking for doesn't exist.</p>
          <Button onClick={() => setLocation('/accounts')}>
            Back to Accounts
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto space-y-6 p-4 sm:p-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center space-x-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setLocation('/accounts')}
            className="h-8 w-8 border flex-shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </Button>
          <div className="min-w-0">
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground truncate">{account.name}</h1>
            <p className="text-sm text-muted-foreground">Account #{account.account_number}</p>
          </div>
        </div>
        {/* <div className="flex items-center space-x-2 flex-shrink-0">
          <Button
            variant="outline"
            onClick={handleEdit}
            className="flex-1 sm:flex-initial"
          >
            <Edit className="w-4 h-4 sm:mr-2" />
            <span className="hidden sm:inline">Edit</span>
          </Button>
          <Button
            variant="outline"
            onClick={handleDelete}
            className="flex-1 sm:flex-initial"
          >
            <Trash2 className="w-4 h-4 sm:mr-2" />
            <span className="hidden sm:inline">Delete</span>
          </Button>
        </div> */}
      </div>

      {/* Account Overview Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6 mb-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Current Balance</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground hidden sm:block" />
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold">{formatCurrency(account.balance)}</div>
            <p className="text-xs text-muted-foreground">Available funds</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Account Type</CardTitle>
            <Badge variant="outline" className="capitalize hidden sm:block">
              {account.account_type}
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold capitalize">{account.account_type}</div>
            <p className="text-xs text-muted-foreground">Account category</p>
          </CardContent>
        </Card>

        <Card className="col-span-2 lg:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Status</CardTitle>
            <Badge 
              variant={account.status === 'active' ? 'default' : 'secondary'}
              className={`hidden sm:block ${
                account.status === 'active' 
                  ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100' 
                  : 'bg-red-100 text-red-800 hover:bg-red-100'
              }`}
            >
              {account.status}
            </Badge>
          </CardHeader>
          <CardContent>
            <div className="text-xl sm:text-2xl font-bold capitalize">{account.status}</div>
            <p className="text-xs text-muted-foreground">Account status</p>
          </CardContent>
        </Card>
      </div>

      {/* Account Details */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-6">
        <Card>
          <CardHeader>
            <CardTitle>Account Information</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Desktop View */}
            <div className="hidden md:block space-y-4">
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Account Number:</span>
                <span className="text-sm font-medium">{account.account_number}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Handler:</span>
                <span className="text-sm font-medium">{account.handler || 'Not assigned'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">City:</span>
                <span className="text-sm font-medium">{account.city}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Created:</span>
                <span className="text-sm font-medium">
                  {new Date(account.created_at).toLocaleDateString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-sm text-muted-foreground">Last Updated:</span>
                <span className="text-sm font-medium">
                  {new Date(account.updated_at).toLocaleDateString()}
                </span>
              </div>
            </div>

            {/* Mobile View */}
            <div className="md:hidden space-y-3">
              <div className="pb-2 border-b">
                <span className="text-xs text-muted-foreground">Account Number</span>
                <div className="text-sm font-medium mt-1">{account.account_number}</div>
              </div>
              <div className="pb-2 border-b">
                <span className="text-xs text-muted-foreground">Handler</span>
                <div className="text-sm font-medium mt-1">{account.handler || 'Not assigned'}</div>
              </div>
              <div className="pb-2 border-b">
                <span className="text-xs text-muted-foreground">City</span>
                <div className="text-sm font-medium mt-1">{account.city}</div>
              </div>
              <div className="pb-2 border-b">
                <span className="text-xs text-muted-foreground">Created</span>
                <div className="text-sm font-medium mt-1">
                  {new Date(account.created_at).toLocaleDateString()}
                </div>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">Last Updated</span>
                <div className="text-sm font-medium mt-1">
                  {new Date(account.updated_at).toLocaleDateString()}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Transaction Summary</CardTitle>
          </CardHeader>
          <CardContent>
            {transactionsLoading ? (
              <div className="space-y-2">
                {[...Array(4)].map((_, i) => (
                  <Skeleton key={i} className="h-4 w-full" />
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Total Transactions:</span>
                  <span className="text-sm font-medium">{transactions.length}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-sm text-muted-foreground">Last Transaction:</span>
                  <span className="text-sm font-medium">
                    {transactions.length > 0 
                      ? formatDate(transactions[0].created_at)
                      : 'No transactions'
                    }
                  </span>
                </div>
                
                {/* Deposits Summary */}
                {(() => {
                  const depositTransactions = transactions.filter(t => ['deposit', 'transfer_in'].includes(t.type));
                  const totalDeposits = depositTransactions.reduce((sum, t) => {
                    return sum + getTransactionAmount(t);
                  }, 0);
                  return (
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-sm text-muted-foreground">Total Deposits:</span>
                        <span className="text-sm font-medium text-green-600">
                          {depositTransactions.length} transactions
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-muted-foreground">Deposit Amount:</span>
                        <span className="text-sm font-bold text-green-600">
                          {formatCurrency(totalDeposits)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
                
                {/* Withdrawals Summary */}
                {(() => {
                  const withdrawalTransactions = transactions.filter(t =>
                    ['transfer_out', 'freight_paid'].includes(t.type)
                  );
                  const totalWithdrawals = withdrawalTransactions.reduce((sum, t) => {
                    return sum + getTransactionAmount(t);
                  }, 0);
                  return (
                    <div className="space-y-1">
                      <div className="flex justify-between">
                        <span className="text-sm text-muted-foreground">Total Withdrawals:</span>
                        <span className="text-sm font-medium text-red-600">
                          {withdrawalTransactions.length} transactions
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-sm text-muted-foreground">Withdrawal Amount:</span>
                        <span className="text-sm font-bold text-red-600">
                          {formatCurrency(totalWithdrawals)}
                        </span>
                      </div>
                    </div>
                  );
                })()}
                
                {/* Net Flow Summary */}
                {(() => {
                  const depositTransactions = transactions.filter(t => ['deposit', 'transfer_in'].includes(t.type));
                  const withdrawalTransactions = transactions.filter(t =>
                    ['transfer_out', 'freight_paid'].includes(t.type)
                  );
                  
                  const totalDeposits = depositTransactions.reduce((sum, t) => {
                    return sum + getTransactionAmount(t);
                  }, 0);
                  
                  const totalWithdrawals = withdrawalTransactions.reduce((sum, t) => {
                    return sum + getTransactionAmount(t);
                  }, 0);
                  
                  const netFlow = totalDeposits - totalWithdrawals;
                  const isPositive = netFlow >= 0;
                  
                  return (
                    <div className="pt-2 border-t">
                      <div className="flex justify-between">
                        <span className="text-sm font-medium text-muted-foreground">Net Flow:</span>
                        <span className={`text-sm font-bold ${isPositive ? 'text-green-600' : 'text-red-600'}`}>
                          {formatCurrency(Math.abs(netFlow))} {isPositive ? 'In' : 'Out'}
                        </span>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Transactions Table */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between space-y-2 sm:space-y-0">
            <div>
              <CardTitle>Account Transactions</CardTitle>
              <p className="text-sm text-muted-foreground">
                All transactions related to this account ({transactions.length} total)
              </p>
            </div>
            <div className="flex items-center space-x-2">
              <Badge variant="outline" className="text-xs">
                {transactions.filter(t => ['deposit', 'transfer_in'].includes(t.type)).length} Deposits
              </Badge>
              <Badge variant="outline" className="text-xs">
                {transactions.filter(t => ['transfer_out', 'freight_paid'].includes(t.type)).length} Withdrawals
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          {/* Search and Filter Controls */}
          <div className="mb-6 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="sm:col-span-2 lg:col-span-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-muted-foreground h-4 w-4" />
                  <Input
                    placeholder="Search by ID, description, or account names..."
                    value={searchTerm}
                    onChange={(e) => {
                      setSearchTerm(e.target.value);
                      setPage(1);
                    }}
                    className="pl-10"
                  />
                </div>
              </div>
              <div>
                <Select
                  value={typeFilter}
                  onValueChange={(value) => {
                    setTypeFilter(value);
                    setPage(1);
                  }}
                >
                  <SelectTrigger>
                    <Filter className="w-4 h-4 mr-2" />
                    <SelectValue placeholder="Filter by type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="deposit">Deposit</SelectItem>
                    <SelectItem value="transfer_in">Transfer In</SelectItem>
                    <SelectItem value="transfer_out">Transfer Out</SelectItem>
                    <SelectItem value="transfer">Transfer</SelectItem>
                    <SelectItem value="freight_paid">Freight Paid</SelectItem>
                    <SelectItem value="freight_recovered">Freight Recovered</SelectItem>
                    <SelectItem value="sale">Sale</SelectItem>
                    <SelectItem value="payroll">Payroll</SelectItem>
                    <SelectItem value="fixed_expense">Fixed Expense</SelectItem>
                    <SelectItem value="fixed_utility">Fixed Utility</SelectItem>
                    <SelectItem value="miscellaneous">Miscellaneous</SelectItem>
                    <SelectItem value="pay_able">Payable</SelectItem>
                    <SelectItem value="receive_able">Receivable</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Select
                  value={sortOrder}
                  onValueChange={(value: "newest" | "oldest") => {
                    setSortOrder(value);
                    setPage(1);
                  }}
                >
                  <SelectTrigger data-testid="select-txn-sort-order">
                    <SelectValue placeholder="Sort order" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Newest first</SelectItem>
                    <SelectItem value="oldest">Oldest first</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center justify-end gap-2">
                <div className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground whitespace-nowrap">Per page</span>
                  <Select
                    value={String(pageSize)}
                    onValueChange={(value) => {
                      setPageSize(Number(value));
                      setPage(1);
                    }}
                  >
                    <SelectTrigger className="h-9 w-[72px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="5">5</SelectItem>
                      <SelectItem value="10">10</SelectItem>
                      <SelectItem value="20">20</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <span className="text-xs text-muted-foreground whitespace-nowrap">
                  {filteredTransactions.length} of {transactions.length} transactions
                </span>
              </div>
            </div>
          </div>

          {transactionsLoading ? (
            <div className="space-y-2">
              {[...Array(5)].map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filteredTransactions.length === 0 ? (
            <div className="text-center py-8">
              <p className="text-muted-foreground">
                {transactions.length === 0 
                  ? "No transactions found for this account." 
                  : "No transactions match your search criteria."
                }
              </p>
              {transactions.length > 0 && (
                <Button 
                  variant="outline" 
                  size="sm" 
                  className="mt-2"
                  onClick={() => {
                    setSearchTerm("");
                    setTypeFilter("all");
                    setPage(1);
                  }}
                >
                  Clear Filters
                </Button>
              )}
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden lg:block overflow-x-auto">
                <table className="w-full min-w-[1100px]">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap">ID</th>
                      <th className="text-left py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap">Type</th>
                      <th className="text-left py-3 px-3 font-medium text-sm text-muted-foreground min-w-[140px]">Description</th>
                      <th className="text-right py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap">Paid</th>
                      <th className="text-right py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap">Total</th>
                      <th className="text-right py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap">Opening</th>
                      <th className="text-right py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap">Closing</th>
                      <th className="text-left py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap min-w-[110px]">Source</th>
                      <th className="text-left py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap min-w-[110px]">Destination</th>
                      <th className="text-left py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap">Mode</th>
                      <th className="text-left py-3 px-3 font-medium text-sm text-muted-foreground whitespace-nowrap min-w-[100px]">Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedTransactions.map((transaction) => (
                      <tr 
                        key={transaction.row_key || transaction.id} 
                        className={`border-b ${getTransactionTypeColor(transaction.type)} hover:opacity-80 transition-colors cursor-pointer`}
                        onClick={() => handleViewTransaction(transaction)}
                        title="Click to view transaction details"
                      >
                        <td className="py-3 px-4" onClick={(e) => e.stopPropagation()}>
                          <CopyableId id={transaction.parent_transaction_id || transaction.id} />
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-md border ${getTransactionTypeBadgeColor(transaction.type)}`}
                          >
                            <span className="text-sm leading-none" aria-hidden>
                              {getTransactionTypeIcon(transaction.type)}
                            </span>
                            {getTransactionTypeLabel(transaction.type)}
                          </span>
                        </td>
                        <td className="py-3 px-4 max-w-[220px]">
                          <p
                            className="text-sm text-foreground truncate"
                            title={
                              transaction.description
                                ? `${transaction.description}\n\nClick row for full note`
                                : undefined
                            }
                          >
                            {getShortDescription(transaction)}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="font-medium text-sm">
                            {(() => {
                              const paid = getPaidAmount(transaction);
                              return paid === null ? "—" : formatCurrency(paid);
                            })()}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="text-sm text-muted-foreground">
                            {(() => {
                              const total = getTotalAmount(transaction);
                              return total === null ? "—" : formatCurrency(total);
                            })()}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="text-sm text-muted-foreground">
                            {transaction.opening_balance ? formatCurrency(transaction.opening_balance) : '-'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <span className="text-sm text-muted-foreground">
                            {transaction.closing_balance ? formatCurrency(transaction.closing_balance) : '-'}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {renderAccountLink(
                            transaction.source_account_id,
                            transaction.source_account_name
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          {renderAccountLink(
                            transaction.destination_account_id,
                            transaction.destination_account_name
                          )}
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          <span className="text-sm text-muted-foreground capitalize">
                            {(transaction.mode_of_payment || '—').replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td className="py-3 px-3 whitespace-nowrap">
                          {(() => {
                            const { datePart, timePart } = formatTableDate(
                              transaction.date || transaction.created_at
                            );
                            return (
                              <div className="text-sm text-muted-foreground leading-tight">
                                <div>{datePart}</div>
                                <div className="text-xs">{timePart}</div>
                              </div>
                            );
                          })()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="lg:hidden space-y-2 ">
                {paginatedTransactions.map((transaction) => (
                  <div 
                    key={transaction.row_key || transaction.id} 
                    className="border rounded-lg p-4 space-y-2 bg-card cursor-pointer hover:bg-muted/50 transition-colors"
                    onClick={() => handleViewTransaction(transaction)}
                    title="Click to view transaction details"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center space-x-2 flex-1 min-w-0">
                        <span
                          className={`inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-md border ${getTransactionTypeBadgeColor(transaction.type)}`}
                        >
                          <span className="text-sm leading-none" aria-hidden>
                            {getTransactionTypeIcon(transaction.type)}
                          </span>
                          {getTransactionTypeLabel(transaction.type)}
                        </span>
                      </div>
                    </div>
                    
                    <div className="flex items-center justify-between pt-2 border-t" onClick={(e) => e.stopPropagation()}>
                      <span className="text-xs text-muted-foreground">Transaction ID</span>
                      <CopyableId id={transaction.parent_transaction_id || transaction.id} />
                    </div>
                    
                    {(transaction.description || getShortDescription(transaction) !== "—") && (
                      <div className="pt-2 border-t">
                        <span className="text-xs text-muted-foreground mb-1 block">Description</span>
                        <p
                          className="text-sm text-foreground truncate"
                          title={
                            transaction.description
                              ? `${transaction.description}\n\nTap row for full note`
                              : undefined
                          }
                        >
                          {getShortDescription(transaction)}
                        </p>
                      </div>
                    )}

                    <div className="grid grid-cols-2 gap-2 text-sm pt-2 border-t">
                      <div>
                        <span className="text-xs text-muted-foreground">Paid Amount</span>
                        <p className="text-sm font-semibold">
                          {(() => {
                            const paid = getPaidAmount(transaction);
                            return paid === null ? "—" : formatCurrency(paid);
                          })()}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">Total Amount</span>
                        <p className="text-sm font-medium">
                          {(() => {
                            const total = getTotalAmount(transaction);
                            return total === null ? "—" : formatCurrency(total);
                          })()}
                        </p>
                      </div>
                    </div>
                    
                    <div className="grid grid-cols-2 gap-2 text-sm pt-2 border-t">
                      <div>
                        <span className="text-xs text-muted-foreground">Opening Balance</span>
                        <p className="text-sm font-medium">
                          {transaction.opening_balance ? formatCurrency(transaction.opening_balance) : '-'}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">Closing Balance</span>
                        <p className="text-sm font-medium">
                          {transaction.closing_balance ? formatCurrency(transaction.closing_balance) : '-'}
                        </p>
                      </div>
                    </div>
                    
                    {(transaction.source_account_name || transaction.destination_account_name) && (
                      <div className="grid grid-cols-1 gap-2 pt-2 border-t" onClick={(e) => e.stopPropagation()}>
                        {transaction.source_account_name && transaction.source_account_id && (
                          <div className="min-w-0">
                            <span className="text-xs text-muted-foreground mb-1 block">Source</span>
                            {renderAccountLink(
                              transaction.source_account_id,
                              transaction.source_account_name
                            )}
                          </div>
                        )}
                        {transaction.destination_account_name && transaction.destination_account_id && (
                          <div className="min-w-0">
                            <span className="text-xs text-muted-foreground mb-1 block">Destination</span>
                            {renderAccountLink(
                              transaction.destination_account_id,
                              transaction.destination_account_name
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    
                    <div className="grid grid-cols-2 gap-2 text-sm pt-2 border-t">
                      <div>
                        <span className="text-xs text-muted-foreground">Payment Mode</span>
                        <p className="text-sm font-medium capitalize">
                          {transaction.mode_of_payment || '-'}
                        </p>
                      </div>
                      <div>
                        <span className="text-xs text-muted-foreground">Date</span>
                        <p className="text-sm font-medium">
                          {transaction.date ? formatDate(transaction.date) : formatDate(transaction.created_at)}
                        </p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-end gap-3 pt-4">
                <span className="text-sm text-muted-foreground">
                  Page {currentPage} of {totalPages} • Showing {paginatedTransactions.length} of{" "}
                  {filteredTransactions.length} transaction
                  {filteredTransactions.length === 1 ? "" : "s"}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={currentPage >= totalPages}
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          )}
        </CardContent>
      </Card>

      {/* Modals */}
      <AccountFormModal
        isOpen={isEditModalOpen}
        onClose={handleCloseModals}
        mode="edit"
        account={selectedAccount}
      />

      <AccountDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={handleCloseModals}
        account={selectedAccount}
      />

      <AccountTransactionSlipModal
        isOpen={isTransactionViewOpen}
        onClose={handleCloseModals}
        transaction={selectedTransaction}
        currentAccountId={account?.id}
        currentAccountName={account?.name}
        formatCurrency={formatCurrency}
      />
    </div>
  );
}
