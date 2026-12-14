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
import { shouldMaskAccountBalances } from "@/lib/role-access";
import { Loader2, Plus, Trash2, Check, ChevronsUpDown } from "lucide-react";
import { cn, scrollFormToTop } from "@/lib/utils";
import { PartyBalanceCaption } from "@/components/shared/party-balance-caption";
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

/** Prefill when creating Direct Delivery from a Site Tracking material request. */
export type MaterialRequestDispatchPrefill = {
  materialRequestId: number;
  siteId?: number | null;
  siteName?: string | null;
  accountReceivableId?: string | null;
  productId?: string | null;
  /** Product nominal (e.g. bricks) when the MR was raised against a nominal. */
  nominalId?: number | string | null;
  materialName?: string | null;
  /** Inventory SKU ids that fulfill this MR (exact product + same-nominal siblings). */
  matchingProductIds?: string[] | null;
  /** Companies that own those SKUs (prefer when purchaser has many companies). */
  preferredCompanyIds?: string[] | null;
  qty?: number | string | null;
  siteRequestId?: number | string | null;
  returnTo?: string | null;
};

export type PurchaseModalSuccessResult = {
  purchaseTransaction?: any;
  saleTransaction?: any;
  materialRequestId?: number | null;
};

interface PurchaseModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (result?: PurchaseModalSuccessResult) => void;
  /** warehouse = stock to warehouse; client-dispatch = buy & send to client (sale always recorded) */
  mode?: PurchaseModalMode;
  /** When set (client-dispatch), prefills client AR + description from the MR. */
  materialRequestPrefill?: MaterialRequestDispatchPrefill | null;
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
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <span className="truncate">
                            {ap.name}{ap.city ? ` - ${ap.city}` : ''}
                          </span>
                          {ap.balance != null && (
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {new Intl.NumberFormat("en-PK", {
                                style: "currency",
                                currency: "PKR",
                                maximumFractionDigits: 0,
                              }).format(Math.abs(Number(ap.balance) || 0))}
                            </span>
                          )}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <PartyBalanceCaption kind="ap" balance={selectedVendor?.balance} />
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
  /** Strong empty-state styling so dispatch step 2 client pick is hard to miss */
  emphasizeEmpty?: boolean;
}

