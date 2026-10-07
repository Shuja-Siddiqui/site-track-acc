import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useRoute, Link } from "wouter";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  ArrowLeft,
  Edit,
  Phone,
  MapPin,
  Landmark,
  DollarSign,
  Building2,
  FileText,
  Calendar,
} from "lucide-react";
import type { Agency } from "@shared/schema";
import { getApiUrl } from "@/lib/queryClient";
import { AgencyFormModal } from "@/components/agencies/agency-form-modal";

interface LinkedAccountReceivable {
  id: string;
  ar_id: string;
  name: string;
  number?: string | null;
  city?: string | null;
  address?: string | null;
  status: "active" | "inactive";
  balance?: string | number;
  initial_balance?: string | number | null;
  construction_category?: "grey" | "finishing" | "both" | null;
  created_at: string;
  updated_at: string;
}

interface AgencyDetailPayload {
  agency: Agency;
  accountReceivables: LinkedAccountReceivable[];
  summary: {
    linkedSitesCount: number;
    activeSitesCount: number;
    totalPendingAr: number;
    totalBalance: number;
  };
}

function formatCurrency(amount: number | string | null | undefined) {
  const n = parseFloat(String(amount ?? 0)) || 0;
  return new Intl.NumberFormat("en-PK", {
    style: "currency",
    currency: "PKR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(n);
}

export default function AgencyDetailPage() {
  const [, params] = useRoute("/agencies/:id");
  const agencyId = params?.id;
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  const { data, isLoading, error, refetch } = useQuery<AgencyDetailPayload>({
    queryKey: ["/api/agencies", agencyId, "detail-view"],
    queryFn: async () => {
      const [agencyRes, sitesRes] = await Promise.all([
        fetch(getApiUrl(`/api/agencies/${agencyId}`), { credentials: "include" }),
        fetch(getApiUrl(`/api/account-receivables?agency_id=${agencyId}`), {
          credentials: "include",
        }),
      ]);

      if (!agencyRes.ok) {
        throw new Error(`Failed to load agency (${agencyRes.status})`);
      }
      if (!sitesRes.ok) {
        throw new Error(`Failed to load linked sites (${sitesRes.status})`);
      }

      const agencyJson = await agencyRes.json();
      const sitesJson = await sitesRes.json();
      const agencyData = agencyJson.data as Agency;
      const accountReceivables = (sitesJson.data ?? []) as LinkedAccountReceivable[];

      let totalPendingAr = 0;
      let totalBalance = 0;
      let activeSitesCount = 0;
      for (const site of accountReceivables) {
        const bal = parseFloat(String(site.balance ?? 0)) || 0;
        totalBalance += bal;
        if (bal > 0) totalPendingAr += bal;
        if (site.status === "active") activeSitesCount += 1;
      }

      return {
        agency: agencyData,
        accountReceivables,
        summary: {
          linkedSitesCount: accountReceivables.length,
          activeSitesCount,
          totalPendingAr: Math.round(totalPendingAr * 100) / 100,
          totalBalance: Math.round(totalBalance * 100) / 100,
        },
      };
    },
    enabled: !!agencyId,
  });

  const agency = data?.agency;
  const sites = data?.accountReceivables ?? [];
  const summary = data?.summary;

  if (isLoading) {
    return (
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="max-w-7xl mx-auto space-y-6">
          <Skeleton className="h-10 w-64" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28" />
            ))}
          </div>
          <Skeleton className="h-64" />
        </div>
      </div>
    );
  }

  if (error || !agency) {
    return (
      <div className="flex-1 overflow-auto p-4 sm:p-6">
        <div className="max-w-7xl mx-auto">
          <Link href="/agencies">
            <Button variant="ghost" className="mb-4">
              <ArrowLeft className="mr-2 h-4 w-4" />
              Back to Agencies
            </Button>
          </Link>
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              Agency not found or failed to load.
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-auto p-4 sm:p-6" data-testid="agency-detail-page">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
          <div className="space-y-2">
            <Link href="/agencies">
              <Button variant="ghost" size="sm" className="-ml-2">
                <ArrowLeft className="mr-2 h-4 w-4" />
                Agencies
              </Button>
            </Link>
            <div className="flex items-center gap-3 flex-wrap">
              <Landmark className="h-8 w-8 text-muted-foreground shrink-0" />
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">{agency.agency_name}</h1>
                <div className="flex items-center gap-2 mt-1 flex-wrap">
                  <Badge variant={agency.status === "active" ? "default" : "secondary"}>{agency.status}</Badge>
                  {agency.city ? (
                    <span className="text-sm text-muted-foreground flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {agency.city}
                    </span>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link href="/account-reports/agency-ledger">
              <Button variant="outline">
                <FileText className="mr-2 h-4 w-4" />
                Agency Ledger
              </Button>
            </Link>
            <Button onClick={() => setIsEditModalOpen(true)}>
              <Edit className="mr-2 h-4 w-4" />
              Edit
            </Button>
          </div>
        </div>

        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending AR (overall)</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold text-amber-700 dark:text-amber-400">
                {formatCurrency(summary?.totalPendingAr ?? 0)}
              </div>
              <p className="text-xs text-muted-foreground mt-1">
                Sum of positive balances across linked client sites
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Net balance (all sites)</CardTitle>
              <DollarSign className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{formatCurrency(summary?.totalBalance ?? 0)}</div>
              <p className="text-xs text-muted-foreground mt-1">Includes credits (negative balances)</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Linked sites</CardTitle>
              <Building2 className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{summary?.linkedSitesCount ?? 0}</div>
              <p className="text-xs text-muted-foreground mt-1">
                {summary?.activeSitesCount ?? 0} active
              </p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Created</CardTitle>
              <Calendar className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-lg font-semibold">
                {agency.created_at ? format(new Date(agency.created_at), "MMM d, yyyy") : "—"}
              </div>
              {agency.updated_at ? (
                <p className="text-xs text-muted-foreground mt-1">
                  Updated {format(new Date(agency.updated_at), "MMM d, yyyy")}
                </p>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>Contact & address</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2 text-sm">
            <div>
              <p className="text-muted-foreground">Phone</p>
              <p className="font-medium flex items-center gap-2">
                <Phone className="h-4 w-4 text-muted-foreground" />
                {agency.phone || "—"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">City</p>
              <p className="font-medium">{agency.city || "—"}</p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-muted-foreground">Address</p>
              <p className="font-medium">{agency.address || "—"}</p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Linked account receivables (client sites)</CardTitle>
            <CardDescription>
              Sites assigned to this agency. Open a site for transactions and receipts.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {sites.length === 0 ? (
              <div className="text-center py-10 text-muted-foreground">
                No client sites linked yet. Assign an agency on an account receivable record.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Site</TableHead>
                      <TableHead>AR ID</TableHead>
                      <TableHead>City</TableHead>
                      <TableHead>Category</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Balance</TableHead>
                      <TableHead className="w-[100px]" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {sites.map((site) => {
                      const bal = parseFloat(String(site.balance ?? 0)) || 0;
                      return (
                        <TableRow key={site.id}>
                          <TableCell>
                            <div className="font-medium">{site.name}</div>
                            {site.address ? (
                              <div className="text-xs text-muted-foreground truncate max-w-[200px]">
                                {site.address}
                              </div>
                            ) : null}
                          </TableCell>
                          <TableCell className="font-mono text-sm">{site.ar_id}</TableCell>
                          <TableCell>{site.city || "—"}</TableCell>
                          <TableCell>
                            {site.construction_category ? (
                              <Badge variant="outline">{site.construction_category}</Badge>
                            ) : (
                              "—"
                            )}
                          </TableCell>
                          <TableCell>
                            <Badge variant={site.status === "active" ? "default" : "secondary"}>
                              {site.status}
                            </Badge>
                          </TableCell>
                          <TableCell
                            className={`text-right font-medium ${
                              bal > 0 ? "text-amber-700 dark:text-amber-400" : bal < 0 ? "text-green-700 dark:text-green-400" : ""
                            }`}
                          >
                            {formatCurrency(site.balance)}
                          </TableCell>
                          <TableCell>
                            <Link href={`/account-receivables/${site.id}`}>
                              <Button variant="ghost" size="sm">
                                View
                              </Button>
                            </Link>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <AgencyFormModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        mode="edit"
        agency={agency}
        onSuccess={() => {
          setIsEditModalOpen(false);
          refetch();
        }}
      />
    </div>
  );
}
