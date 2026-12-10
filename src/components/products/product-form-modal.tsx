import { useEffect, useState } from "react";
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
import { apiRequest, getApiUrl } from "@/lib/queryClient";
import { insertProductSchema, type InsertProduct, type Product } from "@shared/schema";
import { Loader2 } from "lucide-react";
import type { Company } from "@shared/schema";
import {
  PurchaserSelection,
  type SelectablePurchaser,
} from "@/components/products/purchaser-selection";
import { useAuth } from "@/contexts/auth-context";

interface ProductFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  product?: Product | null;
}

export function ProductFormModal({ isOpen, onClose, mode, product }: ProductFormModalProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [selectedPurchasers, setSelectedPurchasers] = useState<SelectablePurchaser[]>([]);
  const isPurchaserUser = user?.role === "purchaser";
  const lockedPurchaserId = isPurchaserUser ? user?.purchaser_id || null : null;

  const { data: companiesResponse } = useQuery<{
    success: boolean;
    data: Company[];
  }>({
    queryKey: ["/api/companies"],
    enabled: isOpen,
  });

  const companies = companiesResponse?.data || [];
  const [newNominalName, setNewNominalName] = useState("");
  const [creatingNominal, setCreatingNominal] = useState(false);

  const { data: nominalsResponse, refetch: refetchNominals } = useQuery<{
    success: boolean;
    data: Array<{ id: number; name: string; unit?: string | null }>;
  }>({
    queryKey: ["/api/product-nominals"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/product-nominals"), {
        credentials: "include",
      });
      if (!response.ok) throw new Error("Failed to fetch product nominals");
      return await response.json();
    },
    enabled: isOpen,
  });
  const nominals = nominalsResponse?.data || [];

  const { data: existingPurchasersData } = useQuery<{
    success: boolean;
    data: SelectablePurchaser[];
  }>({
    queryKey: ["/api/purchaser-products/product", product?.id],
    queryFn: async () => {
      const response = await fetch(getApiUrl(`/api/purchaser-products/product/${product?.id}`), {
        credentials: "include",
      });
      if (!response.ok) {
        throw new Error("Failed to fetch purchasers for product");
      }
      return await response.json();
    },
    enabled: isOpen && mode === "edit" && !!product?.id,
  });

  const form = useForm<InsertProduct>({
    resolver: zodResolver(insertProductSchema),
    defaultValues: {
      name: "",
      brand: "",
      unit: "",
      quantity: 0,
      current_price: 0,
      construction_category: "",
      company_id: "",
      company_name: "",
      nominal_id: undefined as unknown as number,
    },
  });

  useEffect(() => {
    if (!isOpen) {
      setSelectedPurchasers([]);
      return;
    }
    if (mode === "edit" && product) {
      form.reset({
        name: product.name,
        brand: product.brand || "",
        unit: product.unit || "",
        quantity: product.quantity,
        current_price: product.current_price,
        construction_category: product.construction_category || "",
        company_id: product.company_id || "",
        company_name: product.company_name || "",
        nominal_id: (product as any).nominal_id ?? (undefined as unknown as number),
      });
    } else if (mode === "create") {
      form.reset({
        name: "",
        brand: "",
        unit: "",
        quantity: 0,
        current_price: 0,
        construction_category: "",
        company_id: "",
        company_name: "",
        nominal_id: undefined as unknown as number,
      });
      setSelectedPurchasers([]);
    }
  }, [mode, product, form, isOpen]);

  useEffect(() => {
    if (mode === "edit" && existingPurchasersData?.data && !isPurchaserUser) {
      setSelectedPurchasers(existingPurchasersData.data);
    }
  }, [mode, existingPurchasersData, isPurchaserUser]);

  // Purchaser login: force self as the only product purchaser
  useEffect(() => {
    if (!isOpen || !isPurchaserUser || !lockedPurchaserId) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(getApiUrl(`/api/purchasers/${lockedPurchaserId}`), {
          credentials: "include",
        });
        if (!res.ok) throw new Error("Failed to load purchaser");
        const json = await res.json();
        const p = json?.data;
        if (!cancelled && p?.id) {
          setSelectedPurchasers([
            {
              id: p.id,
              name: p.name,
              number: p.number,
              city: p.city,
              status: p.status,
            },
          ]);
        }
      } catch {
        if (!cancelled) {
          setSelectedPurchasers([{ id: lockedPurchaserId, name: "My purchaser" }]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOpen, isPurchaserUser, lockedPurchaserId]);

  const invalidateProductQueries = (productId?: string) => {
    queryClient.invalidateQueries({ queryKey: ["/api/products"] });
    queryClient.invalidateQueries({ queryKey: ["/api/products/stats"] });
    queryClient.invalidateQueries({ queryKey: ["/api/purchaser-products"] });
    if (productId) {
      queryClient.invalidateQueries({
        queryKey: ["/api/purchaser-products/product", productId],
      });
      queryClient.invalidateQueries({ queryKey: ["/api/products", productId] });
    }
  };

  const syncPurchaserLinks = async (productId: string) => {
    const current = existingPurchasersData?.data || [];
    const currentIds = new Set(current.map((p) => p.id));
    const selectedIds = new Set(selectedPurchasers.map((p) => p.id));

    const toAdd = selectedPurchasers.filter((p) => !currentIds.has(p.id));
    const toRemove = current.filter((p) => !selectedIds.has(p.id));

    await Promise.all([
      ...toRemove.map((p) =>
        apiRequest("DELETE", `/api/purchaser-products/purchaser/${p.id}/product/${productId}`)
      ),
      ...toAdd.map((p) =>
        apiRequest("POST", "/api/purchaser-products", {
          purchaser_id: p.id,
          product_id: productId,
        })
      ),
    ]);
  };

  const createMutation = useMutation({
    mutationFn: async (data: InsertProduct) => {
      const created = await apiRequest("POST", "/api/products", data);
      const productId = created?.data?.id;
      if (!productId) {
        throw new Error("Product created but id was missing");
      }
      if (selectedPurchasers.length > 0) {
        await Promise.all(
          selectedPurchasers.map((p) =>
            apiRequest("POST", "/api/purchaser-products", {
              purchaser_id: p.id,
              product_id: productId,
            })
          )
        );
      }
      return created;
    },
    onSuccess: (created) => {
      const productId = created?.data?.id as string | undefined;
      invalidateProductQueries(productId);
      toast({
        title: "Success",
        description:
          selectedPurchasers.length > 0
            ? `Product created and linked to purchaser ${selectedPurchasers[0].name}`
            : "Product created successfully",
      });
      form.reset({
        name: "",
        brand: "",
        unit: "",
        quantity: 0,
        current_price: 0,
        construction_category: "",
        company_id: "",
        company_name: "",
        nominal_id: undefined as unknown as number,
      });
      setSelectedPurchasers([]);
      onClose();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create product",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (data: InsertProduct) => {
      const updated = await apiRequest("PUT", `/api/products/${product?.id}`, data);
      if (product?.id) {
        await syncPurchaserLinks(product.id);
      }
      return updated;
    },
    onSuccess: () => {
      invalidateProductQueries(product?.id);
      toast({
        title: "Success",
        description: "Product and purchaser links updated successfully",
      });
      form.reset({
        name: "",
        brand: "",
        unit: "",
        quantity: 0,
        current_price: 0,
        construction_category: "",
        company_id: "",
        company_name: "",
        nominal_id: undefined as unknown as number,
      });
      setSelectedPurchasers([]);
      onClose();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update product",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertProduct) => {
    if (!data.company_id) {
      form.setError("company_id", { message: "Company is required" });
      toast({
        title: "Missing company link",
        description:
          "Every product must belong to a company before it can be used with purchasers and vendors.",
        variant: "destructive",
      });
      return;
    }

    const selectedCompany = companies.find((c) => c.id === data.company_id);
    if (selectedCompany) {
      data.company_name = selectedCompany.company_name;
    }

    const nominalNum = Number((data as any).nominal_id);
    if (!Number.isFinite(nominalNum) || nominalNum <= 0) {
      form.setError("nominal_id" as any, {
        message: "Generic material (parent) is required",
      });
      toast({
        title: "Missing generic material",
        description: "Link this SKU under a parent like Cement before saving.",
        variant: "destructive",
      });
      return;
    }
    data.nominal_id = nominalNum;
    // Soft legacy tag replaced by product_nominals — do not collect or overwrite it.
    delete (data as any).product_category;

    if (mode === "create") {
      createMutation.mutate(data);
    } else {
      updateMutation.mutate(data);
    }
  };

  const handleCreateNominal = async () => {
    const name = newNominalName.trim();
    if (!name) return;
    setCreatingNominal(true);
    try {
      const res = await apiRequest("POST", "/api/product-nominals", {
        name,
        unit: form.getValues("unit") || null,
      });
      const created = res?.data;
      await refetchNominals();
      if (created?.id) {
        form.setValue("nominal_id", created.id);
      }
      setNewNominalName("");
      toast({
        title: "Generic material created",
        description: `${created?.name || name} is ready to link.`,
      });
    } catch (error: any) {
      toast({
        title: "Error",
        description: error?.message || "Failed to create generic material",
        variant: "destructive",
      });
    } finally {
      setCreatingNominal(false);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;
  const companyId = form.watch("company_id");

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        data-testid="product-form-modal"
      >
        <DialogHeader>
          <DialogTitle data-testid="modal-title">
            {mode === "create" ? "Create Product" : "Edit Product"}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-3"
            data-testid="product-form"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="construction_category"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Construction Category <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select onValueChange={field.onChange} defaultValue={field.value}>
                      <FormControl>
                        <SelectTrigger data-testid="select-construction-category">
                          <SelectValue placeholder="Select construction category" />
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

              <FormField
                control={form.control}
                name="company_id"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Company <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      onValueChange={(value) => {
                        const selectedCompany = companies.find((c) => c.id === value);
                        if (selectedCompany) {
                          field.onChange(value);
                          form.setValue("company_name", selectedCompany.company_name);
                          form.clearErrors("company_id");
                        }
                      }}
                      value={field.value || undefined}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="select-company">
                          <SelectValue placeholder="Select company" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {companies.map((company) => (
                          <SelectItem key={company.id} value={company.id}>
                            {company.company_name}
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
                name="nominal_id"
                render={({ field }) => (
                  <FormItem className="space-y-1 md:col-span-2">
                    <FormLabel>
                      Generic Category <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select
                      value={
                        field.value == null || field.value === ("" as any)
                          ? undefined
                          : String(field.value)
                      }
                      onValueChange={(v) => field.onChange(Number(v))}
                    >
                      <FormControl>
                        <SelectTrigger data-testid="select-product-nominal">
                          <SelectValue placeholder="Select generic category" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {nominals.map((n) => (
                          <SelectItem key={n.id} value={String(n.id)}>
                            {n.name}
                            {n.unit ? ` (${n.unit})` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <div className="space-y-1 md:col-span-2">
                <FormLabel htmlFor="new-generic-category">New Generic Category</FormLabel>
                <div className="flex gap-2">
                  <Input
                    id="new-generic-category"
                    placeholder="e.g. Cement"
                    value={newNominalName}
                    onChange={(e) => setNewNominalName(e.target.value)}
                    data-testid="input-new-generic-category"
                  />
                  <Button
                    type="button"
                    variant="outline"
                    disabled={creatingNominal || !newNominalName.trim()}
                    onClick={handleCreateNominal}
                  >
                    {creatingNominal ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Add"
                    )}
                  </Button>
                </div>
              </div>

              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>
                      Product Name <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Product name"
                        {...field}
                        data-testid="input-product-name"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="brand"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>Brand</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Brand"
                        {...field}
                        data-testid="input-brand"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="unit"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>Unit</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="bags, kg, nos…"
                        {...field}
                        data-testid="input-unit"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="quantity"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>Quantity</FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0"
                        value={field.value || ""}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === "" || /^\d*\.?\d*$/.test(value)) {
                            field.onChange(value === "" ? 0 : parseFloat(value) || 0);
                          }
                        }}
                        data-testid="input-quantity"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="current_price"
                render={({ field }) => (
                  <FormItem className="space-y-1">
                    <FormLabel>Current Price</FormLabel>
                    <FormControl>
                      <Input
                        type="text"
                        inputMode="decimal"
                        placeholder="0.00"
                        value={field.value || ""}
                        onChange={(e) => {
                          const value = e.target.value;
                          if (value === "" || /^\d*\.?\d*$/.test(value)) {
                            field.onChange(value === "" ? 0 : parseFloat(value) || 0);
                          }
                        }}
                        data-testid="input-current-price"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <PurchaserSelection
              selectedPurchasers={selectedPurchasers}
              onPurchasersChange={setSelectedPurchasers}
              companyId={companyId || null}
              disabled={isPending || isPurchaserUser}
            />

            <div className="flex justify-end gap-2 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  form.reset({
                    name: "",
                    brand: "",
                    unit: "",
                    quantity: 0,
                    current_price: 0,
                    construction_category: "",
                    company_id: "",
                    company_name: "",
                    nominal_id: undefined as unknown as number,
                  });
                  setSelectedPurchasers([]);
                  onClose();
                }}
                disabled={isPending}
                data-testid="button-cancel"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={isPending || !companyId}
                className="flex items-center space-x-2"
                data-testid="button-save"
              >
                {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === "create" ? "Create Product" : "Update Product"}</span>
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
