export function TableSkeleton({ rows = 5 }) {
  return (
    <div className="animate-pulse space-y-3 p-4">
      {Array.from({ length: rows }).map((_, rowIndex) => (
        <div key={rowIndex} className="flex items-center gap-3">
          <div className="h-3 flex-1 rounded bg-slate-200" />
          <div className="h-3 w-16 rounded bg-slate-200 sm:w-20" />
          <div className="h-3 w-12 rounded bg-slate-200 sm:w-16" />
          <div className="hidden h-3 w-14 rounded bg-slate-200 md:block" />
        </div>
      ))}
    </div>
  );
}

export function CardGridSkeleton({ cards = 4 }) {
  return (
    <div className="grid grid-cols-2 md:grid-cols-2 gap-4">
      {Array.from({ length: cards }).map((_, index) => (
        <div
          key={index}
          className="animate-pulse space-y-3 rounded-lg border border-gray-200 bg-white p-4"
        >
          <div className="h-4 w-1/3 rounded bg-slate-200" />
          <div className="h-3 w-full rounded bg-slate-200" />
          <div className="h-3 w-5/6 rounded bg-slate-200" />
          <div className="h-3 w-2/3 rounded bg-slate-200" />
        </div>
      ))}
    </div>
  );
}

/** Table skeleton matching User Management / request list layouts. */
export function DataTableSkeleton({
  rows = 5,
  columns = 5,
  showAvatar = true,
}) {
  return (
    <div className="w-full animate-pulse overflow-hidden">
      <div className="flex items-center gap-3 bg-[#f2f3ff] px-4 py-3.5">
        {Array.from({ length: columns }).map((_, colIndex) => (
          <div
            key={`head-${colIndex}`}
            className={`h-2.5 rounded bg-[#d8daf5] ${
              colIndex === 0 ? "w-24 flex-none" : "flex-1"
            } ${colIndex === columns - 1 ? "max-w-[64px]" : ""}`}
          />
        ))}
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }).map((_, rowIndex) => (
          <div
            key={`row-${rowIndex}`}
            className={`flex items-center gap-3 px-4 py-3.5 ${
              rowIndex % 2 === 1 ? "bg-[#f2f3ff]/20" : "bg-white"
            }`}
          >
            {Array.from({ length: columns }).map((_, colIndex) => {
              if (colIndex === 0 && showAvatar) {
                return (
                  <div
                    key={`cell-${rowIndex}-${colIndex}`}
                    className="flex min-w-[140px] flex-1 items-center gap-2"
                  >
                    <div className="h-9 w-9 shrink-0 rounded-full bg-[var(--theme-color)]/15" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                      <div className="h-3 w-28 rounded bg-slate-200" />
                      <div className="h-2 w-16 rounded bg-slate-100" />
                    </div>
                  </div>
                );
              }
              if (colIndex === columns - 1) {
                return (
                  <div
                    key={`cell-${rowIndex}-${colIndex}`}
                    className="flex w-16 shrink-0 justify-end gap-1"
                  >
                    <div className="h-6 w-6 rounded bg-slate-200" />
                    <div className="h-6 w-6 rounded bg-slate-200" />
                  </div>
                );
              }
              return (
                <div
                  key={`cell-${rowIndex}-${colIndex}`}
                  className="hidden flex-1 md:block"
                >
                  <div
                    className={`h-3 rounded bg-slate-200 ${
                      colIndex % 2 === 0 ? "w-16" : "w-20"
                    }`}
                  />
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

/** Stage accordion cards skeleton (Stage Material tab). */
export function StageCardsSkeleton({ cards = 3 }) {
  return (
    <div className="animate-pulse space-y-4">
      {Array.from({ length: cards }).map((_, cardIndex) => (
        <div
          key={`stage-card-${cardIndex}`}
          className="overflow-hidden rounded-xl border-2 border-slate-200 bg-white shadow-sm"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-3 py-3 sm:px-6 sm:py-4">
            <div className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-full bg-[var(--theme-color)]/15" />
              <div className="space-y-1.5">
                <div className="h-4 w-28 rounded bg-slate-200" />
                <div className="h-2.5 w-20 rounded bg-slate-100" />
              </div>
            </div>
            <div className="h-6 w-20 rounded-full bg-slate-200" />
          </div>
          <div className="space-y-3 p-4 sm:p-6">
            {Array.from({ length: 4 }).map((_, rowIndex) => (
              <div
                key={`stage-row-${cardIndex}-${rowIndex}`}
                className="flex items-center gap-3"
              >
                <div className="h-3 flex-1 rounded bg-slate-200" />
                <div className="h-3 w-14 rounded bg-slate-100" />
                <div className="h-3 w-16 rounded bg-slate-100" />
                <div className="hidden h-3 w-12 rounded bg-slate-100 sm:block" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Full-page skeleton for /site/:id while site data loads. */
export function SiteDetailSkeleton() {
  return (
    <div className="animate-pulse p-3 md:p-6">
      <div className="mb-4 h-8 w-24 rounded-md bg-slate-200 lg:hidden" />

      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="h-8 w-48 rounded-lg bg-slate-200 md:w-64" />
        <div className="flex items-center gap-2">
          <div className="h-4 w-14 rounded bg-slate-200" />
          <div className="h-7 w-24 rounded-full bg-slate-200" />
          <div className="h-9 w-20 rounded-md bg-slate-200 md:hidden" />
        </div>
      </div>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <div
              key={`tab-${index}`}
              className="h-8 w-24 rounded-md bg-slate-200"
            />
          ))}
        </div>
        <div className="h-9 w-24 rounded-lg bg-slate-200" />
      </div>

      <StageCardsSkeleton cards={3} />
    </div>
  );
}

/** Skeleton for Materials Request page stats + table. */
export function RequestPageSkeleton({ rows = 5 }) {
  return (
    <div className="flex animate-pulse flex-col gap-6 p-4 sm:p-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-2">
          <div className="h-3 w-48 rounded bg-slate-200" />
          <div className="h-7 w-56 rounded bg-slate-200" />
          <div className="h-3 w-72 max-w-full rounded bg-slate-100" />
        </div>
        <div className="flex gap-2">
          <div className="h-9 w-24 rounded-lg bg-slate-200" />
          <div className="h-9 w-28 rounded-lg bg-[var(--theme-color)]/25" />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div
            key={`stat-${index}`}
            className="rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm"
          >
            <div className="flex items-center justify-between">
              <div className="h-2.5 w-20 rounded bg-slate-200" />
              <div className="h-2 w-2 rounded-full bg-slate-200" />
            </div>
            <div className="mt-3 h-7 w-12 rounded bg-slate-200" />
            <div className="mt-2 h-2.5 w-24 rounded bg-slate-100" />
          </div>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-col justify-between gap-3 border-b border-slate-200 p-4 md:flex-row md:items-center">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="h-4 w-28 rounded bg-slate-200" />
            <div className="h-9 w-full rounded-lg bg-slate-100 sm:w-64" />
          </div>
          <div className="flex flex-wrap gap-2">
            <div className="h-8 w-40 rounded-lg bg-slate-100" />
            <div className="h-8 w-24 rounded-lg bg-slate-100" />
            <div className="h-8 w-24 rounded-lg bg-slate-100" />
          </div>
        </div>
        <DataTableSkeleton rows={rows} columns={6} showAvatar={false} />
      </div>
    </div>
  );
}
