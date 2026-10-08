import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";

interface FiltersSectionProps {
  sourceAccountFilter: string;
  dateFromFilter: string;
  dateToFilter: string;
  onSourceAccountChange: (value: string) => void;
  onDateFromChange: (value: string) => void;
  onDateToChange: (value: string) => void;
  onClearFilters: () => void;
  accountLabel?: string;
}

export function FiltersSection({
  sourceAccountFilter,
  dateFromFilter,
  dateToFilter,
  onSourceAccountChange,
  onDateFromChange,
  onDateToChange,
  onClearFilters,
  accountLabel = "Source Account",
}: FiltersSectionProps) {
  const { data: accountsResponse } = useQuery({
    queryKey: ['/api/accounts'],
    queryFn: () => apiRequest('GET', '/api/accounts'),
  });

  const accounts = accountsResponse?.data || [];

  const handleQuickFilter = (filter: 'all' | 'today' | 'last_week') => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    if (filter === 'all') {
      onDateFromChange('');
      onDateToChange('');
    } else if (filter === 'today') {
      const todayStr = today.toISOString().split('T')[0];
      onDateFromChange(todayStr);
      onDateToChange(todayStr);
    } else if (filter === 'last_week') {
      const lastWeek = new Date(today);
      lastWeek.setDate(lastWeek.getDate() - 7);
      const lastWeekStr = lastWeek.toISOString().split('T')[0];
      const todayStr = today.toISOString().split('T')[0];
      onDateFromChange(lastWeekStr);
      onDateToChange(todayStr);
    }
  };

  return (
    <Card>
      <CardContent className="p-3">
        <div className="flex flex-col gap-2 lg:flex-row lg:flex-wrap lg:items-end">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap gap-2 items-end flex-1 min-w-0">
            <div className="w-full lg:w-[180px]">
              <Label htmlFor="source-account-filter" className="text-xs text-muted-foreground">
                {accountLabel}
              </Label>
              <Select
                value={sourceAccountFilter || "all"}
                onValueChange={(value) => onSourceAccountChange(value === "all" ? "" : value)}
              >
                <SelectTrigger id="source-account-filter" className="h-8 w-full">
                  <SelectValue placeholder="All Accounts" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Accounts</SelectItem>
                  {accounts.map((acc: any) => (
                    <SelectItem key={acc.id} value={acc.id}>
                      {acc.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="w-full lg:w-[150px]">
              <Label htmlFor="date-from-filter" className="text-xs text-muted-foreground">
                Date From
              </Label>
              <Input
                id="date-from-filter"
                type="date"
                value={dateFromFilter}
                onChange={(e) => onDateFromChange(e.target.value)}
                className="h-8 w-full"
              />
            </div>
            <div className="w-full lg:w-[150px]">
              <Label htmlFor="date-to-filter" className="text-xs text-muted-foreground">
                Date To
              </Label>
              <Input
                id="date-to-filter"
                type="date"
                value={dateToFilter}
                onChange={(e) => onDateToChange(e.target.value)}
                className="h-8 w-full"
              />
            </div>
            <Button
              variant="secondary"
              size="sm"
              onClick={onClearFilters}
              className="h-8 w-full sm:w-auto"
            >
              Clear
            </Button>
          </div>

          <div className="flex flex-wrap gap-1.5 items-center">
            <span className="text-xs text-muted-foreground mr-0.5">Quick:</span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleQuickFilter('all')}
              className="h-7 px-2 text-xs"
            >
              All Time
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleQuickFilter('today')}
              className="h-7 px-2 text-xs"
            >
              Today
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleQuickFilter('last_week')}
              className="h-7 px-2 text-xs"
            >
              Last Week
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
