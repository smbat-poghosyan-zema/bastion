import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, MoreHorizontal, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { AllTenantsUsersTab } from './all-tenants-users-tab';

import type { DataTableColumn } from '@/components/shared/data-table';
import type { User } from '@bastion/auth-types';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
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
import { usersApi } from '@/services/users-api';

const STATUS_BADGE_MAP: Record<User['status'], string> = {
  active: 'bg-green-600 hover:bg-green-600 text-white',
  inactive: 'bg-yellow-500 hover:bg-yellow-500 text-white',
  suspended: 'bg-destructive hover:bg-destructive text-destructive-foreground',
  deleted: 'bg-muted hover:bg-muted text-muted-foreground',
};

/** Formats a Date for table display. */
function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Returns initials from a display name. */
function getInitials(name: string): string {
  return name
    .split(' ')
    .map((part) => part[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

/** Admin users list page with DataTable, pagination, and actions. */
export function UsersListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { isPlatformAdmin } = usePermissions();
  const [searchParams] = useSearchParams();

  const initialTab = searchParams.get('view') === 'all-tenants' ? 'all-tenants' : 'current-tenant';
  const [activeTab, setActiveTab] = useState(initialTab);
  const [page, setPage] = useState(1);

  const { data, isLoading } = useQuery({
    queryKey: ['users', page],
    queryFn: () => usersApi.listUsers(page, 20),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => usersApi.deleteUser(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('User deleted');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete user');
    },
  });

  const columns: DataTableColumn<User>[] = [
    {
      header: 'Display Name',
      accessor: 'displayName',
      cell: (row) => (
        <div className="flex items-center gap-2">
          <Avatar className="size-8">
            <AvatarImage src={row.avatarUrl ?? undefined} alt={row.displayName} />
            <AvatarFallback className="text-xs">{getInitials(row.displayName)}</AvatarFallback>
          </Avatar>
          <span className="font-medium">{row.displayName}</span>
        </div>
      ),
    },
    { header: 'Email', accessor: 'email' },
    {
      header: 'Status',
      accessor: 'status',
      cell: (row) => (
        <Badge className={STATUS_BADGE_MAP[row.status]}>
          {row.status}
        </Badge>
      ),
    },
    {
      header: 'Email Verified',
      accessor: 'emailVerified',
      cell: (row) =>
        row.emailVerified ? (
          <Check className="size-4 text-green-600" />
        ) : (
          <X className="size-4 text-muted-foreground" />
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
            <DropdownMenuItem onClick={() => navigate(`/admin/users/${row.id}`)}>
              View
            </DropdownMenuItem>
            <ConfirmDialog
              trigger={
                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive">
                  Delete
                </DropdownMenuItem>
              }
              title="Delete user?"
              description="This action cannot be undone. The user will be permanently removed."
              onConfirm={() => deleteMutation.mutate(row.id)}
              variant="destructive"
            />
          </DropdownMenuContent>
        </DropdownMenu>
      ),
    },
  ];

  const currentTenantContent = (
    <DataTable<User>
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
      emptyMessage="No users found."
    />
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Users"
        description="Manage users in your tenant."
        action={
          <Button onClick={() => navigate('/admin/users/new')}>Create User</Button>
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
            <AllTenantsUsersTab isActive={activeTab === 'all-tenants'} />
          </TabsContent>
        </Tabs>
      ) : (
        currentTenantContent
      )}
    </div>
  );
}
