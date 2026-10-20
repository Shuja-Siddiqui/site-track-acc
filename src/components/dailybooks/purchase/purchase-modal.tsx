import { useEffect, useState, useMemo, useRef } from "react";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { insertTransactionSchema, type InsertTransaction } from "@shared/schema";
import { MODE_OF_PAYMENT_OPTIONS } from "@/types/transactions";
import { useAuth } from "@/contexts/auth-context";
import { Loader2, Plus, Trash2, Check, ChevronsUpDown } from "lucide-react";
import { cn, scrollFormToTop } from "@/lib/utils";
import {
  getFreightPayerDescription,
  shouldBillDispatchFreightToClient,
} from "@/lib/freight-payer";

/** Who paid freight — encoded as freight_paid + freight_source_account_id (no DB column). */
type FreightPayer = "vendor" | "company" | "client";

function encodeFreightPayer(payer: FreightPayer, sourceAccountId?: string | null) {
  if (payer === "vendor") {
    return { freight_paid: false as const, freight_source_account_id: null as string | null };
  }
  if (payer === "company") {
    return {
      freight_paid: true as const,
      freight_source_account_id: sourceAccountId || null,
    };
  }
  // client paid — no cash / AP / AR freight movement
  return { freight_paid: true as const, freight_source_account_id: null as string | null };
}

function freightPayerLabel(payer: FreightPayer) {
  if (payer === "vendor") return "Vendor (AP + client reimburses)";
  if (payer === "company") return "Company (client reimburses)";
  return "Client (no books)";
}

interface PurchaseItem {
  id: string;
  product_id: string;
  product_name: string;
  quantity: string;
  unit: string;
  per_unit_rate: string;
  discount_percentage: string; // NEW: Discount percentage
  discount_per_unit: string; // NEW: Auto-calculated discount per unit
  discount: string; // NEW: Total discount amount
  total_amount: string;
  sale_price_per_unit: string; // Used when recording nested sale (client dispatch)
}

export type PurchaseModalMode = "warehouse" | "client-dispatch";

interface PurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
  /** warehouse = stock to warehouse; client-dispatch = buy & send to client (sale always recorded) */
  mode?: PurchaseModalMode;
}

// Searchable Vendor Select Component
interface SearchableVendorSelectProps {
  form: any;
  accountPayables: any[];
}

