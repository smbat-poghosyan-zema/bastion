import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MoreHorizontal } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import type { DataTableColumn } from '@/components/shared/data-table';
import type { Role } from '@bastion/auth-types';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { rolesApi } from '@/services/roles-api';

/** Admin roles list page with DataTable. */
export function RolesListPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ['roles'],
    queryFn: () => rolesApi.listRoles(),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => rolesApi.deleteRole(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast.success('Role deleted');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete role');
    },
  });

  const columns: DataTableColumn<Role>[] = [
    { header: 'Name', accessor: 'name' },
    {
      header: 'Description',
      accessor: 'description',
      cell: (row) => (
        <span className="text-muted-foreground">{row.description || '—'}</span>
      ),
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
            <DropdownMenuItem onClick={() => navigate(`/admin/roles/${row.id}`)}>
              View
            </DropdownMenuItem>
            <ConfirmDialog
              trigger={
                <DropdownMenuItem onSelect={(e) => e.preventDefault()} className="text-destructive">
                  Delete
                </DropdownMenuItem>
              }
              title="Delete role?"
              description={`This action cannot be undone. The "${row.name}" role will be permanently removed.`}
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
        title="Roles"
        description="Manage roles and permissions."
        action={
          <Button onClick={() => navigate('/admin/roles/new')}>Create Role</Button>
        }
      />
      <DataTable<Role>
        columns={columns}
        data={[...(data?.data ?? [])]}
        isLoading={isLoading}
        emptyMessage="No roles found."
      />
    </div>
  );
}
