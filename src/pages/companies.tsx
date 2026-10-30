import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Plus, Search, Building2, UserCheck } from "lucide-react";
import { CompaniesTable } from "@/components/companies/companies-table";
import { CompanyFormModal } from "@/components/companies/company-form-modal";
import { CompanyDeleteModal } from "@/components/companies/company-delete-modal";
import type { Company } from "@shared/schema";

interface CompanyStats {
  totalCompanies: number;
  withPurchaser: number;
  withAccountant?: number;
  cityBreakdown: Array<{ city: string; count: number }>;
}

interface Purchaser {
  id: string;
  name: string;
}

interface AccountantUser {
  id: string;
  name: string;
}

export default function CompaniesPage() {
  const [searchTerm, setSearchTerm] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedCompany, setSelectedCompany] = useState<Company | null>(null);

  const { data: companiesData, isLoading, refetch } = useQuery<{
    success: boolean;
    data: Company[];
  }>({
    queryKey: ["/api/companies", searchTerm],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (searchTerm) params.append("search", searchTerm);
      const response = await fetch(getApiUrl(`/api/companies?${params.toString()}`), {
        credentials: "include",
      });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
  });

  const { data: statsData } = useQuery<{ success: boolean; data: CompanyStats }>({
    queryKey: ["/api/companies/stats"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/companies/stats"), { credentials: "include" });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
  });

  const { data: purchasersData } = useQuery<{ success: boolean; data: Purchaser[] }>({
    queryKey: ["/api/purchasers"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/purchasers"), { credentials: "include" });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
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
  });

  const companies = companiesData?.data || [];
  const stats = statsData?.data || { totalCompanies: 0, withPurchaser: 0, withAccountant: 0, cityBreakdown: [] };
  const purchaserNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const p of purchasersData?.data || []) {
      map[p.id] = p.name;
    }
    return map;
  }, [purchasersData]);
  const accountantNames = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of accountantsData?.data || []) {
      map[u.id] = u.name;
    }
    return map;
  }, [accountantsData]);

  const handleModalClose = () => {
    setIsCreateModalOpen(false);
    setIsEditModalOpen(false);
    setIsDeleteModalOpen(false);
    setSelectedCompany(null);
  };

  const handleSuccess = () => {
    refetch();
    handleModalClose();
  };

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-6" data-testid="companies-page">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Companies</h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              Manage companies, purchaser/accountant links, and letterheads
            </p>
          </div>
          <Button
            onClick={() => {
              setSelectedCompany(null);
              setIsCreateModalOpen(true);
            }}
            data-testid="create-company-button"
            className="w-full sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Company
          </Button>
        </div>

        <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Companies</CardTitle>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalCompanies}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Linked Purchasers</CardTitle>
              <UserCheck className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.withPurchaser}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Linked Accountants</CardTitle>
              <UserCheck className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.withAccountant ?? 0}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search companies..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
                data-testid="search-companies"
              />
            </div>
          </CardHeader>
          <CardContent>
            <CompaniesTable
              companies={companies}
              purchaserNames={purchaserNames}
              accountantNames={accountantNames}
              isLoading={isLoading}
              onEdit={(c) => {
                setSelectedCompany(c);
                setIsEditModalOpen(true);
              }}
              onDelete={(c) => {
                setSelectedCompany(c);
                setIsDeleteModalOpen(true);
              }}
            />
          </CardContent>
        </Card>
      </div>

      <CompanyFormModal
        isOpen={isCreateModalOpen}
        onClose={handleModalClose}
        mode="create"
        onSuccess={handleSuccess}
      />
      <CompanyFormModal
        isOpen={isEditModalOpen}
        onClose={handleModalClose}
        mode="edit"
        company={selectedCompany}
        onSuccess={handleSuccess}
      />
      <CompanyDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={handleModalClose}
        company={selectedCompany}
        onSuccess={handleSuccess}
      />
    </div>
  );
}
