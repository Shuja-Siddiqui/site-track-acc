import {
  useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation,
  useQuery,
  useQueryClient } from "@tanstack/react-query";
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
import { useToast } from "@/hooks/use-toast";
import { apiRequest, getApiUrl } from "@/lib/queryClient";
import { insertCompanySchema, type InsertCompany, type Company } from "@shared/schema";
import { Loader2 } from "lucide-react";

interface Purchaser {
  id: string;
  name: string;
  status: string;
}

interface AccountantUser {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
}

interface CompanyFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  company?: Company | null;
  onSuccess: () => void;
}

export function CompanyFormModal({ isOpen, onClose, mode, company, onSuccess }: CompanyFormModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<InsertCompany>({
    resolver: zodResolver(insertCompanySchema),
    defaultValues: {
      company_name: "",
      company_address: "",
      city: "",
      tax_number: "",
      letterhead_key: "",
      purchaser_id: "",
      accountant_id: "",
    },
  });

  const { data: purchasersData } = useQuery<{ success: boolean; data: Purchaser[] }>({
    queryKey: ["/api/purchasers"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/purchasers"), { credentials: "include" });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
    enabled: isOpen,
  });

  const { data: accountantsData } = useQuery<{ success: boolean; data: AccountantUser[] }>({
    queryKey: ["/api/users/accountants"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/users/accountants"), {
        credentials: "include",
        headers: {
          Authorization: `Bearer ${localStorage.getItem("accessToken") || ""}`,
        },
      });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
    enabled: isOpen,
  });

  const purchasers = purchasersData?.data || [];
  // One purchaser may cover many companies; each company still picks at most one
  const availablePurchasers = purchasers;
  const availableAccountants = (accountantsData?.data || []).filter(
    (u) => u.status === "active" || !u.status
  );

  useEffect(() => {
    if (mode === "edit" && company) {
      form.reset({
        company_name: company.company_name,
        company_address: company.company_address || "",
        city: company.city || "",
        tax_number: company.tax_number || "",
        letterhead_key: company.letterhead_key || "",
        purchaser_id: company.purchaser_id || "",
        accountant_id: company.accountant_id || "",
      });
    } else if (mode === "create") {
      form.reset({
        company_name: "",
        company_address: "",
        city: "",
        tax_number: "",
        letterhead_key: "",
        purchaser_id: "",
        accountant_id: "",
      });
    }
  }, [mode, company, form, isOpen]);

  const createMutation = useMutation({
    mutationFn: (data: InsertCompany) => apiRequest("POST", "/api/companies", data),
    onSuccess: (res: { message?: string; linkedProducts?: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      queryClient.invalidateQueries({ queryKey: ["/api/companies/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchaser-products"] });
      toast({
        title: "Success",
        description:
          res?.message ||
          (res?.linkedProducts
            ? `Company created. Linked ${res.linkedProducts} product(s) to purchaser.`
            : "Company created successfully"),
      });
      onSuccess();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create company",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: InsertCompany) => apiRequest("PUT", `/api/companies/${company?.id}`, data),
    onSuccess: (res: { message?: string; linkedProducts?: number }) => {
      queryClient.invalidateQueries({ queryKey: ["/api/companies"] });
      queryClient.invalidateQueries({ queryKey: ["/api/companies/stats"] });
      queryClient.invalidateQueries({ queryKey: ["/api/products"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchaser-products"] });
      toast({
        title: "Success",
        description:
          res?.message ||
          (res?.linkedProducts
            ? `Company updated. Linked ${res.linkedProducts} product(s) to purchaser.`
            : "Company updated successfully"),
      });
      onSuccess();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update company",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertCompany) => {
    const payload = {
      ...data,
      purchaser_id: data.purchaser_id || null,
      accountant_id: data.accountant_id || null,
      letterhead_key: data.letterhead_key || null,
      company_address: data.company_address || null,
      city: data.city || null,
      tax_number: data.tax_number || null,
    };
    if (mode === "create") {
      createMutation.mutate(payload as InsertCompany);
    } else {
      updateMutation.mutate(payload as InsertCompany);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-[540px]" data-testid="company-form-modal">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Add Company" : "Edit Company"}</DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="company_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Company Name *</FormLabel>
                  <FormControl>
                    <Input {...field} value={field.value || ""} data-testid="input-company-name" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="company_address"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Address</FormLabel>
                  <FormControl>
                    <Input {...field} value={field.value || ""} data-testid="input-company-address" />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="city"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>City</FormLabel>
                    <CitySelect
                      value={field.value}
                      onValueChange={field.onChange}
                      data-testid="select-company-city"
                    />
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="tax_number"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Tax Number</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ""} data-testid="input-company-tax" />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="letterhead_key"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Letterhead Key</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      value={field.value || ""}
                      placeholder="e.g. adil-steel"
                      data-testid="input-company-letterhead"
                    />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="purchaser_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Purchaser</FormLabel>
                  <Select
                    value={field.value || "none"}
                    onValueChange={(value) => field.onChange(value === "none" ? "" : value)}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="select-company-purchaser">
                        <SelectValue placeholder="Select purchaser for this company" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {availablePurchasers.map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.name}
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
              name="accountant_id"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Accountant</FormLabel>
                  <Select
                    value={field.value || "none"}
                    onValueChange={(value) => field.onChange(value === "none" ? "" : value)}
                  >
                    <FormControl>
                      <SelectTrigger data-testid="select-company-accountant">
                        <SelectValue placeholder="Select accountant for this company" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {availableAccountants.map((u) => (
                        <SelectItem key={u.id} value={u.id}>
                          {u.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending} data-testid="button-save-company">
                {isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {mode === "create" ? "Create" : "Save"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
