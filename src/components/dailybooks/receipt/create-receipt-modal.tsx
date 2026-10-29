import { useEffect, useMemo, useState } from "react";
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
import { Loader2, DollarSign, Check, ChevronsUpDown, Building2, User } from "lucide-react";
import { cn } from "@/lib/utils";

interface CreateReceiptModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

type SelectionType = 'client' | 'vendor' | null;

interface ClientOrVendor {
  id: string;
  name: string;
  balance: number | string;
  type: 'client' | 'vendor';
}

export function CreateReceiptModal({ isOpen, onClose, onSuccess }: CreateReceiptModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const today = new Date().toISOString().split('T')[0];
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [pendingReceiptData, setPendingReceiptData] = useState<InsertTransaction | null>(null);
  const [pendingEntity, setPendingEntity] = useState<ClientOrVendor | null>(null);
  const [pendingDestinationAccount, setPendingDestinationAccount] = useState<any>(null);
  const [selectionType, setSelectionType] = useState<SelectionType>(null);
  const [comboboxOpen, setComboboxOpen] = useState(false);
  const [clientAgencyFilter, setClientAgencyFilter] = useState<string>("");
  /** When true, client receipt clears unpaid freight on invoices before goods. */
  const [clearFreightFirst, setClearFreightFirst] = useState(false);

  // Tear down nested portals before Dialog unmounts — avoids Radix removeChild / focus crashes.
  useEffect(() => {
    if (!isOpen) {
      setComboboxOpen(false);
      setIsConfirmOpen(false);
      setPendingReceiptData(null);
      setPendingEntity(null);
      setPendingDestinationAccount(null);
      setClearFreightFirst(false);
    }
  }, [isOpen]);

  const handleDialogOpenChange = (open: boolean) => {
    if (open) return;
    setComboboxOpen(false);
    setIsConfirmOpen(false);
    onClose();
  };

  // Prefetch while page is open (modal stays mounted) so Client/Vendor is ready on open.
  // First AR hit after a cold DB pool can take several seconds — show loading, don't look empty.
  const { data: accountsResponse } = useQuery({
    queryKey: ['/api/accounts'],
    queryFn: () => apiRequest('GET', '/api/accounts'),
  });
  
  const accounts = accountsResponse?.data || [];

  const {
    data: accountReceivablesResponse,
    isLoading: arLoading,
  } = useQuery({
    queryKey: ['/api/account-receivables'],
    queryFn: () => apiRequest('GET', '/api/account-receivables'),
  });
  const accountReceivables = accountReceivablesResponse?.data || [];

  const { data: agenciesResponse } = useQuery({
    queryKey: ['/api/agencies', 'receipt'],
    queryFn: () => apiRequest('GET', '/api/agencies?status=active'),
  });
  const agencies = agenciesResponse?.data || [];

  const { data: companiesResponse } = useQuery({
    queryKey: ['/api/companies', 'receipt'],
    queryFn: () => apiRequest('GET', '/api/companies'),
  });
  const companies: { id: string; company_name: string }[] =
    companiesResponse?.data || companiesResponse || [];

  const {
    data: accountPayablesResponse,
    isLoading: apLoading,
  } = useQuery({
    queryKey: ['/api/account-payables'],
    queryFn: () => apiRequest('GET', '/api/account-payables'),
  });
  const accountPayables = accountPayablesResponse?.data || [];

  // isLoading only — keep prior options visible during background refetch
  const entityOptionsLoading = arLoading || apLoading;

  // Filter clients (positive balance) and vendors (negative balance)
  const clients: ClientOrVendor[] = useMemo(
    () =>
      (accountReceivables || [])
        .filter((ar: any) => {
          if (clientAgencyFilter && ar.agency_id !== clientAgencyFilter) {
            return false;
          }
          const balance =
            typeof ar.balance === 'string' ? parseFloat(ar.balance) : ar.balance || 0;
          return balance > 0;
        })
        .map((ar: any) => ({
          id: ar.id,
          name: ar.name,
          balance: ar.balance,
          type: 'client' as const,
        })),
    [accountReceivables, clientAgencyFilter]
  );

  const vendors: ClientOrVendor[] = useMemo(
    () =>
      (accountPayables || [])
        .filter((ap: any) => {
          const balance =
            typeof ap.balance === 'string' ? parseFloat(ap.balance) : ap.balance || 0;
          return balance < 0;
        })
        .map((ap: any) => ({
          id: ap.id,
          name: ap.name,
          balance: ap.balance,
          type: 'vendor' as const,
        })),
    [accountPayables]
  );

  const allOptions: ClientOrVendor[] = useMemo(
    () => [...clients, ...vendors],
    [clients, vendors]
  );

  const form = useForm<InsertTransaction>({
    resolver: zodResolver(insertTransactionSchema),
    defaultValues: {
      type: "receive_able",
      total_amount: "",
      description: "",
      mode_of_payment: "cash",
      date: new Date().toISOString().split('T')[0],
      account_receivable_id: "",
      account_payable_id: "",
      destination_account_id: "",
      company_id: "",
    },
  });

  const selectedEntityId = form.watch(selectionType === 'client' ? 'account_receivable_id' : 'account_payable_id');
  const selectedEntity = allOptions.find(opt => opt.id === selectedEntityId);

  const createReceiptMutation = useMutation({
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
        'source_account_id', 'destination_account_id', 'company_id'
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
        description: "Receipt created successfully",
      });
      
      queryClient.invalidateQueries({ queryKey: ['/api/transactions'] });
      queryClient.invalidateQueries({ queryKey: ['/api/accounts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-receivables'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-payables'] });
      
      form.reset({
        type: "receive_able",
        total_amount: "",
        description: "",
        mode_of_payment: "cash",
        date: new Date().toISOString().split('T')[0],
        account_receivable_id: "",
        account_payable_id: "",
        destination_account_id: "",
        company_id: "",
      });
      setClearFreightFirst(false);
      setIsConfirmOpen(false);
      setPendingReceiptData(null);
      setPendingEntity(null);
      setPendingDestinationAccount(null);
      setSelectionType(null);
      onClose();
      
      if (onSuccess) {
        onSuccess();
      }
    },
    onError: (error: any) => {
      console.error('Error creating receipt:', error);
      toast({
        title: "Error",
        description: error?.response?.data?.message || error?.message || "Failed to create receipt",
        variant: "destructive",
      });
    },
  });

  const handleConfirmReceipt = () => {
    if (pendingReceiptData) {
      createReceiptMutation.mutate({
        data: pendingReceiptData,
        clearFreightFirst:
          selectionType === "client" && unpaidFreightFromSales > 0
            ? clearFreightFirst
            : false,
      });
    }
  };

  const onSubmit = (data: InsertTransaction) => {
    // Validation
    if (!selectionType || (!data.account_receivable_id && !data.account_payable_id)) {
      toast({
        title: "Validation Error",
        description: "Please select a client or vendor",
        variant: "destructive",
      });
      return;
    }

    if (!data.destination_account_id) {
      toast({
        title: "Validation Error",
        description: "Please select a destination account",
        variant: "destructive",
      });
      return;
    }

    if (selectionType === 'client' && !data.company_id) {
      toast({
        title: "Validation Error",
        description: "Please select a company for this client receipt",
        variant: "destructive",
      });
      return;
    }

    if (!data.paid_amount || parseFloat(data.paid_amount.toString()) <= 0) {
      toast({
        title: "Validation Error",
        description: "Please enter a valid receipt amount",
        variant: "destructive",
      });
      return;
    }

    const selectedEntity = allOptions.find(opt => 
      opt.id === (selectionType === 'client' ? data.account_receivable_id : data.account_payable_id)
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
    const currentBalance = typeof selectedEntity.balance === 'string' 
      ? parseFloat(selectedEntity.balance) 
      : (selectedEntity.balance || 0);
    const receiptAmount = parseFloat(data.paid_amount.toString());

    // Calculate remaining payment after this receipt
    let remainingAfterReceipt: number;
    if (selectionType === 'client') {
      // For clients: balance decreases (what they owe decreases)
      remainingAfterReceipt = currentBalance - receiptAmount;
    } else {
      // For vendors: balance increases (becomes less negative)
      remainingAfterReceipt = currentBalance + receiptAmount;
    }

    // Auto-append note to description
    const entityTypeLabel = selectionType === 'client' ? 'Account Receivable' : 'Account Payable';
    const noteText = `Note: ${entityName} (${entityTypeLabel}) balance at time of receipt is: ${formatCurrency(currentBalance)}`;
    const existingDescription = data.description?.trim() || '';
    const finalDescription = existingDescription 
      ? `${existingDescription}\n${noteText}`
      : noteText;

    // Determine transaction type
    const transactionType = selectionType === 'client' ? 'receive_able' : 'receive_able_vendor';

    // Create receipt data
    const receiptData: InsertTransaction = {
      ...data,
      type: transactionType,
      total_amount: currentBalance.toFixed(2),
      paid_amount: receiptAmount.toFixed(2),
      remaining_payment: remainingAfterReceipt.toFixed(2),
      user_id: user?.id || undefined,
      description: finalDescription,
      // Set the appropriate ID based on selection type
      account_receivable_id: selectionType === 'client' ? data.account_receivable_id : null,
      account_payable_id: selectionType === 'vendor' ? data.account_payable_id : null,
      company_id: selectionType === 'client' ? data.company_id : null,
    };

    const destinationAccount = accounts.find((acc: any) => acc.id === data.destination_account_id);

    setComboboxOpen(false);
    setPendingReceiptData(receiptData);
    setPendingEntity(selectedEntity);
    setPendingDestinationAccount(destinationAccount);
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

  const handleEntitySelect = (entity: ClientOrVendor) => {
    setSelectionType(entity.type);
    setComboboxOpen(false);
    setClearFreightFirst(false);

    if (entity.type === 'client') {
      form.setValue('account_receivable_id', entity.id);
      form.setValue('account_payable_id', '');
      form.setValue('type', 'receive_able');
    } else {
      form.setValue('account_payable_id', entity.id);
      form.setValue('account_receivable_id', '');
      form.setValue('type', 'receive_able_vendor');
      form.setValue('company_id', '');
    }
  };

  const selectedEntityBalance = selectedEntity 
    ? (typeof selectedEntity.balance === 'string' ? parseFloat(selectedEntity.balance) : selectedEntity.balance)
    : 0;

  const selectedClientId =
    selectionType === "client" ? form.watch("account_receivable_id") || "" : "";

  // Sales + freight settlements (client share is remaining_payment on outbound/return settlements).
  const { data: clientSalesFreightResponse } = useQuery({
    queryKey: ["/api/transactions", "receipt-freight", selectedClientId],
    queryFn: () =>
      apiRequest(
        "GET",
        `/api/transactions?account_receivable_id=${selectedClientId}&type=sale,advance_sale_inventory,dispatch_sale,dispatch_return_freight_settlement,dispatch_outbound_freight_settlement`
      ),
    enabled: !!selectedClientId && isOpen,
  });

  /**
   * Freight still owed by client (capped by AR).
   * - Outbound/return settlements: remaining_payment = client share left after receipts
   *   (Case 2 outbound split leaves client share here after AR clear).
   * - Open sales: min(billed unpaid freight, AR − goods still open) when no settlement
   *   remaining covers the balance (avoids stale sale freight after clear).
   */
  const unpaidFreightFromSales = useMemo(() => {
    const rows = clientSalesFreightResponse?.data || [];
    const arBalance = Math.max(0, Number(selectedEntityBalance) || 0);
    if (arBalance <= 0) return 0;

    let settlementFreightOwed = 0;
    let freightBilled = 0;
    let goodsOutstanding = 0;

    for (const tx of rows) {
      if (
        tx.type === "dispatch_return_freight_settlement" ||
        tx.type === "dispatch_outbound_freight_settlement"
      ) {
        settlementFreightOwed += Math.max(
          0,
          Number(tx.remaining_payment ?? 0) || 0
        );
        continue;
      }
      const remaining = Number(tx.remaining_payment ?? 0) || 0;
      let unpaidFrt = 0;
      // Client-paid (paid, no source) off AR. Company-paid + unpaid stay open.
      const clientPaidDirect =
        tx.freight_paid === true && !tx.freight_source_account_id;
      if (!clientPaidDirect) {
        if (tx.freight_remaining != null && tx.freight_remaining !== "") {
          unpaidFrt = Math.max(0, Number(tx.freight_remaining) || 0);
        } else {
          const freight = Number(tx.freight_amount ?? 0) || 0;
          unpaidFrt = freight > 0 ? Math.min(freight, remaining) : 0;
        }
      }
      freightBilled += unpaidFrt;
      goodsOutstanding += Math.max(0, remaining - unpaidFrt);
    }

    // Prefer settlement remaining when present (authoritative after outbound/return split).
    if (settlementFreightOwed > 0.00001) {
      return (
        Math.round(Math.min(arBalance, settlementFreightOwed) * 100) / 100
      );
    }

    const saleFreightOwed =
      freightBilled > 0
        ? Math.min(
            freightBilled,
            Math.max(0, arBalance - goodsOutstanding)
          )
        : 0;

    return Math.round(Math.min(arBalance, saleFreightOwed) * 100) / 100;
  }, [clientSalesFreightResponse, selectedEntityBalance]);

  return (
    <>
    <Dialog open={isOpen} onOpenChange={handleDialogOpenChange}>
      <DialogContent
        className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto p-3 sm:p-4"
        onCloseAutoFocus={(e) => e.preventDefault()}
        onEscapeKeyDown={() => setComboboxOpen(false)}
      >
        <DialogHeader className="pb-1">
          <DialogTitle className="flex items-center gap-2 text-lg sm:text-xl">
            <DollarSign className="h-5 w-5" />
            Create Receipt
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

              <div className="space-y-1">
                <FormLabel>Agency</FormLabel>
                <Select
                  value={clientAgencyFilter || "all"}
                  onValueChange={(v) => {
                    setClientAgencyFilter(v === "all" ? "" : v);
                    form.setValue("account_receivable_id", "");
                    setSelectionType(null);
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All agencies" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All agencies</SelectItem>
                    {agencies.map((agency: { id: string; agency_name: string }) => (
                      <SelectItem key={agency.id} value={agency.id}>
                        {agency.agency_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <FormField
              control={form.control}
              name={selectionType === 'client' ? 'account_receivable_id' : 'account_payable_id'}
              render={() => (
                <FormItem className="flex flex-col space-y-1">
                  <FormLabel>
                    Client / Vendor <span className="text-destructive">*</span>
                  </FormLabel>
                  <Popover modal open={comboboxOpen} onOpenChange={setComboboxOpen}>
                    <PopoverTrigger asChild>
                      <FormControl>
                        <Button
                          variant="outline"
                          role="combobox"
                          disabled={entityOptionsLoading}
                          className={cn(
                            "w-full justify-between h-9",
                            !selectedEntityId && "text-muted-foreground"
                          )}
                        >
                          {entityOptionsLoading ? (
                            <span className="flex items-center gap-2">
                              <Loader2 className="h-4 w-4 animate-spin" />
                              Loading clients / vendors...
                            </span>
                          ) : selectedEntity ? (
                            `${selectedEntity.name} (${selectedEntity.type === 'client' ? 'Client' : 'Vendor'})`
                          ) : (
                            "Select client or vendor..."
                          )}
                          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                        </Button>
                      </FormControl>
                    </PopoverTrigger>
                    <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
                      <Command>
                        <CommandInput placeholder="Search clients or vendors..." />
                        <CommandList>
                          <CommandEmpty>
                            {entityOptionsLoading
                              ? "Loading..."
                              : "No clients or vendors found."}
                          </CommandEmpty>
                          {clients.length > 0 && (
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
                          )}
                          {vendors.length > 0 && (
                            <>
                              {clients.length > 0 && <div className="h-px bg-border my-1" />}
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
                            </>
                          )}
                        </CommandList>
                      </Command>
                    </PopoverContent>
                  </Popover>
                  {selectedEntity && (
                    <p className="text-xs text-muted-foreground">
                      Balance:{" "}
                      <span
                        className={cn(
                          "font-semibold",
                          selectionType === "client"
                            ? selectedEntityBalance > 0
                              ? "text-orange-600"
                              : "text-green-600"
                            : selectedEntityBalance < 0
                              ? "text-orange-600"
                              : "text-green-600"
                        )}
                      >
                        {formatCurrency(selectedEntityBalance)}
                      </span>
                    </p>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="destination_account_id"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Receive into <span className="text-destructive">*</span>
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
                              {acc.name} — {formatCurrency(acc.balance)}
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

              {selectionType === "client" && (
                <FormField
                  control={form.control}
                  name="company_id"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel>
                        Company <span className="text-destructive">*</span>
                      </FormLabel>
                      <Select
                        onValueChange={field.onChange}
                        value={field.value || undefined}
                      >
                        <FormControl>
                          <SelectTrigger data-testid="select-receipt-company">
                            <SelectValue placeholder="Select company" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {companies.map((c) => (
                            <SelectItem key={c.id} value={c.id}>
                              {c.company_name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </div>

            {selectionType === "client" && selectedClientId && unpaidFreightFromSales > 0 && (
              <div className="rounded-md border border-amber-200 bg-amber-50/80 dark:bg-amber-950/20 dark:border-amber-900 px-3 py-2 space-y-2">
                <div className="flex justify-between gap-2 text-sm text-amber-900 dark:text-amber-100">
                  <span className="font-medium">Freight client owes you</span>
                  <span className="font-semibold tabular-nums">
                    {formatCurrency(unpaidFreightFromSales)}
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
                      On: receipt settles freight on oldest invoices, then goods.
                      Off: receipt goes to goods first (leave freight unpaid).
                    </span>
                  </span>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="paid_amount"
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

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Optional"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => handleDialogOpenChange(false)}
                disabled={createReceiptMutation.isPending}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={createReceiptMutation.isPending}
                className="w-full sm:w-auto"
              >
                {createReceiptMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating...
                  </>
                ) : (
                  "Create Receipt"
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
        setPendingReceiptData(null);
        setPendingEntity(null);
        setPendingDestinationAccount(null);
        setSelectionType(null);
        setClearFreightFirst(false);
        form.reset({
          type: "receive_able",
          total_amount: "",
          description: "",
          mode_of_payment: "cash",
          date: new Date().toISOString().split('T')[0],
          account_receivable_id: "",
          account_payable_id: "",
          destination_account_id: "",
          company_id: "",
        });
      }
    }}>
      <DialogContent
        className="max-w-2xl max-h-[90vh] overflow-y-auto"
        onCloseAutoFocus={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>Confirm Receipt</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Are you sure you want to create this receipt?
          </p>

          {pendingReceiptData && pendingEntity && (
            <div className="space-y-4">
              <div className="space-y-2 text-sm border-b pb-4">
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">
                    {pendingEntity.type === 'client' ? 'Account Receivable (Client)' : 'Account Payable (Vendor)'}:
                  </span>
                  <span className="font-semibold">{pendingEntity.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">Pending Balance:</span>
                  <span className="font-semibold text-orange-600">
                    {formatCurrency(parseFloat(pendingReceiptData.total_amount || '0'))}
                  </span>
                </div>
                {pendingEntity.type === "client" && unpaidFreightFromSales > 0 && (
                  <div className="flex justify-between">
                    <span className="font-medium text-muted-foreground">
                      Freight client owes you:
                    </span>
                    <span className="font-semibold text-amber-700">
                      {formatCurrency(unpaidFreightFromSales)}
                    </span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">Receipt Amount:</span>
                  <span className="font-semibold text-green-600">
                    {formatCurrency(parseFloat(pendingReceiptData.paid_amount || '0'))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">Remaining:</span>
                  <span className="font-semibold text-orange-600">
                    {formatCurrency(parseFloat(pendingReceiptData.remaining_payment || '0'))}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="font-medium text-muted-foreground">To Account:</span>
                  <span className="font-semibold">{pendingDestinationAccount?.name || '-'}</span>
                </div>
                {pendingReceiptData.date && (
                  <div className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Date:</span>
                    <span className="font-semibold">
                      {new Date(pendingReceiptData.date).toLocaleDateString('en-PK')}
                    </span>
                  </div>
                )}
                {pendingReceiptData.mode_of_payment && (
                  <div className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Payment Mode:</span>
                    <span className="font-semibold capitalize">
                      {pendingReceiptData.mode_of_payment.replace('_', ' ')}
                    </span>
                  </div>
                )}
                {selectionType === "client" && unpaidFreightFromSales > 0 && (
                  <div className="flex justify-between">
                    <span className="font-medium text-muted-foreground">Freight first:</span>
                    <span className="font-semibold">
                      {clearFreightFirst ? "Yes — freight then goods" : "No — goods first"}
                    </span>
                  </div>
                )}
              </div>

              {pendingReceiptData.description && (
                <div className="border-t pt-4">
                  <p className="text-sm font-medium text-muted-foreground mb-2">Description:</p>
                  <p className="text-sm whitespace-pre-wrap">{pendingReceiptData.description}</p>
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
                setPendingReceiptData(null);
                setPendingEntity(null);
                setPendingDestinationAccount(null);
                setSelectionType(null);
                setClearFreightFirst(false);
                form.reset({
                  type: "receive_able",
                  total_amount: "",
                  description: "",
                  mode_of_payment: "cash",
                  date: new Date().toISOString().split('T')[0],
                  account_receivable_id: "",
                  account_payable_id: "",
                  destination_account_id: "",
                  company_id: "",
                });
              }}
              disabled={createReceiptMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmReceipt}
              disabled={createReceiptMutation.isPending}
              className="flex items-center gap-2"
            >
              {createReceiptMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirm Receipt</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
