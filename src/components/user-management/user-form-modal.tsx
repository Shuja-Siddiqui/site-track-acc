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
  FormDescription,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { apiRequest } from "@/lib/queryClient";
import { insertUserSchema, type InsertUser } from "@shared/schema";
import { Loader2 } from "lucide-react";
import { z } from "zod";
import { USER_ROLE_OPTIONS, type AppUserRole } from "@/lib/user-roles";

interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: AppUserRole | "super_admin";
  status: "active" | "inactive";
  cnic?: string;
  gender?: string;
  purchaser_all_products?: boolean;
  already_assigned?: boolean;
  is_edit?: boolean;
  created_at: string;
  updated_at: string;
}

interface UserFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  mode: "create" | "edit";
  user?: User | null;
  onSuccess?: () => void;
}

const editUserSchema = insertUserSchema.omit({ password: true }).extend({
  password: z.string().min(8, "Password must be at least 8 characters").optional().or(z.literal("")),
});

const emptyDefaults = {
  name: "",
  email: "",
  phone: "",
  password: "",
  role: "supervisor" as InsertUser["role"],
  status: "active" as const,
  cnic: "",
  gender: "",
  purchaser_all_products: false,
  already_assigned: false,
  is_edit: false,
};

export function UserFormModal({ isOpen, onClose, mode, user, onSuccess }: UserFormModalProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  const form = useForm<InsertUser & { password?: string }>({
    resolver: zodResolver(mode === "create" ? insertUserSchema : editUserSchema),
    defaultValues: emptyDefaults,
  });

  const watchedRole = form.watch("role");
  const isPurchaser = String(watchedRole || "").toLowerCase() === "purchaser";

  useEffect(() => {
    if (mode === "edit" && user) {
      const role =
        user.role === "super_admin" ? "admin" : (user.role as InsertUser["role"]);
      form.reset({
        name: user.name,
        email: user.email,
        phone: user.phone || "",
        password: "",
        role,
        status: user.status,
        cnic: user.cnic || "",
        gender: user.gender || "",
        purchaser_all_products: Boolean(user.purchaser_all_products),
        already_assigned: Boolean(user.already_assigned),
        is_edit: Boolean(user.is_edit),
      });
    } else if (mode === "create") {
      form.reset(emptyDefaults);
    }
  }, [mode, user, form, isOpen]);

  const createMutation = useMutation({
    mutationFn: (data: InsertUser) => apiRequest("POST", "/api/users", data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "Success", description: "User created successfully" });
      form.reset(emptyDefaults);
      onSuccess?.();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to create user",
        variant: "destructive",
      });
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: Partial<InsertUser>) =>
      apiRequest("PUT", `/api/users/${user?.id}`, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/users"] });
      toast({ title: "Success", description: "User updated successfully" });
      form.reset(emptyDefaults);
      onSuccess?.();
    },
    onError: (error: any) => {
      toast({
        title: "Error",
        description: error.message || "Failed to update user",
        variant: "destructive",
      });
    },
  });

  const onSubmit = (data: InsertUser & { password?: string }) => {
    const role = data.role;
    const purchaserFlags =
      role === "purchaser"
        ? {
            purchaser_all_products: Boolean(data.purchaser_all_products),
          }
        : { purchaser_all_products: false };

    if (mode === "create") {
      const { password, ...createData } = data;
      if (!password) {
        toast({
          title: "Error",
          description: "Password is required",
          variant: "destructive",
        });
        return;
      }
      createMutation.mutate({
        ...createData,
        password,
        ...purchaserFlags,
        already_assigned: Boolean(data.already_assigned),
        is_edit: Boolean(data.is_edit),
      } as InsertUser);
    } else {
      const updateData: Partial<InsertUser> = {
        name: data.name,
        email: data.email,
        phone: data.phone || null,
        role: data.role,
        status: data.status,
        cnic: data.cnic || "",
        gender: data.gender || "",
        already_assigned: Boolean(data.already_assigned),
        is_edit: Boolean(data.is_edit),
        ...purchaserFlags,
      };
      if (data.password && data.password.trim().length >= 8) {
        updateData.password = data.password;
      }
      updateMutation.mutate(updateData);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="w-full max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === "create" ? "Create New User" : "Edit User"}
          </DialogTitle>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Name <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input placeholder="Full name" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Email <span className="text-destructive">*</span>
                    </FormLabel>
                    <FormControl>
                      <Input type="email" placeholder="user@example.com" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone number</FormLabel>
                    <FormControl>
                      <Input
                        type="tel"
                        placeholder="03356800729"
                        {...field}
                        value={field.value || ""}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>
                      Password
                      {mode === "create" ? (
                        <span className="text-destructive"> *</span>
                      ) : (
                        <span className="text-muted-foreground font-normal"> (optional)</span>
                      )}
                    </FormLabel>
                    <FormControl>
                      <Input
                        type="password"
                        placeholder={
                          mode === "create"
                            ? "At least 8 characters"
                            : "Leave blank to keep current password"
                        }
                        {...field}
                        value={field.value || ""}
                        autoComplete="new-password"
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
                      <Input placeholder="CNIC (optional)" {...field} value={field.value || ""} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="gender"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Gender</FormLabel>
                    <Select
                      onValueChange={field.onChange}
                      value={field.value || undefined}
                    >
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select gender" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="male">Male</SelectItem>
                        <SelectItem value="female">Female</SelectItem>
                        <SelectItem value="other">Other</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="role"
                render={({ field }) => (
                  <FormItem className="md:col-span-2">
                    <FormLabel>
                      Role <span className="text-destructive">*</span>
                    </FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select role" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {USER_ROLE_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                            {opt.hint ? ` — ${opt.hint}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormDescription>
                      Includes Site Tracking roles (Director, QS, Supervisor, Sr. Engineer) and
                      Procure roles (Admin, Seller, Purchaser, Accountant).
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
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Select status" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="active">Active (full access)</SelectItem>
                        <SelectItem value="inactive">Inactive</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="is_edit"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between rounded-lg border px-3 py-2">
                    <div>
                      <FormLabel className="mb-0">Can edit</FormLabel>
                      <FormDescription className="text-xs">
                        Site ops edit privilege (isEdit)
                      </FormDescription>
                    </div>
                    <FormControl>
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={Boolean(field.value)}
                        onChange={(e) => field.onChange(e.target.checked)}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>

            {isPurchaser && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <FormField
                  control={form.control}
                  name="purchaser_all_products"
                  render={({ field }) => (
                    <FormItem className="flex items-center justify-between rounded-lg border px-3 py-2 md:col-span-2">
                      <div>
                        <FormLabel className="mb-0">
                          Purchaser can deal with all products
                        </FormLabel>
                        <FormDescription className="text-xs">
                          Same as Site Tracking “all products” flag
                        </FormDescription>
                      </div>
                      <FormControl>
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={Boolean(field.value)}
                          onChange={(e) => field.onChange(e.target.checked)}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control}
                  name="already_assigned"
                  render={({ field }) => (
                    <FormItem className="flex items-center justify-between rounded-lg border px-3 py-2 md:col-span-2">
                      <div>
                        <FormLabel className="mb-0">Already assigned</FormLabel>
                        <FormDescription className="text-xs">
                          Marks purchaser as already assigned to work
                        </FormDescription>
                      </div>
                      <FormControl>
                        <input
                          type="checkbox"
                          className="h-4 w-4"
                          checked={Boolean(field.value)}
                          onChange={(e) => field.onChange(e.target.checked)}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>
            )}

            <div className="flex justify-end space-x-3 pt-3 border-t border-border">
              <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending} className="flex items-center space-x-2">
                {isPending && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>{mode === "create" ? "Create User" : "Update User"}</span>
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
