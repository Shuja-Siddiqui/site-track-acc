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
import { Textarea } from "@/components/ui/textarea";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/contexts/auth-context";
import { Loader2, Trash2, Check, ChevronsUpDown } from "lucide-react";
import { z } from "zod";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";

/** Return freight: Company / Vendor / Split (company + vendor). */
type ReturnFreightPayer = "company" | "vendor" | "split";

function encodeReturnFreightPayer(
  payer: ReturnFreightPayer,
  sourceAccountId?: string | null,
  companyShare?: number
): { freight_paid: boolean; freight_source_account_id: string | null } {
  if (payer === "company") {
    return {
      freight_paid: true,
      freight_source_account_id: sourceAccountId || null,
    };
  }
  if (payer === "split") {
    // Company share paid from bank when share > 0; vendor share is audit-only
    if ((companyShare || 0) > 0.005) {
      return {
        freight_paid: true,
        freight_source_account_id: sourceAccountId || null,
      };
    }
    return { freight_paid: true, freight_source_account_id: null };
  }
  // Vendor handles — audit only (no cash / AP freight movement)
  return { freight_paid: true, freight_source_account_id: null };
}

interface BatchWithDetails {
  id: string;
  batch_number: string;
  available_quantity: string;
  original_quantity?: string;
  transaction_id?: string;
  purchase_price_per_unit: string;
  purchase_total_price: string;
  purchase_date: string;
  product_name: string;
  product_brand?: string;
  product_unit?: string;
  purchase_invoice_number?: string;
  company_id?: string | null;
  purchase_freight_amount?: string | number | null;
  purchase_freight_paid?: boolean | null;
  vendor_id?: string;
  vendor_name?: string;
  vendor_number?: string;
  vendor_city?: string;
  vendor_address?: string;
  discount?: string;
  discount_per_unit?: string;
}

interface ReturnItem {
  batch_id: string;
  batch_number: string;
  product_name: string;
  quantity: string;
  price_per_unit: string;
  total_amount: string;
  discount?: string;
  discount_per_unit?: string;
}

const purchaseReturnSchema = z.object({
  product_id: z.string().min(1, "Product is required"),
  destination_account_id: z.string().min(1, "Destination account is required"),
  date: z.string().min(1, "Date is required"),
  total_amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Invalid total amount format"),
  paid_amount: z.string().regex(/^-?\d+(\.\d{1,2})?$/, "Invalid paid amount format").optional(), // Allow negative values for overpayments
  description: z.string().optional(),
  mode_of_payment: z.string().optional(),
  freight_amount: z.string().regex(/^\d+(\.\d{1,2})?$/, "Invalid freight amount").optional(),
  freight_source_account_id: z.string().nullable().optional(),
});

