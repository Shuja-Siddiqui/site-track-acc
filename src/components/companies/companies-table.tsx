import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MoreHorizontal, Edit, Trash2, Building2 } from "lucide-react";
import type { Company } from "@shared/schema";

interface CompaniesTableProps {
  companies: Company[];
  purchaserNames: Record<string, string>;
  accountantNames: Record<string, string>;
  isLoading: boolean;
  onEdit: (company: Company) => void;
  onDelete: (company: Company) => void;
}

export function CompaniesTable({
  companies,
  purchaserNames,
  accountantNames,
  isLoading,
  onEdit,
  onDelete,
}: CompaniesTableProps) {
  if (isLoading) {
    return (
      <div className="space-y-4">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="flex items-center space-x-4">
            <Skeleton className="h-12 w-12 rounded-full" />
            <div className="space-y-2">
              <Skeleton className="h-4 w-[250px]" />
              <Skeleton className="h-4 w-[200px]" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (companies.length === 0) {
    return (
      <div className="text-center py-12">
        <Building2 className="mx-auto h-12 w-12 text-muted-foreground" />
        <h3 className="mt-2 text-sm font-semibold">No companies found</h3>
        <p className="mt-1 text-sm text-muted-foreground">
          Get started by creating a new company.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Company</TableHead>
            <TableHead>City</TableHead>
            <TableHead>Tax Number</TableHead>
            <TableHead>Letterhead</TableHead>
            <TableHead>Purchaser</TableHead>
            <TableHead>Accountant</TableHead>
            <TableHead className="w-[70px]" />
          </TableRow>
        </TableHeader>
        <TableBody>
          {companies.map((company) => (
            <TableRow key={company.id} data-testid={`company-row-${company.id}`}>
              <TableCell>
                <div className="font-medium">{company.company_name}</div>
                {company.company_address && (
                  <div className="text-xs text-muted-foreground truncate max-w-[220px]">
                    {company.company_address}
                  </div>
                )}
              </TableCell>
              <TableCell>{company.city || "—"}</TableCell>
              <TableCell>{company.tax_number || "—"}</TableCell>
              <TableCell>{company.letterhead_key || "—"}</TableCell>
              <TableCell>
                {company.purchaser_id
                  ? purchaserNames[company.purchaser_id] || "Linked"
                  : "—"}
              </TableCell>
              <TableCell>
                {company.accountant_id
                  ? accountantNames[company.accountant_id] || "Linked"
                  : "—"}
              </TableCell>
              <TableCell>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" data-testid={`company-actions-${company.id}`}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => onEdit(company)}>
                      <Edit className="mr-2 h-4 w-4" />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem
                      onClick={() => onDelete(company)}
                      className="text-destructive"
                    >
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
