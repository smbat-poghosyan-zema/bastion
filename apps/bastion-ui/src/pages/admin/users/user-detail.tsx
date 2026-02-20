import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import type { AdminUpdateUserRequest, Role } from '@bastion/auth-types';

import { UserForm } from '@/components/forms/user-form';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PlatformAdminSection } from '@/pages/admin/users/platform-admin-section';
import { rolesApi } from '@/services/roles-api';
import { usersApi } from '@/services/users-api';

/** User detail page with edit form and role management tabs. */
export function UserDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const userQuery = useQuery({
    queryKey: ['user', id],
    queryFn: () => usersApi.getUser(id!),
    enabled: Boolean(id),
  });

  const updateMutation = useMutation({
    mutationFn: (data: AdminUpdateUserRequest) => usersApi.updateUser(id!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user', id] });
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('User updated');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to update user');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => usersApi.deleteUser(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['users'] });
      toast.success('User deleted');
      navigate('/admin/users');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete user');
    },
  });

  async function handleUpdate(values: AdminUpdateUserRequest) {
    await updateMutation.mutateAsync(values);
  }

  if (userQuery.isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!userQuery.data) {
    return (
      <div className="py-12 text-center text-muted-foreground">User not found.</div>
    );
  }

  const user = userQuery.data.data;
  const isPlatformAdmin = (user as Record<string, unknown>).isPlatformAdmin === true;

  return (
    <div className="space-y-6">
      <PageHeader
        title={user.displayName}
        description={user.email}
        action={
          <Button variant="outline" onClick={() => navigate('/admin/users')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />

      <PlatformAdminSection userId={user.id} isPlatformAdmin={isPlatformAdmin} />

      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="roles">Roles</TabsTrigger>
        </TabsList>

        <TabsContent value="details">
          <Card>
            <CardContent className="pt-6">
              <UserForm mode="edit" user={user} onSubmit={handleUpdate} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="roles">
          <RolesTab userId={id!} />
        </TabsContent>
      </Tabs>

      <Separator />

      <div>
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <Trash2 className="size-4" />
              Delete user
            </Button>
          }
          title="Delete user?"
          description="This action cannot be undone. The user and all associated data will be permanently removed."
          onConfirm={() => deleteMutation.mutate()}
          variant="destructive"
        />
      </div>
    </div>
  );
}

/** Roles management tab for a user. */
function RolesTab({ userId }: { userId: string }) {
  const queryClient = useQueryClient();
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [selectedRoleId, setSelectedRoleId] = useState('');

  const userRolesQuery = useQuery({
    queryKey: ['user', userId, 'roles'],
    queryFn: () => usersApi.getUserRoles(userId),
  });

  const allRolesQuery = useQuery({
    queryKey: ['roles'],
    queryFn: () => rolesApi.listRoles(),
  });

  const assignMutation = useMutation({
    mutationFn: (roleId: string) => usersApi.assignRole(userId, roleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user', userId, 'roles'] });
      toast.success('Role assigned');
      setAssignDialogOpen(false);
      setSelectedRoleId('');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to assign role');
    },
  });

  const removeMutation = useMutation({
    mutationFn: (roleId: string) => usersApi.removeRole(userId, roleId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['user', userId, 'roles'] });
      toast.success('Role removed');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to remove role');
    },
  });

  const userRoles = userRolesQuery.data?.data ?? [];
  const allRoles = allRolesQuery.data?.data ?? [];
  const assignedRoleIds = new Set(userRoles.map((r: Role) => r.id));
  const availableRoles = allRoles.filter((r: Role) => !assignedRoleIds.has(r.id));

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between">
        <CardTitle>Assigned Roles</CardTitle>
        <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" disabled={availableRoles.length === 0}>
              Assign Role
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Assign Role</DialogTitle>
              <DialogDescription>Select a role to assign to this user.</DialogDescription>
            </DialogHeader>
            <Select value={selectedRoleId} onValueChange={setSelectedRoleId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a role" />
              </SelectTrigger>
              <SelectContent>
                {availableRoles.map((role: Role) => (
                  <SelectItem key={role.id} value={role.id}>
                    {role.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DialogFooter>
              <Button
                onClick={() => assignMutation.mutate(selectedRoleId)}
                disabled={!selectedRoleId || assignMutation.isPending}
              >
                {assignMutation.isPending && <Loader2 className="animate-spin" />}
                Assign
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardHeader>
      <CardContent>
        {userRoles.length === 0 ? (
          <p className="text-sm text-muted-foreground">No roles assigned.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Description</TableHead>
                <TableHead className="w-20">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {userRoles.map((role: Role) => (
                <TableRow key={role.id}>
                  <TableCell>
                    <Badge variant="secondary">{role.name}</Badge>
                  </TableCell>
                  <TableCell className="text-muted-foreground">{role.description}</TableCell>
                  <TableCell>
                    <ConfirmDialog
                      trigger={
                        <Button variant="ghost" size="icon" className="size-8">
                          <X className="size-4" />
                        </Button>
                      }
                      title="Remove role?"
                      description={`Remove the "${role.name}" role from this user?`}
                      onConfirm={() => removeMutation.mutate(role.id)}
                      variant="destructive"
                    />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
