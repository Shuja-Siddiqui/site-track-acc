import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import type { Company } from "@shared/schema";
import { companiesWithLetterhead } from "@/lib/letterhead";

const EMPTY_COMPANIES: Company[] = [];

export function useLetterheadCompanies(enabled = true) {
  const query = useQuery<{ success: boolean; data: Company[] }>({
    queryKey: ["/api/companies"],
    enabled,
  });

  const allCompanies = query.data?.data ?? EMPTY_COMPANIES;
  const companies = useMemo(
    () => companiesWithLetterhead(allCompanies),
    [allCompanies]
  );

  return { ...query, companies, allCompanies };
}
