import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getApiUrl } from "@/lib/queryClient";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Plus, Search, Landmark, MapPin } from "lucide-react";
import { AgenciesTable, type AgencyListItem } from "@/components/agencies/agencies-table";
import { AgencyFormModal } from "@/components/agencies/agency-form-modal";
import { AgencyDeleteModal } from "@/components/agencies/agency-delete-modal";
import type { Agency } from "@shared/schema";

interface AgencyStats {
  totalAgencies: number;
  activeAgencies: number;
  linkedSites: number;
}

export default function AgenciesPage() {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [selectedAgency, setSelectedAgency] = useState<Agency | null>(null);

  const { data: agenciesData, isLoading, refetch } = useQuery<{
    success: boolean;
    data: Agency[];
  }>({
    queryKey: ["/api/agencies", searchTerm],
    queryFn: async () => {
      const params = new URLSearchParams();
      if (searchTerm) params.append("search", searchTerm);
      const response = await fetch(getApiUrl(`/api/agencies?${params.toString()}`), {
        credentials: "include",
      });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
  });

  const { data: arListData } = useQuery<{
    success: boolean;
    data: { agency_id?: string | null }[];
  }>({
    queryKey: ["/api/account-receivables", "agency-ar-counts"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/account-receivables"), {
        credentials: "include",
      });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
  });

  const { data: statsData } = useQuery<{ success: boolean; data: AgencyStats }>({
    queryKey: ["/api/agencies/stats"],
    queryFn: async () => {
      const response = await fetch(getApiUrl("/api/agencies/stats"), { credentials: "include" });
      if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
      return response.json();
    },
  });

  const agencies = agenciesData?.data || [];
  const stats = statsData?.data || { totalAgencies: 0, activeAgencies: 0, linkedSites: 0 };

  const agenciesWithCounts = useMemo((): AgencyListItem[] => {
    const countsByAgency = new Map<string, number>();
    for (const ar of arListData?.data ?? []) {
      if (ar.agency_id) {
        countsByAgency.set(ar.agency_id, (countsByAgency.get(ar.agency_id) ?? 0) + 1);
      }
    }
    return agencies.map((agency) => ({
      ...agency,
      ar_count: countsByAgency.get(agency.id) ?? (agency as AgencyListItem).ar_count ?? 0,
    }));
  }, [agencies, arListData]);

  const handleModalClose = () => {
    setIsCreateModalOpen(false);
    setIsEditModalOpen(false);
    setIsDeleteModalOpen(false);
    setSelectedAgency(null);
  };

  const handleSuccess = () => {
    refetch();
    queryClient.invalidateQueries({ queryKey: ["/api/account-receivables", "agency-ar-counts"] });
    handleModalClose();
  };

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-6" data-testid="agencies-page">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Agencies/Clients</h1>
            <p className="text-sm sm:text-base text-muted-foreground">
              Manage agencies and link client sites (account receivables)
            </p>
          </div>
          <Button
            onClick={() => {
              setSelectedAgency(null);
              setIsCreateModalOpen(true);
            }}
            className="w-full sm:w-auto"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Agency
          </Button>
        </div>

        <div className="grid gap-4 grid-cols-1 sm:grid-cols-3">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Total Agencies</CardTitle>
              <Landmark className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.totalAgencies}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Active</CardTitle>
              <Landmark className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.activeAgencies}</div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Linked Sites</CardTitle>
              <MapPin className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{stats.linkedSites}</div>
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <div className="relative max-w-sm">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search agencies..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
          </CardHeader>
          <CardContent>
            <AgenciesTable
              agencies={agenciesWithCounts}
              isLoading={isLoading}
              onEdit={(a) => {
                setSelectedAgency(a);
                setIsEditModalOpen(true);
              }}
              onDelete={(a) => {
                setSelectedAgency(a);
                setIsDeleteModalOpen(true);
              }}
            />
          </CardContent>
        </Card>
      </div>

      <AgencyFormModal
        isOpen={isCreateModalOpen}
        onClose={handleModalClose}
        mode="create"
        onSuccess={handleSuccess}
      />
      <AgencyFormModal
        isOpen={isEditModalOpen}
        onClose={handleModalClose}
        mode="edit"
        agency={selectedAgency}
        onSuccess={handleSuccess}
      />
      <AgencyDeleteModal
        isOpen={isDeleteModalOpen}
        onClose={handleModalClose}
        agency={selectedAgency}
        onSuccess={handleSuccess}
      />
    </div>
  );
}
