import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type { DataTableColumn } from '@/components/shared/data-table';
import type { PlatformUser } from '@/services/platform-api';

import { DataTable } from '@/components/shared/data-table';
import { Badge } from '@/components/ui/badge';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@/components/ui/tooltip';
import { platformApi } from '@/services/platform-api';
import { tenantsApi } from '@/services/tenants-api';

/** Formats a Date for table display. */
function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

const STATUS_BADGE_MAP: Record<string, string> = {
  active: 'bg-green-600 hover:bg-green-600 text-white',
  inactive: 'bg-yellow-500 hover:bg-yellow-500 text-white',
  suspended: 'bg-destructive hover:bg-destructive text-destructive-foreground',
  deleted: 'bg-muted hover:bg-muted text-muted-foreground',
};

interface AllTenantsUsersTabProps {
  readonly isActive: boolean;
}

const PAGE_SIZE = 20;

/** Cross-tenant users table for platform admins. */
export function AllTenantsUsersTab({ isActive }: AllTenantsUsersTabProps) {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [tenantFilter, setTenantFilter] = useState('all');

  const { data, isLoading } = useQuery({
    queryKey: ['platform', 'users', page, PAGE_SIZE],
    queryFn: () => platformApi.listPlatformUsers(page, PAGE_SIZE),
    enabled: isActive,
  });

  const { data: tenantsData } = useQuery({
    queryKey: ['tenants'],
    queryFn: () => tenantsApi.listTenants(1, 100),
    enabled: isActive,
  });

  const filteredUsers = useMemo(() => {
    const users = data?.data ?? [];
    if (tenantFilter === 'all') return users;
    return users.filter((u) => u.tenantId === tenantFilter);
  }, [data?.data, tenantFilter]);

  const isClientFiltered = tenantFilter !== 'all';
  const computedTotalPages = isClientFiltered
    ? Math.max(1, Math.ceil(filteredUsers.length / PAGE_SIZE))
    : (data?.pagination?.totalPages ?? 1);

  const safePage = page > computedTotalPages ? 1 : page;
  const displayUsers = isClientFiltered
    ? filteredUsers.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
    : filteredUsers;

  const columns: DataTableColumn<PlatformUser>[] = [
    {
      header: 'Name',
      accessor: 'displayName',
      cell: (row) => (
        <button
          type="button"
          className="font-medium hover:underline"
          onClick={() => navigate(`/admin/users/${row.id}`)}
        >
          {row.displayName}
        </button>
      ),
    },
    { header: 'Email', accessor: 'email' },
    {
      header: 'Status',
      accessor: 'status',
      cell: (row) => (
        <Badge className={STATUS_BADGE_MAP[row.status] ?? ''}>
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Tenant',
      accessor: 'tenantName',
      cell: (row) => (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <Badge variant="outline">{row.tenantName}</Badge>
            </TooltipTrigger>
            <TooltipContent>
              <p>{row.tenantSlug}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ),
    },
    {
      header: 'Created',
      accessor: 'createdAt',
      cell: (row) => formatDate(row.createdAt),
    },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Select value={tenantFilter} onValueChange={(value) => { setTenantFilter(value); setPage(1); }}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder="All Tenants" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Tenants</SelectItem>
            {(tenantsData?.data ?? []).map((tenant) => (
              <SelectItem key={tenant.id} value={tenant.id}>
                {tenant.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <DataTable<PlatformUser>
        columns={columns}
        data={[...displayUsers]}
        isLoading={isLoading}
        {...(data?.pagination
          ? {
              pagination: {
                page: safePage,
                totalPages: computedTotalPages,
                onPageChange: setPage,
              },
            }
          : {})}
        emptyMessage="No users found."
      />
    </div>
  );
}
