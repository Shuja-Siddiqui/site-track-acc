import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useQuery } from "@tanstack/react-query";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { AlertTriangle, ExternalLink, ChevronDown, ChevronUp, Filter, Copy, Check, Eye } from "lucide-react";
import { CopyableId } from "@/components/ui/copyable-id";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useToast } from "@/hooks/use-toast";
import { getApiUrl } from "@/lib/queryClient";
import {
  decodeFreightPayer,
  getFreightPayerDescription,
  getFreightPayerLabel,
} from "@/lib/freight-payer";

interface Payable {
  id: string;
  account_payable_id: string;
  account_receivable_id?: string | null;
  transaction_id: string;
  total_amount: string | number;
  paid_amount: string | number;
  remaining_payment: string | number;
  freight_amount?: string | number;
  freight_paid?: boolean;
  freight_source_account_id?: string | null;
  freight_source_account_name?: string | null;
  status: 'pending' | 'partial_pending' | 'paid';
  description?: string | null;
  due_date?: string | null;
  purchase_invoice_number?: string | null;
  sale_invoice_number?: string | null;
  user_name?: string | null;
  created_at: string;
  updated_at: string;
  account_receivable_name?: string | null;
  accountPayable?: {
    id: string;
    ap_id?: string;
    name: string;
    number?: string;
    city?: string;
    address?: string;
  };
  transaction?: {
    id: string;
    date?: string | null;
    description?: string | null;
    mode_of_payment?: string | null;
    purchase_invoice_number?: string | null;
    type?: string | null;
  };
  type?: string; // Transaction type
}

interface PayableFilters {
  search?: string;
  status?: string;
  account_payable_id?: string;
  date_from?: string;
  date_to?: string;
  due_date_from?: string;
  due_date_to?: string;
}

interface PayablesTableProps {
  payables: Payable[];
  isLoading: boolean;
  onView: (payable: Payable) => void;
  onFiltersChange?: (filters: PayableFilters) => void;
  /** Client Dispatch: show who paid freight (vendor / company / client) */
  showFreightPayerColumn?: boolean;
}

