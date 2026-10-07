import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Edit, Trash2, Landmark, Eye } from "lucide-react";
import { Link } from "wouter";
import type { Agency } from "@shared/schema";

export type AgencyListItem = Agency & { ar_count?: number };

interface AgenciesTableProps {
  agencies: AgencyListItem[];
  isLoading: boolean;
  onEdit: (agency: Agency) => void;
  onDelete: (agency: Agency) => void;
}

export function AgenciesTable({ agencies, isLoading, onEdit, onDelete }: AgenciesTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-12 w-full" />
        ))}
      </div>
    );
  }

  if (agencies.length === 0) {
    return (
      <div className="text-center py-12">
        <Landmark className="mx-auto h-12 w-12 text-muted-foreground" />
        <h3 className="mt-2 text-sm font-semibold">No agencies found</h3>
        <p className="mt-1 text-sm text-muted-foreground">Create an agency to link client sites.</p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Agency</TableHead>
            <TableHead>City</TableHead>
            <TableHead>Phone</TableHead>
            <TableHead className="text-right">AR sites</TableHead>
            <TableHead>Status</TableHead>
            <TableHead className="w-[70px]" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {agencies.map((agency) => (
            <TableRow key={agency.id} data-testid={`agency-row-${agency.id}`}>
              <TableCell>
                <Link
                  href={`/agencies/${agency.id}`}
                  className="font-medium hover:underline text-left"
                >
                  {agency.agency_name}
                </Link>
                {agency.address ? (
                  <div className="text-sm text-muted-foreground truncate max-w-xs">{agency.address}</div>
                ) : null}
              </TableCell>
              <TableCell>{agency.city || "—"}</TableCell>
              <TableCell>{agency.phone || "—"}</TableCell>
              <TableCell className="text-right font-medium tabular-nums">
                {agency.ar_count ?? 0}
              </TableCell>
              <TableCell>
                <Badge variant={agency.status === "active" ? "default" : "secondary"}>
                  {agency.status}
                </Badge>
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" data-testid={`agency-actions-${agency.id}`}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem asChild>
                      <Link href={`/agencies/${agency.id}`} className="flex items-center cursor-pointer">
                        <Eye className="mr-2 h-4 w-4" />
                        View Details
                      </Link>
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onEdit(agency)}>
                      <Edit className="mr-2 h-4 w-4" />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem onClick={() => onDelete(agency)} className="text-destructive">
                      <Trash2 className="mr-2 h-4 w-4" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
