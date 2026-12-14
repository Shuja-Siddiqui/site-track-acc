import { Link, useLocation } from "wouter";
import { useState, useEffect, useMemo } from "react";
import { cn } from "@/lib/utils";
import {
  Gavel,
  Home,
  CreditCard,
  Users,
  ShoppingCart,
  FileText,
  Package,
  User,
  MoreVertical,
  Building2,
  UserCheck,
  ShoppingBag,
  Receipt,
  BookOpen,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Settings,
  UserCog,
  LogOut,
  Settings2,
  Landmark,
  Wrench,
  HardHat,
  MapPin,
  Layers,
  BarChart3,
  Upload,
  UnfoldVertical,
} from "lucide-react";
import { useSidebarContext } from "@/contexts/sidebar-context";
import { useActiveSite } from "@/contexts/active-site-context";
import { useAuth } from "@/contexts/auth-context";
import { canAccessNav, type NavKey } from "@/lib/role-access";
import { siteOpsPath } from "@/site-ops/constants/routes";
import { SHOW_MIGRATION_BALANCES_PAGE } from "@/pages/admin-migration-balances";

const navigation: Array<{ name: string; href: string; icon: any; navKey: NavKey }> = [
  { name: 'Dashboard', href: '/', icon: Home, navKey: 'dashboard' },
  { name: 'Account Payables', href: '/account-payables', icon: Building2, navKey: 'account-payables' },
  { name: 'Account Receivables', href: '/account-receivables', icon: UserCheck, navKey: 'account-receivables' },
  { name: 'Products', href: '/products', icon: Package, navKey: 'products' },
  { name: 'Companies', href: '/companies', icon: Building2, navKey: 'companies' },
  { name: 'Agencies/Clients', href: '/agencies', icon: Landmark, navKey: 'agencies' },
  { name: 'Purchasers', href: '/purchasers', icon: ShoppingBag, navKey: 'purchasers' },
  { name: 'Transactions', href: '/transactions', icon: Receipt, navKey: 'transactions' },
  { name: 'Accounts', href: '/accounts', icon: CreditCard, navKey: 'accounts' },
];

