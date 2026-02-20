import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { AllTenantsClientsTab } from './all-tenants-clients-tab';

import type { DataTableColumn } from '@/components/shared/data-table';
import type { ClientApp } from '@bastion/auth-types';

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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { usePermissions } from '@/hooks/use-permissions';
import { clientsApi } from '@/services/clients-api';

const TYPE_BADGE_MAP: Record<ClientApp['type'], string> = {
  web: 'bg-blue-500 hover:bg-blue-500 text-white',
  spa: 'bg-green-600 hover:bg-green-600 text-white',
  mobile: 'bg-purple-600 hover:bg-purple-600 text-white',
  service: 'bg-amber-600 hover:bg-amber-600 text-white',
};

/** Formats a Date for table display. */
function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Admin clients list page with DataTable. */
export function ClientsListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isPlatformAdmin } = usePermissions();
  const [searchParams] = useSearchParams();

  const initialTab = searchParams.get('view') === 'all-tenants' ? 'all-tenants' : 'current-tenant';
  const [activeTab, setActiveTab] = useState(initialTab);

  const { data, isLoading } = useQuery({
    queryKey: ['clients'],
    queryFn: () => clientsApi.listClients(),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => clientsApi.deleteClient(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Client deleted');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete client');
    },
  });

  const columns: DataTableColumn<ClientApp>[] = [
    { header: 'Name', accessor: 'name' },
    {
      header: 'Type',
      accessor: 'type',
      cell: (row) => (
        <Badge className={TYPE_BADGE_MAP[row.type]}>{row.type}</Badge>
      ),
    },
    {
      header: 'Redirect URIs',
      accessor: 'redirectUris',
      cell: (row) => (
        <span className="text-muted-foreground">
          {row.redirectUris?.length ?? 0} URI{(row.redirectUris?.length ?? 0) !== 1 ? 's' : ''}
        </span>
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
            <DropdownMenuItem onClick={() => navigate(`/admin/clients/${row.id}`)}>
              View
            </DropdownMenuItem>
            <ConfirmDialog
              trigger={
                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive">
                  Delete
                </DropdownMenuItem>
              }
              title="Delete client?"
              description="This action cannot be undone. The client application will be permanently removed."
              onConfirm={() => deleteMutation.mutate(row.id)}
              variant="destructive"
            />
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const currentTenantContent = (
    <DataTable<ClientApp>
      columns={columns}
      data={[...(data?.data ?? [])]}
      isLoading={isLoading}
      emptyMessage="No clients found."
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Client Applications"
        description="Manage OAuth client applications."
        action={
          <Button onClick={() => navigate('/admin/clients/new')}>Create Client</Button>
        }
      />
      {isPlatformAdmin ? (
        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList>
            <TabsTrigger value="current-tenant">Current Tenant</TabsTrigger>
            <TabsTrigger value="all-tenants">All Tenants</TabsTrigger>
          </TabsList>
          <TabsContent value="current-tenant">
            {currentTenantContent}
          </TabsContent>
          <TabsContent value="all-tenants">
            <AllTenantsClientsTab isActive={activeTab === 'all-tenants'} />
          </TabsContent>
        </Tabs>
      ) : (
        currentTenantContent
      )}
    </div>
  );
}
