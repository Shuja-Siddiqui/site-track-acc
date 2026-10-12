import { useEffect, useState, useMemo } from "react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { apiRequest } from "@/lib/queryClient";
import { insertTransactionSchema, type InsertTransaction } from "@shared/schema";
import { MODE_OF_PAYMENT_OPTIONS } from "@/types/transactions";
import { useAuth } from "@/contexts/auth-context";
import { shouldMaskAccountBalances } from "@/lib/role-access";
import { Loader2 } from "lucide-react";

interface AdvancePaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function AdvancePaymentModal({ isOpen, onClose, onSuccess }: AdvancePaymentModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const maskAccountBalances = shouldMaskAccountBalances(user?.role);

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

  const formatCurrency = (amount: string | number | null | undefined) => {
    const n = typeof amount === "number" ? amount : parseFloat(String(amount ?? 0));
    return new Intl.NumberFormat("en-PK", {
      style: "currency",
      currency: "PKR",
      minimumFractionDigits: 2,
    }).format(Number.isFinite(n) ? n : 0);
  };

  // Get today's date in YYYY-MM-DD format for max date validation
  const today = new Date().toISOString().split('T')[0];

  // Confirmation modal state
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [pendingTransaction, setPendingTransaction] = useState<InsertTransaction | null>(null);

  const form = useForm<InsertTransaction>({
    resolver: zodResolver(insertTransactionSchema),
    defaultValues: {
      type: "advance_purchase_payment",
      total_amount: "0.00",
      description: "",
      mode_of_payment: "bank_transfer",
      paid_amount: "",
      remaining_payment: "0.00",
      date: new Date().toISOString().split('T')[0],
      account_payable_id: "",
      account_receivable_id: "",
      source_account_id: "",
    },
  });

  const selectedAccountPayableId = form.watch("account_payable_id");
  const selectedAccountReceivableId = form.watch("account_receivable_id");
  const formSelectedVendor = useMemo(
    () => accountPayables.find((ap: any) => ap.id === selectedAccountPayableId) ?? null,
    [accountPayables, selectedAccountPayableId]
  );
  const formSelectedAr = useMemo(
    () =>
      accountReceivables.find((ar: any) => ar.id === selectedAccountReceivableId) ?? null,
    [accountReceivables, selectedAccountReceivableId]
  );
  const formSelectedVendorBalance = formSelectedVendor
    ? typeof formSelectedVendor.balance === "string"
      ? parseFloat(formSelectedVendor.balance)
      : Number(formSelectedVendor.balance ?? 0)
    : 0;
  const formSelectedArBalance = formSelectedAr
    ? typeof formSelectedAr.balance === "string"
      ? parseFloat(formSelectedAr.balance)
      : Number(formSelectedAr.balance ?? 0)
    : 0;

  const createAdvancePaymentMutation = useMutation({
    mutationFn: async (data: InsertTransaction) => {
      return apiRequest('POST', '/api/transactions', data);
    },
    onSuccess: (data: any) => {
      queryClient.invalidateQueries({ queryKey: ['/api/transactions'] });
      queryClient.invalidateQueries({ queryKey: ['/api/accounts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/accounts/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-payables'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-payables/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-receivables'] });
      
      if (data?.data?.source_account_id) {
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${data.data.source_account_id}`] });
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${data.data.source_account_id}/transactions`] });
      }
      if (data?.data?.account_payable_id) {
        queryClient.invalidateQueries({ queryKey: [`/api/account-payables/${data.data.account_payable_id}`] });
        queryClient.invalidateQueries({ queryKey: ['/api/transactions/account-payable', data.data.account_payable_id] });
      }
      if (data?.data?.account_receivable_id) {
        queryClient.invalidateQueries({
          queryKey: [`/api/account-receivables/${data.data.account_receivable_id}`],
        });
      }
      
      toast({
        title: "Success",
        description: "Advance payment created successfully",
      });
      
      form.reset({
        type: "advance_purchase_payment",
        total_amount: "0.00",
        description: "",
        mode_of_payment: "bank_transfer",
        paid_amount: "",
        remaining_payment: "0.00",
        date: new Date().toISOString().split('T')[0],
        source_account_id: "",
        account_payable_id: "",
        account_receivable_id: "",
      });
      setIsConfirmOpen(false);
      setPendingTransaction(null);
      onClose();
      if (onSuccess) {
        onSuccess();
      }
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error?.response?.data?.message || error?.message || "Failed to create advance payment",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertTransaction) => {
    // Validate required fields
    if (!data.account_payable_id) {
      toast({
        title: "Validation Error",
        description: "Please select a vendor",
        variant: "destructive",
      });
      return;
    }
    if (!data.account_receivable_id) {
      toast({
        title: "Validation Error",
        description: "Please select an account receivable (site/client)",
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
    if (!data.paid_amount || parseFloat(data.paid_amount.toString()) <= 0) {
      toast({
        title: "Validation Error",
        description: "Please enter a valid payment amount",
        variant: "destructive",
      });
      return;
    }

    // Frontend balance check: prevent advance payment greater than selected source account balance
    // Skip for accountant — cash/bank balances are masked
    if (!maskAccountBalances && data.source_account_id) {
      const sourceAccount = accounts.find((acc: any) => acc.id === data.source_account_id);
      const sourceBalance = sourceAccount ? parseFloat(String(sourceAccount.balance ?? 0)) : 0;
      const paymentAmount = parseFloat(data.paid_amount.toString());

      if (paymentAmount > sourceBalance) {
        toast({
          title: "Validation Error",
          description: "Transaction can't happen as selected account balance is low",
          variant: "destructive",
        });

        form.setError('paid_amount', {
          type: 'manual',
          message: "Transaction can't happen as selected account balance is low",
        });

        return;
      }
    }

    // Prepare advance payment data — tag AR so advance is tied to that site/client
    const advancePaymentData: InsertTransaction = {
      type: 'advance_purchase_payment',
      account_payable_id: data.account_payable_id,
      account_receivable_id: data.account_receivable_id,
      source_account_id: data.source_account_id,
      paid_amount: data.paid_amount,
      total_amount: data.paid_amount,
      remaining_payment: "0.00",
      date: data.date,
      mode_of_payment: data.mode_of_payment || 'bank_transfer',
      description: data.description || '',
      user_id: user?.id,
    };

    // Open confirmation modal - DO NOT submit yet
    // Submission only happens when user confirms in the modal
    setPendingTransaction(advancePaymentData);
    setIsConfirmOpen(true);
  };

  const handleConfirmPayment = () => {
    // Only submit when user explicitly confirms
    if (!pendingTransaction) {
      toast({
        title: "Error",
        description: "No transaction data to submit",
        variant: "destructive",
      });
      return;
    }
    // This is the ONLY place where the mutation is called
    createAdvancePaymentMutation.mutate(pendingTransaction);
  };

  // Get selected vendor and account for confirmation modal
  const selectedVendor = useMemo(
    () => accountPayables.find((ap: any) => ap.id === pendingTransaction?.account_payable_id),
    [accountPayables, pendingTransaction?.account_payable_id]
  );

  const selectedReceivable = useMemo(
    () =>
      accountReceivables.find(
        (ar: any) => ar.id === pendingTransaction?.account_receivable_id
      ),
    [accountReceivables, pendingTransaction?.account_receivable_id]
  );

  const selectedAccount = useMemo(
    () => accounts.find((acc: any) => acc.id === pendingTransaction?.source_account_id),
    [accounts, pendingTransaction?.source_account_id]
  );

  const selectedPaymentMode = useMemo(
    () => MODE_OF_PAYMENT_OPTIONS.find((mode) => mode.value === pendingTransaction?.mode_of_payment),
    [pendingTransaction?.mode_of_payment]
  );

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      form.reset({
        type: "advance_purchase_payment",
        total_amount: "0.00",
        description: "",
        mode_of_payment: "bank_transfer",
        paid_amount: "",
        remaining_payment: "0.00",
        date: new Date().toISOString().split('T')[0],
        source_account_id: "",
        account_payable_id: "",
        account_receivable_id: "",
      });
    }
  }, [isOpen, form]);

  const isPending = createAdvancePaymentMutation.isPending;

  return (
    <>
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-[95vw] max-w-3xl max-h-[90vh] overflow-y-auto p-3 sm:p-4">
        <DialogHeader className="pb-1">
          <DialogTitle className="text-lg sm:text-xl">Advance Payment</DialogTitle>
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
                    <FormLabel>Mode of payment</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value || "bank_transfer"}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select payment mode" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {MODE_OF_PAYMENT_OPTIONS.map((mode) => (
                          <SelectItem key={mode.value} value={mode.value}>
                            {mode.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="account_payable_id"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Vendor <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || undefined}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select vendor" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {accountPayables.map((ap: any) => (
                          <SelectItem key={ap.id} value={ap.id}>
                            {ap.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {formSelectedVendor && (
                      <p className="text-xs text-muted-foreground">
                        Balance:{" "}
                        <span
                          className={cn(
                            "font-semibold",
                            formSelectedVendorBalance > 0 ? "text-orange-600" : "text-green-600"
                          )}
                        >
                          {formatCurrency(formSelectedVendorBalance)}
                        </span>
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="account_receivable_id"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Account receivable <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || undefined}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select AR / site" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {accountReceivables.map((ar: any) => (
                          <SelectItem key={ar.id} value={ar.id}>
                            {ar.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {formSelectedAr && (
                      <p className="text-xs text-muted-foreground">
                        Balance:{" "}
                        <span className="font-semibold">
                          {formatCurrency(formSelectedArBalance)}
                        </span>
                      </p>
                    )}
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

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
                      value={field.value || undefined}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select account" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {accounts.map((account: any) => (
                          <SelectItem key={account.id} value={account.id}>
                            {maskAccountBalances
                              ? account.name
                              : `${account.name} — ${formatCurrency(account.balance)}`}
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
                          const value = e.target.value.replace(/[^0-9.]/g, "");
                          const parts = value.split(".");
                          const formattedValue =
                            parts.length > 2
                              ? parts[0] + "." + parts.slice(1).join("")
                              : value;
                          field.onChange(formattedValue);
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

            <div className="flex justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={onClose}
                disabled={isPending}
                className="w-full sm:w-auto"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending || isConfirmOpen}
                className="w-full sm:w-auto flex items-center gap-2"
              >
                {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Review Payment</span>
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>

    {/* Confirmation Modal - Separate Dialog */}
    <Dialog open={isConfirmOpen} onOpenChange={(open) => {
      if (!open) {
        setIsConfirmOpen(false);
        setPendingTransaction(null);
      }
    }}>
      <DialogContent className="w-[95vw] max-w-2xl max-h-[90vh] overflow-y-auto p-4 sm:p-6">
        <DialogHeader>
          <DialogTitle className="text-lg sm:text-xl">Confirm Advance Payment</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Are you sure you want to create this advance payment?
          </p>

          <div className="space-y-2 text-sm">
            <p>
              <span className="font-medium">Vendor:</span>{' '}
              {selectedVendor?.name || '-'}
            </p>
            <p>
              <span className="font-medium">Account receivable:</span>{' '}
              {selectedReceivable?.name || '-'}
            </p>
            <p>
              <span className="font-medium">Source Account:</span>{' '}
              {selectedAccount ? `${selectedAccount.name} (${selectedAccount.account_number})` : '-'}
            </p>
            <p>
              <span className="font-medium">Transaction Date:</span>{' '}
              {pendingTransaction?.date
                ? new Date(pendingTransaction.date).toLocaleDateString('en-PK', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })
                : '-'}
            </p>
            <p>
              <span className="font-medium">Payment Mode:</span>{' '}
              {selectedPaymentMode?.label || '-'}
            </p>
            {pendingTransaction?.description && (
              <p>
                <span className="font-medium">Description:</span>{' '}
                {pendingTransaction.description}
              </p>
            )}
          </div>

          {/* Payment Summary */}
          <div className="border rounded-md p-4 space-y-2">
            <div className="flex justify-between items-center">
              <span className="text-sm text-muted-foreground">Payment Amount:</span>
              <span className="text-lg font-semibold">
                {new Intl.NumberFormat('en-PK', {
                  style: 'currency',
                  currency: 'PKR',
                  minimumFractionDigits: 2,
                }).format(parseFloat(pendingTransaction?.paid_amount?.toString() || '0'))}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsConfirmOpen(false);
                setPendingTransaction(null);
              }}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmPayment}
              disabled={isPending}
              className="flex items-center gap-2"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirm Payment</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}

