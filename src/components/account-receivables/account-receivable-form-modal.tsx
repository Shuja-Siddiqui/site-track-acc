import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
  FormDescription,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CitySelect } from "@/components/ui/city-select";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { insertAccountReceivableSchema, type InsertAccountReceivable, type AccountReceivable } from "@shared/schema";
import { Loader2 } from "lucide-react";

interface AccountReceivableFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: 'create' | 'edit';
  accountReceivable?: AccountReceivable | null;
  onSuccess: () => void;
}

export function AccountReceivableFormModal({ isOpen, onClose, mode, accountReceivable, onSuccess }: AccountReceivableFormModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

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

    const processedData = {
      ...data,
      construction_category: category,
      agency_id: data.agency_id || null,
    };

    if (mode === "create") {
      createMutation.mutate(processedData);
    } else {
      updateMutation.mutate(processedData);
    }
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
      });
    }
  }, [isOpen, form]);

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-full max-w-2xl max-h-[90vh] overflow-y-auto" data-testid="account-receivable-form-modal">
        <DialogHeader>
          <DialogTitle data-testid="modal-title">
            {mode === 'create' ? 'Create New Account Receivable' : 'Edit Account Receivable'}
          </DialogTitle>
          <p className="text-sm text-muted-foreground">
            {mode === 'create' 
              ? 'Fill in the details to create a new account receivable' 
              : 'Update the account receivable information'}
          </p>
        </DialogHeader>
        <div className="rounded-md border bg-muted/40 p-3 text-sm space-y-1">
          <p className="font-medium">How this client connects</p>
          <p className="text-muted-foreground">
            Clients (AR) are not linked to vendors/purchasers. Set Construction Category (required) so sales match the right product types; Agency is optional for grouping sites.
          </p>
        </div>
        
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6" data-testid="account-receivable-form">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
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
                    <FormDescription>
                      The name of the account receivable or company
                    </FormDescription>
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
                    <FormDescription>
                      Phone number for contacting the account receivable
                    </FormDescription>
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
                    <FormDescription>
                      City where the account receivable is located
                    </FormDescription>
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
                    <FormDescription>
                      Current status of the account receivable relationship
                    </FormDescription>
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
                    <FormDescription>Optional — link this site to an agency</FormDescription>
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
                    <FormDescription>
                      Required — used to match this client with sale products of the same type
                    </FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {mode === 'create' && (
                <FormField
                  control={form.control}
                  name="initial_balance"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Initial Balance</FormLabel>
                      <FormControl>
                        <Input
                          type="number"
                          step="0.01"
                          placeholder="0.00 (can be negative, e.g., -100)"
                          {...field}
                          value={field.value || ""}
                          onChange={(e) => {
                            const value = e.target.value;
                            field.onChange(value === "" ? undefined : value);
                          }}
                          data-testid="input-account-receivable-initial-balance"
                        />
                      </FormControl>
                      <FormDescription>
                        Starting balance for this account receivable. Can be negative (e.g., -100). If not provided, defaults to 0.00.
                      </FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}
            </div>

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
                  <FormDescription>
                    Complete address of the account receivable
                  </FormDescription>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end space-x-3 pt-6 border-t border-border">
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
                  });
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