function SearchableVendorSelect({ form, accountPayables }: SearchableVendorSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const field = form.watch('account_payable_id');
  
  const filteredVendors = accountPayables.filter((ap: any) =>
    ap.name?.toLowerCase().includes(searchValue.toLowerCase()) ||
    ap.city?.toLowerCase().includes(searchValue.toLowerCase()) ||
    ap.number?.toLowerCase().includes(searchValue.toLowerCase())
  );
  const selectedVendor = accountPayables.find((ap: any) => ap.id === field);

  return (
    <FormField
      control={form.control}
      name="account_payable_id"
      render={({ field: formField }) => (
        <FormItem className="space-y-1">
          <FormLabel>Account Payable (Vendor) <span className="text-destructive">*</span></FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant="outline"
                  role="combobox"
                  className={cn(
                    "w-full justify-between",
                    !formField.value && "text-muted-foreground"
                  )}
                >
                  <span className="truncate">
                    {selectedVendor ? `${selectedVendor.name}${selectedVendor.city ? ` - ${selectedVendor.city}` : ''}` : "Select vendor..."}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-full p-0" align="start">
              <Command>
                <CommandInput
                  placeholder="Search vendor..."
                  value={searchValue}
                  onValueChange={setSearchValue}
                />
                <CommandList>
                  <CommandEmpty>No vendor found.</CommandEmpty>
                  <CommandGroup>
                    {filteredVendors.map((ap: any) => (
                      <CommandItem
                        key={ap.id}
                        value={`${ap.name} ${ap.city || ''} ${ap.number || ''}`}
                        onSelect={() => {
                          formField.onChange(ap.id);
                          setOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            formField.value === ap.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {ap.name}{ap.city ? ` - ${ap.city}` : ''}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

// Searchable Purchaser Select Component
interface SearchablePurchaserSelectProps {
  form: any;
  purchasers: any[];
  selectedAccountPayableId: string | null | undefined;
}

function SearchablePurchaserSelect({ form, purchasers, selectedAccountPayableId }: SearchablePurchaserSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const field = form.watch('purchaser_id');
  
  const filteredPurchasers = purchasers.filter((p: any) =>
    p.name?.toLowerCase().includes(searchValue.toLowerCase()) ||
    p.city?.toLowerCase().includes(searchValue.toLowerCase())
  );
  const selectedPurchaser = purchasers.find((p: any) => p.id === field);

  return (
    <FormField
      control={form.control}
      name="purchaser_id"
      render={({ field: formField }) => (
        <FormItem className="space-y-1">
          <FormLabel>Purchaser <span className="text-destructive">*</span></FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant="outline"
                  role="combobox"
                  disabled={!selectedAccountPayableId || purchasers.length === 0}
                  className={cn(
                    "w-full justify-between",
                    !formField.value && "text-muted-foreground"
                  )}
                >
                  <span className="truncate">
                    {selectedPurchaser ? `${selectedPurchaser.name}${selectedPurchaser.city ? ` - ${selectedPurchaser.city}` : ''}` : 
                     !selectedAccountPayableId ? "Select vendor first" :
                     purchasers.length === 0 ? "No purchasers available" :
                     "Select purchaser..."}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-full p-0" align="start">
              <Command>
                <CommandInput
                  placeholder="Search purchaser..."
                  value={searchValue}
                  onValueChange={setSearchValue}
                />
                <CommandList>
                  <CommandEmpty>No purchaser found.</CommandEmpty>
                  <CommandGroup>
                    {filteredPurchasers.map((p: any) => (
                      <CommandItem
                        key={p.id}
                        value={`${p.name} ${p.city || ''}`}
                        onSelect={() => {
                          formField.onChange(p.id);
                          setOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            formField.value === p.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {p.name}{p.city ? ` - ${p.city}` : ''}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

// Searchable Account Receivable Select (for client dispatch destination)
interface SearchableAccountReceivableSelectProps {
  form: any;
  accountReceivables: any[];
}

function SearchableAccountReceivableSelect({ form, accountReceivables }: SearchableAccountReceivableSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const field = form.watch('account_receivable_id');
  
  const filteredAccountReceivables = accountReceivables.filter((ar: any) => {
    const searchLower = searchValue.toLowerCase();
    return (
      ar.name?.toLowerCase().includes(searchLower) ||
      ar.city?.toLowerCase().includes(searchLower) ||
      ar.number?.toLowerCase().includes(searchLower) ||
      ar.ar_id?.toLowerCase().includes(searchLower)
    );
  });
  const selectedAccountReceivable = accountReceivables.find((ar: any) => ar.id === field);

  return (
    <FormField
      control={form.control}
      name="account_receivable_id"
      render={({ field: formField }) => (
        <FormItem className="space-y-1">
          <FormLabel>Account Receivable (Client) <span className="text-destructive">*</span></FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant="outline"
                  role="combobox"
                  className={cn(
                    "w-full justify-between",
                    !formField.value && "text-muted-foreground"
                  )}
                >
                  <span className="truncate">
                    {selectedAccountReceivable 
                      ? `${selectedAccountReceivable.name}${selectedAccountReceivable.city ? ` - ${selectedAccountReceivable.city}` : ''}`
                      : "Select client..."}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <Command>
                <CommandInput
                  placeholder="Search client..."
                  value={searchValue}
                  onValueChange={setSearchValue}
                />
                <CommandList>
                  <CommandEmpty>No client found.</CommandEmpty>
                  <CommandGroup>
                    {filteredAccountReceivables.map((ar: any) => (
                      <CommandItem
                        key={ar.id}
                        value={`${ar.name} ${ar.city || ''} ${ar.number || ''} ${ar.ar_id || ''}`}
                        onSelect={() => {
                          formField.onChange(ar.id);
                          setOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            formField.value === ar.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {ar.name}{ar.city ? ` - ${ar.city}` : ''}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** Cash/bank account that receives sale payment from the client */
function SearchableReceivingAccountSelect({
  accounts,
  value,
  onChange,
}: {
  accounts: any[];
  value: string;
  onChange: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");

  const filteredAccounts = accounts.filter(
    (acc: any) =>
      acc.name?.toLowerCase().includes(searchValue.toLowerCase()) ||
      acc.account_number?.toLowerCase().includes(searchValue.toLowerCase())
  );
  const selectedAccount = accounts.find((acc: any) => acc.id === value);

  return (
    <div className="flex flex-col gap-1.5">
      <div className="h-5 flex items-center">
        <label className="text-sm font-medium leading-none">
          Receiving Account <span className="text-destructive">*</span>
        </label>
      </div>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between h-9"
          >
            <span className="truncate">
              {selectedAccount
                ? `${selectedAccount.name}${
                    selectedAccount.account_number
                      ? ` (${selectedAccount.account_number})`
                      : ""
                  }`
                : "Where sale payment is received..."}
            </span>
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
          <Command>
            <CommandInput
              placeholder="Search accounts..."
              value={searchValue}
              onValueChange={setSearchValue}
            />
            <CommandList>
              <CommandEmpty>No account found.</CommandEmpty>
              <CommandGroup>
                {filteredAccounts.map((acc: any) => (
                  <CommandItem
                    key={acc.id}
                    value={`${acc.name} ${acc.account_number || ""}`}
                    onSelect={() => {
                      onChange(acc.id);
                      setOpen(false);
                      setSearchValue("");
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        value === acc.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <div className="flex flex-col">
                      <span>{acc.name}</span>
                      {acc.account_number && (
                        <span className="text-xs text-muted-foreground">
                          {acc.account_number}
                        </span>
                      )}
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

// Searchable From Account Select Component
interface SearchableFromAccountSelectProps {
  form: any;
  accounts: any[];
}

function SearchableFromAccountSelect({ form, accounts }: SearchableFromAccountSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const field = form.watch('source_account_id');
  
  const filteredAccounts = accounts.filter((acc: any) =>
    acc.name?.toLowerCase().includes(searchValue.toLowerCase()) ||
    acc.account_number?.toLowerCase().includes(searchValue.toLowerCase())
  );
  const selectedAccount = accounts.find((acc: any) => acc.id === field);

  return (
    <FormField
      control={form.control}
      name="source_account_id"
      render={({ field: formField }) => (
        <FormItem className="space-y-1">
          <FormLabel>From Account <span className="text-destructive">*</span></FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={open}
                  className="w-full justify-between"
                  data-testid="select-source-account"
                >
                  {selectedAccount
                    ? `${selectedAccount.name}${selectedAccount.account_number ? ` (${selectedAccount.account_number})` : ""}`
                    : "Select account"}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <Command>
                <CommandInput
                  placeholder="Search accounts..."
                  value={searchValue}
                  onValueChange={setSearchValue}
                />
                <CommandList>
                  <CommandEmpty>No account found.</CommandEmpty>
                  <CommandGroup>
                    {filteredAccounts.map((acc: any) => (
                      <CommandItem
                        key={acc.id}
                        value={`${acc.name} ${acc.account_number || ""}`}
                        onSelect={() => {
                          formField.onChange(acc.id);
                          setOpen(false);
                          setSearchValue("");
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            formField.value === acc.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <div className="flex flex-col">
                          <span>{acc.name}</span>
                          {acc.account_number && (
                            <span className="text-xs text-muted-foreground">
                              {acc.account_number}
                            </span>
                          )}
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

/** Account that pays freight for this purchase batch */
function SearchableFreightAccountSelect({ form, accounts }: SearchableFromAccountSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const field = form.watch("freight_source_account_id");

  const filteredAccounts = accounts.filter(
    (acc: any) =>
      acc.name?.toLowerCase().includes(searchValue.toLowerCase()) ||
      acc.account_number?.toLowerCase().includes(searchValue.toLowerCase())
  );
  const selectedAccount = accounts.find((acc: any) => acc.id === field);

  return (
    <FormField
      control={form.control}
      name="freight_source_account_id"
      render={({ field: formField }) => (
        <FormItem className="space-y-1">
          <FormLabel>
            Freight Paid From Account <span className="text-destructive">*</span>
          </FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant="outline"
                  role="combobox"
                  aria-expanded={open}
                  className="w-full justify-between"
                  data-testid="select-freight-source-account"
                >
                  {selectedAccount
                    ? `${selectedAccount.name}${selectedAccount.account_number ? ` (${selectedAccount.account_number})` : ""}`
                    : "Select account that paid freight"}
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
              <Command>
                <CommandInput
                  placeholder="Search accounts..."
                  value={searchValue}
                  onValueChange={setSearchValue}
                />
                <CommandList>
                  <CommandEmpty>No account found.</CommandEmpty>
                  <CommandGroup>
                    {filteredAccounts.map((acc: any) => (
                      <CommandItem
                        key={acc.id}
                        value={`${acc.name} ${acc.account_number || ""}`}
                        onSelect={() => {
                          formField.onChange(acc.id);
                          form.clearErrors("freight_source_account_id");
                          setOpen(false);
                          setSearchValue("");
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            formField.value === acc.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <div className="flex flex-col">
                          <span>{acc.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {[acc.account_number, acc.balance != null ? `Bal: ${acc.balance}` : null]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

// Searchable Payment Mode Select Component
interface SearchablePaymentModeSelectProps {
  form: any;
}

function SearchablePaymentModeSelect({ form }: SearchablePaymentModeSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const field = form.watch('mode_of_payment');
  
  const filteredModes = MODE_OF_PAYMENT_OPTIONS.filter((option) =>
    option.label.toLowerCase().includes(searchValue.toLowerCase()) ||
    option.value.toLowerCase().includes(searchValue.toLowerCase())
  );
  const selectedMode = MODE_OF_PAYMENT_OPTIONS.find((option) => option.value === field);

  return (
    <FormField
      control={form.control}
      name="mode_of_payment"
      render={({ field: formField }) => (
        <FormItem className="space-y-1">
          <FormLabel>Payment Mode</FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant="outline"
                  role="combobox"
                  className={cn(
                    "w-full justify-between",
                    !formField.value && "text-muted-foreground"
                  )}
                >
                  <span className="truncate">
                    {selectedMode ? selectedMode.label : "Select payment mode..."}
                  </span>
                  <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
                </Button>
              </FormControl>
            </PopoverTrigger>
            <PopoverContent className="w-full p-0" align="start">
              <Command>
                <CommandInput
                  placeholder="Search payment mode..."
                  value={searchValue}
                  onValueChange={setSearchValue}
                />
                <CommandList>
                  <CommandEmpty>No payment mode found.</CommandEmpty>
                  <CommandGroup>
                    {filteredModes.map((option) => (
                      <CommandItem
                        key={option.value}
                        value={option.value}
                        onSelect={() => {
                          formField.onChange(option.value);
                          setOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            formField.value === option.value ? "opacity-100" : "opacity-0"
                          )}
                        />
                        {option.label}
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <FormMessage />
        </FormItem>
      )}
    />
  );
}

// Product Row Component for table layout
/** Net purchase rate after line discount (matches batch purchase_price_per_unit). */
function discountedRatePerUnit(item: PurchaseItem): number {
  const rate = parseFloat(item.per_unit_rate) || 0;
  const disc = parseFloat(item.discount_per_unit) || 0;
  return Math.max(0, rate - disc);
}

interface ProductRowProps {
  item: PurchaseItem;
  availableProducts: any[];
  selectedProduct: any;
  updatePurchaseItem: (id: string, field: keyof PurchaseItem, value: string) => void;
  updateProductName: (id: string, productId: string) => void;
  removePurchaseItem: (id: string) => void;
  showSalePrice?: boolean;
  /** Client dispatch: show rate+freight before Sale Rate */
  showLandedCost?: boolean;
  landedPerUnit?: number;
}

function ProductRow({ 
  item, 
  availableProducts, 
  selectedProduct, 
  updatePurchaseItem, 
  updateProductName, 
  removePurchaseItem,
  showSalePrice = false,
  showLandedCost = false,
  landedPerUnit = 0,
}: ProductRowProps) {
  const [productOpen, setProductOpen] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const filteredProducts = availableProducts.filter((p: any) =>
    p.name?.toLowerCase().includes(productSearch.toLowerCase()) ||
    p.brand?.toLowerCase().includes(productSearch.toLowerCase())
  );

  const saleRate = parseFloat(item.sale_price_per_unit) || 0;
  const saleBelowLanded =
    showSalePrice &&
    showLandedCost &&
    saleRate > 0 &&
    landedPerUnit > 0 &&
    saleRate < landedPerUnit - 0.005;

  return (
    <tr className="border-b">
      <td className="px-2 py-2 w-[180px] min-w-[180px] max-w-[180px]">
        <Popover open={productOpen} onOpenChange={setProductOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              role="combobox"
              className={cn(
                "w-full justify-between h-8 text-xs min-w-0",
                !item.product_id && "text-muted-foreground"
              )}
            >
              <span className="truncate text-xs min-w-0 flex-1 text-left">
                {selectedProduct 
                  ? (selectedProduct.brand ? `${selectedProduct.brand} - ${selectedProduct.name}` : selectedProduct.name)
                  : "Select product..."}
              </span>
              <ChevronsUpDown className="ml-2 h-3 w-3 shrink-0 opacity-50 flex-shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[300px] p-0" align="start">
            <Command>
              <CommandInput
                placeholder="Search product..."
                value={productSearch}
                onValueChange={setProductSearch}
              />
              <CommandList>
                <CommandEmpty>No product found.</CommandEmpty>
                <CommandGroup>
                  {filteredProducts.map((product: any) => (
                    <CommandItem
                      key={product.id}
                      value={`${product.name} ${product.brand || ''}`}
                      onSelect={() => {
                        updatePurchaseItem(item.id, 'product_id', product.id);
                        updateProductName(item.id, product.id);
                        setProductOpen(false);
                      }}
                    >
                      <Check
                        className={cn(
                          "mr-2 h-4 w-4",
                          item.product_id === product.id ? "opacity-100" : "opacity-0"
                        )}
                      />
                      {product.brand ? `${product.brand} - ${product.name}` : product.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      </td>
      <td className="px-2 py-2 w-[80px] min-w-[80px] max-w-[80px]">
        <Input
          type="text"
          inputMode="decimal"
          placeholder="0"
          value={item.quantity}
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
            updatePurchaseItem(item.id, 'quantity', value);
          }}
          className="h-8 text-xs text-center w-full"
        />
      </td>
      <td className="px-2 py-2 w-[60px] min-w-[60px] max-w-[60px]">
        <span
          className="flex h-8 items-center justify-center text-xs text-muted-foreground pointer-events-none select-none"
          aria-readonly="true"
          title="Filled from product"
        >
          {item.unit || "—"}
        </span>
      </td>
      <td className="px-2 py-2 w-[80px] min-w-[80px] max-w-[80px]">
        <Input
          type="text"
          inputMode="decimal"
          placeholder="0.00"
          value={item.per_unit_rate}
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
            updatePurchaseItem(item.id, 'per_unit_rate', value);
          }}
          className="h-8 text-xs text-center w-full"
        />
      </td>
      <td className="px-2 py-2 w-[70px] min-w-[70px] max-w-[70px]">
        <Input
          type="text"
          inputMode="decimal"
          placeholder="0"
          value={item.discount_percentage || "0"}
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
            const numValue = parseFloat(value) || 0;
            if (numValue > 100) value = "100";
            updatePurchaseItem(item.id, 'discount_percentage', value);
          }}
          className="h-8 text-xs text-center w-full"
        />
      </td>
      <td className="px-2 py-2 w-[90px] min-w-[90px] max-w-[90px]">
        <span
          className="flex h-8 items-center justify-center text-xs tabular-nums text-muted-foreground pointer-events-none select-none"
          aria-readonly="true"
          title="Calculated"
        >
          {item.discount_per_unit || "0.00"}
        </span>
      </td>
      <td className="px-2 py-2 w-[100px] min-w-[100px] max-w-[100px]">
        <span
          className="flex h-8 items-center justify-center text-xs tabular-nums text-muted-foreground pointer-events-none select-none"
          aria-readonly="true"
          title="Calculated"
        >
          {item.discount || "0.00"}
        </span>
      </td>
      <td className="px-2 py-2 w-[90px] min-w-[90px] max-w-[90px]">
        <span
          className="flex h-8 items-center justify-center text-xs tabular-nums font-medium text-foreground pointer-events-none select-none"
          aria-readonly="true"
          title="Calculated"
        >
          {item.total_amount || "0.00"}
        </span>
      </td>
      {showLandedCost && (
        <td className="px-2 py-2 w-[95px] min-w-[95px] max-w-[95px]">
          <span
            className="flex h-8 items-center justify-center text-xs tabular-nums text-muted-foreground pointer-events-none select-none"
            aria-readonly="true"
            title="Rate after discount + freight share"
          >
            {landedPerUnit > 0 ? landedPerUnit.toFixed(2) : "0.00"}
          </span>
        </td>
      )}
      {showSalePrice && (
        <td className="px-2 py-2 w-[90px] min-w-[90px] max-w-[90px]">
          <Input
            type="text"
            inputMode="decimal"
            placeholder="0.00"
            value={item.sale_price_per_unit || ""}
            title={saleBelowLanded ? "Below landed cost" : undefined}
            onChange={(e) => {
              let value = e.target.value;
              value = value.replace(/[^0-9.]/g, '');
              const parts = value.split('.');
              if (parts.length > 2) {
                value = `${parts[0]}.${parts.slice(1).join('')}`;
              }
              updatePurchaseItem(item.id, 'sale_price_per_unit', value);
            }}
            className={cn(
              "h-8 text-xs text-center w-full",
              saleBelowLanded &&
                "border-amber-400 bg-amber-50 text-amber-950 focus-visible:ring-amber-400"
            )}
          />
        </td>
      )}
      <td className="px-2 py-2 w-[40px] min-w-[40px] max-w-[40px]">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => removePurchaseItem(item.id)}
          className="h-8 w-8 p-0 text-destructive hover:text-destructive"
        >
          <Trash2 className="h-3 w-3" />
        </Button>
      </td>
    </tr>
  );
}

export function PurchaseModal({
  isOpen,
  onClose,
  onSuccess,
  mode = "warehouse",
}: PurchaseModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth(); // Get current user for user_id field
  const isClientDispatch = mode === "client-dispatch";
  const fixedDestination: "warehouse" | "client" = isClientDispatch ? "client" : "warehouse";

  // Get today's date in YYYY-MM-DD format for max date validation
  const today = new Date().toISOString().split('T')[0];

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

  const form = useForm<InsertTransaction>({
    resolver: zodResolver(insertTransactionSchema),
    defaultValues: {
      type: "purchase",
      total_amount: "0.00",
      description: "",
      mode_of_payment: "bank_transfer",
      paid_amount: "",
      freight_amount: "0.00",
      freight_paid: false,
      freight_source_account_id: "",
      remaining_payment: "0.00",
      date: new Date().toISOString().split('T')[0],
      purchase_invoice_number: "",
      stock_destination: fixedDestination,
      account_receivable_id: "",
    },
  });

  const selectedAccountPayableId = form.watch('account_payable_id');
  const stockDestination = fixedDestination;
  const [recordSaleNow, setRecordSaleNow] = useState(isClientDispatch);
  const [salePaidAmount, setSalePaidAmount] = useState("");
  const [saleReceivingAccountId, setSaleReceivingAccountId] = useState("");
  const [pendingSalePayload, setPendingSalePayload] = useState<any | null>(null);
  const [freightPayer, setFreightPayer] = useState<FreightPayer>("vendor");
  const formScrollRef = useRef<HTMLDivElement>(null);

  const { data: vendorProductsResponse } = useQuery({
    queryKey: ['/api/account-payables', selectedAccountPayableId, 'products'],
    queryFn: () => apiRequest('GET', `/api/account-payables/${selectedAccountPayableId}/products`),
    enabled: !!selectedAccountPayableId,
  });
  const products = vendorProductsResponse?.data || [];

  const { data: vendorPurchasersResponse } = useQuery({
    queryKey: ['/api/account-payables', selectedAccountPayableId, 'purchasers'],
    queryFn: () => apiRequest('GET', `/api/account-payables/${selectedAccountPayableId}/purchasers`),
    enabled: !!selectedAccountPayableId,
  });
  const purchasers = vendorPurchasersResponse?.data || [];

  // Purchase items state
  const [purchaseItems, setPurchaseItems] = useState<PurchaseItem[]>([]);
  const [calculatedTotal, setCalculatedTotal] = useState<number>(0);
  const [remainingPayment, setRemainingPayment] = useState<number>(0);

  /** Sum of qty × sale rate — amount expected from the client */
  const computedSaleTotal = useMemo(() => {
    return purchaseItems.reduce((sum, item) => {
      const qty = parseFloat(item.quantity) || 0;
      const rate = parseFloat(item.sale_price_per_unit) || 0;
      return sum + qty * rate;
    }, 0);
  }, [purchaseItems]);

  // Keep "Sale paid amount" in sync with sale rates / qty (user can still edit for partial)
  useEffect(() => {
    if (!recordSaleNow || !isClientDispatch) return;
    setSalePaidAmount(computedSaleTotal > 0 ? computedSaleTotal.toFixed(2) : "");
  }, [computedSaleTotal, recordSaleNow, isClientDispatch]);

  const freightAmtWatch = parseFloat(form.watch("freight_amount") || "0") || 0;

  /** Same as API: freightAmount / totalQty across all purchase lines */
  const freightPerUnit = useMemo(() => {
    const totalQty = purchaseItems.reduce(
      (sum, item) => sum + (parseFloat(item.quantity) || 0),
      0
    );
    if (freightAmtWatch <= 0 || totalQty <= 0) return 0;
    return freightAmtWatch / totalQty;
  }, [purchaseItems, freightAmtWatch]);

  /** Confirm warning when any sale rate is at or below landed (rate + freight). */
  const anySaleBelowLanded = useMemo(() => {
    if (!isClientDispatch || !recordSaleNow) return false;
    return purchaseItems.some((item) => {
      const sale = parseFloat(item.sale_price_per_unit) || 0;
      if (sale <= 0) return false;
      const landed = discountedRatePerUnit(item) + freightPerUnit;
      return landed > 0 && sale <= landed + 0.005;
    });
  }, [purchaseItems, freightPerUnit, isClientDispatch, recordSaleNow]);
  const deferredFreightToClient =
    isClientDispatch &&
    !recordSaleNow &&
    shouldBillDispatchFreightToClient(freightPayer) &&
    freightAmtWatch > 0;

  useEffect(() => {
    if (parseFloat(salePaidAmount || "0") <= 0) {
      setSaleReceivingAccountId("");
    }
  }, [salePaidAmount]);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [pendingTransaction, setPendingTransaction] = useState<InsertTransaction | null>(null);
  const [pendingProductsPayload, setPendingProductsPayload] = useState<any[]>([]);
  const [pendingDisplayItems, setPendingDisplayItems] = useState<PurchaseItem[]>([]);

  const calculateRemainingWithFreight = (
    baseTotal: number,
    paidAmount: number,
    freightAmount: number,
    freightPaid: boolean
  ) => {
    return (baseTotal - paidAmount) + (freightPaid ? 0 : freightAmount);
  };

  // Reset dependent state when account payable changes
  useEffect(() => {
    setPurchaseItems([]);
    setCalculatedTotal(0);
    setRemainingPayment(0);
      form.setValue('purchaser_id', '' as any);
  }, [selectedAccountPayableId]);

  const createPurchaseWithProductsMutation = useMutation({
    mutationFn: (data: { transaction: InsertTransaction; products: any[]; sale?: any }) => 
      apiRequest('POST', '/api/transactions/purchase-with-products', data),
    onSuccess: async (data: any) => {
      const purchaseResult = data?.data?.purchase || data?.data;
      const saleResult = data?.data?.sale;

      // Invalidate all relevant queries for real-time updates
      queryClient.invalidateQueries({ queryKey: ['/api/transactions'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transactions', 'purchase'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transactions', 'sale'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transactions/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transactions/stats', 'purchase'] });
      queryClient.invalidateQueries({ queryKey: ['/api/accounts'] });
      queryClient.invalidateQueries({ queryKey: ['/api/accounts/stats'] });
      queryClient.invalidateQueries({ queryKey: ['/api/transaction-product-junctions'] });
      queryClient.invalidateQueries({ queryKey: ['/api/batch-inventory'] });
      
      // Invalidate product-related queries for real-time updates
      queryClient.invalidateQueries({ queryKey: ['/api/products'] });
      queryClient.invalidateQueries({ queryKey: ['/api/inventory-history'] });
      
      const junctions = purchaseResult?.productJunctions || saleResult?.productJunctions || [];
      junctions.forEach((junction: any) => {
        if (junction.product_id) {
          queryClient.invalidateQueries({ queryKey: [`/api/products/${junction.product_id}`] });
          queryClient.invalidateQueries({ queryKey: [`/api/inventory-history/product/${junction.product_id}`] });
          queryClient.invalidateQueries({ queryKey: [`/api/batch-inventory/product/${junction.product_id}/available`] });
        }
      });
      
      const txn = purchaseResult?.transaction;
      if (txn?.source_account_id) {
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${txn.source_account_id}`] });
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${txn.source_account_id}/transactions`] });
      }
      if (txn?.freight_source_account_id) {
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${txn.freight_source_account_id}`] });
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${txn.freight_source_account_id}/transactions`] });
      }
      if (txn?.destination_account_id) {
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${txn.destination_account_id}`] });
        queryClient.invalidateQueries({ queryKey: [`/api/accounts/${txn.destination_account_id}/transactions`] });
      }

      const saleTxn = saleResult?.transaction;
      if (saleTxn?.destination_account_id) {
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${saleTxn.destination_account_id}`],
        });
        queryClient.invalidateQueries({
          queryKey: [`/api/accounts/${saleTxn.destination_account_id}/transactions`],
        });
      }
      
      if (txn?.account_payable_id) {
        queryClient.invalidateQueries({ queryKey: [`/api/account-payables/${txn.account_payable_id}`] });
        queryClient.invalidateQueries({ queryKey: ['/api/transactions/account-payable', txn.account_payable_id] });
      }

      if (txn?.account_receivable_id) {
        queryClient.invalidateQueries({ queryKey: [`/api/account-receivables/${txn.account_receivable_id}`] });
        queryClient.invalidateQueries({ queryKey: ['/api/transactions/account-receivable', txn.account_receivable_id] });
      }

      if (saleResult?.transaction?.account_receivable_id) {
        queryClient.invalidateQueries({
          queryKey: [`/api/account-receivables/${saleResult.transaction.account_receivable_id}`],
        });
      }
      
      // Invalidate account payables list and stats (for balance updates on account payables page)
      queryClient.invalidateQueries({ queryKey: ['/api/account-payables'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-payables/stats'] });
      
      // /api/payables routes removed - use /api/transactions instead
      await Promise.all([
        queryClient.refetchQueries({ queryKey: ['/api/transactions', 'purchase'], type: 'active' }),
        queryClient.refetchQueries({ queryKey: ['/api/transactions/stats', 'purchase'], type: 'active' }),
        queryClient.refetchQueries({ queryKey: ['/api/transactions', 'client-dispatch'], type: 'active' }),
        queryClient.refetchQueries({ queryKey: ['/api/transactions/stats', 'client-dispatch'], type: 'active' }),
      ]);
      
      toast({
        title: "Success",
        description: saleResult
          ? "Purchase dispatched and sale recorded successfully"
          : "Purchase transaction with products created successfully",
      });
      
      // Reset form
      form.reset({
        type: "purchase",
        total_amount: "0.00",
        description: "",
        mode_of_payment: "cash",
        paid_amount: "0.00",
        freight_amount: "0.00",
        freight_paid: false,
        freight_source_account_id: "",
        remaining_payment: "0.00",
        date: new Date().toISOString().split('T')[0],
        purchase_invoice_number: "",
        source_account_id: "",
        account_payable_id: "",
        account_receivable_id: "",
        purchaser_id: "",
        stock_destination: fixedDestination,
      });
      setPurchaseItems([]);
      setCalculatedTotal(0);
      setRemainingPayment(0);
      setRecordSaleNow(isClientDispatch);
      setSalePaidAmount("");
      setSaleReceivingAccountId("");
      setPendingSalePayload(null);
      setFreightPayer("vendor");
      
      // Close confirmation modal and main modal
      setIsConfirmOpen(false);
      onClose();
      
      if (onSuccess) {
        onSuccess();
      }
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create purchase transaction",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertTransaction) => {
    // Validate that at least one product is added
    if (purchaseItems.length === 0) {
      toast({
        title: "Validation Error",
        description: "Please add at least one product to the purchase",
        variant: "destructive",
      });
      return;
    }

    // Validate all purchase items have required fields
    const invalidItems = purchaseItems.filter(item => 
      !item.product_id || !item.quantity || !item.per_unit_rate || parseFloat(item.quantity) <= 0 || parseFloat(item.per_unit_rate) <= 0
    );
    
    if (invalidItems.length > 0) {
      toast({
        title: "Validation Error",
        description: "Please ensure all products have valid quantity and rate",
        variant: "destructive",
      });
      return;
    }

    // Validate that if advance payment > 0, source_account_id is required
    const advancePayment = parseFloat(data.paid_amount || '0');
    if (advancePayment > 0 && !data.source_account_id) {
      toast({
        title: "Validation Error",
        description: "From Account is required when advance payment is greater than 0",
        variant: "destructive",
      });
      form.setError('source_account_id', {
        type: 'manual',
        message: 'From Account is required when advance payment is greater than 0'
      });
      return;
    }

    const freightAmountNum = parseFloat(data.freight_amount || "0") || 0;
    const companyPaidFreight =
      freightPayer === "company" && freightAmountNum > 0;
    if (companyPaidFreight && !(data as any).freight_source_account_id) {
      toast({
        title: "Validation Error",
        description: "Select the company account that paid freight",
        variant: "destructive",
      });
      form.setError("freight_source_account_id" as any, {
        type: "manual",
        message: "Freight account is required when company paid freight",
      });
      return;
    }

    // Frontend balance check: prevent advance (+ freight if same account) greater than balance
    if (advancePayment > 0 && data.source_account_id) {
      const sourceAccount = accounts.find((acc: any) => acc.id === data.source_account_id);
      const sourceBalance = sourceAccount ? parseFloat(String(sourceAccount.balance ?? 0)) : 0;
      const sameAccountFreight =
        companyPaidFreight &&
        (data as any).freight_source_account_id === data.source_account_id
          ? freightAmountNum
          : 0;

      if (advancePayment + sameAccountFreight > sourceBalance) {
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

    if (
      companyPaidFreight &&
      (data as any).freight_source_account_id &&
      !(
        advancePayment > 0 &&
        data.source_account_id === (data as any).freight_source_account_id
      )
    ) {
      const freightAccount = accounts.find(
        (acc: any) => acc.id === (data as any).freight_source_account_id
      );
      const freightBalance = freightAccount ? parseFloat(String(freightAccount.balance ?? 0)) : 0;
      if (freightAmountNum > freightBalance) {
        toast({
          title: "Validation Error",
          description: "Freight can't be paid — selected freight account balance is low",
          variant: "destructive",
        });
        form.setError("freight_source_account_id" as any, {
          type: "manual",
          message: "Insufficient balance in freight account",
        });
        return;
      }
    }

    // Validate purchaser is selected
    if (!data.purchaser_id) {
      toast({
        title: "Validation Error",
        description: "Purchaser is required for a purchase transaction",
        variant: "destructive",
      });
      form.setError('purchaser_id', {
        type: 'manual',
        message: 'Purchaser is required',
      });
      return;
    }

    const destination = fixedDestination;
    if (destination === 'client' && !data.account_receivable_id) {
      toast({
        title: "Validation Error",
        description: "Client (Account Receivable) is required when destination is Client",
        variant: "destructive",
      });
      form.setError('account_receivable_id', {
        type: 'manual',
        message: 'Client is required for client dispatch',
      });
      return;
    }

    if (destination === 'client' && recordSaleNow) {
      const missingSalePrice = purchaseItems.some(
        (item) => !item.sale_price_per_unit || parseFloat(item.sale_price_per_unit) <= 0
      );
      if (missingSalePrice) {
        toast({
          title: "Validation Error",
          description: "Enter a sale price for each product when recording sale now",
          variant: "destructive",
        });
        return;
      }
      const salePaidNum = parseFloat(salePaidAmount || "0") || 0;
      if (salePaidNum > 0 && !saleReceivingAccountId) {
        toast({
          title: "Validation Error",
          description: "Select a Receiving Account for the sale payment from the client",
          variant: "destructive",
        });
        return;
      }
    }

    // Convert date to proper format for database
    // Ensure paid_amount defaults to "0.00" if empty or not provided
    const paidAmount = data.paid_amount?.trim() || "0.00";
    const freightAmount = data.freight_amount?.trim() || "0.00";
    const freightAmtNum = parseFloat(freightAmount || "0") || 0;
    const freightEncoded =
      freightAmtNum > 0
        ? encodeFreightPayer(freightPayer, (data as any).freight_source_account_id)
        : { freight_paid: false as const, freight_source_account_id: null as string | null };
    const freightPaid = freightEncoded.freight_paid;
    const finalRemaining = calculateRemainingWithFreight(
      calculatedTotal,
      parseFloat(paidAmount || "0") || 0,
      freightAmtNum,
      freightPaid // vendor unpaid freight adds to AP remaining; company/client do not
    );
    
    const processedData: InsertTransaction = {
      ...data,
      type: "purchase" as const, // Backend will override type based on paid_amount, but keep for validation
      date: data.date ? new Date(data.date).toISOString() : undefined,
      paid_amount: paidAmount, // Default to "0.00" if empty
      freight_amount: freightAmount,
      freight_paid: freightPaid,
      freight_source_account_id: freightEncoded.freight_source_account_id,
      stock_destination: destination,
      account_receivable_id: destination === 'client' ? data.account_receivable_id : null,
      // Sale receiving account is only on the nested sale payload — never on purchase
      destination_account_id: null,
    };
    
    // Convert empty strings to null for foreign key fields
    const foreignKeyFields = [
      'account_payable_id', 'account_receivable_id', 'purchaser_id', 
      'source_account_id', 'destination_account_id', 'freight_source_account_id'
    ];
    
    foreignKeyFields.forEach(field => {
      if ((processedData as any)[field] === '') {
        (processedData as any)[field] = null;
      }
    });

    // Convert empty purchase_invoice_number to undefined so backend generates it
    if ((processedData as any).purchase_invoice_number === '') {
      (processedData as any).purchase_invoice_number = undefined;
    }

    // Use the calculated total
    processedData.total_amount = calculatedTotal.toFixed(2);
    processedData.remaining_payment = finalRemaining.toFixed(2);
    // remaining_payment is already set above
    // Add user_id (NEW)
    if (user?.id) {
      (processedData as any).user_id = user.id;
    }

    const productsPayload = purchaseItems.map(item => ({
      product_id: item.product_id,
      quantity: item.quantity,
      unit: item.unit,
      per_unit_rate: item.per_unit_rate,
      total_amount: item.total_amount,
      discount: item.discount || "0.00", // NEW: Total discount amount
      discount_per_unit: item.discount_per_unit || "0.00", // NEW: Discount per unit
    }));

    let salePayload: any = null;
    if (destination === 'client' && recordSaleNow) {
      const saleProducts = purchaseItems.map((item) => {
        const qty = parseFloat(item.quantity) || 0;
        const salePrice = parseFloat(item.sale_price_per_unit) || 0;
        return {
          product_id: item.product_id,
          sale_price_per_unit: salePrice.toFixed(2),
          total_quantity: item.quantity,
          total_amount: (qty * salePrice).toFixed(2),
          unit: item.unit,
          discount: "0.00",
          discount_per_unit: "0.00",
        };
      });
      const saleTotal = saleProducts.reduce(
        (sum, p) => sum + parseFloat(p.total_amount),
        0
      );
      const salePaid = salePaidAmount?.trim() || "0.00";
      const salePaidNum = parseFloat(salePaid) || 0;
      // Vendor or company freight is billed unpaid on the sale so client reimburses via AR / receipt
      const billFreightToClient =
        shouldBillDispatchFreightToClient(freightPayer) && freightAmtNum > 0;
      const saleRemaining =
        saleTotal - salePaidNum + (billFreightToClient ? freightAmtNum : 0);
      salePayload = {
        transaction: {
          type: salePaidNum > 0 ? "sale" : "advance_sale_inventory",
          date: processedData.date,
          account_receivable_id: processedData.account_receivable_id,
          stock_destination: "client",
          destination_account_id:
            salePaidNum > 0 ? saleReceivingAccountId || null : null,
          total_amount: saleTotal.toFixed(2),
          paid_amount: salePaid,
          freight_amount: billFreightToClient ? freightAmount : "0.00",
          freight_paid: false,
          freight_source_account_id: null,
          remaining_payment: saleRemaining.toFixed(2),
          description: processedData.description || "",
          user_id: user?.id || null,
        },
        products: saleProducts,
      };
    }

    // Open confirmation modal with snapshot of data instead of submitting immediately
    setPendingTransaction(processedData);
    setPendingProductsPayload(productsPayload);
    setPendingDisplayItems(purchaseItems);
    setPendingSalePayload(salePayload);
    setIsConfirmOpen(true);
  };

  const handleConfirmPurchase = () => {
    if (!pendingTransaction || pendingProductsPayload.length === 0) return;

    createPurchaseWithProductsMutation.mutate({
      transaction: pendingTransaction,
      products: pendingProductsPayload,
      ...(pendingSalePayload ? { sale: pendingSalePayload } : {}),
    });
  };

  const isPending = createPurchaseWithProductsMutation.isPending;

  // Purchase items functions
  const addPurchaseItem = () => {
    const newItem: PurchaseItem = {
      id: Date.now().toString(),
      product_id: "",
      product_name: "",
      quantity: "",
      unit: "",
      per_unit_rate: "",
      discount_percentage: "0", // NEW: Default discount percentage
      discount_per_unit: "0.00", // NEW: Auto-calculated
      discount: "0.00", // NEW: Total discount
      total_amount: "0.00",
      sale_price_per_unit: "",
    };
    setPurchaseItems([...purchaseItems, newItem]);
  };

  const removePurchaseItem = (id: string) => {
    setPurchaseItems(purchaseItems.filter(item => item.id !== id));
  };

  const updatePurchaseItem = (id: string, field: keyof PurchaseItem, value: string) => {
    setPurchaseItems(items => 
      items.map(item => {
        if (item.id === id) {
          const updatedItem = { ...item, [field]: value };
          
          // Calculate discount and total amount when relevant fields change
          if (field === 'quantity' || field === 'per_unit_rate' || field === 'discount_percentage') {
            const quantity = parseFloat(updatedItem.quantity) || 0;
            const rate = parseFloat(updatedItem.per_unit_rate) || 0;
            const discountPercent = parseFloat(updatedItem.discount_percentage) || 0;
            
            // Calculate discount_per_unit = (per_unit_rate * discount_percentage) / 100
            const discountPerUnit = (rate * discountPercent) / 100;
            updatedItem.discount_per_unit = discountPerUnit.toFixed(2);
            
            // Calculate total discount = discount_per_unit * quantity
            const totalDiscount = discountPerUnit * quantity;
            updatedItem.discount = totalDiscount.toFixed(2);
            
            // Calculate total_amount = (quantity * per_unit_rate) - discount
            const subtotal = quantity * rate;
            updatedItem.total_amount = (subtotal - totalDiscount).toFixed(2);
          }
          
          return updatedItem;
        }
        return item;
      })
    );
  };

  const updateProductName = (id: string, productId: string) => {
    const product = products.find((p: any) => p.id === productId);
    if (product) {
      const displayName = product.brand ? `${product.brand} - ${product.name}` : product.name;
      updatePurchaseItem(id, 'product_name', displayName);
      // Auto-fill unit from product when available
      if (product.unit) {
        updatePurchaseItem(id, 'unit', product.unit);
      }
    }
  };

  // Get available products for a specific row (exclude already selected products in other rows)
  const getAvailableProducts = (currentItemId: string) => {
    const selectedProductIds = purchaseItems
      .filter(item => item.id !== currentItemId && item.product_id)
      .map(item => item.product_id);
    return products.filter((product: any) => !selectedProductIds.includes(product.id));
  };

  // Keep destination locked to the dailybook tab mode
  useEffect(() => {
    if (!isOpen) return;
    form.setValue("stock_destination", fixedDestination);
    if (!isClientDispatch) {
      form.setValue("account_receivable_id", "" as any);
      setRecordSaleNow(false);
    } else {
      setRecordSaleNow(true);
    }
  }, [isOpen, fixedDestination, isClientDispatch, form]);

  // Calculate total amount from purchase items
  useEffect(() => {
    const total = purchaseItems.reduce((sum, item) => {
      return sum + (parseFloat(item.total_amount) || 0);
    }, 0);
    setCalculatedTotal(total);
    
    // Update form with calculated total
    form.setValue('total_amount', total.toFixed(2));
    
    // Calculate remaining payment
    // Allow negative values for overpayments (handled by backend)
    const enteredAmount = parseFloat(form.getValues('paid_amount') || '0');
    const freightAmount = parseFloat(form.getValues('freight_amount') || '0');
    const freightPaid = encodeFreightPayer(freightPayer).freight_paid;
    const remaining = calculateRemainingWithFreight(total, enteredAmount, freightAmount, freightPaid);
    setRemainingPayment(remaining);
    form.setValue('remaining_payment', remaining.toFixed(2));
  }, [purchaseItems, form, freightPayer]);

  // Update remaining payment when paid amount / freight payer changes
  // Allow negative values for overpayments (handled by backend)
  useEffect(() => {
    const enteredAmount = parseFloat(form.getValues('paid_amount') || '0');
    const freightAmount = parseFloat(form.getValues('freight_amount') || '0');
    const freightPaid = encodeFreightPayer(freightPayer).freight_paid;
    const remaining = calculateRemainingWithFreight(calculatedTotal, enteredAmount, freightAmount, freightPaid);
    setRemainingPayment(remaining);
    form.setValue('remaining_payment', remaining.toFixed(2));
  }, [form.watch('paid_amount'), form.watch('freight_amount'), freightPayer, calculatedTotal, form]);

  // Get product IDs from purchase items
  const selectedProductIds = purchaseItems.map(item => item.product_id).filter(Boolean);

  // Fetch account payables based on selected products
  const { data: filteredAccountPayablesResponse } = useQuery({
    queryKey: ['/api/account-payable-products/account-payables-by-products', selectedProductIds],
    queryFn: () => {
      if (selectedProductIds.length === 0) {
        return { success: true, data: [] };
      }
      return apiRequest('POST', '/api/account-payable-products/account-payables-by-products', {
        productIds: selectedProductIds
      });
    },
    enabled: selectedProductIds.length > 0,
  });

  const filteredAccountPayables = filteredAccountPayablesResponse?.data || [];

  // Derived lookups for confirmation modal
  const selectedVendor = useMemo(
    () => accountPayables.find((ap: any) => ap.id === pendingTransaction?.account_payable_id),
    [accountPayables, pendingTransaction?.account_payable_id],
  );

  const selectedPurchaser = useMemo(
    () => purchasers.find((p: any) => p.id === pendingTransaction?.purchaser_id),
    [purchasers, pendingTransaction?.purchaser_id],
  );

  return (
    <>
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        // Closing via X / overlay keeps draft; reset only on Reset or successful submit
        if (!open) onClose();
      }}
    >
      <DialogContent
        ref={formScrollRef}
        className="w-[95vw] max-w-5xl max-h-[90vh] overflow-y-auto p-3 sm:p-4"
      >
        <DialogHeader className="pb-1">
          <DialogTitle className="text-lg sm:text-xl">
            {isClientDispatch ? "Purchase to Client" : "Create Purchase"}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
            <>
            {/* Transaction Date and Purchase Invoice Number */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <FormField
              control={form.control}
              name="date"
              render={({ field }) => (
                <FormItem className="space-y-1">
                  <FormLabel>Transaction Date <span className="text-destructive">*</span></FormLabel>
                  <FormControl>
                    <Input
                      type="date"
                      max={today}
                      {...field}
                      data-testid="input-date"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="purchase_invoice_number"
              render={({ field }) => (
                <FormItem className="space-y-1">
                  <FormLabel>Purchase Invoice Number</FormLabel>
                  <FormControl>
                    <Input
                      placeholder="PI_0000000 (optional)"
                      {...field}
                      data-testid="input-purchase-invoice-number"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          {/* Account Payable (Vendor) and Purchaser */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <SearchableVendorSelect
              form={form}
              accountPayables={accountPayables}
            />

            <SearchablePurchaserSelect
              form={form}
              purchasers={purchasers}
              selectedAccountPayableId={selectedAccountPayableId || undefined}
            />
          </div>

          {isClientDispatch ? (
            <SearchableAccountReceivableSelect
              form={form}
              accountReceivables={accountReceivables}
            />
          ) : null}

          {/* Purchase Section - only when Account Payable is selected */}
          {selectedAccountPayableId && (
            <Card>
              <CardHeader className="py-3 px-4">
                <div className="flex items-center justify-between">
                  <CardTitle className="text-base">Purchase Section</CardTitle>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addPurchaseItem}
                    className="flex items-center space-x-2"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Product</span>
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {purchaseItems.length === 0 ? (
                  <div className="text-center py-4 text-muted-foreground px-4">
                    <p className="text-sm">No products yet. Click "Add Product".</p>
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-4 sm:mx-0">
                    <div className="min-w-full inline-block">
                      <table className="w-full text-xs table-fixed">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="px-2 py-2 text-left font-medium w-[180px]">Product</th>
                          <th className="px-2 py-2 text-center font-medium w-[80px]">Qt</th>
                          <th className="px-2 py-2 text-center font-medium w-[60px]">Unit</th>
                          <th className="px-2 py-2 text-center font-medium w-[80px]">Rate/Unit</th>
                          <th className="px-2 py-2 text-center font-medium w-[70px]">Discount</th>
                          <th className="px-2 py-2 text-center font-medium w-[90px]">Discount/Unit</th>
                          <th className="px-2 py-2 text-center font-medium w-[100px]">Total Discount</th>
                          <th className="px-2 py-2 text-center font-medium w-[90px]">Total Amount</th>
                          {recordSaleNow && stockDestination === "client" && (
                            <th
                              className="px-2 py-2 text-center font-medium w-[95px]"
                              title="Rate after discount + freight share"
                            >
                              Landed/Unit
                            </th>
                          )}
                          {recordSaleNow && stockDestination === 'client' && (
                            <th className="px-2 py-2 text-center font-medium w-[90px]">Sale Rate</th>
                          )}
                          <th className="px-2 py-2 text-center font-medium w-[40px]"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {purchaseItems.map((item) => {
                          const availableProducts = getAvailableProducts(item.id);
                          const selectedProduct = products.find((p: any) => p.id === item.product_id);
                          const showSale = recordSaleNow && stockDestination === "client";
                          const landed =
                            discountedRatePerUnit(item) + freightPerUnit;

                          return (
                            <ProductRow
                              key={item.id}
                              item={item}
                              availableProducts={availableProducts}
                              selectedProduct={selectedProduct}
                              updatePurchaseItem={updatePurchaseItem}
                              updateProductName={updateProductName}
                              removePurchaseItem={removePurchaseItem}
                              showSalePrice={showSale}
                              showLandedCost={showSale}
                              landedPerUnit={landed}
                            />
                          );
                        })}
                      </tbody>
                    </table>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          )}

            {/* Total Amount & Remaining Payment (purchase / vendor side) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="total_amount"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      {isClientDispatch ? "Purchase total (vendor)" : "Total Amount"}
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="0.00"
                        {...field}
                        data-testid="input-total-payment"
                        readOnly
                        className="bg-muted"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="remaining_payment"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      {isClientDispatch
                        ? "Remaining to vendor (AP)"
                        : "Remaining Payment"}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        {...field}
                        data-testid="input-remaining-payment"
                        onChange={(e) => {
                          const value = e.target.value;
                          // Allow negative sign, numbers and decimal point
                          if (value === '' || /^-?\d*\.?\d*$/.test(value)) {
                            field.onChange(value);
                            // Update remaining payment state
                            const remaining = parseFloat(value) || 0;
                            setRemainingPayment(remaining);
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

          {/* Client dispatch: sale payment after purchase lines (sale rates are on the grid above). */}
          {isClientDispatch && recordSaleNow && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start rounded-md border p-3 bg-muted/20">
              <div className="flex flex-col gap-1.5">
                <div className="h-5 flex items-center">
                  <label className="text-sm font-medium leading-none text-muted-foreground">
                    Sale total (from rates)
                  </label>
                </div>
                <div className="h-9 flex items-center px-3 rounded-md border bg-background text-sm font-medium tabular-nums">
                  {computedSaleTotal.toFixed(2)}
                </div>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="h-5 flex items-center gap-1.5 min-w-0">
                  <label
                    className={cn(
                      "text-sm font-medium leading-none shrink-0",
                      parseFloat(salePaidAmount || "0") > 0
                        ? "text-amber-950 font-semibold"
                        : "text-foreground"
                    )}
                  >
                    Sale paid amount
                  </label>
                  {parseFloat(salePaidAmount || "0") > 0 && (
                    <span className="text-[10px] font-medium uppercase tracking-wide text-amber-700 truncate">
                      Check
                    </span>
                  )}
                </div>
                <Input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={salePaidAmount}
                  onChange={(e) => {
                    let value = e.target.value;
                    value = value.replace(/[^0-9.]/g, "");
                    setSalePaidAmount(value);
                  }}
                  className={cn(
                    "h-9 tabular-nums",
                    parseFloat(salePaidAmount || "0") > 0 &&
                      "border-amber-400 bg-amber-50 font-semibold focus-visible:ring-amber-400"
                  )}
                />
                {parseFloat(salePaidAmount || "0") > 0 && (
                  <p className="text-[11px] leading-snug text-amber-800">
                    Confirm client paid — set 0 if unpaid.
                  </p>
                )}
              </div>
              {parseFloat(salePaidAmount || "0") > 0 ? (
                <SearchableReceivingAccountSelect
                  accounts={accounts}
                  value={saleReceivingAccountId}
                  onChange={setSaleReceivingAccountId}
                />
              ) : (
                <div className="flex flex-col gap-1.5">
                  <div className="h-5 flex items-center">
                    <label className="text-sm font-medium leading-none text-muted-foreground">
                      Receiving Account
                    </label>
                  </div>
                  <div className="h-9 flex items-center px-3 rounded-md border border-dashed text-sm text-muted-foreground">
                    Not needed when paid is 0
                  </div>
                </div>
              )}
            </div>
          )}

            {/* Freight section — paid by vendor / company / client */}
            <div className="w-full rounded-md border px-3 py-2 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div className="space-y-1">
                <label className="text-sm font-medium leading-none">Freight paid by</label>
                <Select
                  value={freightPayer}
                  onValueChange={(value) => {
                    const payer = value as FreightPayer;
                    setFreightPayer(payer);
                    const encoded = encodeFreightPayer(
                      payer,
                      form.getValues("freight_source_account_id" as any)
                    );
                    form.setValue("freight_paid", encoded.freight_paid);
                    if (payer !== "company") {
                      form.setValue("freight_source_account_id" as any, "");
                      form.clearErrors("freight_source_account_id" as any);
                    }
                    const enteredAmount = parseFloat(form.getValues("paid_amount") || "0");
                    const freightAmount = parseFloat(form.getValues("freight_amount") || "0");
                    const remaining = calculateRemainingWithFreight(
                      calculatedTotal,
                      enteredAmount,
                      freightAmount,
                      encoded.freight_paid
                    );
                    setRemainingPayment(remaining);
                    form.setValue("remaining_payment", remaining.toFixed(2));
                  }}
                >
                  <SelectTrigger data-testid="select-freight-payer">
                    <SelectValue placeholder="Who paid freight?" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="vendor">Vendor</SelectItem>
                    <SelectItem value="company">Company</SelectItem>
                    {!(isClientDispatch && !recordSaleNow) && (
                      <SelectItem value="client">Client</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                {isClientDispatch && (
                  <p className="text-xs text-muted-foreground leading-snug">
                    {deferredFreightToClient
                      ? "Client will reimburse freight when you sell these goods later"
                      : getFreightPayerDescription(freightPayer)}
                  </p>
                )}
              </div>
              <FormField
                control={form.control}
                name="freight_amount"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>Freight Amount</FormLabel>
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
                          const enteredAmount = parseFloat(form.getValues('paid_amount') || '0');
                          const freightAmount = parseFloat(value || '0') || 0;
                          const freightPaid = encodeFreightPayer(freightPayer).freight_paid;
                          form.setValue("freight_paid", freightPaid);
                          const remaining = calculateRemainingWithFreight(calculatedTotal, enteredAmount, freightAmount, freightPaid);
                          setRemainingPayment(remaining);
                          form.setValue('remaining_payment', remaining.toFixed(2));
                          if (freightAmount <= 0 || freightPayer !== "company") {
                            form.setValue("freight_source_account_id" as any, "");
                            form.clearErrors("freight_source_account_id" as any);
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              {freightPayer === "company" &&
                parseFloat(form.watch("freight_amount") || "0") > 0 && (
                  <SearchableFreightAccountSelect form={form} accounts={accounts} />
                )}
            </div>

            {/* Paid Amount (Advance Payment) and From Account */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="paid_amount"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      {isClientDispatch
                        ? "Paid to vendor (advance)"
                        : "Paid Amount (Advance Payment)"}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        {...field}
                        data-testid="input-paid-amount"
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
                          const enteredAmount = parseFloat(value || '0') || 0;
                          const freightAmount = parseFloat(form.getValues('freight_amount') || '0');
                          const freightPaid = encodeFreightPayer(freightPayer).freight_paid;
                          const remaining = calculateRemainingWithFreight(calculatedTotal, enteredAmount, freightAmount, freightPaid);
                          setRemainingPayment(remaining);
                          form.setValue('remaining_payment', remaining.toFixed(2));
                          
                          if (enteredAmount === 0) {
                            form.setValue('source_account_id', '');
                            form.clearErrors('source_account_id');
                          }
                        }}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* From Account (Source Account) - Only show when advance payment > 0 */}
              {parseFloat(form.watch('paid_amount') || '0') > 0 && (
                <SearchableFromAccountSelect
                  form={form}
                  accounts={accounts}
                />
              )}
            </div>

            {/* Payment Mode and Description */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <SearchablePaymentModeSelect
                form={form}
              />

              <FormField
                control={form.control}
                name="description"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>Description</FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder="Transaction description..."
                        rows={2}
                        {...field}
                        data-testid="input-description"
                        className="min-h-[60px] resize-none"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>
            </>

            <div className="flex flex-col sm:flex-row justify-end space-y-2 sm:space-y-0 sm:space-x-3 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  form.reset({
                    type: "purchase",
                    total_amount: "0.00",
                    description: "",
                    mode_of_payment: "cash",
                    paid_amount: "0.00",
                    freight_amount: "0.00",
                    freight_paid: false,
                    freight_source_account_id: "",
                    remaining_payment: "0.00",
                    date: new Date().toISOString().split('T')[0],
                    source_account_id: "",
                    account_payable_id: "",
                    purchaser_id: "",
                  });
                  setPurchaseItems([]);
                  setCalculatedTotal(0);
                  setRemainingPayment(0);
                  setFreightPayer("vendor");
                  setSalePaidAmount("");
                  setSaleReceivingAccountId("");
                  setRecordSaleNow(isClientDispatch);
                  scrollFormToTop(formScrollRef.current);
                }}
                disabled={createPurchaseWithProductsMutation.isPending}
                className="w-full sm:w-auto"
              >
                Reset
              </Button>
              <Button
                type="submit"
                disabled={createPurchaseWithProductsMutation.isPending || purchaseItems.length === 0}
                className="flex items-center justify-center space-x-2 w-full sm:w-auto"
                data-testid="button-submit-purchase"
              >
                {createPurchaseWithProductsMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{isClientDispatch ? "Create Dispatch" : "Create Purchase"}</span>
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
        setPendingProductsPayload([]);
        setPendingDisplayItems([]);
      }
    }}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {isClientDispatch ? "Confirm Purchase to Client" : "Confirm Purchase"}
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {isClientDispatch
              ? "Confirm this purchase will go to the selected client site."
              : "Are you sure you want to create this purchase?"}
          </p>

          <div className="space-y-2 text-sm">
            <p>
              <span className="font-medium">Vendor:</span>{' '}
              {selectedVendor?.name || '-'}
            </p>
            <p>
              <span className="font-medium">Purchaser:</span>{' '}
              {selectedPurchaser?.name || '-'}
            </p>
            <p>
              <span className="font-medium">Date:</span>{' '}
              {pendingTransaction?.date
                ? new Date(pendingTransaction.date).toLocaleDateString('en-PK')
                : '-'}
            </p>
          </div>

          {/* Products Table */}
          <div className="border rounded-md overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted">
                <tr>
                  <th className="px-3 py-2 text-left">Product</th>
                  <th className="px-3 py-2 text-right">Qty</th>
                  <th className="px-3 py-2 text-left">Unit</th>
                  <th className="px-3 py-2 text-right">Rate/Unit</th>
                  <th className="px-3 py-2 text-right">Disc. %</th>
                  <th className="px-3 py-2 text-right">Disc./Unit</th>
                  <th className="px-3 py-2 text-right">Total Disc.</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  {isClientDispatch && pendingSalePayload && (
                    <>
                      <th
                        className="px-3 py-2 text-right"
                        title="Rate after discount + freight share"
                      >
                        Landed/Unit
                      </th>
                      <th className="px-3 py-2 text-right">Sale Rate</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {(() => {
                  const confirmFreightAmt =
                    parseFloat(String(pendingTransaction?.freight_amount || 0)) || 0;
                  const confirmTotalQty = pendingDisplayItems.reduce(
                    (sum, i) => sum + (parseFloat(i.quantity) || 0),
                    0
                  );
                  const confirmFrtPerUnit =
                    confirmFreightAmt > 0 && confirmTotalQty > 0
                      ? confirmFreightAmt / confirmTotalQty
                      : 0;
                  return pendingDisplayItems.map((item) => {
                    const landed =
                      discountedRatePerUnit(item) + confirmFrtPerUnit;
                    const sale = parseFloat(item.sale_price_per_unit) || 0;
                    const below =
                      sale > 0 && landed > 0 && sale < landed - 0.005;

                    return (
                      <tr key={item.id} className="border-t">
                        <td className="px-3 py-2">{item.product_name}</td>
                        <td className="px-3 py-2 text-right">{item.quantity}</td>
                        <td className="px-3 py-2">{item.unit}</td>
                        <td className="px-3 py-2 text-right">{item.per_unit_rate}</td>
                        <td className="px-3 py-2 text-right">
                          {item.discount_percentage || "0"}%
                        </td>
                        <td className="px-3 py-2 text-right">
                          {item.discount_per_unit || "0.00"}
                        </td>
                        <td className="px-3 py-2 text-right">
                          {item.discount || "0.00"}
                        </td>
                        <td className="px-3 py-2 text-right">{item.total_amount}</td>
                        {isClientDispatch && pendingSalePayload && (
                          <>
                            <td className="px-3 py-2 text-right tabular-nums text-muted-foreground">
                              {landed.toFixed(2)}
                            </td>
                            <td
                              className={cn(
                                "px-3 py-2 text-right tabular-nums",
                                below && "text-amber-800 font-medium"
                              )}
                              title={below ? "Below landed cost" : undefined}
                            >
                              {item.sale_price_per_unit || "0.00"}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  });
                })()}
              </tbody>
            </table>
          </div>

          {/* Totals */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-sm">
            <div>
              <p className="text-muted-foreground">Purchase total</p>
              <p className="font-semibold">
                {pendingTransaction?.total_amount || calculatedTotal.toFixed(2)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Paid to vendor</p>
              <p className="font-semibold">
                {pendingTransaction?.paid_amount || '0.00'}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Freight</p>
              <p className="font-semibold">
                {pendingTransaction?.freight_amount || '0.00'}
                {parseFloat(String(pendingTransaction?.freight_amount || 0)) > 0
                  ? ` — ${freightPayerLabel(freightPayer)}`
                  : ""}
              </p>
              {freightPayer === "company" &&
                pendingTransaction?.freight_source_account_id && (
                  <p className="text-xs text-muted-foreground mt-0.5">
                    From{" "}
                    {accounts.find(
                      (a: any) => a.id === pendingTransaction.freight_source_account_id
                    )?.name || "selected account"}
                  </p>
                )}
            </div>
            <div>
              <p className="text-muted-foreground">Remaining (vendor)</p>
              <p className="font-semibold">
                {pendingTransaction?.remaining_payment ||
                  remainingPayment.toFixed(2)}
              </p>
            </div>
          </div>

          {isClientDispatch && !pendingSalePayload && (
            <div className="rounded-md border p-3 text-sm bg-muted/30 text-muted-foreground">
              Stock will sit at the client until you sell later
              {deferredFreightToClient
                ? " — freight will be billed to the client on that sale"
                : ""}
              .
            </div>
          )}

          {pendingSalePayload?.transaction && (
            <div className="rounded-md border p-3 text-sm space-y-1 bg-muted/30">
              <p className="font-medium">Sale to client</p>
              <p>
                <span className="text-muted-foreground">Sale total (goods):</span>{" "}
                {pendingSalePayload.transaction.total_amount}
              </p>
              <p>
                <span className="text-muted-foreground">Sale paid:</span>{" "}
                {pendingSalePayload.transaction.paid_amount}
              </p>
              {parseFloat(String(pendingSalePayload.transaction.freight_amount || 0)) > 0 && (
                <p className="text-amber-800 dark:text-amber-200">
                  <span className="text-muted-foreground">Freight client owes you:</span>{" "}
                  <span className="font-semibold">
                    {pendingSalePayload.transaction.freight_amount}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    (unpaid on AR — collect via receipt)
                  </span>
                </p>
              )}
              <p>
                <span className="text-muted-foreground">Sale remaining (incl. freight):</span>{" "}
                {pendingSalePayload.transaction.remaining_payment}
              </p>
              {pendingSalePayload.transaction.destination_account_id && (
                <p>
                  <span className="text-muted-foreground">Receiving account:</span>{" "}
                  {accounts.find(
                    (a: any) =>
                      a.id === pendingSalePayload.transaction.destination_account_id
                  )?.name || "Selected account"}
                </p>
              )}
              {anySaleBelowLanded && (
                <p className="text-amber-800 dark:text-amber-200 pt-1 border-t mt-2">
                  One or more sale rates are at or below landed cost (rate + freight
                  share). Expected goods margin may be zero or negative.
                </p>
              )}
            </div>
          )}

          <div className="flex justify-end gap-3 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setIsConfirmOpen(false);
                setPendingTransaction(null);
                setPendingProductsPayload([]);
                setPendingDisplayItems([]);
                setPendingSalePayload(null);
              }}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleConfirmPurchase}
              disabled={isPending}
              className="flex items-center gap-2"
            >
              {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>Confirm Purchase</span>
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  </>
  );
}

