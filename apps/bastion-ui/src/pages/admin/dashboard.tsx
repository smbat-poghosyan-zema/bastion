import { useQuery } from '@tanstack/react-query';
import { Building2, Globe, KeyRound, MonitorSmartphone, Plus, Rocket, Settings, Shield, UserPlus, Users } from 'lucide-react';
import { Link } from 'react-router-dom';

import type { LucideIcon } from 'lucide-react';

import { PageHeader } from '@/components/shared/page-header';
import { RequirePermission } from '@/components/shared/require-permission';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { usePermissions } from '@/hooks/use-permissions';
import { useTenant } from '@/hooks/use-tenant';
import { ApiError } from '@/lib/api-client';
import { clientsApi } from '@/services/clients-api';
import { platformApi } from '@/services/platform-api';
import { rolesApi } from '@/services/roles-api';
import { sessionsApi } from '@/services/sessions-api';
import { tenantsApi } from '@/services/tenants-api';
import { usersApi } from '@/services/users-api';

/**
 * Check whether a query error is a 403 permission denied response.
 *
 * @param error - The error from a React Query result
 * @returns True when the error is a 403 ApiError
 */
function isPermissionDenied(error: Error | null): boolean {
  return error instanceof ApiError && error.statusCode === 403;
}

interface StatCardProps {
  title: string;
  icon: LucideIcon;
  count: number | undefined;
  isLoading: boolean;
  isPermissionDenied?: boolean;
}

/** Single stat card displaying label, icon, and count with a loading skeleton. */
function StatCard({ title, icon: Icon, count, isLoading, isPermissionDenied: denied }: StatCardProps) {
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
        <CardTitle className="text-sm font-medium">{title}</CardTitle>
        <Icon className="size-4 text-muted-foreground" />
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <Skeleton className="h-8 w-16" />
        ) : denied ? (
          <div className="text-2xl font-bold text-muted-foreground" title="Insufficient permissions">&mdash;</div>
        ) : (
          <div className="text-2xl font-bold">{count ?? 0}</div>
        )}
      </CardContent>
    </Card>
  );
}

interface QuickAction {
  readonly label: string;
  readonly to: string;
  readonly icon: LucideIcon;
}

const TENANT_QUICK_ACTIONS: readonly QuickAction[] = [
  { label: 'Add User', to: '/admin/users/new', icon: UserPlus },
  { label: 'Add Client', to: '/admin/clients/new', icon: Plus },
  { label: 'Add Role', to: '/admin/roles/new', icon: Shield },
  { label: 'MFA Settings', to: '/admin/settings/mfa', icon: Settings },
];

const PLATFORM_QUICK_ACTIONS: readonly QuickAction[] = [
  { label: 'Add Tenant', to: '/admin/tenants/new', icon: Building2 },
];

/** Platform overview section visible only to platform admins. */
function PlatformOverview() {
  const platformStatsQuery = useQuery({
    queryKey: ['platform', 'stats'],
    queryFn: () => platformApi.getPlatformStats(),
    staleTime: 30_000,
  });

  const stats = platformStatsQuery.data?.data;

  return (
    <div className="space-y-4" data-testid="platform-overview">
      <div className="flex items-center gap-2">
        <Globe className="size-5 text-primary" />
        <h3 className="text-lg font-semibold">Platform Overview</h3>
      </div>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <StatCard
          title="Total Users"
          icon={Users}
          count={stats?.totalUsers}
          isLoading={platformStatsQuery.isLoading}
        />
        <StatCard
          title="Total Clients"
          icon={KeyRound}
          count={stats?.totalClients}
          isLoading={platformStatsQuery.isLoading}
        />
        <StatCard
          title="Total Roles"
          icon={Shield}
          count={stats?.totalRoles}
          isLoading={platformStatsQuery.isLoading}
        />
        <StatCard
          title="Active Sessions"
          icon={MonitorSmartphone}
          count={stats?.totalSessions}
          isLoading={platformStatsQuery.isLoading}
        />
        <StatCard
          title="Total Tenants"
          icon={Building2}
          count={stats?.totalTenants}
          isLoading={platformStatsQuery.isLoading}
        />
      </div>
      <div className="flex flex-wrap gap-3" data-testid="platform-quick-actions">
        <Button variant="outline" asChild>
          <Link to="/admin/users?view=all-tenants">
            <Users className="mr-2 size-4" />
            View all users
          </Link>
        </Button>
        <Button variant="outline" asChild>
          <Link to="/admin/clients?view=all-tenants">
            <KeyRound className="mr-2 size-4" />
            View all clients
          </Link>
        </Button>
      </div>
    </div>
  );
}

