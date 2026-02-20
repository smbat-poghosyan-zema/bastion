import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import type { DataTableColumn } from '@/components/shared/data-table';
import type { PlatformClient } from '@/services/platform-api';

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

const TYPE_BADGE_MAP: Record<string, string> = {
  web: 'bg-blue-500 hover:bg-blue-500 text-white',
  spa: 'bg-green-600 hover:bg-green-600 text-white',
  mobile: 'bg-purple-600 hover:bg-purple-600 text-white',
  service: 'bg-amber-600 hover:bg-amber-600 text-white',
};

interface AllTenantsClientsTabProps {
  readonly isActive: boolean;
}

const PAGE_SIZE = 20;

/** Cross-tenant clients table for platform admins. */
export function AllTenantsClientsTab({ isActive }: AllTenantsClientsTabProps) {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const [tenantFilter, setTenantFilter] = useState('all');

  const { data, isLoading } = useQuery({
    queryKey: ['platform', 'clients', page, PAGE_SIZE],
    queryFn: () => platformApi.listPlatformClients(page, PAGE_SIZE),
    enabled: isActive,
  });

  const { data: tenantsData } = useQuery({
    queryKey: ['tenants'],
    queryFn: () => tenantsApi.listTenants(1, 100),
    enabled: isActive,
  });

  const filteredClients = useMemo(() => {
    const clients = data?.data ?? [];
    if (tenantFilter === 'all') return clients;
    return clients.filter((c) => c.tenantId === tenantFilter);
  }, [data?.data, tenantFilter]);

  const isClientFiltered = tenantFilter !== 'all';
  const computedTotalPages = isClientFiltered
    ? Math.max(1, Math.ceil(filteredClients.length / PAGE_SIZE))
    : (data?.pagination?.totalPages ?? 1);

  const safePage = page > computedTotalPages ? 1 : page;
  const displayClients = isClientFiltered
    ? filteredClients.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
    : filteredClients;

  const columns: DataTableColumn<PlatformClient>[] = [
    {
      header: 'Name',
      accessor: 'name',
      cell: (row) => (
        <button
          type="button"
          className="font-medium hover:underline"
          onClick={() => navigate(`/admin/clients/${row.id}?tenantId=${row.tenantId}`)}
        >
          {row.name}
        </button>
      ),
    },
    {
      header: 'Type',
      accessor: 'type',
      cell: (row) => (
        <Badge className={TYPE_BADGE_MAP[row.type] ?? ''}>
          {row.type}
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
      <DataTable<PlatformClient>
        columns={columns}
        data={[...displayClients]}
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
        emptyMessage="No clients found."
      />
    </div>
  );
}
