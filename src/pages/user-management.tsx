import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { UsersTable } from "@/components/user-management/users-table";
import { UserFormModal } from "@/components/user-management/user-form-modal";
import { UserViewModal } from "@/components/user-management/user-view-modal";
import { UserDeleteModal } from "@/components/user-management/user-delete-modal";
import { apiRequest } from "@/lib/queryClient";
import type { AppUserRole } from "@/lib/user-roles";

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

export default function UserManagement() {
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isViewModalOpen, setIsViewModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchTerm.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const { data: usersResponse, isLoading, isFetching, isError, refetch } = useQuery<{
    success: boolean;
    data: User[];
    count: number;
  }>({
    queryKey: ['/api/users', debouncedSearch, statusFilter, roleFilter],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (debouncedSearch) params.append('search', debouncedSearch);
      if (statusFilter !== 'all') params.append('status', statusFilter);
      if (roleFilter !== 'all') params.append('role', roleFilter);
      const qs = params.toString();
      // Use apiRequest so expired access tokens refresh+retry (raw fetch caused intermittent empty list)
      return apiRequest('GET', qs ? `/api/users?${qs}` : '/api/users');
    },
    retry: 1,
  });

  const users = Array.isArray(usersResponse?.data) ? usersResponse.data : [];
  // Don't flash a false "0 users" empty state while the first fetch is in flight or failed with no data
  const showLoading = isLoading || (isFetching && !usersResponse);

  const handleEdit = (user: User) => {
    setSelectedUser(user);
    setIsEditModalOpen(true);
  };

  const handleView = (user: User) => {
    setSelectedUser(user);
    setIsViewModalOpen(true);
  };

  const handleDelete = (user: User) => {
    setSelectedUser(user);
    setIsDeleteModalOpen(true);
  };

  const handleCloseModals = () => {
    setIsCreateModalOpen(false);
    setIsEditModalOpen(false);
    setIsViewModalOpen(false);
    setIsDeleteModalOpen(false);
    setSelectedUser(null);
  };

  const handleSuccess = () => {
    refetch();
    handleCloseModals();
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6 p-4 sm:p-6" data-testid="user-management-content">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between space-y-4 sm:space-y-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">User Management</h1>
          <p className="text-sm text-muted-foreground">
            Manage users and their access to the system
          </p>
        </div>
        <Button
          onClick={() => setIsCreateModalOpen(true)}
          className="flex items-center space-x-2 w-full sm:w-auto"
          data-testid="button-create-user"
        >
          <Plus className="w-4 h-4" />
          <span>Create User</span>
        </Button>
      </div>

      {isError && !usersResponse && !showLoading ? (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center space-y-3">
          <p className="text-sm text-muted-foreground">Could not load users. Please try again.</p>
          <Button variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      ) : (
        <UsersTable
          users={users}
          isLoading={showLoading}
          searchTerm={searchTerm}
          statusFilter={statusFilter}
          roleFilter={roleFilter}
          onSearchChange={setSearchTerm}
          onStatusFilterChange={setStatusFilter}
          onRoleFilterChange={setRoleFilter}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onView={handleView}
        />
      )}

      <UserFormModal
        isOpen={isCreateModalOpen}
        onClose={handleCloseModals}
        mode="create"
        onSuccess={handleSuccess}
      />

      <UserFormModal
        isOpen={isEditModalOpen}
        onClose={handleCloseModals}
        mode="edit"
        user={selectedUser}
        onSuccess={handleSuccess}
      />

      <UserViewModal
        isOpen={isViewModalOpen}
        onClose={handleCloseModals}
        user={selectedUser}
      />

      <UserDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={handleCloseModals}
        user={selectedUser}
        onSuccess={handleSuccess}
      />
    </div>
  );
}

