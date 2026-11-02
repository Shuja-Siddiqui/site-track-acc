import { useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { insertTransactionSchema, type InsertTransaction } from "@shared/schema";
import { MODE_OF_PAYMENT_OPTIONS } from "@/types/transactions";
import { useAuth } from "@/contexts/auth-context";
import { shouldMaskAccountBalances } from "@/lib/role-access";
import { Loader2, DollarSign, Check, ChevronsUpDown, Building2, User } from "lucide-react";
import { cn } from "@/lib/utils";

interface CreatePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

type SelectionType = 'vendor' | 'client' | null;

interface VendorOrClient {
  id: string;
  name: string;
  balance: number | string;
  type: 'vendor' | 'client';
}

export function CreatePaymentModal({ isOpen, onClose, onSuccess }: CreatePaymentModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const maskAccountBalances = shouldMaskAccountBalances(user?.role);
  const today = new Date().toISOString().split('T')[0];
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [pendingPaymentData, setPendingPaymentData] = useState<InsertTransaction | null>(null);
  const [pendingEntity, setPendingEntity] = useState<VendorOrClient | null>(null);
  const [pendingSourceAccount, setPendingSourceAccount] = useState<any>(null);
  const [selectionType, setSelectionType] = useState<SelectionType>(null);
  const [comboboxOpen, setComboboxOpen] = useState(false);
  /** Vendor payment destination: warehouse or a specific AR site */
  const [paymentDestination, setPaymentDestination] = useState<string>("");
  const [destinationOpen, setDestinationOpen] = useState(false);
  /** When true, vendor payment clears unpaid freight on invoices before goods. */
  const [clearFreightFirst, setClearFreightFirst] = useState(false);

  // Fetch related data for dropdowns
  const { data: accountsResponse } = useQuery({
    queryKey: ['/api/accounts'],
    queryFn: () => apiRequest('GET', '/api/accounts'),
  });
  
  const accounts = accountsResponse?.data || [];

  const { data: accountPayablesResponse } = useQuery({
    queryKey: ['/api/account-payables'],
    queryFn: () => apiRequest('GET', '/api/account-payables'),
  });
  const accountPayables = accountPayablesResponse?.data || [];

  const { data: accountReceivablesResponse } = useQuery({
    queryKey: ['/api/account-receivables'],
    queryFn: () => apiRequest('GET', '/api/account-receivables'),
  });
  const accountReceivables = accountReceivablesResponse?.data || [];

  // Filter vendors (positive balance) and clients (negative balance)
  const vendors: VendorOrClient[] = (accountPayables || [])
    .filter((ap: any) => {
      const balance = typeof ap.balance === 'string' ? parseFloat(ap.balance) : (ap.balance || 0);
      return balance > 0;
    })
    .map((ap: any) => ({
      id: ap.id,
      name: ap.name,
      balance: ap.balance,
      type: 'vendor' as const,
    }));

  const clients: VendorOrClient[] = (accountReceivables || [])
    .filter((ar: any) => {
      const balance = typeof ar.balance === 'string' ? parseFloat(ar.balance) : (ar.balance || 0);
      return balance < 0;
    })
    .map((ar: any) => ({
      id: ar.id,
      name: ar.name,
      balance: ar.balance,
      type: 'client' as const,
    }));

  const allOptions: VendorOrClient[] = [...vendors, ...clients];

  const form = useForm<InsertTransaction>({
    resolver: zodResolver(insertTransactionSchema),
    defaultValues: {
      type: "pay_able",
      total_amount: "",
      description: "",
      mode_of_payment: "cash",
      date: new Date().toISOString().split('T')[0],
      account_payable_id: "",
      account_receivable_id: "",
      source_account_id: "",
    },
  });

  const selectedEntityId = form.watch(selectionType === 'vendor' ? 'account_payable_id' : 'account_receivable_id');
  const selectedEntity = allOptions.find(opt => opt.id === selectedEntityId);
  const selectedVendorId =
    selectionType === "vendor" ? form.watch("account_payable_id") || "" : "";

  const { data: paymentBucketsResponse } = useQuery({
    queryKey: ["/api/account-payables", selectedVendorId, "payment-buckets"],
    queryFn: () =>
      apiRequest("GET", `/api/account-payables/${selectedVendorId}/payment-buckets`),
    enabled: !!selectedVendorId && isOpen,
  });

  const paymentBuckets = paymentBucketsResponse?.data as
    | {
        total: number;
        warehouse: { balance: number };
        sites: Array<{
          account_receivable_id: string;
          name: string;
          balance: number;
        }>;
      }
    | undefined;

  const destinationOptions = useMemo(() => {
    if (!paymentBuckets) return [] as Array<{ key: string; label: string; balance: number }>;
    const opts: Array<{ key: string; label: string; balance: number }> = [];
    if ((paymentBuckets.warehouse?.balance || 0) > 0.00001) {
      opts.push({
        key: "warehouse",
        label: "Warehouse",
        balance: paymentBuckets.warehouse.balance,
      });
    }
    for (const site of paymentBuckets.sites || []) {
      if ((site.balance || 0) > 0.00001) {
        opts.push({
          key: `site:${site.account_receivable_id}`,
          label: site.name,
          balance: site.balance,
        });
      }
    }
    return opts;
  }, [paymentBuckets]);

  const selectedDestination = destinationOptions.find((o) => o.key === paymentDestination);

  // Open vendor bills — used to show unpaid freight and allocation choice
  const { data: vendorBillsResponse } = useQuery({
    queryKey: ["/api/transactions", "payment-freight", selectedVendorId],
    queryFn: () =>
      apiRequest(
        "GET",
        `/api/transactions?account_payable_id=${selectedVendorId}&type=purchase,advance_purchase_inventory,dispatch_purchase`
      ),
    enabled: !!selectedVendorId && isOpen,
  });

  const unpaidFreightOnVendor = useMemo(() => {
    if (!paymentDestination) return 0;
    const rows = (vendorBillsResponse?.data || []).filter((tx: any) => {
      if (paymentDestination === "warehouse") {
        return !tx.account_receivable_id && (tx.stock_destination || "warehouse") === "warehouse";
      }
      if (paymentDestination.startsWith("site:")) {
        const arId = paymentDestination.slice("site:".length);
        return String(tx.account_receivable_id || "") === arId;
      }
      return false;
    });
    return rows.reduce((sum: number, tx: any) => {
      const remaining = Number(tx.remaining_payment ?? 0) || 0;
      if (remaining <= 0) return sum;
      if (tx.freight_paid === true) return sum;
      // Prefer freight_remaining (cleared independently of freight_amount for TB)
      if (tx.freight_remaining != null && tx.freight_remaining !== "") {
        return sum + Math.max(0, Number(tx.freight_remaining) || 0);
      }
      const freight = Number(tx.freight_amount ?? 0) || 0;
      if (freight <= 0) return sum;
      return sum + Math.min(freight, remaining);
    }, 0);
  }, [vendorBillsResponse, paymentDestination]);

  const createPaymentMutation = useMutation({
    mutationFn: async (payload: {
      data: InsertTransaction;
      clearFreightFirst: boolean;
    }) => {
      const processedData = {
        ...payload.data,
        date: payload.data.date ? new Date(payload.data.date).toISOString() : undefined,
        clear_freight_first: payload.clearFreightFirst,
      };
      
      const foreignKeyFields = [
        'account_payable_id', 'account_receivable_id', 'purchaser_id', 
        'source_account_id', 'destination_account_id'
      ];
      
      foreignKeyFields.forEach(field => {
        if ((processedData as any)[field] === '') {
          (processedData as any)[field] = null;
        }
      });

      return apiRequest('POST', '/api/transactions', processedData);
    },
    onSuccess: () => {
      toast({
        title: "Success",
        description: "Payment created successfully",
      });
      
      queryClient.invalidateQueries({ queryKey: ['/api/transactions'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transactions/payments'] });
      queryClient.invalidateQueries({ queryKey: ['/api/accounts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-payables'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-receivables'] });
      
      form.reset({
        type: "pay_able",
        total_amount: "",
        description: "",
        mode_of_payment: "cash",
        date: new Date().toISOString().split('T')[0],
        account_payable_id: "",
        account_receivable_id: "",
        source_account_id: "",
        stock_destination: "warehouse",
      });
      setClearFreightFirst(false);
      setPaymentDestination("");
      setIsConfirmOpen(false);
      setPendingPaymentData(null);
      setPendingEntity(null);
      setPendingSourceAccount(null);
      setSelectionType(null);
      onClose();
      
      if (onSuccess) {
        onSuccess();
      }
    },
    onError: (error: any) => {
      console.error('Error creating payment:', error);
      toast({
        title: "Error",
        description: error?.response?.data?.message || error?.message || "Failed to create payment",
        variant: "destructive",
      });
    },
  });

  const handleConfirmPayment = () => {
    if (pendingPaymentData) {
      createPaymentMutation.mutate({
        data: pendingPaymentData,
        clearFreightFirst:
          selectionType === "vendor" && unpaidFreightOnVendor > 0
            ? clearFreightFirst
            : false,
      });
    }
  };

  const onSubmit = (data: InsertTransaction) => {
    // Validation
    if (!selectionType || (!data.account_payable_id && !data.account_receivable_id)) {
      toast({
        title: "Validation Error",
        description: "Please select a vendor or client",
        variant: "destructive",
      });
      return;
    }

    if (selectionType === "vendor" && !paymentDestination) {
      toast({
        title: "Validation Error",
        description: "Please select Warehouse or an AR site to pay for",
        variant: "destructive",
      });
      return;
    }

    if (!data.source_account_id) {
      toast({
        title: "Validation Error",
        description: "Please select a source account",
        variant: "destructive",
      });
      return;
    }

    if (!data.total_amount || parseFloat(data.total_amount) <= 0) {
      toast({
        title: "Validation Error",
        description: "Please enter a valid payment amount",
        variant: "destructive",
      });
      return;
    }

    // Frontend balance check: prevent payment greater than selected source account balance
    // Skip for accountant — cash/bank balances are masked and must not be inferred via this check
    if (!maskAccountBalances && data.source_account_id) {
      const sourceAccount = accounts.find((acc: any) => acc.id === data.source_account_id);
      const sourceBalance = sourceAccount ? parseFloat(String(sourceAccount.balance ?? 0)) : 0;
      const paymentAmount = parseFloat(data.total_amount);

      if (paymentAmount > sourceBalance) {
        toast({
          title: "Validation Error",
          description: "Transaction can't happen as selected account balance is low",
          variant: "destructive",
        });

        form.setError('total_amount', {
          type: 'manual',
          message: "Transaction can't happen as selected account balance is low",
        });

        return;
      }
    }

    const selectedEntity = allOptions.find(opt => 
      opt.id === (selectionType === 'vendor' ? data.account_payable_id : data.account_receivable_id)
    );

    if (!selectedEntity) {
      toast({
        title: "Validation Error",
        description: "Selected entity not found",
        variant: "destructive",
      });
      return;
    }

    const entityName = selectedEntity.name;
    const paymentAmount = parseFloat(data.total_amount);

    const isWarehouseDest = selectionType === "vendor" && paymentDestination === "warehouse";
    const siteArId =
      selectionType === "vendor" && paymentDestination.startsWith("site:")
        ? paymentDestination.slice("site:".length)
        : "";

    // Vendor payments use destination bucket balance; clients use master AR credit
    const currentBalance =
      selectionType === "vendor"
        ? selectedDestination?.balance ?? 0
        : typeof selectedEntity.balance === "string"
          ? parseFloat(selectedEntity.balance)
          : selectedEntity.balance || 0;

    if (selectionType === "vendor" && paymentAmount - currentBalance > 0.00001) {
      toast({
        title: "Validation Error",
        description: "Payment exceeds the selected destination balance",
        variant: "destructive",
      });
      form.setError("total_amount", {
        type: "manual",
        message: "Amount cannot exceed destination balance",
      });
      return;
    }

    // Calculate remaining payment after this payment
    let remainingAfterPayment: number;
    if (selectionType === 'vendor') {
      // For vendors: balance decreases (what you owe decreases)
      remainingAfterPayment = currentBalance - paymentAmount;
    } else {
      // For clients: balance increases (becomes less negative)
      remainingAfterPayment = currentBalance + paymentAmount;
    }

    // Auto-append note to description
    const destLabel =
      selectionType === "vendor"
        ? isWarehouseDest
          ? "Warehouse"
          : selectedDestination?.label || "Site"
        : null;
    const entityTypeLabel = selectionType === 'vendor' ? 'Account Payable' : 'Account Receivable';
    const noteText =
      selectionType === "vendor"
        ? `Note: ${entityName} (${entityTypeLabel} / ${destLabel}) balance at time of payment is: ${formatCurrency(currentBalance)}`
        : `Note: ${entityName} (${entityTypeLabel}) balance at time of payment is: ${formatCurrency(currentBalance)}`;
    const existingDescription = data.description?.trim() || '';
    const finalDescription = existingDescription 
      ? `${existingDescription}\n${noteText}`
      : noteText;

    // Determine transaction type
    const transactionType = selectionType === 'vendor' ? 'pay_able' : 'pay_able_client';

    // Create payment data
    const paymentData: InsertTransaction = {
      ...data,
      type: transactionType,
      total_amount: currentBalance.toFixed(2),
      paid_amount: paymentAmount.toFixed(2),
      remaining_payment: remainingAfterPayment.toFixed(2),
      user_id: user?.id || undefined,
      description: finalDescription,
      account_payable_id: selectionType === 'vendor' ? data.account_payable_id : null,
      account_receivable_id:
        selectionType === "client"
          ? data.account_receivable_id
          : siteArId || null,
      stock_destination:
        selectionType === "vendor"
          ? isWarehouseDest
            ? "warehouse"
            : "client"
          : undefined,
    };

    const sourceAccount = accounts.find((acc: any) => acc.id === data.source_account_id);

    setPendingPaymentData(paymentData);
    setPendingEntity(selectedEntity);
    setPendingSourceAccount(sourceAccount);
    setIsConfirmOpen(true);
  };

  const formatCurrency = (amount: number | string | null) => {
    if (amount === null || amount === undefined) return '₨0.00';
    const numAmount = typeof amount === 'string' ? parseFloat(amount) : amount;
    if (isNaN(numAmount)) return '₨0.00';
    return new Intl.NumberFormat('en-PK', {
      style: 'currency',
      currency: 'PKR',
      minimumFractionDigits: 2,
    }).format(numAmount);
  };

  const handleEntitySelect = (entity: VendorOrClient) => {
    setSelectionType(entity.type);
    setComboboxOpen(false);
    setClearFreightFirst(false);
    setPaymentDestination("");
    
    if (entity.type === 'vendor') {
      form.setValue('account_payable_id', entity.id);
      form.setValue('account_receivable_id', '');
      form.setValue('stock_destination', 'warehouse');
      form.setValue('type', 'pay_able');
    } else {
      form.setValue('account_receivable_id', entity.id);
      form.setValue('account_payable_id', '');
      form.setValue('type', 'pay_able_client');
    }
  };

  const selectedEntityBalance = selectedEntity 
    ? (typeof selectedEntity.balance === 'string' ? parseFloat(selectedEntity.balance) : selectedEntity.balance)
    : 0;

  const displayedBalance =
    selectionType === "vendor"
      ? selectedDestination
        ? selectedDestination.balance
        : selectedEntityBalance
      : selectedEntityBalance;

  return (
    <>
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto p-3 sm:p-4">
        <DialogHeader className="pb-1">
          <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl">
            <DollarSign className="h-5 w-5" />
            Create Payment
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="date"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Date <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input type="date" max={today} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="mode_of_payment"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Mode of payment <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value || "cash"}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select payment mode" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {MODE_OF_PAYMENT_OPTIONS.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name={selectionType === 'vendor' ? 'account_payable_id' : 'account_receivable_id'}
              render={() => (
                <FormItem className="flex flex-col space-y-1">
                  <FormLabel>
                    Vendor / Client <span className="text-destructive">*</span>
                  </FormLabel>
                  <Popover open={comboboxOpen} onOpenChange={setComboboxOpen}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          className={cn(
                            "w-full justify-between h-9",
                            !selectedEntityId && "text-muted-foreground"
                          )}
                        >
                          {selectedEntity
                            ? `${selectedEntity.name} (${selectedEntity.type === 'vendor' ? 'Vendor' : 'Client'})`
                            : "Select vendor or client..."}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Search vendors or clients..." />
                        <CommandList>
                          <CommandEmpty>No vendors or clients found.</CommandEmpty>
                          {vendors.length > 0 && (
                            <CommandGroup heading="Vendors">
                              {vendors.map((vendor) => (
                                <CommandItem
                                  key={vendor.id}
                                  value={`${vendor.name} ${vendor.id}`}
                                  onSelect={() => handleEntitySelect(vendor)}
                                >
                                  <Check
                                    className={cn(
                                      "mr-2 h-4 w-4",
                                      selectedEntityId === vendor.id ? "opacity-100" : "opacity-0"
                                    )}
                                  />
                                  <Building2 className="mr-2 h-4 w-4 text-blue-500" />
                                  <div className="flex-1 min-w-0">
                                    <div className="font-medium truncate">{vendor.name}</div>
                                    <div className="text-xs text-muted-foreground">
                                      {formatCurrency(vendor.balance)}
                                    </div>
                                  </div>
                                </CommandItem>
                              ))}
                            </CommandGroup>
                          )}
                          {clients.length > 0 && (
                            <>
                              {vendors.length > 0 && <div className="h-px bg-border my-1" />}
                              <CommandGroup heading="Clients">
                                {clients.map((client) => (
                                  <CommandItem
                                    key={client.id}
                                    value={`${client.name} ${client.id}`}
                                    onSelect={() => handleEntitySelect(client)}
                                  >
                                    <Check
                                      className={cn(
                                        "mr-2 h-4 w-4",
                                        selectedEntityId === client.id ? "opacity-100" : "opacity-0"
                                      )}
                                    />
                                    <User className="mr-2 h-4 w-4 text-green-500" />
                                    <div className="flex-1 min-w-0">
                                      <div className="font-medium truncate">{client.name}</div>
                                      <div className="text-xs text-muted-foreground">
                                        {formatCurrency(client.balance)}
                                      </div>
                                    </div>
                                  </CommandItem>
                                ))}
                              </CommandGroup>
                            </>
                          )}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {selectedEntity && selectionType === "client" && (
                    <p className="text-xs text-muted-foreground">
                      Balance:{" "}
                      <span
                        className={cn(
                          "font-semibold",
                          selectedEntityBalance < 0
                            ? "text-orange-600"
                            : "text-green-600"
                        )}
                      >
                        {formatCurrency(selectedEntityBalance)}
                      </span>
                    </p>
                  )}
                  {selectedEntity && selectionType === "vendor" && (
                    <p className="text-xs text-muted-foreground">
                      Vendor total:{" "}
                      <span className="font-semibold text-orange-600">
                        {formatCurrency(paymentBuckets?.total ?? selectedEntityBalance)}
                      </span>
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />

            {selectionType === "vendor" && selectedVendorId && (
              <div className="space-y-1">
                <label className="text-sm font-medium">
                  Pay for <span className="text-destructive">*</span>
                </label>
                <Popover open={destinationOpen} onOpenChange={setDestinationOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      type="button"
                      variant="outline"
                      role="combobox"
                      className={cn(
                        "w-full justify-between h-9 font-normal",
                        !paymentDestination && "text-muted-foreground"
                      )}
                    >
                      {selectedDestination
                        ? `${selectedDestination.label} — ${formatCurrency(selectedDestination.balance)}`
                        : destinationOptions.length === 0
                          ? "No open warehouse/site balances"
                          : "Select warehouse or AR site..."}
                      <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    className="w-[var(--radix-popover-trigger-width)] p-0"
                    align="start"
                  >
                    <Command>
                      <CommandInput placeholder="Search destination..." />
                      <CommandList>
                        <CommandEmpty>No destination found.</CommandEmpty>
                        <CommandGroup>
                          {destinationOptions.map((opt) => (
                            <CommandItem
                              key={opt.key}
                              value={`${opt.label} ${opt.key}`}
                              onSelect={() => {
                                setPaymentDestination(opt.key);
                                setClearFreightFirst(false);
                                setDestinationOpen(false);
                                if (opt.key === "warehouse") {
                                  form.setValue("stock_destination", "warehouse");
                                  form.setValue("account_receivable_id", "");
                                } else if (opt.key.startsWith("site:")) {
                                  form.setValue("stock_destination", "client");
                                  form.setValue(
                                    "account_receivable_id",
                                    opt.key.slice("site:".length)
                                  );
                                }
                              }}
                            >
                              <Check
                                className={cn(
                                  "mr-2 h-4 w-4",
                                  paymentDestination === opt.key
                                    ? "opacity-100"
                                    : "opacity-0"
                                )}
                              />
                              <div className="flex-1 min-w-0">
                                <div className="font-medium truncate">{opt.label}</div>
                                <div className="text-xs text-muted-foreground">
                                  {formatCurrency(opt.balance)}
                                </div>
                              </div>
                            </CommandItem>
                          ))}
                        </CommandGroup>
                      </CommandList>
                    </Command>
                  </PopoverContent>
                </Popover>
                {selectedDestination && (
                  <p className="text-xs text-muted-foreground">
                    Destination balance:{" "}
                    <span className="font-semibold text-orange-600">
                      {formatCurrency(displayedBalance)}
                    </span>
                  </p>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="source_account_id"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Pay from <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value || ""}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select account" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {accounts
                          .filter((acc: any) => acc.status === 'active')
                          .map((acc: any) => (
                            <SelectItem key={acc.id} value={acc.id}>
                              {maskAccountBalances
                                ? acc.name
                                : `${acc.name} — ${formatCurrency(acc.balance)}`}
                            </SelectItem>
                          ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="total_amount"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Amount <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        {...field}
                        onChange={(e) => {
                          let value = e.target.value;
                          value = value.replace(/[^0-9.]/g, '');
                          const parts = value.split('.');
                          if (parts.length > 2) {
                            value = `${parts[0]}.${parts.slice(1).join('')}`;
                          }
                          if (value.length > 1 && value.startsWith('0') && !value.startsWith('0.')) {
                            value = value.replace(/^0+/, '');
                          }
                          field.onChange(value);
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="description"
              render={({ field }) => (
                <FormItem className="space-y-1">
                  <FormLabel>Description</FormLabel>
                  <FormControl>
                    <Input placeholder="Optional" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            {selectionType === "vendor" &&
              selectedVendorId &&
              paymentDestination &&
              unpaidFreightOnVendor > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50/80 dark:bg-amber-950/20 dark:border-amber-900 px-3 py-2 space-y-2">
                <div className="flex justify-between gap-2 text-sm text-amber-900 dark:text-amber-100">
                  <span className="font-medium">Unpaid freight on this destination</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(unpaidFreightOnVendor)}
                  </span>
                </div>
                <label className="flex items-start gap-2 text-sm cursor-pointer">
                  <Checkbox
                    checked={clearFreightFirst}
                    onCheckedChange={(v) => setClearFreightFirst(v === true)}
                    className="mt-0.5"
                  />
                  <span>
                    <span className="font-medium">Clear unpaid freight first</span>
                    <span className="block text-xs text-muted-foreground mt-0.5">
                      On: payment settles freight on oldest bills in this destination, then goods.
                      Off: payment goes to goods first (leave freight unpaid).
                    </span>
                  </span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={createPaymentMutation.isPending}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createPaymentMutation.isPending}
                className="w-full sm:w-auto"
              >
                {createPaymentMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  "Create Payment"
                )}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>

    {/* Confirmation Modal */}
    <Dialog open={isConfirmOpen} onOpenChange={(open) => {
      if (!open) {
        setIsConfirmOpen(false);
        setPendingPaymentData(null);
        setPendingEntity(null);
        setPendingSourceAccount(null);
        setSelectionType(null);
        form.reset({
          type: "pay_able",
          total_amount: "",
          description: "",
          mode_of_payment: "cash",
          date: new Date().toISOString().split('T')[0],
          account_payable_id: "",
          account_receivable_id: "",
          source_account_id: "",
        });
      }
    }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Confirm Payment</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Are you sure you want to create this payment?
          </p>

          {pendingPaymentData && pendingEntity && (
            <div className="space-y-4">
              <div className="space-y-2 text-sm border-b pb-4">
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">
                    {pendingEntity.type === 'vendor' ? 'Account Payable (Vendor)' : 'Account Receivable (Client)'}:
                  </span>
                  <span className="font-semibold">{pendingEntity.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">Pending Balance:</span>
                  <span className="font-semibold text-orange-600">
                    {formatCurrency(parseFloat(pendingPaymentData.total_amount || '0'))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">Paid Amount:</span>
                  <span className="font-semibold text-green-600">
                    {formatCurrency(parseFloat(pendingPaymentData.paid_amount || '0'))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">Remaining:</span>
                  <span className="font-semibold text-orange-600">
                    {formatCurrency(parseFloat(pendingPaymentData.remaining_payment || '0'))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">From Account:</span>
                  <span className="font-semibold">{pendingSourceAccount?.name || '-'}</span>
                </div>
                {pendingPaymentData.date && (
                  <div className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Date:</span>
                    <span className="font-semibold">
                      {new Date(pendingPaymentData.date).toLocaleDateString('en-PK')}
                    </span>
                  </div>
                )}
                {pendingPaymentData.mode_of_payment && (
                  <div className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Payment Mode:</span>
                    <span className="font-semibold capitalize">
                      {pendingPaymentData.mode_of_payment.replace('_', ' ')}
                    </span>
                  </div>
                )}
                {selectionType === "vendor" && unpaidFreightOnVendor > 0 && (
                  <div className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Freight first:</span>
                    <span className="font-semibold">
                      {clearFreightFirst ? "Yes — freight then goods" : "No — goods first"}
                    </span>
                  </div>
                )}
              </div>

              {pendingPaymentData.description && (
                <div className="border-t pt-4">
                  <p className="text-sm font-medium text-muted-foreground mb-2">Description:</p>
                  <p className="text-sm whitespace-pre-wrap">{pendingPaymentData.description}</p>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-4 border-t">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsConfirmOpen(false);
                setPendingPaymentData(null);
                setPendingEntity(null);
                setPendingSourceAccount(null);
                setSelectionType(null);
                form.reset({
                  type: "pay_able",
                  total_amount: "",
                  description: "",
                  mode_of_payment: "cash",
                  date: new Date().toISOString().split('T')[0],
                  account_payable_id: "",
                  account_receivable_id: "",
                  source_account_id: "",
                });
              }}
              disabled={createPaymentMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmPayment}
              disabled={createPaymentMutation.isPending}
              className="flex items-center gap-2"
            >
              {createPaymentMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirm Payment</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