export function PayablesTable({
  payables,
  isLoading,
  onView,
  onFiltersChange,
  showFreightPayerColumn = false,
}: PayablesTableProps) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const todayIso = new Date().toISOString().split("T")[0];
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [accountPayableFilter, setAccountPayableFilter] = useState<string>("");
  const [dateFromFilter, setDateFromFilter] = useState<string>("");
  const [dateToFilter, setDateToFilter] = useState<string>("");
  const [dateFilterMode, setDateFilterMode] = useState<"all" | "today" | "week">("all");
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);
  const [copiedInvoiceId, setCopiedInvoiceId] = useState<string | null>(null);

  const handleCopyInvoiceNumber = async (invoiceNumber: string, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(invoiceNumber);
      setCopiedInvoiceId(invoiceNumber);
      toast({
        title: "Copied!",
        description: "Invoice number copied to clipboard",
      });
      setTimeout(() => setCopiedInvoiceId(null), 2000);
    } catch (err) {
      toast({
        title: "Error",
        description: "Failed to copy invoice number",
        variant: "destructive",
      });
    }
  };


  // Fetch all account payables for dropdown (not just from filtered payables)
  const { data: accountPayablesResponse } = useQuery({
    queryKey: ['/api/account-payables'],
    queryFn: async () => {
      const res = await fetch(getApiUrl('/api/account-payables'), { credentials: 'include' });
      if (!res.ok) throw new Error('Failed to fetch account payables');
      return await res.json();
    },
  });
  
  const uniqueAccountPayables = (accountPayablesResponse?.data || [])
    .map((ap: any) => ({ id: ap.id, name: ap.name }))
    .sort((a: any, b: any) => (a.name || '').localeCompare(b.name || ''));

  // Debounce search term to avoid too many API calls
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 300); // 300ms delay

    return () => clearTimeout(timer);
  }, [searchTerm]);

  // No client-side filtering - data comes pre-filtered from API
  // Just use payables directly as they're already filtered by the backend
  const filteredPayables = payables;

  const formatCurrency = (amount: string | number | null) => {
    if (!amount) return '₨0.00';
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: 'PKR',
      minimumFractionDigits: 2,
    }).format(numAmount);
  };

  const formatDate = (date: string | Date | null) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString('en-PK', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const getFreightMeta = (payable: Payable) => {
    const totalAmount = Number(payable.total_amount ?? 0) || 0;
    const paidAmount = Number(payable.paid_amount ?? 0) || 0;
    const productRemainingAmount = totalAmount - paidAmount;
    const freightAmount = Number(payable.freight_amount ?? 0) || 0;
    const freightPaid = payable.freight_paid === true;
    const freightPaidAmount = freightPaid ? freightAmount : 0;
    const freightRemainingAmount = freightPaid ? 0 : freightAmount;
    return { productRemainingAmount, freightAmount, freightPaid, freightPaidAmount, freightRemainingAmount };
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'paid':
        return <Badge className="bg-green-100 text-green-800">Paid</Badge>;
      case 'partial_pending':
        return <Badge className="bg-yellow-100 text-yellow-800">Partial</Badge>;
      case 'pending':
        return <Badge className="bg-orange-100 text-orange-800">Pending</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const handleAccountPayableClick = (accountPayableId: string) => {
    setLocation(`/account-payables/${accountPayableId}`);
  };

  const handleAccountReceivableClick = (accountReceivableId: string) => {
    setLocation(`/account-receivables/${accountReceivableId}`);
  };

  const renderVendorCell = (payable: Payable) => {
    if (payable.accountPayable?.name && payable.account_payable_id) {
      return (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleAccountPayableClick(payable.account_payable_id);
          }}
          className="text-blue-600 hover:text-blue-800 hover:underline flex items-center space-x-1 transition-colors truncate max-w-full"
        >
          <span className="truncate">{payable.accountPayable.name}</span>
          <ExternalLink className="w-3 h-3 flex-shrink-0" />
        </button>
      );
    }
    return <span className="text-muted-foreground">-</span>;
  };

  const renderClientCell = (payable: Payable) => {
    if (payable.account_receivable_name && payable.account_receivable_id) {
      return (
        <button
          onClick={(e) => {
            e.stopPropagation();
            handleAccountReceivableClick(payable.account_receivable_id!);
          }}
          className="text-blue-600 hover:text-blue-800 hover:underline flex items-center space-x-1 transition-colors truncate max-w-full"
        >
          <span className="truncate">{payable.account_receivable_name}</span>
          <ExternalLink className="w-3 h-3 flex-shrink-0" />
        </button>
      );
    }
    if (payable.account_receivable_name) {
      return (
        <span className="truncate text-muted-foreground">
          {payable.account_receivable_name}
        </span>
      );
    }
    return <span className="text-muted-foreground">-</span>;
  };

  const clearFilters = () => {
    setSearchTerm("");
    setAccountPayableFilter("all_payables");
    setDateFromFilter("");
    setDateToFilter("");
    setDateFilterMode("all");
    // Reset page when clearing filters
    if (onFiltersChange) {
      onFiltersChange({});
    }
  };

  // Update parent filters when local filters change
  // Send all filters including search to API for server-side filtering
  useEffect(() => {
    if (onFiltersChange) {
      const filters: PayableFilters = {};
      // Send search to API for server-side search (trim whitespace)
      const trimmedSearch = debouncedSearchTerm.trim();
      if (trimmedSearch) {
        filters.search = trimmedSearch;
      }
      // Apply date filters
      if (dateFromFilter) filters.date_from = dateFromFilter;
      if (dateToFilter) filters.date_to = dateToFilter;
      // Vendor filter
      if (accountPayableFilter && accountPayableFilter !== 'all_payables') filters.account_payable_id = accountPayableFilter;
      onFiltersChange(filters);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedSearchTerm, accountPayableFilter, dateFromFilter, dateToFilter]);

  return (
    <TooltipProvider>
      <div className="space-y-4">
        {/* Filters */}
      <Card>
        <CardContent className="p-3 sm:p-4 space-y-3">
          <div className="flex flex-col sm:hidden gap-2">
            <Input
              id="search"
              type="text"
              aria-label="Search"
              placeholder="Search invoice, vendor, amount…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full"
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsMobileFiltersOpen(!isMobileFiltersOpen)}
              className="w-full flex items-center justify-between"
            >
              <span className="flex items-center gap-2">
                <Filter className="h-4 w-4" />
                {isMobileFiltersOpen ? "Hide Filters" : "Show Filters"}
              </span>
              {isMobileFiltersOpen ? (
                <ChevronUp className="h-4 w-4" />
              ) : (
                <ChevronDown className="h-4 w-4" />
              )}
            </Button>
          </div>

          <div className="hidden sm:block w-full">
            <Input
              id="search-desktop"
              type="text"
              aria-label="Search"
              placeholder="Search invoice, vendor, amount…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full"
            />
          </div>

          <div className={`${isMobileFiltersOpen ? "block" : "hidden"} sm:block`}>
            <div className="flex flex-col sm:flex-row sm:flex-wrap gap-2 sm:items-center">
              <Select value={accountPayableFilter} onValueChange={setAccountPayableFilter}>
                <SelectTrigger
                  id="account-payable-filter"
                  aria-label="Vendor"
                  className="w-full sm:w-[180px]"
                >
                  <SelectValue placeholder="All Vendors" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all_payables">All Vendors</SelectItem>
                  {uniqueAccountPayables.map((payable: { id: string; name: string }) => (
                    <SelectItem key={payable.id} value={payable.id}>
                      {payable.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <Input
                id="date-from-filter"
                type="date"
                aria-label="Date from"
                value={dateFromFilter}
                onChange={(e) => {
                  setDateFromFilter(e.target.value);
                  setDateFilterMode("all");
                }}
                className="w-full sm:w-[150px]"
              />
              <Input
                id="date-to-filter"
                type="date"
                aria-label="Date to"
                value={dateToFilter}
                onChange={(e) => {
                  setDateToFilter(e.target.value);
                  setDateFilterMode("all");
                }}
                className="w-full sm:w-[150px]"
              />

              <div className="hidden sm:flex items-center gap-0 border rounded-md overflow-hidden">
                <Button
                  type="button"
                  variant={dateFilterMode === "all" ? "default" : "ghost"}
                  className="rounded-none border-0 border-r h-9"
                  onClick={() => {
                    setDateFromFilter("");
                    setDateToFilter("");
                    setDateFilterMode("all");
                  }}
                >
                  All time
                </Button>
                <Button
                  type="button"
                  variant={dateFilterMode === "week" ? "default" : "ghost"}
                  className="rounded-none border-0 border-r h-9"
                  onClick={() => {
                    const today = new Date();
                    const weekAgo = new Date();
                    weekAgo.setDate(today.getDate() - 6);
                    setDateFromFilter(weekAgo.toISOString().split("T")[0]);
                    setDateToFilter(today.toISOString().split("T")[0]);
                    setDateFilterMode("week");
                  }}
                >
                  This week
                </Button>
                <Button
                  type="button"
                  variant={dateFilterMode === "today" ? "default" : "ghost"}
                  className="rounded-none h-9"
                  onClick={() => {
                    const iso = new Date().toISOString().split("T")[0];
                    setDateFromFilter(iso);
                    setDateToFilter(iso);
                    setDateFilterMode("today");
                  }}
                >
                  Today
                </Button>
              </div>

              <div className="w-full sm:hidden flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant={dateFilterMode === "today" ? "default" : "outline"}
                  onClick={() => {
                    const iso = new Date().toISOString().split("T")[0];
                    setDateFromFilter(iso);
                    setDateToFilter(iso);
                    setDateFilterMode("today");
                  }}
                >
                  Today
                </Button>
                <Button
                  type="button"
                  variant={dateFilterMode === "week" ? "default" : "outline"}
                  onClick={() => {
                    const today = new Date();
                    const weekAgo = new Date();
                    weekAgo.setDate(today.getDate() - 6);
                    setDateFromFilter(weekAgo.toISOString().split("T")[0]);
                    setDateToFilter(today.toISOString().split("T")[0]);
                    setDateFilterMode("week");
                  }}
                >
                  This week
                </Button>
                <Button
                  type="button"
                  variant={dateFilterMode === "all" ? "default" : "outline"}
                  onClick={() => {
                    setDateFromFilter("");
                    setDateToFilter("");
                    setDateFilterMode("all");
                  }}
                >
                  All time
                </Button>
              </div>

              <Button
                variant="secondary"
                onClick={clearFilters}
                className="w-full sm:w-auto h-9"
              >
                Clear
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payables Table */}
      <Card>
        <CardContent className="p-0">
          {filteredPayables.length === 0 && !isLoading ? (
            <div className="text-center py-12">
              <AlertTriangle className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-medium text-foreground mb-2">No payables found</h3>
              <p className="text-muted-foreground">
                {payables.length === 0 
                  ? "No payables available." 
                  : "Try adjusting your search or filter criteria."}
              </p>
            </div>
          ) : (
            <>
              {/* Desktop Table View */}
              <div className="hidden lg:block w-full">
                <div className="w-full overflow-x-auto">
                  <Table className="w-full min-w-[1470px]">
                    <TableHeader>
                      <TableRow className="bg-muted/50">
                        <TableHead className="sticky left-0 z-20 bg-muted text-xs font-medium text-muted-foreground uppercase tracking-wider w-[220px] min-w-[220px]">
                          Type
                        </TableHead>
                        <TableHead className="sticky left-[220px] z-20 bg-muted text-xs font-medium text-muted-foreground uppercase tracking-wider w-[150px] min-w-[150px] shadow-[2px_0_4px_-2px_rgba(0,0,0,0.12)]">
                          Invoice Number
                        </TableHead>
                        <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[180px] min-w-[180px]">
                          Vendor
                        </TableHead>
                        {showFreightPayerColumn && (
                          <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[180px] min-w-[180px]">
                            Client
                          </TableHead>
                        )}
                        <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[120px] min-w-[120px]">
                          Amount
                        </TableHead>
                        <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[120px] min-w-[120px]">
                          Paid
                        </TableHead>
                        <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[120px] min-w-[120px]">
                          Remaining
                        </TableHead>
                        {showFreightPayerColumn && (
                          <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[120px] min-w-[120px]">
                            Freight paid by
                          </TableHead>
                        )}
                        <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[130px] min-w-[130px]">
                          Created By
                        </TableHead>
                        <TableHead className="text-xs font-medium text-muted-foreground uppercase tracking-wider w-[130px] min-w-[130px]">
                          Transaction Date
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {isLoading ? (
                        Array.from({ length: 5 }).map((_, i) => (
                          <TableRow key={i}>
                            <TableCell colSpan={showFreightPayerColumn ? 10 : 8}>
                              <Skeleton className="h-10 w-full" />
                            </TableCell>
                          </TableRow>
                        ))
                      ) : (
                        filteredPayables.map((payable) => {
                          const invoiceNumber =
                            payable.purchase_invoice_number ||
                            payable.sale_invoice_number ||
                            payable.transaction?.purchase_invoice_number ||
                            '-';
                          const isCopied = copiedInvoiceId === invoiceNumber;
                          const { productRemainingAmount, freightAmount, freightPaidAmount, freightRemainingAmount } = getFreightMeta(payable);
                          const freightPayer = decodeFreightPayer(payable);
                          
                          return (
                            <TableRow 
                              key={payable.id}
                              className="group hover:bg-muted/50 cursor-pointer"
                              onClick={() => onView(payable)}
                            >
                              <TableCell className="sticky left-0 z-10 min-w-[220px] whitespace-nowrap bg-background group-hover:bg-muted/50">
                                <Badge 
                                  variant={
                                    payable.type === 'purchase' || payable.type === 'dispatch_purchase' ? 'default' :
                                    payable.type === 'purchase_return' || payable.type === 'dispatch_purchase_return' ? 'destructive' :
                                    payable.type === 'sale_return' || payable.type === 'dispatch_sale_return' ? 'destructive' :
                                    payable.type === 'advance_purchase_payment' ? 'secondary' :
                                    payable.type === 'advance_purchase_inventory' ? 'outline' :
                                    payable.type === 'sale' || payable.type === 'dispatch_sale' ? 'default' :
                                    payable.type === 'advance_sale_inventory' ? 'outline' :
                                    'default'
                                  }
                                  className="text-[10px] px-1.5 py-0.5 max-w-full"
                                >
                                  {payable.type === 'purchase' ? 'Purchase' :
                                   payable.type === 'dispatch_purchase' ? 'Dispatch Purchase' :
                                   payable.type === 'purchase_return' ? 'Vendor Return' :
                                   payable.type === 'dispatch_purchase_return' ? 'Dispatch Vendor Return' :
                                   payable.type === 'sale_return' ? 'Dispatch Return' :
                                   payable.type === 'dispatch_sale_return' ? 'Dispatch Return' :
                                   payable.type === 'advance_purchase_payment' ? 'Advance Payment' :
                                   payable.type === 'advance_purchase_inventory' ? 'Advance Inventory' :
                                   payable.type === 'sale' ? 'Sale' :
                                   payable.type === 'dispatch_sale' ? 'Dispatch Sale' :
                                   payable.type === 'advance_sale_inventory' ? 'Advance Sale' :
                                   payable.type || 'N/A'}
                                </Badge>
                              </TableCell>
                              <TableCell className="sticky left-[220px] z-10 min-w-[150px] whitespace-nowrap overflow-hidden text-ellipsis bg-background group-hover:bg-muted/50 shadow-[2px_0_4px_-2px_rgba(0,0,0,0.12)]">
                                {invoiceNumber !== '-' ? (
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button
                                        onClick={(e) => handleCopyInvoiceNumber(invoiceNumber, e)}
                                        className="flex items-center gap-2 text-sm font-mono hover:text-primary transition-colors group/copy"
                                      >
                                        <span className="truncate max-w-[120px]">{invoiceNumber}</span>
                                        {isCopied ? (
                                          <Check className="h-3 w-3 text-green-600 flex-shrink-0" />
                                        ) : (
                                          <Copy className="h-3 w-3 opacity-0 group-hover/copy:opacity-100 transition-opacity flex-shrink-0" />
                                        )}
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent>
                                      <p>Click to copy invoice number</p>
                                    </TooltipContent>
                                  </Tooltip>
                                ) : (
                                  <span className="text-sm font-mono text-muted-foreground">-</span>
                                )}
                              </TableCell>
                              <TableCell className="text-sm overflow-hidden text-ellipsis">
                                {renderVendorCell(payable)}
                              </TableCell>
                              {showFreightPayerColumn && (
                                <TableCell className="text-sm overflow-hidden text-ellipsis">
                                  {renderClientCell(payable)}
                                </TableCell>
                              )}
                              <TableCell className="whitespace-nowrap text-sm font-medium overflow-hidden text-ellipsis">
                                <div>{formatCurrency(payable.total_amount)}</div>
                                {freightAmount > 0 && (
                                  <div className="text-xs text-muted-foreground">
                                    Freight: {formatCurrency(freightAmount)}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm font-medium text-green-600 overflow-hidden text-ellipsis">
                                <div>{formatCurrency(payable.paid_amount)}</div>
                                {freightAmount > 0 && (
                                  <div className="text-xs text-muted-foreground">
                                    Freight: {formatCurrency(freightPaidAmount)}
                                  </div>
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm font-medium text-orange-600 overflow-hidden text-ellipsis">
                                <div>{formatCurrency(productRemainingAmount)}</div>
                                {freightAmount > 0 && (
                                  <div className="text-xs text-muted-foreground">
                                    Freight: {formatCurrency(freightRemainingAmount)}
                                  </div>
                                )}
                              </TableCell>
                              {showFreightPayerColumn && (
                                <TableCell className="whitespace-nowrap text-sm overflow-hidden text-ellipsis">
                                  {freightPayer ? (
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <span className="font-medium">{getFreightPayerLabel(freightPayer)}</span>
                                      </TooltipTrigger>
                                      <TooltipContent>
                                        <p>{getFreightPayerDescription(freightPayer)}</p>
                                        {freightPayer === "company" && payable.freight_source_account_name && (
                                          <p className="text-muted-foreground mt-1">
                                            Account: {payable.freight_source_account_name}
                                          </p>
                                        )}
                                      </TooltipContent>
                                    </Tooltip>
                                  ) : (
                                    <span className="text-muted-foreground">—</span>
                                  )}
                                </TableCell>
                              )}
                              <TableCell className="whitespace-nowrap text-sm overflow-hidden text-ellipsis">
                                {payable.user_name || "—"}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-sm text-muted-foreground overflow-hidden text-ellipsis">
                                {formatDate(payable.transaction?.date || payable.created_at)}
                              </TableCell>
                            </TableRow>
                          );
                        })
                      )}
                    </TableBody>
                  </Table>
                </div>
              </div>

              {/* Mobile Card View */}
              <div className="lg:hidden space-y-4 p-4">
                {isLoading ? (
                  Array.from({ length: 3 }).map((_, i) => (
                    <Card key={i}>
                      <CardContent className="p-4">
                        <Skeleton className="h-20 w-full" />
                      </CardContent>
                    </Card>
                  ))
                ) : (
                  filteredPayables.map((payable) => {
                    const { productRemainingAmount, freightAmount, freightPaidAmount, freightRemainingAmount } = getFreightMeta(payable);
                    const freightPayer = decodeFreightPayer(payable);
                    return (
                    <Card key={payable.id}>
                      <CardContent className="p-4 space-y-3">
                        <div className="flex items-start justify-between">
                          <div className="space-y-1 flex-1">
                            <div className="flex items-center justify-between gap-2">
                              <Badge 
                                variant={
                                  payable.type === 'purchase' || payable.type === 'dispatch_purchase' ? 'default' :
                                  payable.type === 'purchase_return' || payable.type === 'dispatch_purchase_return' ? 'destructive' :
                                  payable.type === 'sale_return' || payable.type === 'dispatch_sale_return' ? 'destructive' :
                                  payable.type === 'advance_purchase_payment' ? 'secondary' :
                                  payable.type === 'advance_purchase_inventory' ? 'outline' :
                                  payable.type === 'sale' || payable.type === 'dispatch_sale' ? 'default' :
                                  payable.type === 'advance_sale_inventory' ? 'outline' :
                                  'default'
                                }
                                className="text-[10px] px-1.5 py-0.5"
                              >
                                {payable.type === 'purchase' ? 'Purchase' :
                                 payable.type === 'dispatch_purchase' ? 'Dispatch Purchase' :
                                 payable.type === 'purchase_return' ? 'Vendor Return' :
                                 payable.type === 'dispatch_purchase_return' ? 'Dispatch Vendor Return' :
                                 payable.type === 'sale_return' ? 'Dispatch Return' :
                                 payable.type === 'dispatch_sale_return' ? 'Dispatch Return' :
                                 payable.type === 'advance_purchase_payment' ? 'Advance Payment' :
                                 payable.type === 'advance_purchase_inventory' ? 'Advance Inventory' :
                                 payable.type === 'sale' ? 'Sale' :
                                 payable.type === 'dispatch_sale' ? 'Dispatch Sale' :
                                 payable.type === 'advance_sale_inventory' ? 'Advance Sale' :
                                 payable.type || 'N/A'}
                              </Badge>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => onView(payable)}
                                className="h-8 w-8 p-0"
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </div>
                            <div className="flex items-center gap-2">
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      const invoiceNumber =
                                        payable.purchase_invoice_number ||
                                        payable.sale_invoice_number ||
                                        payable.transaction?.purchase_invoice_number;
                                      if (invoiceNumber) {
                                        handleCopyInvoiceNumber(invoiceNumber, e);
                                      }
                                    }}
                                    className="flex items-center gap-2 text-sm font-mono text-muted-foreground hover:text-primary transition-colors group"
                                  >
                                    <span>{payable.purchase_invoice_number || payable.sale_invoice_number || payable.transaction?.purchase_invoice_number || 'No Invoice Number'}</span>
                                    {payable.purchase_invoice_number || payable.sale_invoice_number || payable.transaction?.purchase_invoice_number ? (
                                      copiedInvoiceId === (payable.purchase_invoice_number || payable.sale_invoice_number || payable.transaction?.purchase_invoice_number) ? (
                                        <Check className="h-3 w-3 text-green-600" />
                                      ) : (
                                        <Copy className="h-3 w-3 opacity-0 group-hover:opacity-100 transition-opacity" />
                                      )
                                    ) : null}
                                  </button>
                                </TooltipTrigger>
                                {(payable.purchase_invoice_number || payable.sale_invoice_number || payable.transaction?.purchase_invoice_number) && (
                                  <TooltipContent>
                                    <p>Click to copy invoice number</p>
                                  </TooltipContent>
                                )}
                              </Tooltip>
                            </div>
                            <div className="text-sm space-y-0.5">
                              <div>
                                <span className="text-muted-foreground">Vendor: </span>
                                {renderVendorCell(payable)}
                              </div>
                              {showFreightPayerColumn && (
                                <div>
                                  <span className="text-muted-foreground">Client: </span>
                                  {renderClientCell(payable)}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-2 text-sm">
                          <div>
                            <p className="text-muted-foreground">Amount</p>
                            <p className="font-medium">{formatCurrency(payable.total_amount)}</p>
                            {freightAmount > 0 && (
                              <p className="text-xs text-muted-foreground">Freight: {formatCurrency(freightAmount)}</p>
                            )}
                          </div>
                          <div>
                            <p className="text-muted-foreground">Paid</p>
                            <p className="font-medium text-green-600">{formatCurrency(payable.paid_amount)}</p>
                            {freightAmount > 0 && (
                              <p className="text-xs text-muted-foreground">Freight: {formatCurrency(freightPaidAmount)}</p>
                            )}
                          </div>
                          <div>
                            <p className="text-muted-foreground">Remaining</p>
                            <p className="font-medium text-orange-600">{formatCurrency(productRemainingAmount)}</p>
                            {freightAmount > 0 && (
                              <p className="text-xs text-muted-foreground">Freight: {formatCurrency(freightRemainingAmount)}</p>
                            )}
                          </div>
                          {showFreightPayerColumn && (
                            <div className="col-span-2">
                              <p className="text-muted-foreground">Freight paid by</p>
                              <p className="font-medium">{getFreightPayerLabel(freightPayer)}</p>
                              {freightPayer === "company" && payable.freight_source_account_name && (
                                <p className="text-xs text-muted-foreground">{payable.freight_source_account_name}</p>
                              )}
                            </div>
                          )}
                          <div className="col-span-2">
                            <p className="text-muted-foreground">Created By</p>
                            <p className="font-medium">{payable.user_name || "—"}</p>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  )})
                )}
              </div>
            </>
          )}
        </CardContent>
      </Card>
      </div>
    </TooltipProvider>
  );
}


