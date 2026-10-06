import { useQuery } from "@tanstack/react-query";
import type { Company } from "@shared/schema";
import { companiesWithLetterhead } from "@/lib/letterhead";

export function useLetterheadCompanies(enabled = true) {
  const query = useQuery<{ success: boolean; data: Company[] }>({
    queryKey: ["/api/companies"],
    enabled,
  });

  const all = query.data?.data ?? [];
  const companies = companiesWithLetterhead(all);

  return { ...query, companies, allCompanies: all };
}
