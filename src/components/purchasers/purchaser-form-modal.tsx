import { useEffect } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import { apiRequest } from "@/lib/queryClient";
import { insertPurchaserSchema, type InsertPurchaser, type Purchaser } from "@shared/schema";
import { Loader2 } from "lucide-react";

interface PurchaserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  purchaser?: Purchaser | null;
  onSuccess: () => void;
}

export function PurchaserFormModal({
  isOpen,
  onClose,
  mode,
  purchaser,
  onSuccess,
}: PurchaserFormModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<InsertPurchaser>({
    resolver: zodResolver(insertPurchaserSchema),
    defaultValues: {
      name: "",
      number: "",
      cnic: "",
      city: "",
      status: "active",
    },
  });

  useEffect(() => {
    if (mode === "edit" && purchaser) {
      form.reset({
        name: purchaser.name,
        number: purchaser.number || "",
        cnic: purchaser.cnic || "",
        city: purchaser.city || "",
        status: purchaser.status,
      });
    } else if (mode === "create") {
      form.reset({
        name: "",
        number: "",
        cnic: "",
        city: "",
        status: "active",
      });
    }
  }, [mode, purchaser, form]);

  useEffect(() => {
    if (!isOpen) {
      form.reset({
        name: "",
        number: "",
        cnic: "",
        city: "",
        status: "active",
      });
    }
  }, [isOpen, form]);

  const createMutation = useMutation({
    mutationFn: (data: InsertPurchaser) => apiRequest("POST", "/api/purchasers", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/purchasers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchasers/stats"] });
      toast({
        title: "Success",
        description: "Purchaser created successfully",
      });
      onSuccess();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create purchaser",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: InsertPurchaser) =>
      apiRequest("PUT", `/api/purchasers/${purchaser?.id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/purchasers"] });
      queryClient.invalidateQueries({ queryKey: ["/api/purchasers/stats"] });
      toast({
        title: "Success",
        description: "Purchaser updated successfully",
      });
      onSuccess();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update purchaser",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertPurchaser) => {
    if (mode === "create") {
      createMutation.mutate(data);
    } else {
      updateMutation.mutate(data);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent
        className="w-full max-w-2xl max-h-[90vh] overflow-y-auto"
        data-testid="purchaser-form-modal"
      >
        <DialogHeader>
          <DialogTitle data-testid="modal-title">
            {mode === "create" ? "Create New Purchaser" : "Edit Purchaser"}
          </DialogTitle>
        </DialogHeader>
        <Form {...form}>
          <form
            onSubmit={form.handleSubmit(onSubmit)}
            className="space-y-3"
            data-testid="purchaser-form"
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Purchaser Name <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter purchaser name"
                        {...field}
                        data-testid="input-purchaser-name"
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
                        data-testid="input-purchaser-number"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="cnic"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>CNIC</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter CNIC number"
                        {...field}
                        data-testid="input-purchaser-cnic"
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
                      data-testid="select-purchaser-city"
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
                        <SelectTrigger data-testid="select-purchaser-status">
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
            </div>

            <div className="flex justify-end space-x-3 pt-3 border-t border-border">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  form.reset({
                    name: "",
                    number: "",
                    cnic: "",
                    city: "",
                    status: "active",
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
                disabled={isPending}
                className="flex items-center space-x-2"
                data-testid="button-save"
              >
                {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === "create" ? "Create Purchaser" : "Update Purchaser"}</span>
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
