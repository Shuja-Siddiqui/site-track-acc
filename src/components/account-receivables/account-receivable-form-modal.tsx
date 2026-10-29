import {
  useEffect, useMemo, useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation,
  useQuery,
  useQueryClient } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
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
import { CitySelect } from "@/components/ui/city-select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { insertAccountReceivableSchema, type InsertAccountReceivable, type AccountReceivable } from "@shared/schema";
import { Loader2, Plus, Trash2 } from "lucide-react";

interface AccountReceivableFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  accountReceivable?: AccountReceivable | null;
  onSuccess: () => void;
}

type CompanyBalanceRow = {
  key: string;
  company_id: string;
  initial_balance: string;
};

function newCompanyRow(): CompanyBalanceRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    company_id: "",
    initial_balance: "",
  };
}

export function AccountReceivableFormModal({ isOpen, onClose, mode, accountReceivable, onSuccess }: AccountReceivableFormModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [companyRows, setCompanyRows] = useState<CompanyBalanceRow[]>([newCompanyRow()]);

  const form = useForm<InsertAccountReceivable>({
    resolver: zodResolver(insertAccountReceivableSchema),
    defaultValues: {
      name: "",
      number: "",
      address: "",
      city: "",
      status: "active",
      construction_category: undefined,
      initial_balance: undefined,
      agency_id: "",
    },
  });

  const { data: agenciesData } = useQuery<{ success: boolean; data: { id: string; agency_name: string }[] }>({
    queryKey: ["/api/agencies", "ar-form"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/agencies?status=active"), { credentials: "include" });
      if (!response.ok) throw new Error("Failed to fetch agencies");
      return response.json();
    },
    enabled: isOpen,
  });
  const agencies = agenciesData?.data || [];

  const { data: companiesResponse } = useQuery({
    queryKey: ["/api/companies", "ar-form"],
    queryFn: () => apiRequest("GET", "/api/companies"),
    enabled: isOpen && mode === "create",
  });
  const companies: { id: string; company_name: string }[] =
    companiesResponse?.data || companiesResponse || [];

  const totalOpening = useMemo(() => {
    return companyRows.reduce((sum, row) => {
      const n = parseFloat(row.initial_balance);
      return sum + (Number.isFinite(n) ? n : 0);
    }, 0);
  }, [companyRows]);

  useEffect(() => {
    if (mode === 'edit' && accountReceivable) {
      form.reset({
        name: accountReceivable.name,
        number: accountReceivable.number || "",
        address: accountReceivable.address || "",
        city: accountReceivable.city || "",
        status: accountReceivable.status,
        construction_category: accountReceivable.construction_category || undefined,
        agency_id: (accountReceivable as any).agency_id || "",
      });
    } else if (mode === 'create') {
      form.reset({
        name: "",
        number: "",
        address: "",
        city: "",
        status: "active",
        construction_category: undefined,
        initial_balance: undefined,
        agency_id: "",
      });
      setCompanyRows([newCompanyRow()]);
    }
  }, [mode, accountReceivable, form]);

  const createMutation = useMutation({
    mutationFn: (data: InsertAccountReceivable) => 
      apiRequest('POST', '/api/account-receivables', data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/account-receivables'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-receivables/stats'] });
      toast({
        title: "Success",
        description: "Account Receivable created successfully",
      });
      onSuccess();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create account receivable",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: InsertAccountReceivable) => 
      apiRequest('PUT', `/api/account-receivables/${accountReceivable?.id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['/api/account-receivables'] });
      queryClient.invalidateQueries({ queryKey: ['/api/account-receivables/stats'] });
      toast({
        title: "Success",
        description: "Account Receivable updated successfully",
      });
      onSuccess();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update account receivable",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertAccountReceivable) => {
    const category =
      data.construction_category === "" ? undefined : data.construction_category;

    if (!category) {
      form.setError("construction_category", {
        message: "Construction category is required",
      });
      toast({
        title: "Missing construction category",
        description: "Set grey, finishing, or both so this client can be used correctly in sales.",
        variant: "destructive",
      });
      return;
    }

    if (mode === "create") {
      const filled = companyRows.filter((r) => r.company_id);
      if (filled.length === 0) {
        toast({
          title: "Company balances required",
          description: "Add at least one company with an initial balance.",
          variant: "destructive",
        });
        return;
      }
      const ids = filled.map((r) => r.company_id);
      if (new Set(ids).size !== ids.length) {
        toast({
          title: "Duplicate company",
          description: "Each company can only appear once.",
          variant: "destructive",
        });
        return;
      }

      const processedData = {
        ...data,
        construction_category: category,
        agency_id: data.agency_id || null,
        company_balances: filled.map((r) => ({
          company_id: r.company_id,
          initial_balance: r.initial_balance === "" ? "0.00" : r.initial_balance,
        })),
      };
      createMutation.mutate(processedData);
      return;
    }

    const processedData = {
      ...data,
      construction_category: category,
      agency_id: data.agency_id || null,
    };
    updateMutation.mutate(processedData);
  };

  const isPending = createMutation.isPending || updateMutation.isPending;
  const constructionCategory = form.watch("construction_category");

  // Reset form when modal closes
  useEffect(() => {
    if (!isOpen) {
      form.reset({
        name: "",
        number: "",
        address: "",
        city: "",
        status: "active",
        construction_category: undefined,
        initial_balance: undefined,
        agency_id: "",
      });
      setCompanyRows([newCompanyRow()]);
    }
  }, [isOpen, form]);

  const usedCompanyIds = new Set(companyRows.map((r) => r.company_id).filter(Boolean));

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-full max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="account-receivable-form-modal">
        <DialogHeader>
          <DialogTitle data-testid="modal-title">
            {mode === 'create' ? 'Create New Account Receivable' : 'Edit Account Receivable'}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3" data-testid="account-receivable-form">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Account Receivable Name <span className="text-destructive">*</span></FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter account receivable name"
                        {...field}
                        data-testid="input-account-receivable-name"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="number"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Contact Number</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter contact number"
                        {...field}
                        data-testid="input-account-receivable-number"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <CitySelect
                      value={field.value}
                      onValueChange={field.onChange}
                      data-testid="select-account-receivable-city"
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="status"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Status</FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger data-testid="select-account-receivable-status">
                          <SelectValue placeholder="Select status" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="active">Active</SelectItem>
                        <SelectItem value="inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="agency_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Agency</FormLabel>
                    <Select
                      onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                      value={field.value || "none"}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="select-account-receivable-agency">
                          <SelectValue placeholder="No agency" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="none">No agency</SelectItem>
                        {agencies.map((agency) => (
                          <SelectItem key={agency.id} value={agency.id}>
                            {agency.agency_name}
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
                name="construction_category"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Construction Category <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      onValueChange={(v) => {
                        field.onChange(v);
                        form.clearErrors("construction_category");
                      }}
                      value={field.value || undefined}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="select-construction-category">
                          <SelectValue placeholder="Select category" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="grey">Grey</SelectItem>
                        <SelectItem value="finishing">Finishing</SelectItem>
                        <SelectItem value="both">Both</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            {mode === "create" && (
              <div className="space-y-2 rounded-md border border-border p-3" data-testid="company-balances-section">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-medium">
                      Company opening balances <span className="text-destructive">*</span>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      AR total opening = sum of company amounts
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setCompanyRows((rows) => [...rows, newCompanyRow()])}
                    data-testid="button-add-company-balance"
                  >
                    <Plus className="w-4 h-4 mr-1" />
                    Add company
                  </Button>
                </div>

                <div className="space-y-2">
                  {companyRows.map((row, index) => (
                    <div
                      key={row.key}
                      className="grid grid-cols-1 md:grid-cols-[1fr_140px_auto] gap-2 items-end"
                    >
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Company</label>
                        <Select
                          value={row.company_id || undefined}
                          onValueChange={(v) =>
                            setCompanyRows((rows) =>
                              rows.map((r) =>
                                r.key === row.key ? { ...r, company_id: v } : r
                              )
                            )
                          }
                        >
                          <SelectTrigger data-testid={`select-company-balance-${index}`}>
                            <SelectValue placeholder="Select company" />
                          </SelectTrigger>
                          <SelectContent>
                            {companies.map((c) => (
                              <SelectItem
                                key={c.id}
                                value={c.id}
                                disabled={usedCompanyIds.has(c.id) && row.company_id !== c.id}
                              >
                                {c.company_name}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div>
                        <label className="text-xs text-muted-foreground mb-1 block">Initial balance</label>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="0.00"
                          value={row.initial_balance}
                          onChange={(e) =>
                            setCompanyRows((rows) =>
                              rows.map((r) =>
                                r.key === row.key
                                  ? { ...r, initial_balance: e.target.value }
                                  : r
                              )
                            )
                          }
                          data-testid={`input-company-balance-${index}`}
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        disabled={companyRows.length <= 1}
                        onClick={() =>
                          setCompanyRows((rows) => rows.filter((r) => r.key !== row.key))
                        }
                        data-testid={`button-remove-company-balance-${index}`}
                      >
                        <Trash2 className="w-4 h-4 text-destructive" />
                      </Button>
                    </div>
                  ))}
                </div>

                <div className="flex justify-end pt-1 text-sm font-medium" data-testid="total-opening-balance">
                  Total opening: {totalOpening.toFixed(2)}
                </div>
              </div>
            )}

            <FormField
              control={form.control}
              name="address"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Address</FormLabel>
                  <FormControl>
                    <Textarea
                      placeholder="Enter full address"
                      className="min-h-[100px]"
                      {...field}
                      data-testid="input-account-receivable-address"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end space-x-3 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  form.reset({
                    name: "",
                    number: "",
                    address: "",
                    city: "",
                    status: "active",
                    construction_category: undefined,
                    initial_balance: undefined,
                    agency_id: "",
                  });
                  setCompanyRows([newCompanyRow()]);
                  onClose();
                }}
                disabled={isPending}
                data-testid="button-cancel"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending || !constructionCategory}
                className="flex items-center space-x-2"
                data-testid="button-save"
              >
                {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === 'create' ? 'Create Account Receivable' : 'Update Account Receivable'}</span>
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