interface PurchaseReturnModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export function PurchaseReturnModal({ isOpen, onClose, onSuccess }: PurchaseReturnModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth();
  const today = new Date().toISOString().split('T')[0];

  const [selectedProductId, setSelectedProductId] = useState<string>("");
  const [selectedBatchId, setSelectedBatchId] = useState<string>("");
  const [returnItems, setReturnItems] = useState<ReturnItem[]>([]);
  const [vendorDetails, setVendorDetails] = useState<{
    id?: string;
    name?: string;
    number?: string;
    city?: string;
    address?: string;
  } | null>(null);
  const [productComboboxOpen, setProductComboboxOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [pendingPayload, setPendingPayload] = useState<any>(null);
  const [pendingReturnItems, setPendingReturnItems] = useState<ReturnItem[]>([]);
  const [pendingVendorDetails, setPendingVendorDetails] = useState<{
    id?: string;
    name?: string;
    number?: string;
    city?: string;
    address?: string;
  } | null>(null);
  const [pendingProductName, setPendingProductName] = useState<string>("");
  const [returnFreightPayer, setReturnFreightPayer] = useState<ReturnFreightPayer>("company");
  const [splitCompanyAmt, setSplitCompanyAmt] = useState("0.00");
  const [splitVendorAmt, setSplitVendorAmt] = useState("0.00");

  const form = useForm({
    resolver: zodResolver(purchaseReturnSchema),
    defaultValues: {
      product_id: "",
      destination_account_id: "",
      date: new Date().toISOString().split('T')[0],
      total_amount: "0.00",
      paid_amount: "0.00",
      description: "",
      mode_of_payment: "cash",
      freight_amount: "0.00",
      freight_source_account_id: null as string | null,
    },
  });

  const watchedFreightAmount = form.watch("freight_amount");
  const freightAmountNum = parseFloat(watchedFreightAmount || "0") || 0;

  // Fetch products
  const { data: productsResponse } = useQuery({
    queryKey: ['/api/products'],
    queryFn: () => apiRequest('GET', '/api/products'),
  });
  const products = productsResponse?.data || [];

  // Fetch accounts
  const { data: accountsResponse } = useQuery({
    queryKey: ['/api/accounts'],
    queryFn: () => apiRequest('GET', '/api/accounts'),
  });
  const accounts = accountsResponse?.data || [];

  // Fetch batches with purchase details when product is selected
  const { data: batchesResponse, isLoading: batchesLoading } = useQuery({
    queryKey: ['/api/transactions/batches/purchase-details', selectedProductId],
    queryFn: () => apiRequest('GET', `/api/transactions/batches/purchase-details?product_id=${selectedProductId}`),
    enabled: !!selectedProductId,
  });
  const allBatches: BatchWithDetails[] = batchesResponse?.data || [];
  
  // Filter out duplicate batches by batch_number (keep first occurrence)
  const batches = useMemo(() => {
    const seen = new Set<string>();
    return allBatches.filter(batch => {
      if (seen.has(batch.batch_number)) {
        return false;
      }
      seen.add(batch.batch_number);
      return true;
    });
  }, [allBatches]);

  // Handle product selection
  const handleProductChange = (productId: string) => {
    setSelectedProductId(productId);
    setSelectedBatchId("");
    setReturnItems([]);
    setVendorDetails(null);
    form.setValue('product_id', productId);
  };

  // Handle batch selection (radio button - single selection only)
  const handleBatchSelect = (batchId: string) => {
    const batch = batches.find(b => b.id === batchId);
    if (!batch) return;
    
    // If selecting the same batch, deselect it
    if (selectedBatchId === batchId) {
      setSelectedBatchId("");
      setReturnItems([]);
      setVendorDetails(null);
      return;
    }
    
    // Select the new batch (replacing any previous selection)
    setSelectedBatchId(batchId);
    
    // Set vendor details from the selected batch
    if (batch.vendor_id && batch.vendor_name) {
      setVendorDetails({
        id: batch.vendor_id,
        name: batch.vendor_name || '-',
        number: batch.vendor_number || '-',
        city: batch.vendor_city || '-',
        address: batch.vendor_address || '-',
      });
    } else {
      setVendorDetails(null);
    }
    
    // Set return items with only this batch
    setReturnItems([{
      batch_id: batchId,
      batch_number: batch.batch_number,
      product_name: batch.product_name,
      quantity: "",
      price_per_unit: batch.purchase_price_per_unit,
      total_amount: "0.00",
      discount: batch.discount,
      discount_per_unit: batch.discount_per_unit,
    }]);
  };

  // Handle return item update
  const handleReturnItemUpdate = (batchId: string, field: keyof ReturnItem, value: string) => {
    setReturnItems(prev =>
      prev.map(item => {
        if (item.batch_id === batchId) {
          const updated = { ...item, [field]: value };
          // Auto-calculate total if quantity or price changes
          if (field === 'quantity' || field === 'price_per_unit') {
            const qty = parseFloat(field === 'quantity' ? value : item.quantity) || 0;
            const price = parseFloat(field === 'price_per_unit' ? value : item.price_per_unit) || 0;
            updated.total_amount = (qty * price).toFixed(2);
          }
          return updated;
        }
        return item;
      })
    );
  };

  // Calculate total amount
  const totalAmount = useMemo(() => {
    return returnItems.reduce((sum, item) => {
      return sum + (parseFloat(item.total_amount) || 0);
    }, 0);
  }, [returnItems]);

  /** Unpaid inbound vendor freight share for returned qty — company loss (AP stays). */
  const calcInboundFreightLoss = (batch: BatchWithDetails | undefined, qty: number) => {
    if (!batch || qty <= 0) return 0;
    const freightAmt = parseFloat(String(batch.purchase_freight_amount ?? 0)) || 0;
    if (!(freightAmt > 0 && batch.purchase_freight_paid !== true)) return 0;
    const purchaseQty =
      allBatches
        .filter((b) => b.transaction_id && b.transaction_id === batch.transaction_id)
        .reduce((s, b) => s + (parseFloat(String(b.original_quantity ?? 0)) || 0), 0) ||
      parseFloat(String(batch.original_quantity ?? 0)) ||
      0;
    if (purchaseQty <= 0) return 0;
    return freightAmt * (qty / purchaseQty);
  };

  const inboundFreightLossTotal = useMemo(() => {
    return returnItems.reduce((sum, item) => {
      const batch = batches.find((b) => b.id === item.batch_id);
      const qty = parseFloat(item.quantity) || 0;
      return sum + calcInboundFreightLoss(batch, qty);
    }, 0);
  }, [returnItems, batches, allBatches]);

  const companyFreightSharePreview = useMemo(() => {
    if (freightAmountNum <= 0) return 0;
    if (returnFreightPayer === "company") return freightAmountNum;
    if (returnFreightPayer === "split") return parseFloat(splitCompanyAmt) || 0;
    return 0;
  }, [returnFreightPayer, freightAmountNum, splitCompanyAmt]);

  const returnFreightLossPreview = companyFreightSharePreview;

  const splitMismatch = useMemo(() => {
    if (returnFreightPayer !== "split" || freightAmountNum <= 0) return false;
    const sum = (parseFloat(splitCompanyAmt) || 0) + (parseFloat(splitVendorAmt) || 0);
    return Math.abs(sum - freightAmountNum) > 0.01;
  }, [returnFreightPayer, freightAmountNum, splitCompanyAmt, splitVendorAmt]);

  // Update form total amount
  useEffect(() => {
    form.setValue('total_amount', totalAmount.toFixed(2));
  }, [totalAmount, form]);

  // Reset confirmation modal state when main modal closes
  useEffect(() => {
    if (!isOpen) {
      setIsConfirmOpen(false);
      setPendingPayload(null);
      setPendingReturnItems([]);
      setPendingVendorDetails(null);
      setPendingProductName("");
    }
  }, [isOpen]);

  // Create purchase return mutation
  const createMutation = useMutation({
    mutationFn: async (data: any) => {
      return apiRequest('POST', '/api/transactions/purchase-return', data);
    },
    onSuccess: (result: any) => {
      toast({
        title: "Success",
        description: "Purchase return created successfully",
      });
      const txn = result?.data || result;

      // Cash/bank balances change on goods credit + company return freight debit
      queryClient.invalidateQueries({ queryKey: ["/api/transactions"] });
      queryClient.invalidateQueries({ queryKey: ["/api/transactions/stats"] });
      void queryClient.invalidateQueries({
        queryKey: ["/api/accounts"],
        refetchType: "all",
      });
      void queryClient.invalidateQueries({
        queryKey: ["/api/accounts/stats"],
        refetchType: "all",
      });
      queryClient.invalidateQueries({ queryKey: ["/api/account-payables"] });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/batches"] });
      queryClient.invalidateQueries({ queryKey: ["/api/batch-inventory"] });
      queryClient.invalidateQueries({
        queryKey: ["/api/transactions/batches/purchase-details"],
      });

      const destId =
        txn?.destination_account_id || pendingPayload?.destination_account_id;
      const freightSrcId =
        txn?.freight_source_account_id ||
        pendingPayload?.freight_source_account_id;
      if (destId) {
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${destId}`] });
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${destId}/transactions`],
        });
      }
      if (freightSrcId) {
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${freightSrcId}`],
        });
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${freightSrcId}/transactions`],
        });
      }

      // Reset all state after successful submission
      form.reset({
        product_id: "",
        destination_account_id: "",
        date: new Date().toISOString().split("T")[0],
        total_amount: "0.00",
        paid_amount: "0.00",
        description: "",
        mode_of_payment: "cash",
        freight_amount: "0.00",
        freight_source_account_id: null,
      });
      setSelectedProductId("");
      setSelectedBatchId("");
      setReturnItems([]);
      setVendorDetails(null);
      setReturnFreightPayer("company");
      setSplitCompanyAmt("0.00");
      setSplitVendorAmt("0.00");

      // Close confirmation modal and main modal
      setIsConfirmOpen(false);
      setPendingPayload(null);
      setPendingReturnItems([]);
      setPendingVendorDetails(null);
      setPendingProductName("");

      onSuccess?.();
      handleClose();
    },
    onError: (error: any) => {
      const detail =
        error?.message ||
        error?.response ||
        "Failed to create purchase return";
      toast({
        title: /insufficient balance/i.test(detail)
          ? "Insufficient account balance"
          : "Error",
        description: detail,
        variant: "destructive",
      });
    },
  });

  const handleClose = () => {
    // Reset form
    form.reset({
      product_id: "",
      destination_account_id: "",
      date: new Date().toISOString().split('T')[0],
      total_amount: "0.00",
      paid_amount: "0.00",
      description: "",
      mode_of_payment: "cash",
      freight_amount: "0.00",
      freight_source_account_id: null,
    });
    
    // Reset all state
    setSelectedProductId("");
    setSelectedBatchId("");
    setReturnItems([]);
    setVendorDetails(null);
    setReturnFreightPayer("company");
    setSplitCompanyAmt("0.00");
    setSplitVendorAmt("0.00");
    
    // Reset confirmation modal state
    setIsConfirmOpen(false);
    setPendingPayload(null);
    setPendingReturnItems([]);
    setPendingVendorDetails(null);
    setPendingProductName("");
    
    onClose();
  };

  const onSubmit = async (data: any) => {
    if (returnItems.length === 0 || !selectedBatchId) {
      toast({
        title: "Error",
        description: "Please select a batch to return",
        variant: "destructive",
      });
      return;
    }

    // Validate return items
    for (const item of returnItems) {
      const batch = batches.find(b => b.id === item.batch_id);
      if (!batch) continue;

      const returnQty = parseFloat(item.quantity);
      const availableQty = parseFloat(batch.available_quantity);

      if (!item.quantity || returnQty <= 0) {
        toast({
          title: "Error",
          description: `Please enter a valid return quantity for ${item.product_name}`,
          variant: "destructive",
        });
        return;
      }

      if (returnQty > availableQty) {
        toast({
          title: "Error",
          description: `Return quantity (${returnQty}) cannot exceed available quantity (${availableQty}) for ${item.product_name}`,
          variant: "destructive",
        });
        return;
      }
    }

    const freightAmt = parseFloat(data.freight_amount || "0") || 0;
    const companyShare =
      returnFreightPayer === "company"
        ? freightAmt
        : returnFreightPayer === "split"
          ? parseFloat(splitCompanyAmt) || 0
          : 0;
    const vendorShare =
      returnFreightPayer === "vendor"
        ? freightAmt
        : returnFreightPayer === "split"
          ? parseFloat(splitVendorAmt) || 0
          : 0;

    if (freightAmt > 0 && returnFreightPayer === "split") {
      if (Math.abs(companyShare + vendorShare - freightAmt) > 0.01) {
        toast({
          title: "Error",
          description: "Company + vendor freight shares must equal the freight amount",
          variant: "destructive",
        });
        return;
      }
    }

    if (freightAmt > 0 && companyShare > 0.005 && !data.freight_source_account_id) {
      toast({
        title: "Error",
        description: "Select the cash/bank account used to pay the company freight share",
        variant: "destructive",
      });
      return;
    }

    // Build notes: "Purchase return of product name | qt | price /unit | total price + \n notes if typed"
    const notesParts = returnItems.map(item => {
      return `Purchase return of ${item.product_name} | ${item.quantity} | ${item.price_per_unit}/unit | ${item.total_amount}`;
    });
    const baseNote = notesParts.join('\n');
    let finalNote = data.description ? `${baseNote}\n${data.description}` : baseNote;
    if (freightAmt > 0 && returnFreightPayer === "split") {
      finalNote += `\nReturn freight split — company: ${companyShare.toFixed(2)}, vendor: ${vendorShare.toFixed(2)}`;
    }

    const freightEncoded =
      freightAmt > 0
        ? encodeReturnFreightPayer(
            returnFreightPayer,
            data.freight_source_account_id,
            companyShare
          )
        : { freight_paid: false as const, freight_source_account_id: null as string | null };

    const selectedBatch = batches.find((b) => b.id === selectedBatchId);
    const purchaseCompanyId =
      typeof selectedBatch?.company_id === "string"
        ? String(selectedBatch.company_id).trim()
        : "";
    if (!purchaseCompanyId) {
      toast({
        title: "Validation Error",
        description:
          "This purchase has no company. Company is required for returns (use a purchase created with a company).",
        variant: "destructive",
      });
      return;
    }

    const payload = {
      ...data,
      user_id: user?.id,
      company_id: purchaseCompanyId,
      description: finalNote,
      freight_amount: freightAmt > 0 ? freightAmt.toFixed(2) : "0.00",
      freight_paid: freightEncoded.freight_paid,
      freight_source_account_id: freightEncoded.freight_source_account_id,
      ...(freightAmt > 0 && returnFreightPayer === "split"
        ? { freight_company_share: companyShare.toFixed(2) }
        : freightAmt > 0 && returnFreightPayer === "company"
          ? { freight_company_share: freightAmt.toFixed(2) }
          : {}),
      returns: returnItems.map(item => ({
        batch_id: item.batch_id,
        quantity: item.quantity,
        price_per_unit: item.price_per_unit,
        total_amount: item.total_amount,
        discount: item.discount,
        discount_per_unit: item.discount_per_unit,
      })),
    };

    // Get selected product name for confirmation modal
    const selectedProduct = products.find((p: any) => p.id === selectedProductId);
    const productName = selectedProduct 
      ? `${selectedProduct.name}${selectedProduct.brand ? ` - ${selectedProduct.brand}` : ''}`
      : "";

    // Open confirmation modal with snapshot of data instead of submitting immediately
    setPendingPayload(payload);
    setPendingReturnItems([...returnItems]);
    setPendingVendorDetails(vendorDetails ? { ...vendorDetails } : null);
    setPendingProductName(productName);
    setIsConfirmOpen(true);
  };

  const handleConfirmPurchaseReturn = () => {
    if (!pendingPayload) return;
    createMutation.mutate(pendingPayload);
  };

  // Get selected account for confirmation modal
  const selectedAccount = useMemo(
    () => accounts.find((acc: any) => acc.id === pendingPayload?.destination_account_id),
    [accounts, pendingPayload?.destination_account_id],
  );

  const selectedFreightAccount = useMemo(
    () => accounts.find((acc: any) => acc.id === pendingPayload?.freight_source_account_id),
    [accounts, pendingPayload?.freight_source_account_id],
  );

  return (
    <>
    <Dialog open={isOpen} onOpenChange={handleClose}>
      <DialogContent className="w-[95vw] max-w-4xl max-h-[90vh] overflow-hidden p-0 flex flex-col gap-0">
        <DialogHeader className="px-4 pt-4 pb-2 shrink-0">
          <DialogTitle className="text-base sm:text-lg">Purchase Return</DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="flex flex-col flex-1 min-h-0"
          >
            <div className="flex-1 overflow-y-auto px-4 pb-3 space-y-3">
              {/* Product + Date */}
              <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-start">
                <FormField
                  control={form.control}
                  name="product_id"
                  render={({ field }) => {
                    const selectedProduct = products.find((p: any) => p.id === field.value);
                    return (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-xs">Product *</FormLabel>
                        <Popover open={productComboboxOpen} onOpenChange={setProductComboboxOpen}>
                          <FormControl>
                            <PopoverTrigger asChild>
                              <Button
                                variant="outline"
                                role="combobox"
                                aria-expanded={productComboboxOpen}
                                className="w-full justify-between h-9"
                              >
                                <span className="truncate">
                                  {selectedProduct
                                    ? `${selectedProduct.name}${selectedProduct.brand ? ` - ${selectedProduct.brand}` : ""}`
                                    : "Select product..."}
                                </span>
                                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                              </Button>
                            </PopoverTrigger>
                          </FormControl>
                          <PopoverContent className="p-0 w-[var(--radix-popover-trigger-width)]" align="start">
                            <Command>
                              <CommandInput placeholder="Search name or brand..." />
                              <CommandList>
                                <CommandEmpty>No products found.</CommandEmpty>
                                <CommandGroup>
                                  {products.map((product: any) => (
                                    <CommandItem
                                      key={product.id}
                                      value={`${product.name} ${product.brand || ""}`}
                                      onSelect={() => {
                                        field.onChange(product.id);
                                        handleProductChange(product.id);
                                        setProductComboboxOpen(false);
                                      }}
                                    >
                                      <Check
                                        className={cn(
                                          "mr-2 h-4 w-4",
                                          field.value === product.id ? "opacity-100" : "opacity-0"
                                        )}
                                      />
                                      <span>
                                        {product.name}
                                        {product.brand ? ` - ${product.brand}` : ""}
                                      </span>
                                    </CommandItem>
                                  ))}
                                </CommandGroup>
                              </CommandList>
                            </Command>
                          </PopoverContent>
                        </Popover>
                        <FormMessage />
                      </FormItem>
                    );
                  }}
                />

                <FormField
                  control={form.control}
                  name="date"
                  render={({ field }) => (
                    <FormItem className="space-y-1 sm:w-[160px]">
                      <FormLabel className="text-xs">Date *</FormLabel>
                      <FormControl>
                        <Input type="date" max={today} className="h-9" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>

              {/* Batch picker — scrolls internally */}
              {selectedProductId && (
                <div className="rounded-md border">
                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b bg-muted/40">
                    <p className="text-xs font-medium">Select batch</p>
                    {vendorDetails && (
                      <p className="text-xs text-muted-foreground truncate">
                        {vendorDetails.name}
                        {vendorDetails.city && vendorDetails.city !== "-"
                          ? ` · ${vendorDetails.city}`
                          : ""}
                        {vendorDetails.number && vendorDetails.number !== "-"
                          ? ` · ${vendorDetails.number}`
                          : ""}
                      </p>
                    )}
                  </div>
                  {batchesLoading ? (
                    <div className="text-center py-3 text-sm text-muted-foreground">
                      Loading batches...
                    </div>
                  ) : batches.length === 0 ? (
                    <div className="text-center py-3 text-sm text-muted-foreground">
                      No available batches
                    </div>
                  ) : (
                    <div className="max-h-[168px] overflow-auto">
                      <RadioGroup value={selectedBatchId} onValueChange={handleBatchSelect}>
                        <Table>
                          <TableHeader>
                            <TableRow className="hover:bg-transparent">
                              <TableHead className="w-8 h-8 px-2" />
                              <TableHead className="h-8 px-2 text-xs">Date</TableHead>
                              <TableHead className="h-8 px-2 text-xs">Batch</TableHead>
                              <TableHead className="h-8 px-2 text-xs text-right">Price</TableHead>
                              <TableHead className="h-8 px-2 text-xs text-right">Avail</TableHead>
                              <TableHead className="h-8 px-2 text-xs text-right">Disc</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {batches.map((batch) => (
                              <TableRow
                                key={batch.id}
                                className={cn(
                                  "cursor-pointer",
                                  selectedBatchId === batch.id && "bg-muted/60"
                                )}
                                onClick={() => handleBatchSelect(batch.id)}
                              >
                                <TableCell
                                  className="px-2 py-1.5"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <RadioGroupItem
                                    value={batch.id}
                                    id={`batch-${batch.id}`}
                                  />
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs whitespace-nowrap">
                                  {new Date(batch.purchase_date).toLocaleDateString()}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs font-medium">
                                  {batch.batch_number}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs text-right tabular-nums">
                                  {parseFloat(batch.purchase_price_per_unit).toFixed(2)}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs text-right tabular-nums">
                                  {parseFloat(batch.available_quantity).toFixed(2)}
                                </TableCell>
                                <TableCell className="px-2 py-1.5 text-xs text-right tabular-nums">
                                  {batch.discount
                                    ? parseFloat(String(batch.discount)).toFixed(2)
                                    : "—"}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </RadioGroup>
                    </div>
                  )}
                </div>
              )}

              {/* Qty / price — single compact row */}
              {returnItems.map((item) => {
                const batch = batches.find((b) => b.id === item.batch_id);
                const maxQty = batch ? parseFloat(batch.available_quantity) : 0;
                return (
                  <div
                    key={item.batch_id}
                    className="rounded-md border px-3 py-2 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs font-medium truncate">
                        Return · {item.batch_number}
                        {(item.discount_per_unit || item.discount) && (
                          <span className="ml-2 font-normal text-muted-foreground">
                            Disc {item.discount_per_unit || "0"}/u
                            {item.discount ? ` · ${parseFloat(item.discount).toFixed(2)}` : ""}
                          </span>
                        )}
                      </p>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 w-7 p-0 shrink-0"
                        onClick={() => {
                          setReturnItems([]);
                          setSelectedBatchId("");
                          setVendorDetails(null);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">
                          Qty *{" "}
                          <span className="font-normal">(max {maxQty.toFixed(2)})</span>
                        </Label>
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={item.quantity}
                          onChange={(e) => {
                            const value = e.target.value;
                            if (value === "" || /^\d*\.?\d*$/.test(value)) {
                              handleReturnItemUpdate(item.batch_id, "quantity", value);
                            }
                          }}
                          placeholder="0.00"
                          className="h-9"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Price/unit *</Label>
                        <Input
                          type="text"
                          inputMode="decimal"
                          value={item.price_per_unit}
                          onChange={(e) => {
                            const value = e.target.value;
                            if (value === "" || /^\d*\.?\d*$/.test(value)) {
                              handleReturnItemUpdate(item.batch_id, "price_per_unit", value);
                            }
                          }}
                          placeholder="0.00"
                          className="h-9"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-xs text-muted-foreground">Total</Label>
                        <Input
                          value={item.total_amount}
                          readOnly
                          className="bg-muted h-9"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Payment + freight */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <FormField
                  control={form.control}
                  name="destination_account_id"
                  render={({ field }) => (
                    <FormItem className="space-y-1 col-span-2 sm:col-span-2">
                      <FormLabel className="text-xs">Credit to *</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="Destination account" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          {accounts.map((account: any) => (
                            <SelectItem key={account.id} value={account.id}>
                              {account.name} ({account.account_type})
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
                      <FormLabel className="text-xs">Payment mode</FormLabel>
                      <Select value={field.value} onValueChange={field.onChange}>
                        <FormControl>
                          <SelectTrigger className="h-9">
                            <SelectValue placeholder="Mode" />
                          </SelectTrigger>
                        </FormControl>
                        <SelectContent>
                          <SelectItem value="cash">Cash</SelectItem>
                          <SelectItem value="bank_transfer">Bank Transfer</SelectItem>
                          <SelectItem value="cheque">Cheque</SelectItem>
                          <SelectItem value="other">Other</SelectItem>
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
                      <FormLabel className="text-xs">Goods total</FormLabel>
                      <FormControl>
                        <Input {...field} readOnly className="bg-muted h-9" />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="paid_amount"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="text-xs">Pay amount</FormLabel>
                      <FormControl>
                        <Input
                          type="text"
                          inputMode="decimal"
                          className="h-9"
                          {...field}
                          placeholder="0.00"
                          onChange={(e) => {
                            const value = e.target.value;
                            if (value === "" || /^-?\d*\.?\d*$/.test(value)) {
                              field.onChange(value);
                            }
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="freight_amount"
                  render={({ field }) => (
                    <FormItem className="space-y-1">
                      <FormLabel className="text-xs">Return freight</FormLabel>
                      <FormControl>
                        <Input
                          type="text"
                          inputMode="decimal"
                          placeholder="0.00"
                          className="h-9"
                          {...field}
                          onChange={(e) => {
                            const value = e.target.value;
                            if (value === "" || /^\d*\.?\d*$/.test(value)) {
                              field.onChange(value);
                            }
                          }}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {freightAmountNum > 0 && (
                  <div className="space-y-1">
                    <Label className="text-xs">Freight paid by</Label>
                    <Select
                      value={returnFreightPayer}
                      onValueChange={(v) => {
                        const payer = v as ReturnFreightPayer;
                        setReturnFreightPayer(payer);
                        if (payer === "vendor") {
                          form.setValue("freight_source_account_id", null);
                        }
                        if (payer === "split") {
                          const half = (freightAmountNum / 2).toFixed(2);
                          const other = (freightAmountNum - parseFloat(half)).toFixed(2);
                          setSplitCompanyAmt(half);
                          setSplitVendorAmt(other);
                        }
                      }}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Who pays" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="company">Company</SelectItem>
                        <SelectItem value="vendor">Vendor</SelectItem>
                        <SelectItem value="split">Split</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                )}

                {freightAmountNum > 0 && companyFreightSharePreview > 0.005 && (
                  <FormField
                    control={form.control}
                    name="freight_source_account_id"
                    render={({ field }) => (
                      <FormItem className="space-y-1 col-span-2">
                        <FormLabel className="text-xs">
                          {returnFreightPayer === "split"
                            ? "Pay company share from *"
                            : "Pay freight from *"}
                        </FormLabel>
                        <Select
                          value={field.value || undefined}
                          onValueChange={field.onChange}
                        >
                          <FormControl>
                            <SelectTrigger className="h-9">
                              <SelectValue placeholder="Cash/bank account" />
                            </SelectTrigger>
                          </FormControl>
                          <SelectContent>
                            {accounts.map((account: any) => (
                              <SelectItem key={account.id} value={account.id}>
                                {account.name} ({account.account_type})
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

              {returnFreightPayer === "split" && freightAmountNum > 0 && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Company share</Label>
                    <Input
                      inputMode="decimal"
                      className="h-9"
                      value={splitCompanyAmt}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === "" || /^\d*\.?\d*$/.test(value)) {
                          setSplitCompanyAmt(value);
                          const co = parseFloat(value) || 0;
                          setSplitVendorAmt(
                            Math.max(0, freightAmountNum - co).toFixed(2)
                          );
                        }
                      }}
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Vendor share</Label>
                    <Input
                      inputMode="decimal"
                      className="h-9"
                      value={splitVendorAmt}
                      onChange={(e) => {
                        const value = e.target.value;
                        if (value === "" || /^\d*\.?\d*$/.test(value)) {
                          setSplitVendorAmt(value);
                          const ve = parseFloat(value) || 0;
                          setSplitCompanyAmt(
                            Math.max(0, freightAmountNum - ve).toFixed(2)
                          );
                        }
                      }}
                    />
                  </div>
                  {splitMismatch && (
                    <p className="col-span-2 text-xs text-destructive">
                      Shares must equal freight ({freightAmountNum.toFixed(2)})
                    </p>
                  )}
                </div>
              )}

              {(inboundFreightLossTotal > 0 || returnFreightLossPreview > 0) && (
                <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs text-rose-900 flex flex-wrap gap-x-3 gap-y-0.5">
                  <span className="font-medium">Company loss:</span>
                  {inboundFreightLossTotal > 0 && (
                    <span>
                      Inbound freight{" "}
                      <span className="font-semibold tabular-nums">
                        {inboundFreightLossTotal.toFixed(2)}
                      </span>
                    </span>
                  )}
                  {returnFreightLossPreview > 0 && (
                    <span>
                      Return freight{" "}
                      <span className="font-semibold tabular-nums">
                        {returnFreightLossPreview.toFixed(2)}
                      </span>
                    </span>
                  )}
                </div>
              )}

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs">Notes</FormLabel>
                    <FormControl>
                      <Textarea
                        {...field}
                        rows={2}
                        className="min-h-[56px] resize-none"
                        placeholder="Optional"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="shrink-0 flex justify-end gap-2 border-t px-4 py-3 bg-background">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={createMutation.isPending || (freightAmountNum > 0 && splitMismatch)}
              >
                {createMutation.isPending && (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                )}
                Create Purchase Return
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
        setPendingPayload(null);
        setPendingReturnItems([]);
        setPendingVendorDetails(null);
        setPendingProductName("");
      }
    }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-4 gap-3">
        <DialogHeader className="pb-0">
          <DialogTitle className="text-base">Confirm Purchase Return</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            <p>
              <span className="text-muted-foreground">Product:</span>{" "}
              <span className="font-medium">{pendingProductName || "—"}</span>
            </p>
            <p>
              <span className="text-muted-foreground">Date:</span>{" "}
              <span className="font-medium">
                {pendingPayload?.date
                  ? new Date(pendingPayload.date).toLocaleDateString("en-PK")
                  : "—"}
              </span>
            </p>
            {pendingVendorDetails && (
              <p className="col-span-2">
                <span className="text-muted-foreground">Vendor:</span>{" "}
                <span className="font-medium">
                  {pendingVendorDetails.name || "—"}
                  {pendingVendorDetails.city ? ` · ${pendingVendorDetails.city}` : ""}
                </span>
              </p>
            )}
            <p className="col-span-2">
              <span className="text-muted-foreground">Credit to:</span>{" "}
              <span className="font-medium">
                {selectedAccount
                  ? `${selectedAccount.name} (${selectedAccount.account_type})`
                  : "—"}
              </span>
            </p>
          </div>

          {/* Return Items Table */}
          {pendingReturnItems.length > 0 && (
            <div className="border rounded-md overflow-hidden">
              <table className="w-full text-sm">
                <thead className="bg-muted">
                  <tr>
                    <th className="px-3 py-2 text-left">Product</th>
                    <th className="px-3 py-2 text-left">Batch Number</th>
                    <th className="px-3 py-2 text-right">Qty</th>
                    <th className="px-3 py-2 text-right">Price/Unit</th>
                    <th className="px-3 py-2 text-right">Disc./Unit</th>
                    <th className="px-3 py-2 text-right">Discount</th>
                    <th className="px-3 py-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {pendingReturnItems.map((item) => (
                    <tr key={item.batch_id} className="border-t">
                      <td className="px-3 py-2">{item.product_name}</td>
                      <td className="px-3 py-2">{item.batch_number}</td>
                      <td className="px-3 py-2 text-right">{item.quantity}</td>
                      <td className="px-3 py-2 text-right">{item.price_per_unit}</td>
                      <td className="px-3 py-2 text-right">{item.discount_per_unit || '0.00'}</td>
                      <td className="px-3 py-2 text-right">{item.discount || '0.00'}</td>
                      <td className="px-3 py-2 text-right">{item.total_amount}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Goods total</p>
              <p className="font-semibold tabular-nums">
                {pendingPayload?.total_amount || "0.00"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Pay amount</p>
              <p className="font-semibold tabular-nums">
                {pendingPayload?.paid_amount || "0.00"}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Mode</p>
              <p className="font-semibold">{pendingPayload?.mode_of_payment || "—"}</p>
            </div>
            {(parseFloat(pendingPayload?.freight_amount || "0") || 0) > 0 && (
              <div>
                <p className="text-xs text-muted-foreground">Freight</p>
                <p className="font-semibold tabular-nums">
                  {pendingPayload?.freight_amount}
                  <span className="ml-1 font-normal text-muted-foreground">
                    (
                    {pendingPayload?.freight_company_share != null &&
                    parseFloat(String(pendingPayload.freight_company_share)) > 0 &&
                    parseFloat(String(pendingPayload.freight_company_share)) <
                      parseFloat(String(pendingPayload.freight_amount)) - 0.005
                      ? "Split"
                      : pendingPayload?.freight_source_account_id
                        ? "Company"
                        : "Vendor"}
                    )
                  </span>
                </p>
                {pendingPayload?.freight_company_share != null && (
                  <p className="text-xs text-muted-foreground tabular-nums">
                    Co{" "}
                    {parseFloat(String(pendingPayload.freight_company_share)).toFixed(2)}
                    {" / Ven "}
                    {(
                      parseFloat(String(pendingPayload.freight_amount)) -
                      parseFloat(String(pendingPayload.freight_company_share))
                    ).toFixed(2)}
                  </p>
                )}
                {pendingPayload?.freight_source_account_id && (
                  <p className="text-xs text-muted-foreground truncate">
                    from{" "}
                    {selectedFreightAccount
                      ? selectedFreightAccount.name
                      : pendingPayload.freight_source_account_id}
                  </p>
                )}
              </div>
            )}
          </div>

          {(() => {
            const inboundLoss = pendingReturnItems.reduce((sum, item) => {
              const batch = batches.find((b) => b.id === item.batch_id);
              return sum + calcInboundFreightLoss(batch, parseFloat(item.quantity) || 0);
            }, 0);
            const returnLoss = pendingPayload?.freight_source_account_id
              ? parseFloat(
                  String(
                    pendingPayload?.freight_company_share ??
                      pendingPayload?.freight_amount ??
                      0
                  )
                ) || 0
              : 0;
            if (inboundLoss <= 0 && returnLoss <= 0) return null;
            return (
              <div className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-900 space-y-1">
                <p className="font-medium">Company loss</p>
                {inboundLoss > 0 && (
                  <p>
                    Inbound freight (AP still due):{" "}
                    <span className="font-semibold tabular-nums">{inboundLoss.toFixed(2)}</span>
                  </p>
                )}
                {returnLoss > 0 && (
                  <p>
                    Return freight paid:{" "}
                    <span className="font-semibold tabular-nums">{returnLoss.toFixed(2)}</span>
                  </p>
                )}
              </div>
            );
          })()}

          {pendingPayload?.description && (
            <p className="text-xs text-muted-foreground whitespace-pre-wrap line-clamp-3 bg-muted/60 px-2 py-1.5 rounded">
              {pendingPayload.description}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setIsConfirmOpen(false);
                setPendingPayload(null);
                setPendingReturnItems([]);
                setPendingVendorDetails(null);
                setPendingProductName("");
              }}
              disabled={createMutation.isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleConfirmPurchaseReturn}
              disabled={createMutation.isPending}
              className="flex items-center gap-2"
            >
              {createMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              Confirm
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  </>
  );
}