/** Admin dashboard with overview stat cards and quick actions. */
export function DashboardPage() {
  const { isPlatformAdmin } = usePermissions();
  const { currentTenant } = useTenant();

  const usersQuery = useQuery({
    queryKey: ['users', 1, 1],
    queryFn: () => usersApi.listUsers(1, 1),
    staleTime: 30_000,
    retry: (count, error) => !(error instanceof ApiError && error.statusCode === 403) && count < 1,
  });

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: () => clientsApi.listClients(),
    staleTime: 30_000,
    retry: (count, error) => !(error instanceof ApiError && error.statusCode === 403) && count < 1,
  });

  const rolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => rolesApi.listRoles(),
    staleTime: 30_000,
    retry: (count, error) => !(error instanceof ApiError && error.statusCode === 403) && count < 1,
  });

  const sessionsQuery = useQuery({
    queryKey: ['sessions'],
    queryFn: () => sessionsApi.listSessions(),
    staleTime: 30_000,
  });

  const tenantsQuery = useQuery({
    queryKey: ['tenants', 1, 1],
    queryFn: () => tenantsApi.listTenants(1, 1),
    staleTime: 30_000,
    enabled: isPlatformAdmin,
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" description="Overview of your Bastion instance." />

      <RequirePermission check={(p) => p.canManageTenants}>
        <PlatformOverview />
        <Separator />
      </RequirePermission>

      <div className="space-y-4">
        <div>
          <h3 className="text-lg font-semibold">Current Tenant</h3>
          {currentTenant && (
            <p className="text-sm text-muted-foreground">{currentTenant.name}</p>
          )}
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            title="Total Users"
            icon={Users}
            count={usersQuery.data?.pagination.total}
            isLoading={usersQuery.isLoading}
            isPermissionDenied={isPermissionDenied(usersQuery.error)}
          />
          <StatCard
            title="Total Clients"
            icon={KeyRound}
            count={clientsQuery.data?.data.length}
            isLoading={clientsQuery.isLoading}
            isPermissionDenied={isPermissionDenied(clientsQuery.error)}
          />
          <StatCard
            title="Total Roles"
            icon={Shield}
            count={rolesQuery.data?.data.length}
            isLoading={rolesQuery.isLoading}
            isPermissionDenied={isPermissionDenied(rolesQuery.error)}
          />
          <StatCard
            title="Active Sessions"
            icon={MonitorSmartphone}
            count={sessionsQuery.data?.sessions.length}
            isLoading={sessionsQuery.isLoading}
          />
          <RequirePermission check={(p) => p.canManageTenants}>
            <StatCard
              title="Total Tenants"
              icon={Building2}
              count={tenantsQuery.data?.pagination.total}
              isLoading={tenantsQuery.isLoading}
            />
          </RequirePermission>
        </div>
      </div>

      {!clientsQuery.isLoading && !isPermissionDenied(clientsQuery.error) && (clientsQuery.data?.data.length ?? 0) === 0 && (
        <Card
          className="border-primary/30 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent"
          data-testid="welcome-banner"
        >
          <CardHeader className="pb-2">
            <div className="flex items-center gap-2">
              <Rocket className="size-6 text-primary" />
              <CardTitle className="text-xl">Welcome to Bastion!</CardTitle>
            </div>
            <CardDescription className="text-base">
              Get started by setting up your first client application.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex items-center gap-4">
            <Button asChild>
              <Link to="/admin/getting-started">
                <Rocket className="mr-2 size-4" />
                Start Setup
              </Link>
            </Button>
            <Button variant="ghost" asChild>
              <Link to="#quick-actions">Or explore the dashboard</Link>
            </Button>
          </CardContent>
        </Card>
      )}

      <div className="space-y-4" id="quick-actions">
        <h3 className="text-lg font-semibold">Quick Actions</h3>
        <div className="flex flex-wrap gap-3" data-testid="quick-actions">
          {TENANT_QUICK_ACTIONS.map(({ label, to, icon: Icon }) => (
            <Button key={to} variant="outline" asChild>
              <Link to={to}>
                <Icon className="mr-2 size-4" />
                {label}
              </Link>
            </Button>
          ))}
          <RequirePermission check={(p) => p.canManageTenants}>
            {PLATFORM_QUICK_ACTIONS.map(({ label, to, icon: Icon }) => (
              <Button key={to} variant="outline" asChild>
                <Link to={to}>
                  <Icon className="mr-2 size-4" />
                  {label}
                </Link>
              </Button>
            ))}
          </RequirePermission>
        </div>
      </div>
    </div>
  );
}