function SearchableAccountReceivableSelect({
  form,
  accountReceivables,
  label = "Account Receivable (Client)",
  emphasizeEmpty = false,
}: SearchableAccountReceivableSelectProps & { label?: string }) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState("");
  const field = form.watch('account_receivable_id');
  const needsPick = emphasizeEmpty && !field;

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
          <FormLabel
            className={cn(
              "flex items-center gap-1.5",
              needsPick && "text-primary font-semibold"
            )}
          >
            {label} <span className="text-destructive">*</span>
            {needsPick && (
              <span className="text-[10px] font-medium uppercase tracking-wide text-primary">
                Required
              </span>
            )}
            {formField.value && emphasizeEmpty && (
              <span className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                Selected
              </span>
            )}
          </FormLabel>
          <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
              <FormControl>
                <Button
                  variant="outline"
                  role="combobox"
                  className={cn(
                    "w-full justify-between h-10",
                    !formField.value && "text-muted-foreground",
                    needsPick &&
                      "border-2 border-primary bg-primary/5 font-medium text-foreground shadow-sm ring-1 ring-primary/25"
                  )}
                >
                  <span className="truncate">
                    {selectedAccountReceivable 
                      ? `${selectedAccountReceivable.name}${selectedAccountReceivable.city ? ` - ${selectedAccountReceivable.city}` : ''}`
                      : "Select who receives the goods…"}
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
                          // Close first, then update form. Sync RHF updates while the
                          // Dialog+Popover portal is tearing down cause Vite's
                          // "unknown runtime error" (removeChild / focus trap).
                          setOpen(false);
                          setSearchValue("");
                          window.setTimeout(() => {
                            formField.onChange(ar.id);
                          }, 0);
                        }}
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            formField.value === ar.id ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <span className="truncate">
                            {ar.name}{ar.city ? ` - ${ar.city}` : ''}
                          </span>
                          {ar.balance != null && (
                            <span className="shrink-0 text-[11px] text-muted-foreground">
                              {new Intl.NumberFormat("en-PK", {
                                style: "currency",
                                currency: "PKR",
                                maximumFractionDigits: 0,
                              }).format(Math.abs(Number(ar.balance) || 0))}
                            </span>
                          )}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
          <PartyBalanceCaption
            kind="ar"
            balance={selectedAccountReceivable?.balance}
          />
          {emphasizeEmpty ? (
            <p
              className={cn(
                "text-[11px] leading-snug min-h-[1rem]",
                needsPick
                  ? "text-primary font-medium"
                  : "text-muted-foreground"
              )}
            >
              {needsPick
                ? "Pick the client before entering sale rates — Next stays locked until then."
                : "Goods will be billed to this client’s AR."}
            </p>
          ) : null}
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
                        // Single update: product + unit + MR qty when fulfilling a request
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
      {/* Editable inputs first */}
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
      {/* Read-only / calculated — right side */}
      <td className="px-2 py-2 w-[60px] min-w-[60px] max-w-[60px]">
        <span
          className="flex h-8 items-center justify-center text-xs text-muted-foreground pointer-events-none select-none"
          aria-readonly="true"
          title="Filled from product"
        >
          {item.unit || "—"}
        </span>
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
  materialRequestPrefill = null,
}: PurchaseModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const { user } = useAuth(); // Get current user for user_id field
  const maskAccountBalances = shouldMaskAccountBalances(user?.role);
  const isClientDispatch = mode === "client-dispatch";
  const fixedDestination: "warehouse" | "client" = isClientDispatch ? "client" : "warehouse";
  const mrPrefillId = materialRequestPrefill?.materialRequestId
    ? Number(materialRequestPrefill.materialRequestId)
    : null;
  const mrRequestedQty = (() => {
    if (materialRequestPrefill?.qty == null || materialRequestPrefill.qty === "") {
      return null;
    }
    const n = Number(materialRequestPrefill.qty);
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  const mrProductId = String(materialRequestPrefill?.productId || "").trim();
  const mrNominalId = (() => {
    const n = Number(materialRequestPrefill?.nominalId);
    return Number.isFinite(n) && n > 0 ? n : null;
  })();
  const mrMaterialName = String(materialRequestPrefill?.materialName || "")
    .trim()
    .toLowerCase();
  const mrPrefillMatchingProductIds = useMemo(() => {
    const fromPrefill = Array.isArray(materialRequestPrefill?.matchingProductIds)
      ? materialRequestPrefill!.matchingProductIds!.map(String).filter(Boolean)
      : [];
    if (fromPrefill.length > 0) return [...new Set(fromPrefill)];
    if (mrProductId) return [mrProductId];
    return [] as string[];
  }, [materialRequestPrefill?.matchingProductIds, mrProductId]);
  const mrPreferredCompanyIds = useMemo(() => {
    const fromPrefill = Array.isArray(materialRequestPrefill?.preferredCompanyIds)
      ? materialRequestPrefill!.preferredCompanyIds!.map(String).filter(Boolean)
      : [];
    return [...new Set(fromPrefill)];
  }, [materialRequestPrefill?.preferredCompanyIds]);
  const isFulfillingMaterialRequest = Boolean(mrPrefillId);

  // Nominal-only MRs (e.g. Bricks) may arrive without matchingProductIds if dispatch-context
  // was stale — resolve inventory SKUs from /api/products as a fallback.
  const { data: resolvedMrSkus, isFetching: resolvingMrSkus } = useQuery({
    queryKey: [
      "/api/products",
      "mr-sku-resolve",
      mrPrefillId,
      mrNominalId,
      mrProductId,
      mrMaterialName,
    ],
    queryFn: async () => {
      const res = await apiRequest("GET", "/api/products");
      const list = Array.isArray(res?.data) ? res.data : [];
      const matched = list.filter((p: any) => {
        if (mrProductId && String(p?.id) === mrProductId) return true;
        if (mrNominalId != null && Number(p?.nominal_id) === mrNominalId) {
          return true;
        }
        if (!mrMaterialName) return false;
        const pname = String(p?.name || "").trim().toLowerCase();
        const brand = String(p?.brand || "").trim().toLowerCase();
        return (
          pname === mrMaterialName ||
          pname.includes(mrMaterialName) ||
          (brand && `${brand} - ${pname}`.includes(mrMaterialName))
        );
      });
      return matched as any[];
    },
    enabled:
      isFulfillingMaterialRequest &&
      (mrPrefillMatchingProductIds.length === 0 ||
        mrPreferredCompanyIds.length === 0) &&
      (mrNominalId != null || !!mrMaterialName || !!mrProductId),
  });

  const mrMatchingProductIds = useMemo(() => {
    if (mrPrefillMatchingProductIds.length > 0) return mrPrefillMatchingProductIds;
    const fromResolved = (resolvedMrSkus || [])
      .map((p: any) => String(p?.id || ""))
      .filter(Boolean);
    if (fromResolved.length > 0) return [...new Set(fromResolved)];
    if (mrProductId) return [mrProductId];
    return [] as string[];
  }, [mrPrefillMatchingProductIds, resolvedMrSkus, mrProductId]);
  const mrMatchingProductIdSet = useMemo(
    () => new Set(mrMatchingProductIds),
    [mrMatchingProductIds],
  );
  const mrPreferredCompanyIdSet = useMemo(() => {
    if (mrPreferredCompanyIds.length > 0) {
      return new Set(mrPreferredCompanyIds);
    }
    const fromResolved = (resolvedMrSkus || [])
      .map((p: any) => String(p?.company_id || ""))
      .filter(Boolean);
    return new Set(fromResolved);
  }, [mrPreferredCompanyIds, resolvedMrSkus]);

  const productMatchesMaterialRequest = (product: any): boolean => {
    if (!isFulfillingMaterialRequest || !product) return false;
    if (mrMatchingProductIdSet.size > 0) {
      return mrMatchingProductIdSet.has(String(product.id));
    }
    if (mrProductId && String(product.id) === mrProductId) return true;
    if (mrNominalId != null && Number(product.nominal_id) === mrNominalId) {
      return true;
    }
    if (mrMaterialName) {
      const pname = String(product.name || "").trim().toLowerCase();
      const brand = String(product.brand || "").trim().toLowerCase();
      if (
        pname === mrMaterialName ||
        pname.includes(mrMaterialName) ||
        (brand && `${brand} - ${pname}`.includes(mrMaterialName))
      ) {
        return true;
      }
    }
    return false;
  };

  const formatMrQty = (qty: number) => {
    // Keep integers clean (5000) but preserve decimals when needed.
    return Number.isInteger(qty) ? String(qty) : String(qty);
  };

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
  const allAccountPayables = accountPayablesResponse?.data || [];

  // When fulfilling an MR, only vendors linked to that material's SKUs
  const {
    data: mrVendorsResponse,
    isFetching: mrVendorsLoading,
    isError: mrVendorsError,
  } = useQuery({
    queryKey: [
      "/api/account-payable-products/account-payables-by-products",
      "mr-fulfillment",
      mrMatchingProductIds,
    ],
    queryFn: async () => {
      const bulk = await apiRequest(
        "POST",
        "/api/account-payable-products/account-payables-by-products",
        { productIds: mrMatchingProductIds },
      );
      const bulkList = Array.isArray(bulk?.data) ? bulk.data : [];
      if (bulkList.length > 0) return bulk;

      // Fallback: single-product lookups (same junction table, different route)
      const byId = new Map<string, any>();
      for (const productId of mrMatchingProductIds) {
        try {
          const one = await apiRequest(
            "GET",
            `/api/account-payable-products/product/${encodeURIComponent(productId)}`,
          );
          for (const ap of one?.data || []) {
            if (ap?.id) byId.set(String(ap.id), ap);
          }
        } catch {
          /* keep trying other SKUs */
        }
      }
      return { success: true, data: [...byId.values()] };
    },
    enabled: isFulfillingMaterialRequest && mrMatchingProductIds.length > 0,
  });
  const mrLinkedAccountPayables = Array.isArray(mrVendorsResponse?.data)
    ? mrVendorsResponse.data
    : [];
  const mrVendorsPending =
    isFulfillingMaterialRequest &&
    (resolvingMrSkus ||
      (mrMatchingProductIds.length > 0 && mrVendorsLoading));
  const accountPayables = !isFulfillingMaterialRequest
    ? allAccountPayables
    : mrVendorsPending
      ? []
      : mrLinkedAccountPayables;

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
      purchaser_id: "",
      company_id: "",
    },
  });

  const selectedAccountPayableId = form.watch('account_payable_id');
  const selectedPurchaserId = form.watch('purchaser_id');
  const selectedCompanyId = form.watch('company_id');
  const stockDestination = fixedDestination;
  const [recordSaleNow, setRecordSaleNow] = useState(isClientDispatch);
  const [salePaidAmount, setSalePaidAmount] = useState("0");
  const [saleReceivingAccountId, setSaleReceivingAccountId] = useState("");
  const [pendingSalePayload, setPendingSalePayload] = useState<any | null>(null);
  const [freightPayer, setFreightPayer] = useState<FreightPayer>("vendor");
  /** Client-dispatch: amount billed on AR (may exceed freight cost). Hidden for client payer. */
  const [clientBillFreight, setClientBillFreight] = useState("0.00");
  const [clientBillFreightTouched, setClientBillFreightTouched] = useState(false);
  /** Client-dispatch wizard only (1–3). Confirm dialog is step 4 in the stepper. */
  const [dispatchStep, setDispatchStep] = useState<1 | 2 | 3>(1);
  const formScrollRef = useRef<HTMLDivElement>(null);

  const syncClientBillToCost = (costStr: string, force = false) => {
    const cost = parseFloat(costStr || "0") || 0;
    setClientBillFreight((prev) => {
      const billed = parseFloat(prev || "0") || 0;
      if (force || !clientBillFreightTouched || billed + 0.005 < cost) {
        return cost > 0 ? cost.toFixed(2) : "0.00";
      }
      return prev;
    });
    if (force) setClientBillFreightTouched(false);
  };

  const { data: vendorPurchasersResponse } = useQuery({
    queryKey: ['/api/account-payables', selectedAccountPayableId, 'purchasers'],
    queryFn: () => apiRequest('GET', `/api/account-payables/${selectedAccountPayableId}/purchasers`),
    enabled: !!selectedAccountPayableId,
  });
  const purchasers = vendorPurchasersResponse?.data || [];

  // MR fulfillment: auto-pick the only purchaser so company + product can resolve after AP
  useEffect(() => {
    if (!isFulfillingMaterialRequest || !selectedAccountPayableId) return;
    if (!Array.isArray(purchasers) || purchasers.length !== 1) return;
    const current = form.getValues("purchaser_id");
    if (current) return;
    form.setValue("purchaser_id", purchasers[0].id as any);
  }, [
    isFulfillingMaterialRequest,
    selectedAccountPayableId,
    purchasers,
    form,
  ]);

  const { data: purchaserCompaniesResponse, isFetching: purchaserCompaniesLoading } = useQuery({
    queryKey: ['/api/companies', { purchaser_id: selectedPurchaserId }],
    queryFn: () =>
      apiRequest('GET', `/api/companies?purchaser_id=${encodeURIComponent(String(selectedPurchaserId))}`),
    enabled: !!selectedPurchaserId,
  });
  const allPurchaserCompanies: Array<{ id: string; company_name: string }> =
    purchaserCompaniesResponse?.data || [];
  // MR fulfillment: only companies that own matching SKUs (e.g. Building Material for Bricks)
  const purchaserCompanies = useMemo(() => {
    if (!isFulfillingMaterialRequest || mrPreferredCompanyIdSet.size === 0) {
      return allPurchaserCompanies;
    }
    const narrowed = allPurchaserCompanies.filter((c) =>
      mrPreferredCompanyIdSet.has(String(c.id)),
    );
    return narrowed.length > 0 ? narrowed : allPurchaserCompanies;
  }, [
    isFulfillingMaterialRequest,
    allPurchaserCompanies,
    mrPreferredCompanyIdSet,
  ]);

  const { data: vendorProductsResponse } = useQuery({
    queryKey: [
      '/api/account-payables',
      selectedAccountPayableId,
      'products',
      selectedCompanyId,
    ],
    queryFn: () =>
      apiRequest(
        'GET',
        `/api/account-payables/${selectedAccountPayableId}/products?company_id=${encodeURIComponent(String(selectedCompanyId))}`,
      ),
    enabled: !!selectedAccountPayableId && !!selectedCompanyId,
  });
  const products = vendorProductsResponse?.data || [];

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

  // Sale paid stays at 0 unless the user enters it (avoid accidental “paid in full”).

  const freightAmtWatch = parseFloat(form.watch("freight_amount") || "0") || 0;
  const showClientBillFreight =
    isClientDispatch && shouldBillDispatchFreightToClient(freightPayer);
  const freightBilledWatch = showClientBillFreight
    ? parseFloat(clientBillFreight || "0") || 0
    : freightAmtWatch;
  const freightProfitWatch = Math.max(0, freightBilledWatch - freightAmtWatch);

  /**
   * Client dispatch: warn when sale ≤ goods buy rate (freight is separate — not landed).
   * Warehouse path does not use this flag.
   */
  const anySaleBelowGoodsCost = useMemo(() => {
    if (!isClientDispatch || !recordSaleNow) return false;
    return purchaseItems.some((item) => {
      const sale = parseFloat(item.sale_price_per_unit) || 0;
      if (sale <= 0) return false;
      const goods = discountedRatePerUnit(item);
      return goods > 0 && sale <= goods + 0.005;
    });
  }, [purchaseItems, isClientDispatch, recordSaleNow]);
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

  // Warehouse: show all purchase sections. Dispatch: only the active wizard step.
  const showPurchaserStep = !isClientDispatch || dispatchStep === 1;
  const showReceiverStep = isClientDispatch && dispatchStep === 2;
  const showLogisticsStep = !isClientDispatch || dispatchStep === 3;
  const showPurchaseProducts =
    !!selectedAccountPayableId &&
    (!isClientDispatch || dispatchStep === 1 || dispatchStep === 2);
  const showSaleColumns =
    recordSaleNow &&
    stockDestination === "client" &&
    (!isClientDispatch || dispatchStep === 2);
  const stepperActive = isClientDispatch
    ? isConfirmOpen
      ? 4
      : dispatchStep
    : 0;

  const paidToVendorWatch = parseFloat(form.watch("paid_amount") || "0") || 0;
  const selectedVendorIdWatch = form.watch("account_payable_id");
  const selectedClientIdWatch = form.watch("account_receivable_id");

  /** Live “After this dispatch” money strip — client-dispatch wizard only. */
  const dispatchMoneyPreview = useMemo(() => {
    if (!isClientDispatch) return null;

    const goodsPurchase = calculatedTotal;
    const freightCost = freightAmtWatch;
    const freightBilled = freightBilledWatch;
    const vendorFreightOnAp = freightPayer === "vendor" ? freightCost : 0;
    const oweVendor = goodsPurchase + vendorFreightOnAp - paidToVendorWatch;

    const billFrtToClient = shouldBillDispatchFreightToClient(freightPayer);
    const goodsSale = computedSaleTotal;
    const salePaid = parseFloat(salePaidAmount || "0") || 0;
    const clientOwes =
      goodsSale + (billFrtToClient ? freightBilled : 0) - salePaid;

    const cashOutNow =
      Math.max(0, paidToVendorWatch) +
      (freightPayer === "company" && freightCost > 0 ? freightCost : 0);
    const cashInNow = Math.max(0, salePaid);
    const freightProfit = Math.max(0, freightBilled - freightCost);

    const vendorRow = allAccountPayables.find((ap: any) => ap.id === selectedVendorIdWatch);
    const clientRow = accountReceivables.find((ar: any) => ar.id === selectedClientIdWatch);
    const vendorNow = vendorRow ? parseFloat(String(vendorRow.balance ?? 0)) || 0 : null;
    const clientNow = clientRow ? parseFloat(String(clientRow.balance ?? 0)) || 0 : null;

    return {
      oweVendor,
      clientOwes,
      cashOutNow,
      cashInNow,
      vendorName: vendorRow?.name as string | undefined,
      clientName: clientRow?.name as string | undefined,
      vendorNow,
      vendorAfter: vendorNow != null ? vendorNow + oweVendor : null,
      clientNow,
      clientAfter: clientNow != null ? clientNow + clientOwes : null,
      freightPayer,
      freight: freightCost,
      freightBilled,
      freightProfit,
      billFrtToClient,
    };
  }, [
    isClientDispatch,
    calculatedTotal,
    freightAmtWatch,
    freightBilledWatch,
    freightPayer,
    paidToVendorWatch,
    computedSaleTotal,
    salePaidAmount,
    allAccountPayables,
    accountReceivables,
    selectedVendorIdWatch,
    selectedClientIdWatch,
  ]);

  const formatPreviewRs = (n: number) =>
    new Intl.NumberFormat("en-PK", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(n);

  const calculateRemainingWithFreight = (
    baseTotal: number,
    paidAmount: number,
    freightAmount: number,
    freightPaid: boolean
  ) => {
    return (baseTotal - paidAmount) + (freightPaid ? 0 : freightAmount);
  };

  const mrAutoFillKeyRef = useRef<string | null>(null);

  // Reset dependent state when account payable changes
  useEffect(() => {
    mrAutoFillKeyRef.current = null;
    setPurchaseItems([]);
    setCalculatedTotal(0);
    setRemainingPayment(0);
    form.setValue('purchaser_id', '' as any);
    form.setValue('company_id', '' as any);
  }, [selectedAccountPayableId]);

  // Fulfilling MR: after vendor + company resolve, auto-add matching product with request qty
  useEffect(() => {
    if (!isOpen || !isFulfillingMaterialRequest) return;
    if (!selectedAccountPayableId || !selectedCompanyId) return;
    if (!Array.isArray(products) || products.length === 0) return;

    const matched = products.filter((p: any) => productMatchesMaterialRequest(p));
    if (matched.length === 0) return;

    const key = `${mrPrefillId}:${selectedAccountPayableId}:${selectedCompanyId}`;
    if (mrAutoFillKeyRef.current === key) return;
    // Don't stomp if the user already added lines for this vendor/company.
    if (purchaseItems.length > 0) {
      mrAutoFillKeyRef.current = key;
      return;
    }

    const pick =
      (mrProductId && matched.find((p: any) => String(p.id) === mrProductId)) ||
      matched[0];
    if (!pick?.id) return;

    mrAutoFillKeyRef.current = key;
    const displayName = pick.brand
      ? `${pick.brand} - ${pick.name}`
      : pick.name || "";
    const qty =
      mrRequestedQty != null ? formatMrQty(mrRequestedQty) : "";
    const rate = pick.current_price != null ? String(pick.current_price) : "";
    const quantity = parseFloat(qty) || 0;
    const rateNum = parseFloat(rate) || 0;
    setPurchaseItems([
      {
        id: `${Date.now()}`,
        product_id: String(pick.id),
        product_name: displayName,
        quantity: qty,
        unit: pick.unit || "",
        per_unit_rate: rate,
        discount_percentage: "0",
        discount_per_unit: "0.00",
        discount: "0.00",
        total_amount: (quantity * rateNum).toFixed(2),
        sale_price_per_unit: "",
      },
    ]);
  }, [
    isOpen,
    isFulfillingMaterialRequest,
    selectedAccountPayableId,
    selectedCompanyId,
    products,
    purchaseItems.length,
    mrPrefillId,
    mrProductId,
    mrRequestedQty,
  ]);

  // Clear company + lines when purchaser changes; auto-pick when only one company
  useEffect(() => {
    setPurchaseItems([]);
    setCalculatedTotal(0);
    setRemainingPayment(0);
    form.setValue('company_id', '' as any);
  }, [selectedPurchaserId]);

  useEffect(() => {
    if (!selectedPurchaserId || purchaserCompaniesLoading) return;
    if (purchaserCompanies.length === 1) {
      form.setValue('company_id', purchaserCompanies[0].id as any);
    } else if (purchaserCompanies.length === 0) {
      form.setValue('company_id', '' as any);
    } else {
      const current = form.getValues('company_id');
      if (current && !purchaserCompanies.some((c) => c.id === current)) {
        form.setValue('company_id', '' as any);
      }
    }
  }, [selectedPurchaserId, purchaserCompanies, purchaserCompaniesLoading]);

  // Clear product lines when company changes (product list is company-scoped)
  useEffect(() => {
    mrAutoFillKeyRef.current = null;
    setPurchaseItems([]);
    setCalculatedTotal(0);
    setRemainingPayment(0);
  }, [selectedCompanyId]);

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
        company_id: "",
        stock_destination: fixedDestination,
      });
      setPurchaseItems([]);
      setCalculatedTotal(0);
      setRemainingPayment(0);
      setRecordSaleNow(isClientDispatch);
      setSalePaidAmount("0");
      setSaleReceivingAccountId("");
      setPendingSalePayload(null);
      setFreightPayer("vendor");
      setClientBillFreight("0.00");
      setClientBillFreightTouched(false);
      setDispatchStep(1);
      
      // Close confirmation modal and main modal
      setIsConfirmOpen(false);
      onClose();
      
      if (onSuccess) {
        onSuccess({
          purchaseTransaction: txn,
          saleTransaction: saleTxn || saleResult?.transaction || null,
          materialRequestId: mrPrefillId,
        });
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
    const billFreightNum =
      isClientDispatch && shouldBillDispatchFreightToClient(freightPayer)
        ? parseFloat(clientBillFreight || "0") || 0
        : freightAmountNum;
    if (
      isClientDispatch &&
      shouldBillDispatchFreightToClient(freightPayer) &&
      freightAmountNum > 0 &&
      billFreightNum + 0.005 < freightAmountNum
    ) {
      toast({
        title: "Validation Error",
        description:
          "Bill client freight cannot be less than freight cost",
        variant: "destructive",
      });
      return;
    }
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

    // Frontend balance check: prevent advance (+ freight if same account) greater than balance.
    // Skip when balances are masked for accountants (null ≠ 0). Server still enforces.
    if (!maskAccountBalances && advancePayment > 0 && data.source_account_id) {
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
      !maskAccountBalances &&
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

    if (!data.company_id) {
      toast({
        title: "Validation Error",
        description:
          purchaserCompanies.length === 0
            ? "This purchaser has no company assigned"
            : "Select which company this purchase is for",
        variant: "destructive",
      });
      form.setError('company_id' as any, {
        type: 'manual',
        message: 'Company is required',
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
      'account_payable_id', 'account_receivable_id', 'purchaser_id', 'company_id',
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
      // Vendor/company: bill client (may overcharge vs cost). Cost stays on purchase.
      const billFreightToClient =
        shouldBillDispatchFreightToClient(freightPayer) && freightAmtNum > 0;
      const billedFreightStr = billFreightToClient
        ? (parseFloat(clientBillFreight || "0") || 0).toFixed(2)
        : "0.00";
      const billedFreightNum = parseFloat(billedFreightStr) || 0;
      const saleRemaining =
        saleTotal - salePaidNum + (billFreightToClient ? billedFreightNum : 0);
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
          freight_amount: billedFreightStr,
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

  const recalcLineAmounts = (item: PurchaseItem): PurchaseItem => {
    const quantity = parseFloat(item.quantity) || 0;
    const rate = parseFloat(item.per_unit_rate) || 0;
    const discountPercent = parseFloat(item.discount_percentage) || 0;
    const discountPerUnit = (rate * discountPercent) / 100;
    const totalDiscount = discountPerUnit * quantity;
    const subtotal = quantity * rate;
    return {
      ...item,
      discount_per_unit: discountPerUnit.toFixed(2),
      discount: totalDiscount.toFixed(2),
      total_amount: (subtotal - totalDiscount).toFixed(2),
    };
  };

  const updatePurchaseItem = (id: string, field: keyof PurchaseItem, value: string) => {
    setPurchaseItems(items => 
      items.map(item => {
        if (item.id !== id) return item;
        const updatedItem = { ...item, [field]: value };
        if (
          field === "quantity" ||
          field === "per_unit_rate" ||
          field === "discount_percentage"
        ) {
          return recalcLineAmounts(updatedItem);
        }
        return updatedItem;
      })
    );
  };

  /** Apply product pick: name/unit + MR qty when the SKU matches the request material. */
  const applySelectedProduct = (lineId: string, productId: string) => {
    const product = products.find((p: any) => p.id === productId);
    setPurchaseItems((items) =>
      items.map((item) => {
        if (item.id !== lineId) return item;
        const displayName = product
          ? product.brand
            ? `${product.brand} - ${product.name}`
            : product.name
          : item.product_name;
        let next: PurchaseItem = {
          ...item,
          product_id: productId,
          product_name: displayName || item.product_name,
          unit: product?.unit || item.unit,
        };

        const qtyEmpty =
          !String(next.quantity || "").trim() ||
          !(parseFloat(next.quantity) > 0);
        const shouldFillMrQty =
          mrPrefillId &&
          mrRequestedQty != null &&
          qtyEmpty &&
          // Prefer match; if MR has no product/nominal hint, still fill first empty line.
          (productMatchesMaterialRequest(product) ||
            (!mrProductId && mrNominalId == null && !mrMaterialName));

        if (shouldFillMrQty) {
          next.quantity = formatMrQty(mrRequestedQty!);
        }
        return recalcLineAmounts(next);
      }),
    );
  };

  const updateProductName = (id: string, productId: string) => {
    applySelectedProduct(id, productId);
  };

  // Get available products for a specific row (exclude already selected products in other rows).
  // When fulfilling an MR, only show SKUs that match the requested material.
  const getAvailableProducts = (currentItemId: string) => {
    const selectedProductIds = purchaseItems
      .filter(item => item.id !== currentItemId && item.product_id)
      .map(item => item.product_id);
    const base = products.filter(
      (product: any) => !selectedProductIds.includes(product.id),
    );
    if (!isFulfillingMaterialRequest) return base;
    return base.filter((p: any) => productMatchesMaterialRequest(p));
  };

  const mrMaterialProducts = useMemo(
    () =>
      isFulfillingMaterialRequest
        ? products.filter((p: any) => productMatchesMaterialRequest(p))
        : products,
    // productMatchesMaterialRequest is stable enough via mr* deps; products is the driver
    [isFulfillingMaterialRequest, products, mrMatchingProductIdSet, mrNominalId, mrMaterialName, mrProductId],
  );

  // Keep destination locked to the dailybook tab mode
  useEffect(() => {
    if (!isOpen) return;
    form.setValue("stock_destination", fixedDestination);
    if (!isClientDispatch) {
      form.setValue("account_receivable_id", "" as any);
      setRecordSaleNow(false);
      // Simple purchase: client is not a freight payer
      setFreightPayer((prev) => {
        if (prev !== "client") return prev;
        form.setValue("freight_paid", false);
        form.setValue("freight_source_account_id" as any, "");
        return "vendor";
      });
    } else {
      setRecordSaleNow(true);
    }
  }, [isOpen, fixedDestination, isClientDispatch, form]);

  // Prefill Direct Delivery from a material request (client AR + description)
  useEffect(() => {
    if (!isOpen || !isClientDispatch || !materialRequestPrefill?.materialRequestId) return;

    const arId = String(materialRequestPrefill.accountReceivableId || "").trim();
    if (arId) {
      form.setValue("account_receivable_id", arId as any);
    }

    const mrLabel =
      materialRequestPrefill.siteRequestId != null
        ? `MR #${materialRequestPrefill.siteRequestId}`
        : `MR ${materialRequestPrefill.materialRequestId}`;
    const siteLabel = materialRequestPrefill.siteName
      ? ` — ${materialRequestPrefill.siteName}`
      : "";
    const qtyLabel =
      materialRequestPrefill.qty != null && materialRequestPrefill.qty !== ""
        ? ` · qty ${materialRequestPrefill.qty}`
        : "";
    const nextDescription = `Fulfill ${mrLabel}${siteLabel}${qtyLabel}`.trim();
    const currentDescription = String(form.getValues("description") || "").trim();
    if (!currentDescription || currentDescription.startsWith("Fulfill MR")) {
      form.setValue("description", nextDescription);
    }
  }, [isOpen, isClientDispatch, materialRequestPrefill, form]);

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
    () => allAccountPayables.find((ap: any) => ap.id === pendingTransaction?.account_payable_id),
    [allAccountPayables, pendingTransaction?.account_payable_id],
  );

  const selectedPurchaser = useMemo(
    () => purchasers.find((p: any) => p.id === pendingTransaction?.purchaser_id),
    [purchasers, pendingTransaction?.purchaser_id],
  );

  const selectedCompanyName = useMemo(() => {
    const id = pendingTransaction?.company_id || selectedCompanyId;
    return purchaserCompanies.find((c) => c.id === id)?.company_name || null;
  }, [pendingTransaction?.company_id, selectedCompanyId, purchaserCompanies]);


  const DISPATCH_STEPS = [
    { n: 1, label: "Purchaser" },
    { n: 2, label: "Receiver" },
    { n: 3, label: "Freight" },
    { n: 4, label: "Confirm" },
  ] as const;

  const validateDispatchStep = (step: 1 | 2 | 3): boolean => {
    if (step === 1) {
      if (!form.getValues("date")) {
        toast({ title: "Date required", description: "Choose a transaction date.", variant: "destructive" });
        return false;
      }
      if (!form.getValues("account_payable_id")) {
        toast({ title: "Vendor required", description: "Select who you are buying from.", variant: "destructive" });
        return false;
      }
      if (!form.getValues("purchaser_id")) {
        toast({ title: "Purchaser required", description: "Select the purchaser.", variant: "destructive" });
        return false;
      }
      if (!form.getValues("company_id")) {
        toast({
          title: "Company required",
          description:
            purchaserCompanies.length === 0
              ? "Assign a company to this purchaser first."
              : "Select which company this purchase is for.",
          variant: "destructive",
        });
        return false;
      }
      if (purchaseItems.length === 0) {
        toast({ title: "Add products", description: "Add at least one product to continue.", variant: "destructive" });
        return false;
      }
      const bad = purchaseItems.some(
        (i) => !i.product_id || !(parseFloat(i.quantity) > 0) || !(parseFloat(i.per_unit_rate) > 0)
      );
      if (bad) {
        toast({
          title: "Complete product lines",
          description: "Each product needs quantity and rate.",
          variant: "destructive",
        });
        return false;
      }
      const paid = parseFloat(form.getValues("paid_amount") || "0") || 0;
      if (paid > 0 && !form.getValues("source_account_id")) {
        toast({
          title: "From account required",
          description: "Select the account for the vendor advance.",
          variant: "destructive",
        });
        return false;
      }
      return true;
    }
    if (step === 2) {
      if (!form.getValues("account_receivable_id")) {
        toast({
          title: "Client required",
          description: "Select who is receiving the goods.",
          variant: "destructive",
        });
        return false;
      }
      const badSale = purchaseItems.some(
        (i) => !(parseFloat(i.sale_price_per_unit) > 0)
      );
      if (badSale) {
        toast({
          title: "Sale rates required",
          description: "Enter a sale rate for each product.",
          variant: "destructive",
        });
        return false;
      }
      const salePaid = parseFloat(salePaidAmount || "0") || 0;
      if (salePaid > 0 && !saleReceivingAccountId) {
        toast({
          title: "Receiving account required",
          description: "Select where the client payment goes.",
          variant: "destructive",
        });
        return false;
      }
      return true;
    }
    // Step 3 — full submit validation runs in onSubmit; light check here
    const frt = parseFloat(form.getValues("freight_amount") || "0") || 0;
    if (frt > 0 && freightPayer === "company" && !form.getValues("freight_source_account_id")) {
      toast({
        title: "Freight account required",
        description: "Select the account that paid the transporter.",
        variant: "destructive",
      });
      return false;
    }
    if (
      shouldBillDispatchFreightToClient(freightPayer) &&
      frt > 0 &&
      (parseFloat(clientBillFreight || "0") || 0) + 0.005 < frt
    ) {
      toast({
        title: "Bill client too low",
        description: "Bill client freight cannot be less than freight cost.",
        variant: "destructive",
      });
      return false;
    }
    return true;
  };

  const goDispatchNext = () => {
    if (!validateDispatchStep(dispatchStep)) return;
    if (dispatchStep < 3) {
      setDispatchStep((s) => (s === 1 ? 2 : 3));
      scrollFormToTop(formScrollRef.current);
    }
  };

  const goDispatchBack = () => {
    if (dispatchStep > 1) {
      setDispatchStep((s) => (s === 3 ? 2 : 1));
      scrollFormToTop(formScrollRef.current);
    }
  };

  /** Explicit Review click — never type=submit (Next→Review swap would open confirm). */
  const goDispatchReview = () => {
    if (!validateDispatchStep(3)) return;
    void form.handleSubmit(onSubmit)();
  };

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
          {isClientDispatch && mrPrefillId ? (
            <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-left text-xs text-amber-900">
              Fulfilling material request{" "}
              <span className="font-semibold">
                #
                {materialRequestPrefill?.siteRequestId ??
                  materialRequestPrefill?.materialRequestId}
              </span>
              {materialRequestPrefill?.materialName
                ? ` · ${materialRequestPrefill.materialName}`
                : ""}
              {materialRequestPrefill?.siteName
                ? ` · ${materialRequestPrefill.siteName}`
                : ""}
              {materialRequestPrefill?.qty != null &&
              materialRequestPrefill?.qty !== ""
                ? ` · requested qty ${materialRequestPrefill.qty}`
                : ""}
              . Only vendors for this material are listed; selecting vendor +
              company auto-fills the product and quantity. Saving returns and
              approves Account.
            </div>
          ) : null}
          {isClientDispatch && (
            <div className="pt-3 space-y-2">
              <ol className="flex items-center gap-1 sm:gap-2">
                {DISPATCH_STEPS.map((s, i) => {
                  const active = stepperActive === s.n;
                  const done = stepperActive > s.n;
                  return (
                    <li key={s.n} className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1">
                      <div
                        className={cn(
                          "flex items-center gap-1.5 min-w-0",
                          active && "text-foreground",
                          done && "text-foreground",
                          !active && !done && "text-muted-foreground"
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold border",
                            active && "bg-primary text-primary-foreground border-primary",
                            done && "bg-primary/15 border-primary/40 text-foreground",
                            !active && !done && "border-border"
                          )}
                        >
                          {s.n}
                        </span>
                        <span
                          className={cn(
                            "text-[11px] sm:text-xs font-medium truncate",
                            active && "font-semibold"
                          )}
                        >
                          {s.label}
                        </span>
                      </div>
                      {i < DISPATCH_STEPS.length - 1 && (
                        <div
                          className={cn(
                            "h-px flex-1 min-w-[8px]",
                            done ? "bg-primary/40" : "bg-border"
                          )}
                          aria-hidden
                        />
                      )}
                    </li>
                  );
                })}
              </ol>
              <p className="text-sm text-muted-foreground">
                {dispatchStep === 1 && "Who are you buying from?"}
                {dispatchStep === 2 && "Who is receiving the goods?"}
                {dispatchStep === 3 && "Who pays the truck / freight?"}
              </p>
              {dispatchMoneyPreview && (
                // Not sticky: sticky + client-select reflow triggers ResizeObserver overlay
                <div className="rounded-md border bg-muted/30 px-3 py-2.5 space-y-2 text-sm">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                    After this dispatch
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5">
                    <div
                      className={cn(
                        "min-w-0",
                        dispatchStep === 1 && "sm:col-span-2"
                      )}
                    >
                      <p className="text-muted-foreground text-xs">Pay vendor (AP)</p>
                      <p className="font-semibold tabular-nums">
                        Rs {formatPreviewRs(dispatchMoneyPreview.oweVendor)}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums truncate min-h-[1rem]">
                        {dispatchMoneyPreview.vendorNow != null ? (
                          <>
                            {dispatchMoneyPreview.vendorName || "Vendor"}:{" "}
                            {formatPreviewRs(dispatchMoneyPreview.vendorNow)} →{" "}
                            <span className="text-foreground font-medium">
                              {formatPreviewRs(dispatchMoneyPreview.vendorAfter!)}
                            </span>
                          </>
                        ) : (
                          "\u00a0"
                        )}
                      </p>
                    </div>
                    {dispatchStep >= 2 && (
                      <div className="min-w-0">
                        <p className="text-muted-foreground text-xs">
                          Collect from client (AR)
                        </p>
                        <p className="font-semibold tabular-nums">
                          Rs {formatPreviewRs(dispatchMoneyPreview.clientOwes)}
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums truncate min-h-[1rem]">
                          {dispatchMoneyPreview.clientNow != null ? (
                            <>
                              {dispatchMoneyPreview.clientName || "Client"}:{" "}
                              {formatPreviewRs(dispatchMoneyPreview.clientNow)} →{" "}
                              <span className="text-foreground font-medium">
                                {formatPreviewRs(dispatchMoneyPreview.clientAfter!)}
                              </span>
                            </>
                          ) : selectedClientIdWatch ? (
                            "\u00a0"
                          ) : (
                            "Select client below"
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 pt-1 border-t border-border/60 text-xs">
                    <span className="tabular-nums">
                      <span className="text-muted-foreground">Cash out today: </span>
                      <span className="font-medium">
                        Rs {formatPreviewRs(dispatchMoneyPreview.cashOutNow)}
                      </span>
                    </span>
                    <span className="tabular-nums">
                      <span className="text-muted-foreground">Cash in today: </span>
                      <span className="font-medium">
                        Rs {formatPreviewRs(dispatchMoneyPreview.cashInNow)}
                      </span>
                    </span>
                    {dispatchStep >= 3 && dispatchMoneyPreview.freight > 0 && (
                      <span className="text-muted-foreground">
                        Freight cost ({dispatchMoneyPreview.freightPayer}): Rs{" "}
                        {formatPreviewRs(dispatchMoneyPreview.freight)}
                        {dispatchMoneyPreview.billFrtToClient
                          ? ` · bill client Rs ${formatPreviewRs(dispatchMoneyPreview.freightBilled)}`
                          : dispatchMoneyPreview.freightPayer === "client"
                            ? " · not on your books"
                            : ""}
                      </span>
                    )}
                    {dispatchStep >= 3 &&
                      dispatchMoneyPreview.freightProfit > 0.005 && (
                        <span className="tabular-nums text-emerald-700 dark:text-emerald-400">
                          Freight profit: Rs{" "}
                          {formatPreviewRs(dispatchMoneyPreview.freightProfit)}
                        </span>
                      )}
                  </div>
                </div>
              )}
            </div>
          )}
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={(e) => {
              // Dispatch: never native-submit (Enter / button-type swap). Review is type=button.
              if (isClientDispatch) {
                e.preventDefault();
                return;
              }
              form.handleSubmit(onSubmit)(e);
            }}
            className="space-y-3"
          >
            <>
            {/* Step 1 (dispatch) / all (warehouse): purchaser side */}
            {showPurchaserStep && (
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
            <div className="space-y-1">
              <SearchableVendorSelect
                form={form}
                accountPayables={accountPayables}
              />
              {isFulfillingMaterialRequest ? (
                <p className="text-[11px] text-muted-foreground px-0.5">
                  {mrVendorsPending
                    ? "Loading vendors for this material…"
                    : mrMatchingProductIds.length === 0
                      ? `No inventory SKU found for ${materialRequestPrefill?.materialName || "this material"}. Link a company product to this nominal first.`
                      : mrVendorsError
                        ? "Could not load vendors for this material. Try again."
                        : accountPayables.length === 0
                          ? `No vendors deal in ${materialRequestPrefill?.materialName || "this material"} yet. Link a vendor to the product on Account Payables.`
                          : `Showing ${accountPayables.length} vendor${accountPayables.length === 1 ? "" : "s"} for ${materialRequestPrefill?.materialName || "this material"}. Select one to auto-fill qty ${mrRequestedQty ?? "—"}.`}
                </p>
              ) : null}
            </div>

            <SearchablePurchaserSelect
              form={form}
              purchasers={purchasers}
              selectedAccountPayableId={selectedAccountPayableId || undefined}
            />
          </div>

          {selectedPurchaserId ? (
            <FormField
              control={form.control}
              name="company_id"
              render={({ field }) => (
                <FormItem className="space-y-1">
                  <FormLabel>
                    Company{purchaserCompanies.length > 1 ? " (required)" : ""}
                  </FormLabel>
                  {purchaserCompanies.length === 0 && !purchaserCompaniesLoading ? (
                    <p className="text-sm text-destructive">
                      This purchaser has no company assigned. Assign a company on the Companies page first.
                    </p>
                  ) : purchaserCompanies.length === 1 ? (
                    <Input
                      value={purchaserCompanies[0]?.company_name || ""}
                      readOnly
                      className="bg-muted"
                      data-testid="input-company-readonly"
                    />
                  ) : (
                    <Select
                      value={field.value || undefined}
                      onValueChange={(value) => field.onChange(value)}
                      disabled={purchaserCompaniesLoading || !selectedPurchaserId}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="select-purchase-company">
                          <SelectValue placeholder="Which company is this purchase for?" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {purchaserCompanies.map((c) => (
                          <SelectItem key={c.id} value={c.id}>
                            {c.company_name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                  <FormMessage />
                </FormItem>
              )}
            />
          ) : null}
            </>
            )}

          {showReceiverStep ? (
            <div
              className={cn(
                "rounded-md border p-3 space-y-1",
                !selectedClientIdWatch
                  ? "border-2 border-primary/50 bg-primary/5"
                  : "border-border bg-muted/20"
              )}
            >
              <SearchableAccountReceivableSelect
                form={form}
                accountReceivables={accountReceivables}
                label="Client receiving the goods"
                emphasizeEmpty
              />
            </div>
          ) : null}

          {/* Purchase Section — warehouse always; dispatch steps 1–2 */}
          {showPurchaseProducts && (
            <Card
              className={cn(
                showReceiverStep &&
                  !selectedClientIdWatch &&
                  "opacity-50 pointer-events-none"
              )}
            >
              <CardHeader className="py-3 px-4">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-base">
                    {isClientDispatch && dispatchStep === 2
                      ? "Sale rates"
                      : "Purchase Section"}
                  </CardTitle>
                  {showReceiverStep && !selectedClientIdWatch ? (
                    <span className="text-[11px] text-primary font-medium shrink-0">
                      Select client above first
                    </span>
                  ) : null}
                  {(!isClientDispatch || dispatchStep === 1) && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={addPurchaseItem}
                    disabled={
                      !selectedCompanyId ||
                      products.length === 0 ||
                      (isFulfillingMaterialRequest &&
                        mrMaterialProducts.length === 0)
                    }
                    className="flex items-center space-x-2"
                  >
                    <Plus className="h-4 w-4" />
                    <span>Add Product</span>
                  </Button>
                  )}
                </div>
              </CardHeader>
              <CardContent className="p-0">
                {!selectedCompanyId ? (
                  <div className="text-center py-4 text-muted-foreground px-4">
                    <p className="text-sm">Select a company to load products for this vendor.</p>
                  </div>
                ) : purchaseItems.length === 0 ? (
                  <div className="text-center py-4 text-muted-foreground px-4">
                    <p className="text-sm">
                      {products.length === 0
                        ? "No products for this vendor under the selected company."
                        : isFulfillingMaterialRequest && mrMaterialProducts.length === 0
                          ? `This vendor/company has no ${materialRequestPrefill?.materialName || "matching"} product linked.`
                          : isFulfillingMaterialRequest
                            ? "Preparing request product and quantity…"
                            : 'No products yet. Click "Add Product".'}
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto -mx-4 sm:mx-0">
                    <div className="min-w-full inline-block">
                      <table className="w-full text-xs table-fixed">
                      <thead className="bg-muted/50">
                        <tr>
                          <th className="px-2 py-2 text-left font-medium w-[180px]">Product</th>
                          {(!isClientDispatch || dispatchStep === 1) && (
                            <>
                          <th className="px-2 py-2 text-center font-medium w-[80px]">Qt</th>
                          <th className="px-2 py-2 text-center font-medium w-[80px]">Rate/Unit</th>
                          <th className="px-2 py-2 text-center font-medium w-[70px]">Discount</th>
                          {showSaleColumns && (
                            <th className="px-2 py-2 text-center font-medium w-[90px]">Sale Rate</th>
                          )}
                          <th className="px-2 py-2 text-center font-medium w-[60px]">Unit</th>
                          <th className="px-2 py-2 text-center font-medium w-[90px]">Discount/Unit</th>
                          <th className="px-2 py-2 text-center font-medium w-[100px]">Total Discount</th>
                          <th className="px-2 py-2 text-center font-medium w-[90px]">Total Amount</th>
                            </>
                          )}
                          {isClientDispatch && dispatchStep === 2 && (
                            <>
                              <th className="px-2 py-2 text-center font-medium w-[80px]">Qt</th>
                              <th className="px-2 py-2 text-center font-medium w-[80px]">Buy Rate</th>
                              <th className="px-2 py-2 text-center font-medium w-[90px]">Sale Rate</th>
                            </>
                          )}
                          {(!isClientDispatch || dispatchStep === 1) && (
                          <th className="px-2 py-2 text-center font-medium w-[40px]"></th>
                          )}
                        </tr>
                      </thead>
                      <tbody>
                        {purchaseItems.map((item) => {
                          const availableProducts = getAvailableProducts(item.id);
                          const selectedProduct = products.find((p: any) => p.id === item.product_id);
                          const goodsRate = discountedRatePerUnit(item);

                          // Dispatch step 2: compact sale-rate editor (purchase cols locked)
                          if (isClientDispatch && dispatchStep === 2) {
                            return (
                              <tr key={item.id} className="border-t">
                                <td className="px-2 py-2 font-medium truncate">
                                  {selectedProduct?.name || item.product_name || "—"}
                                </td>
                                <td className="px-2 py-2 text-center tabular-nums">
                                  {item.quantity || "0"}
                                </td>
                                <td className="px-2 py-2 text-center tabular-nums">
                                  {goodsRate.toFixed(2)}
                                </td>
                                <td className="px-2 py-2">
                                  <Input
                                    className="h-8 text-xs text-center"
                                    type="text"
                                    inputMode="decimal"
                                    value={item.sale_price_per_unit}
                                    placeholder="0.00"
                                    onChange={(e) => {
                                      let value = e.target.value.replace(/[^0-9.]/g, "");
                                      updatePurchaseItem(item.id, "sale_price_per_unit", value);
                                    }}
                                  />
                                </td>
                              </tr>
                            );
                          }

                          return (
                            <ProductRow
                              key={item.id}
                              item={item}
                              availableProducts={availableProducts}
                              selectedProduct={selectedProduct}
                              updatePurchaseItem={updatePurchaseItem}
                              updateProductName={updateProductName}
                              removePurchaseItem={removePurchaseItem}
                              showSalePrice={showSaleColumns}
                              showLandedCost={false}
                              landedPerUnit={0}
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
            {showPurchaserStep && (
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
            )}

          {/* Client dispatch step 2: sale payment */}
          {showReceiverStep && recordSaleNow && (
            <div
              className={cn(
                "grid grid-cols-1 sm:grid-cols-3 gap-3 items-start rounded-md border p-3 bg-muted/20",
                !selectedClientIdWatch && "opacity-50 pointer-events-none"
              )}
            >
              <div className="flex flex-col gap-1.5">
                <div className="h-5 flex items-center gap-1.5">
                  <label className="text-sm font-semibold leading-none text-foreground">
                    Sale total (from rates)
                  </label>
                  <span className="text-[10px] font-medium uppercase tracking-wide text-primary truncate">
                    Due
                  </span>
                </div>
                <div className="h-9 flex items-center px-3 rounded-md border-2 border-primary/40 bg-primary/5 text-sm font-bold tabular-nums">
                  {computedSaleTotal.toFixed(2)}
                </div>
                <p className="text-[11px] leading-snug text-muted-foreground">
                  Client will owe this (unless you record a payment below).
                </p>
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="h-5 flex items-center gap-1.5 min-w-0">
                  <label
                    className={cn(
                      "text-sm font-medium leading-none shrink-0",
                      parseFloat(salePaidAmount || "0") > 0
                        ? "text-amber-950 font-semibold"
                        : "text-muted-foreground"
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
                    setSalePaidAmount(value === "" ? "0" : value);
                  }}
                  className={cn(
                    "h-9 tabular-nums",
                    parseFloat(salePaidAmount || "0") > 0
                      ? "border-amber-400 bg-amber-50 font-semibold focus-visible:ring-amber-400"
                      : "bg-background"
                  )}
                />
                <p className="text-[11px] leading-snug text-muted-foreground">
                  {parseFloat(salePaidAmount || "0") > 0
                    ? "Confirm client paid this much now."
                    : "Leave 0 if unpaid — client balance will increase."}
                </p>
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

            {/* Freight — warehouse always; dispatch step 3 */}
            {showLogisticsStep && (
            <div className="w-full rounded-md border px-3 py-2 space-y-2">
              <p className="text-sm font-medium leading-none">Who pays the truck / freight?</p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
              <div className="flex flex-col gap-1.5 min-w-0">
                <div className="h-5 flex items-center">
                  <label className="text-sm font-medium leading-none">
                    Freight paid by
                  </label>
                </div>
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
                    if (shouldBillDispatchFreightToClient(payer)) {
                      syncClientBillToCost(form.getValues("freight_amount") || "0", true);
                    }
                  }}
                >
                  <SelectTrigger className="h-9" data-testid="select-freight-payer">
                    <SelectValue placeholder="Who paid freight?" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="vendor">Vendor</SelectItem>
                    <SelectItem value="company">Company</SelectItem>
                    {/* Client freight only on Purchase to Client — not simple warehouse purchase */}
                    {isClientDispatch && (
                      <SelectItem value="client">Client</SelectItem>
                    )}
                  </SelectContent>
                </Select>
                {isClientDispatch && (
                  <p className="text-xs text-muted-foreground leading-snug min-h-[2.5rem]">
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
                  <FormItem className="flex flex-col gap-1.5 space-y-0 min-w-0">
                    <div className="h-5 flex items-center">
                      <FormLabel className="text-sm font-medium leading-none">
                        {isClientDispatch && showClientBillFreight
                          ? "Freight cost"
                          : "Freight Amount"}
                      </FormLabel>
                    </div>
                    <FormControl>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        className="h-9"
                        data-testid="input-freight-cost"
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
                          if (showClientBillFreight) {
                            syncClientBillToCost(value || "0");
                          }
                        }}
                      />
                    </FormControl>
                    {isClientDispatch && showClientBillFreight ? (
                      <p className="text-xs text-muted-foreground min-h-[2.5rem]">
                        {freightPayer === "vendor"
                          ? "Owed to vendor (AP)"
                          : "Paid from company account"}
                      </p>
                    ) : (
                      <FormMessage />
                    )}
                    {isClientDispatch && showClientBillFreight && <FormMessage />}
                  </FormItem>
                )}
              />
              {showClientBillFreight ? (
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="h-5 flex items-center">
                    <label className="text-sm font-medium leading-none">
                      Bill client
                    </label>
                  </div>
                  <Input
                    type="text"
                    inputMode="decimal"
                    placeholder="0.00"
                    className="h-9"
                    data-testid="input-freight-bill-client"
                    value={clientBillFreight}
                    onChange={(e) => {
                      let value = e.target.value;
                      value = value.replace(/[^0-9.]/g, "");
                      const parts = value.split(".");
                      if (parts.length > 2) {
                        value = `${parts[0]}.${parts.slice(1).join("")}`;
                      }
                      if (
                        value.length > 1 &&
                        value.startsWith("0") &&
                        !value.startsWith("0.")
                      ) {
                        value = value.replace(/^0+/, "");
                      }
                      setClientBillFreightTouched(true);
                      setClientBillFreight(value);
                    }}
                    onBlur={() => {
                      const cost = freightAmtWatch;
                      const billed = parseFloat(clientBillFreight || "0") || 0;
                      if (billed + 0.005 < cost) {
                        setClientBillFreight(cost.toFixed(2));
                      } else if (clientBillFreight === "" || clientBillFreight === ".") {
                        setClientBillFreight(cost > 0 ? cost.toFixed(2) : "0.00");
                      }
                    }}
                  />
                  <p className="text-xs text-muted-foreground min-h-[2.5rem]">
                    Amount on AR (can be higher than cost)
                  </p>
                </div>
              ) : (
                freightPayer === "company" &&
                parseFloat(form.watch("freight_amount") || "0") > 0 && (
                  <SearchableFreightAccountSelect form={form} accounts={accounts} />
                )
              )}
              </div>
              {showClientBillFreight &&
                freightPayer === "company" &&
                freightAmtWatch > 0 && (
                  <SearchableFreightAccountSelect form={form} accounts={accounts} />
                )}
              {showClientBillFreight && freightProfitWatch > 0.005 && (
                <p className="text-xs text-emerald-700 dark:text-emerald-400 tabular-nums">
                  Freight profit: Rs {formatPreviewRs(freightProfitWatch)} (bill
                  − cost)
                </p>
              )}
            </div>
            )}

            {/* Paid Amount — warehouse + dispatch step 1 */}
            {showPurchaserStep && (
            <>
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
            )}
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
                    account_receivable_id: "",
                    purchaser_id: "",
                    company_id: "",
                    stock_destination: fixedDestination,
                  });
                  setPurchaseItems([]);
                  setCalculatedTotal(0);
                  setRemainingPayment(0);
                  setFreightPayer("vendor");
                  setClientBillFreight("0.00");
                  setClientBillFreightTouched(false);
                  setSalePaidAmount("0");
                  setSaleReceivingAccountId("");
                  setRecordSaleNow(isClientDispatch);
                  setDispatchStep(1);
                  scrollFormToTop(formScrollRef.current);
                }}
                disabled={createPurchaseWithProductsMutation.isPending}
                className="w-full sm:w-auto"
              >
                Reset
              </Button>
              {isClientDispatch ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={goDispatchBack}
                    disabled={dispatchStep === 1 || createPurchaseWithProductsMutation.isPending}
                    className="w-full sm:w-auto"
                  >
                    Back
                  </Button>
                  {dispatchStep < 3 ? (
                    <Button
                      type="button"
                      onClick={goDispatchNext}
                      disabled={
                        createPurchaseWithProductsMutation.isPending ||
                        (dispatchStep === 2 && !selectedClientIdWatch)
                      }
                      className="w-full sm:w-auto"
                      data-testid="button-dispatch-next"
                      title={
                        dispatchStep === 2 && !selectedClientIdWatch
                          ? "Select the client receiving the goods first"
                          : undefined
                      }
                    >
                      Next
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      onClick={goDispatchReview}
                      disabled={
                        createPurchaseWithProductsMutation.isPending ||
                        purchaseItems.length === 0
                      }
                      className="flex items-center justify-center space-x-2 w-full sm:w-auto"
                      data-testid="button-submit-purchase"
                    >
                      {createPurchaseWithProductsMutation.isPending && (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      )}
                      <span>Review</span>
                    </Button>
                  )}
                </>
              ) : (
              <Button
                type="submit"
                disabled={
                  createPurchaseWithProductsMutation.isPending ||
                  purchaseItems.length === 0 ||
                  !selectedCompanyId
                }
                className="flex items-center justify-center space-x-2 w-full sm:w-auto"
                data-testid="button-submit-purchase"
              >
                {createPurchaseWithProductsMutation.isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>Create Purchase</span>
              </Button>
              )}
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
      <DialogContent
        className={cn(
          "w-[95vw] max-h-[90vh] overflow-y-auto",
          isClientDispatch ? "sm:max-w-6xl" : "sm:max-w-4xl"
        )}
      >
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
              <span className="font-medium">Company:</span>{' '}
              {selectedCompanyName || '-'}
            </p>
            <p>
              <span className="font-medium">Date:</span>{' '}
              {pendingTransaction?.date
                ? new Date(pendingTransaction.date).toLocaleDateString('en-PK')
                : '-'}
            </p>
          </div>

          {/* Products Table */}
          <div className="border rounded-md overflow-x-auto">
            <table className="w-full text-xs sm:text-sm min-w-0">
              <thead className="bg-muted">
                <tr>
                  <th className="px-2 py-2 text-left whitespace-nowrap">Product</th>
                  <th className="px-2 py-2 text-right whitespace-nowrap">Qty</th>
                  <th className="px-2 py-2 text-right whitespace-nowrap">Rate/Unit</th>
                  <th className="px-2 py-2 text-right whitespace-nowrap">Disc. %</th>
                  {isClientDispatch && pendingSalePayload && (
                    <th className="px-2 py-2 text-right whitespace-nowrap">Sale Rate</th>
                  )}
                  <th className="px-2 py-2 text-left whitespace-nowrap">Unit</th>
                  <th className="px-2 py-2 text-right whitespace-nowrap">Disc./Unit</th>
                  <th className="px-2 py-2 text-right whitespace-nowrap">Total Disc.</th>
                  <th className="px-2 py-2 text-right whitespace-nowrap">Total</th>
                </tr>
              </thead>
              <tbody>
                {pendingDisplayItems.map((item) => {
                  const goods = discountedRatePerUnit(item);
                  const sale = parseFloat(item.sale_price_per_unit) || 0;
                  const belowGoods =
                    isClientDispatch &&
                    sale > 0 &&
                    goods > 0 &&
                    sale < goods - 0.005;

                  return (
                    <tr key={item.id} className="border-t">
                      <td className="px-2 py-2 max-w-[10rem] truncate" title={item.product_name}>
                        {item.product_name}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{item.quantity}</td>
                      <td className="px-2 py-2 text-right tabular-nums">{item.per_unit_rate}</td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {item.discount_percentage || "0"}%
                      </td>
                      {isClientDispatch && pendingSalePayload && (
                        <td
                          className={cn(
                            "px-2 py-2 text-right tabular-nums",
                            belowGoods && "text-amber-800 font-medium"
                          )}
                          title={belowGoods ? "Below purchase rate" : undefined}
                        >
                          {item.sale_price_per_unit || "0.00"}
                        </td>
                      )}
                      <td className="px-2 py-2">{item.unit}</td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {item.discount_per_unit || "0.00"}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">
                        {item.discount || "0.00"}
                      </td>
                      <td className="px-2 py-2 text-right tabular-nums">{item.total_amount}</td>
                    </tr>
                  );
                })}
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
              <p className="text-muted-foreground">
                {isClientDispatch &&
                shouldBillDispatchFreightToClient(freightPayer)
                  ? "Freight cost"
                  : "Freight"}
              </p>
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
              {isClientDispatch &&
                pendingSalePayload?.transaction &&
                parseFloat(
                  String(pendingSalePayload.transaction.freight_amount || 0)
                ) > 0 && (
                  <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                    Bill client:{" "}
                    {pendingSalePayload.transaction.freight_amount}
                    {parseFloat(
                      String(pendingSalePayload.transaction.freight_amount || 0)
                    ) -
                      parseFloat(
                        String(pendingTransaction?.freight_amount || 0)
                      ) >
                      0.005 && (
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {" "}
                        (profit{" "}
                        {(
                          parseFloat(
                            String(
                              pendingSalePayload.transaction.freight_amount || 0
                            )
                          ) -
                          parseFloat(
                            String(pendingTransaction?.freight_amount || 0)
                          )
                        ).toFixed(2)}
                        )
                      </span>
                    )}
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
              {anySaleBelowGoodsCost && (
                <p className="text-amber-800 dark:text-amber-200 pt-1 border-t mt-2">
                  One or more sale rates are at or below purchase rate. Goods margin
                  may be zero or negative (freight is tracked separately).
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

