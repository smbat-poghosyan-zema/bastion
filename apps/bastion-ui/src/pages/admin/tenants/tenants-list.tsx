import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import type { DataTableColumn } from '@/components/shared/data-table';
import type { Tenant } from '@bastion/auth-types';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { tenantsApi } from '@/services/tenants-api';
import { useTenantStore } from '@/stores/tenant-store';

const PLAN_BADGE_MAP: Record<Tenant['plan'], string> = {
  free: 'bg-muted hover:bg-muted text-muted-foreground',
  starter: 'bg-blue-500 hover:bg-blue-500 text-white',
  pro: 'bg-purple-600 hover:bg-purple-600 text-white',
  enterprise: 'bg-amber-600 hover:bg-amber-600 text-white',
};

/** Formats a Date for display. */
function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Admin tenants list page with DataTable and pagination. */
export function TenantsListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const currentTenantId = useTenantStore((s) => s.currentTenantId);

  const { data, isLoading } = useQuery({
    queryKey: ['tenants', page],
    queryFn: () => tenantsApi.listTenants(page, 20),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => tenantsApi.deleteTenant(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      toast.success('Tenant deleted');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete tenant');
    },
  });

  const columns: DataTableColumn<Tenant>[] = [
    {
      header: 'Name',
      accessor: 'name',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <span className="font-medium">{row.name}</span>
          {row.id === currentTenantId && (
            <Badge variant="outline" className="text-xs">
              Current
            </Badge>
          )}
        </div>
      ),
    },
    {
      header: 'Tenant ID',
      accessor: 'id',
      cell: (row) => <span className="font-mono text-xs text-muted-foreground">{row.id}</span>,
    },
    { header: 'Slug', accessor: 'slug' },
    {
      header: 'Plan',
      accessor: 'plan',
      cell: (row) => (
        <Badge className={PLAN_BADGE_MAP[row.plan]}>{row.plan}</Badge>
      ),
    },
    {
      header: 'Created',
      accessor: 'createdAt',
      cell: (row) => formatDate(row.createdAt),
    },
    {
      header: 'Actions',
      accessor: () => null,
      cell: (row) => (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8">
              <MoreHorizontal className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => navigate(`/admin/tenants/${row.id}`)}>
              View
            </DropdownMenuItem>
            <ConfirmDialog
              trigger={
                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive">
                  Delete
                </DropdownMenuItem>
              }
              title="Delete tenant?"
              description="This action cannot be undone. The tenant and all associated data will be permanently removed."
              onConfirm={() => deleteMutation.mutate(row.id)}
              variant="destructive"
            />
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Tenants"
        description="Manage tenants in the platform."
        action={
          <Button onClick={() => navigate('/admin/tenants/new')}>Create Tenant</Button>
        }
      />
      <DataTable<Tenant>
        columns={columns}
        data={[...(data?.data ?? [])]}
        isLoading={isLoading}
        {...(data?.pagination
          ? {
              pagination: {
                page: data.pagination.page,
                totalPages: data.pagination.totalPages,
                onPageChange: setPage,
              },
            }
          : {})}
        emptyMessage="No tenants found."
      />
    </div>
  );
}