export function Sidebar() {
  const [location] = useLocation();
  const [isDailyBooksOpen, setIsDailyBooksOpen] = useState(false);
  const [isAccountReportsOpen, setIsAccountReportsOpen] = useState(false);
  const [isSiteOpsOpen, setIsSiteOpsOpen] = useState(false);
  const [materialsOpen, setMaterialsOpen] = useState(true);
  const { isMobileOpen, setIsMobileOpen } = useSidebarContext();
  const { activeSite, clearActiveSite } = useActiveSite();
  const { user, logout } = useAuth();
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);

  const routeSiteMatch = useMemo(
    () => String(location || "").match(/^\/site-ops\/(\d+)(?:\/(.*))?$/),
    [location],
  );
  const routeSiteId = routeSiteMatch ? Number(routeSiteMatch[1]) : null;
  const scopedSiteId =
    Number.isFinite(routeSiteId as number) && (routeSiteId as number) > 0
      ? (routeSiteId as number)
      : activeSite?.id || null;
  const scopedSiteName =
    activeSite?.id === scopedSiteId && activeSite?.name
      ? activeSite.name
      : scopedSiteId
        ? `Site #${scopedSiteId}`
        : "";
  const showSiteScope =
    Boolean(scopedSiteId) && canAccessNav(user?.role, "site-ops-sites");
  const isSiteOverviewActive =
    Boolean(scopedSiteId) &&
    location === siteOpsPath.site(scopedSiteId as number);
  const isMaterialsActive =
    Boolean(scopedSiteId) &&
    location.startsWith(siteOpsPath.materials(scopedSiteId as number));
  const isUploadActive =
    Boolean(scopedSiteId) &&
    location.startsWith(siteOpsPath.uploadFile(scopedSiteId as number));
  // Match old ST: admin / qa / director can upload material data.
  const canUploadMaterialData = ["admin", "qa", "director"].includes(
    String(user?.role || "").toLowerCase(),
  );

  const getDailyBooksSubmenu = () => {
    const allItems: Array<{ name: string; href: string; navKey: NavKey }> = [
      { name: 'Purchase', href: '/dailybook/purchase-invoices', navKey: 'dailybook-purchase' },
      { name: 'Direct Delivery', href: '/dailybook/client-dispatch', navKey: 'dailybook-dispatch' },
      { name: 'Sale', href: '/dailybook/sale-invoices', navKey: 'dailybook-sale' },
      { name: 'Payments', href: '/dailybook/payments', navKey: 'dailybook-payments' },
      { name: 'Receipts', href: '/dailybook/receipts', navKey: 'dailybook-receipts' },
      { name: 'Internal Operation', href: '/internal-operation', navKey: 'dailybook-internal' },
    ];
    return allItems.filter((item) => canAccessNav(user?.role, item.navKey));
  };

  const dailyBooksSubmenu = getDailyBooksSubmenu();

  const accountReportsSubmenu = [
    { name: 'A/R Ledger', href: '/account-reports/account-receviable-ledger', navKey: 'report-ar-ledger' as NavKey },
    { name: 'Agency Ledger', href: '/account-reports/agency-ledger', navKey: 'report-agency-ledger' as NavKey },
    { name: 'A/P Ledger', href: '/account-reports/account-payable-ledger', navKey: 'report-ap-ledger' as NavKey },
    { name: 'Purchaser Site Ledger', href: '/account-reports/purchaser-site-ledger', navKey: 'report-purchaser-site' as NavKey },
    { name: 'Trial Balance', href: '/account-reports/trial-balance', navKey: 'report-trial-balance' as NavKey },
  ].filter((item) => canAccessNav(user?.role, item.navKey));

  const siteOpsSubmenu = [
    { name: "Sites", href: "/site-ops", navKey: "site-ops-sites" as NavKey, icon: MapPin },
    { name: "Site Management", href: "/site-ops/management", navKey: "site-ops-management" as NavKey, icon: HardHat },
    // Products are managed only under Procure → Products (same products_inventory).
    { name: "Stages", href: "/site-ops/catalog/stages", navKey: "site-ops-stages" as NavKey, icon: Layers },
  ].filter((item) => canAccessNav(user?.role, item.navKey));

  const isDailyBooksActive = dailyBooksSubmenu.some(item => location === item.href || location.startsWith('/internal-operation'));
  const isAccountReportsActive = accountReportsSubmenu.some(item => location === item.href || location.startsWith('/account-reports'));
  const isSiteOpsActive = location.startsWith("/site-ops");

  useEffect(() => {
    if (isDailyBooksActive) {
      setIsDailyBooksOpen(true);
    }

    if (isAccountReportsActive) {
      setIsAccountReportsOpen(true);
    }

    if (isSiteOpsActive) {
      setIsSiteOpsOpen(true);
    }
    if (isMaterialsActive || isUploadActive) {
      setMaterialsOpen(true);
    }
  }, [
    isDailyBooksActive,
    isAccountReportsActive,
    isSiteOpsActive,
    isMaterialsActive,
    isUploadActive,
  ]);

  useEffect(() => {
    setIsMobileOpen(false);
  }, [location, setIsMobileOpen]);

  const minSwipeDistance = 50;

  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };

  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };

  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    const isLeftSwipe = distance > minSwipeDistance;
    if (isLeftSwipe && isMobileOpen) {
      setIsMobileOpen(false);
    }
  };

  return (
    <>
      {/* Mobile Overlay (< 760px) */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={() => setIsMobileOpen(false)}
        />
      )}

      {/* Tablet Overlay removed - sidebar always icon-only on tablet */}

      {/* Sidebar */}
      <aside
        className={cn(
          "bg-card border-r border-border flex flex-col fixed inset-y-0 left-0 z-50 transform transition-all duration-300 ease-in-out",
          // Mobile (< 760px): Full overlay sidebar
          "w-64 max-w-[80%] h-full overflow-y-auto",
          // Tablet and Desktop (>= 760px): Always visible, full width
          "md:w-72 md:static md:translate-x-0 md:overflow-visible",
          // Mobile: slide in/out
          isMobileOpen ? "translate-x-0" : "-translate-x-full"
        )}
        data-testid="sidebar"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <div className="p-4 md:p-6 border-b border-border">
          {/* Tablet/Desktop branding */}
          <div className="hidden md:flex items-center space-x-3">
            <div className="rounded-lg flex items-center justify-center flex-shrink-0">
              <img src="/icons/procureIcon.png" alt="ProcureAccounts" className="w-8 h-8" />
            </div>
            <div className="overflow-hidden">
              <h1 className="text-lg font-semibold text-foreground whitespace-nowrap">ProCure</h1>
              <p className="text-xs text-muted-foreground whitespace-nowrap">Construction Procurement</p>
            </div>
          </div>
          {/* Mobile branding */}
          <div className="md:hidden flex items-center space-x-3">
            <div className="rounded-lg flex items-center justify-center">
              <img src="/icons/procureIcon.png" alt="ProcureAccounts" className="w-10 h-10" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-foreground">ProCure</h1>
              <p className="text-xs text-muted-foreground">Construction Procurement</p>
            </div>
          </div>
        </div>

        {/* Mobile Close Button */}
        {isMobileOpen && (
          <div className="flex justify-end">
            <button
              onClick={() => setIsMobileOpen(false)}
              className="md:hidden absolute top-6 w-8 h-8 rounded-full flex items-center justify-center shadow-lg"
              style={{
                background: "linear-gradient(135deg, var(--theme-color), var(--theme-color-hover))",
              }}
              aria-label="Close sidebar"
              style={{ transform: 'translateY(-50%)' }}
            >
              <ChevronLeft className="w-5 h-5 text-white" />
            </button>
          </div>
        )}

        <nav className="flex-1 p-3 md:p-2 xl:p-4 overflow-y-auto">
          <ul className="space-y-2">

            {/* Dashboard */}
            {navigation.slice(0, 1).map((item) => {
              const isActive = location === item.href;
              return (
                <li key={item.name}>
                  <Link href={item.href}>
                    <button
                      className={cn(
                        "w-full flex items-center space-x-3 px-3 py-2 rounded-lg transition-colors hover:bg-accent",
                        "md:justify-start",
                        isActive && "bg-accent text-accent-foreground"
                      )}
                      title={item.name}
                    >
                      <item.icon className="w-4 h-4 flex-shrink-0" />
                      <span className="font-medium whitespace-nowrap">{item.name}</span>
                    </button>
                  </Link>
                </li>
              );
            })}

            {/* Site Tracking — portfolio + old-ST SITE SCOPE quick links */}
            {siteOpsSubmenu.length > 0 && (
              <li>
                <button
                  onClick={() => setIsSiteOpsOpen(!isSiteOpsOpen)}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors hover:bg-accent",
                    "md:justify-between",
                    isSiteOpsActive && "bg-accent text-accent-foreground"
                  )}
                >
                  <div className="flex items-center space-x-3">
                    <HardHat className="w-4 h-4 flex-shrink-0" />
                    <span className="font-medium whitespace-nowrap">Site Tracking</span>
                  </div>
                  <div className="flex-shrink-0">
                    {isSiteOpsOpen ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {isSiteOpsOpen && (
                  <ul className="mt-1 space-y-1 ml-6">
                    {siteOpsSubmenu.map((subItem) => {
                      const isSubActive =
                        subItem.href === "/site-ops"
                          ? location === "/site-ops"
                          : location === subItem.href ||
                            location.startsWith(`${subItem.href}/`);
                      const Icon = subItem.icon;
                      return (
                        <li key={subItem.name}>
                          <Link
                            href={subItem.href}
                            onClick={() => {
                              if (subItem.href === "/site-ops") {
                                clearActiveSite();
                              }
                            }}
                          >
                            <button
                              className={cn(
                                "w-full flex items-center space-x-2 px-3 py-2 rounded-lg text-sm transition-colors hover:bg-accent",
                                "md:justify-start",
                                isSubActive && "bg-accent text-accent-foreground"
                              )}
                            >
                              <Icon className="w-4 h-4 flex-shrink-0" />
                              <span className="whitespace-nowrap">{subItem.name}</span>
                            </button>
                          </Link>
                        </li>
                      );
                    })}

                    {showSiteScope && scopedSiteId ? (
                      <li className="pt-2">
                        <div className="mb-1.5 rounded-lg border border-border/70 bg-muted/40 p-2">
                          <div className="mb-1 flex items-center justify-between gap-1">
                            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                              Active Context
                            </span>
                            <Link href={siteOpsPath.list} onClick={() => clearActiveSite()}>
                              <button
                                type="button"
                                className="inline-flex h-6 w-6 items-center justify-center rounded-md text-muted-foreground transition hover:bg-accent hover:text-foreground"
                                title="Switch site"
                              >
                                <UnfoldVertical className="h-3.5 w-3.5" />
                              </button>
                            </Link>
                          </div>
                          <p className="truncate text-xs font-semibold text-foreground">
                            {scopedSiteName}
                          </p>
                        </div>

                        <p className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                          Site Scope
                        </p>
                        <div className="space-y-0.5 rounded-lg border border-border/60 bg-muted/30 p-1">
                          <Link href={siteOpsPath.site(scopedSiteId)}>
                            <button
                              type="button"
                              className={cn(
                                "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-sm transition-colors hover:bg-accent",
                                isSiteOverviewActive &&
                                  "bg-accent text-accent-foreground font-medium",
                              )}
                            >
                              <BarChart3 className="h-4 w-4 flex-shrink-0" />
                              <span className="truncate">Site Overview</span>
                            </button>
                          </Link>

                          <button
                            type="button"
                            className="flex w-full items-center justify-between rounded-md px-2.5 py-1.5 text-left text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                            onClick={() => setMaterialsOpen((open) => !open)}
                          >
                            <span className="flex items-center gap-2">
                              <Package className="h-4 w-4 flex-shrink-0" />
                              <span>Materials &amp; Supply</span>
                            </span>
                            {materialsOpen ? (
                              <ChevronDown className="h-3.5 w-3.5" />
                            ) : (
                              <ChevronRight className="h-3.5 w-3.5" />
                            )}
                          </button>

                          {materialsOpen && (
                            <div className="ml-3 space-y-0.5 border-l border-border/80 pl-3">
                              <Link href={siteOpsPath.materials(scopedSiteId)}>
                                <button
                                  type="button"
                                  className={cn(
                                    "flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs transition-colors hover:bg-accent",
                                    isMaterialsActive &&
                                      "bg-accent text-accent-foreground font-medium",
                                  )}
                                >
                                  <span>Materials Request</span>
                                  {isMaterialsActive ? (
                                    <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                  ) : null}
                                </button>
                              </Link>
                              {canUploadMaterialData ? (
                                <Link href={siteOpsPath.uploadFile(scopedSiteId)}>
                                  <button
                                    type="button"
                                    className={cn(
                                      "flex w-full items-center justify-between rounded-md px-2 py-1 text-left text-xs transition-colors hover:bg-accent",
                                      isUploadActive &&
                                        "bg-accent text-accent-foreground font-medium",
                                    )}
                                  >
                                    <span className="flex items-center gap-1.5">
                                      <Upload className="h-3 w-3" />
                                      Material Data Upload
                                    </span>
                                    {isUploadActive ? (
                                      <span className="h-1.5 w-1.5 rounded-full bg-primary" />
                                    ) : null}
                                  </button>
                                </Link>
                              ) : null}
                            </div>
                          )}
                        </div>
                      </li>
                    ) : null}
                  </ul>
                )}
              </li>
            )}

            {/* Daily Books — role matrix */}
            {dailyBooksSubmenu.length > 0 && (
            <li>
              <button
                onClick={() => setIsDailyBooksOpen(!isDailyBooksOpen)}
                className={cn(
                  "w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors hover:bg-accent",
                  "md:justify-between",
                  isDailyBooksActive && "bg-accent text-accent-foreground"
                )}
              >
                <div className="flex items-center space-x-3">
                  <BookOpen className="w-4 h-4 flex-shrink-0" />
                  <span className="font-medium whitespace-nowrap">Daily Books</span>
                </div>

                <div className="flex-shrink-0">
                  {isDailyBooksOpen ? (
                    <ChevronUp className="w-4 h-4" />
                  ) : (
                    <ChevronDown className="w-4 h-4" />
                  )}
                </div>
              </button>

              {isDailyBooksOpen && (
                <ul className="mt-1 space-y-1 ml-6">
                  {dailyBooksSubmenu.map((subItem) => {
                    const isSubActive = location === subItem.href;

                    const iconMap: Record<string, any> = {
                      "Purchase": ShoppingCart,
                      "Sale": ShoppingBag,
                      "Payments": CreditCard,
                      "Receipts": Receipt,
                      "Internal Operation": Settings2,
                    };

                    const Icon = iconMap[subItem.name] || ShoppingCart;

                    return (
                      <li key={subItem.name}>
                        <Link href={subItem.href}>
                          <button
                            className={cn(
                              "w-full flex items-center space-x-2 px-3 py-2 rounded-lg text-sm transition-colors hover:bg-accent",
                              "md:justify-start",
                              isSubActive && "bg-accent text-accent-foreground"
                            )}
                          >
                            <Icon className="w-4 h-4 flex-shrink-0" />
                            <span className="whitespace-nowrap">{subItem.name}</span>
                          </button>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </li>
            )}

            {/* Account Reports — role matrix */}
            {accountReportsSubmenu.length > 0 && (
              <li>
                <button
                  onClick={() => setIsAccountReportsOpen(!isAccountReportsOpen)}
                  className={cn(
                    "w-full flex items-center justify-between px-3 py-2 rounded-lg transition-colors hover:bg-accent",
                    "md:justify-between",
                    isAccountReportsActive && "bg-accent text-accent-foreground"
                  )}
                >
                  <div className="flex items-center space-x-3">
                    <FileText className="w-4 h-4 flex-shrink-0" />
                    <span className="font-medium whitespace-nowrap">Account Reports</span>
                  </div>

                  <div className="flex-shrink-0">
                    {isAccountReportsOpen ? (
                      <ChevronUp className="w-4 h-4" />
                    ) : (
                      <ChevronDown className="w-4 h-4" />
                    )}
                  </div>
                </button>

                {isAccountReportsOpen && (
                  <ul className={cn(
                    "mt-1 space-y-1 transition-all duration-300",
                    "ml-5",
                    // Tablet: always icon-only, no expansion
                    "md:ml-0",
                    // Desktop: show full menu with text
                    "xl:ml-6",
                    // Always show submenu (icons on tablet, full on desktop)
                    "md:opacity-100 md:max-h-[500px] md:overflow-visible md:pointer-events-auto",
                    "xl:opacity-100 xl:max-h-[500px] xl:overflow-visible xl:pointer-events-auto"
                  )}>
                    {accountReportsSubmenu.map((subItem) => {
                      const isSubActive = location === subItem.href;

                      // Icon mapping for Account Reports submenu
                      const reportIconMap: Record<string, any> = {
                        "A/R Ledger": Receipt,
                        "Agency Ledger": Building2,
                        "A/P Ledger": FileText,
                        "Purchaser Site Ledger": ShoppingBag,
                        "Trial Balance": BookOpen,
                      };
                      const ReportIcon = reportIconMap[subItem.name] || FileText;

                      return (
                        <li key={subItem.name}>
                          <Link href={subItem.href}>
                            <button
                              className={cn(
                                "w-full flex items-center space-x-2 px-3 py-2 rounded-lg text-sm transition-colors hover:bg-accent",
                                "md:justify-start",
                                isSubActive && "bg-accent text-accent-foreground"
                              )}
                            >
                              <ReportIcon className="w-4 h-4 flex-shrink-0" />
                              <span className="whitespace-nowrap">{subItem.name}</span>
                            </button>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            )}

            {/* Remaining navigation items - filtered by role matrix */}
            {navigation.slice(1).filter((item) => canAccessNav(user?.role, item.navKey)).map((item) => {
              const isActive = location === item.href || (item.href !== '/' && location.startsWith(item.href));
              return (
                <li key={item.name}>
                  <Link href={item.href}>
                    <button
                      className={cn(
                        "w-full flex items-center space-x-3 px-3 py-2 rounded-lg transition-colors hover:bg-accent",
                        "md:justify-start",
                        isActive && "bg-accent text-accent-foreground"
                      )}
                    >
                      <item.icon className="w-4 h-4 flex-shrink-0" />
                      <span className="font-medium whitespace-nowrap">{item.name}</span>
                    </button>
                  </Link>
                </li>
              );
            })}

            {/* User Management - Admin Only */}
            {canAccessNav(user?.role, 'user-management') && (
              <li>
                <Link href="/user-management">
                  <button
                    className={cn(
                      "w-full flex items-center space-x-3 px-3 py-2 rounded-lg transition-colors hover:bg-accent",
                      "md:justify-start",
                      location === '/user-management' && "bg-accent text-accent-foreground"
                    )}
                    title="User Management"
                  >
                    <UserCog className="w-4 h-4 flex-shrink-0" />
                    <span className="font-medium whitespace-nowrap">User Management</span>
                  </button>
                </Link>
              </li>
            )}

            {/* Temporary migration balances — admin only; hide via SHOW_MIGRATION_BALANCES_PAGE */}
            {SHOW_MIGRATION_BALANCES_PAGE &&
              canAccessNav(user?.role, 'migration-balances') && (
              <li>
                <Link href="/admin/migration-balances">
                  <button
                    className={cn(
                      "w-full flex items-center space-x-3 px-3 py-2 rounded-lg transition-colors hover:bg-accent",
                      "md:justify-start",
                      location === '/admin/migration-balances' && "bg-accent text-accent-foreground"
                    )}
                    title="Migration balances"
                  >
                    <Wrench className="w-4 h-4 flex-shrink-0" />
                    <span className="font-medium whitespace-nowrap">Migration balances</span>
                  </button>
                </Link>
              </li>
            )}
          </ul>
        </nav>

        {/* Mobile Settings */}
        <div className="md:hidden px-4 py-2 border-t border-border">
          <button className="w-full flex items-center space-x-3 px-3 py-2 rounded-lg hover:bg-accent">
            <Settings className="w-4 h-4" />
            <span className="font-medium">Settings</span>
          </button>
        </div>

        {/* Mobile Logout Button */}
        {user && (
          <div className="md:hidden px-4 py-2 border-t border-border">
            <button 
              onClick={logout}
              className="w-full flex items-center space-x-3 px-3 py-2 rounded-lg hover:bg-accent text-destructive"
            >
              <LogOut className="w-4 h-4" />
              <span className="font-medium">Logout</span>
            </button>
          </div>
        )}

        {/* User Info */}
        {user && (
          <div className="p-3 md:p-4 border-t border-border">
            <div className="flex items-center space-x-3">
              <div className="w-8 h-8 bg-primary/10 rounded-full flex items-center justify-center flex-shrink-0">
                <span className="text-xs font-medium text-primary">
                  {user.name.charAt(0).toUpperCase()}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-foreground truncate">{user.name}</p>
                <p className="text-xs text-muted-foreground truncate capitalize">{user.role}</p>
              </div>
            </div>
          </div>
        )}

      </aside>
    </>
  );
}
