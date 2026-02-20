import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PageHeader } from '@/components/shared/page-header';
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
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { rolesApi } from '@/services/roles-api';

/** Role detail page with permission management. */
export function RoleDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const roleQuery = useQuery({
    queryKey: ['role', id],
    queryFn: () => rolesApi.getRole(id!),
    enabled: Boolean(id),
  });

  const deleteMutation = useMutation({
    mutationFn: () => rolesApi.deleteRole(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast.success('Role deleted');
      navigate('/admin/roles');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete role');
    },
  });

  if (roleQuery.isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!roleQuery.data) {
    return (
      <div className="py-12 text-center text-muted-foreground">Role not found.</div>
    );
  }

  const role = roleQuery.data.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={role.name}
        description={role.description || 'No description'}
        action={
          <Button variant="outline" onClick={() => navigate('/admin/roles')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Role Details</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted-foreground">Name</p>
              <p className="font-medium">{role.name}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Description</p>
              <p className="font-medium">{role.description || '—'}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">System role</p>
              <p className="font-medium">{role.isSystem ? 'Yes' : 'No'}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">ID</p>
              <p className="font-mono text-sm">{role.id}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Permissions section */}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Permissions</CardTitle>
          <AddPermissionDialog />
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            Permissions management coming soon. Use the button above to create new permissions.
          </p>
        </CardContent>
      </Card>

      <Separator />

      <div>
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <Trash2 className="size-4" />
              Delete role
            </Button>
          }
          title="Delete role?"
          description={`This action cannot be undone. The "${role.name}" role will be permanently removed.`}
          onConfirm={() => deleteMutation.mutate()}
          variant="destructive"
        />
      </div>
    </div>
  );
}

/** Dialog for adding a new permission. */
function AddPermissionDialog() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [resource, setResource] = useState('');
  const [action, setAction] = useState('');

  const createPermission = useMutation({
    mutationFn: () => rolesApi.createPermission({ name, description, resource, action }),
    onSuccess: () => {
      toast.success('Permission created');
      setOpen(false);
      setName('');
      setDescription('');
      setResource('');
      setAction('');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create permission');
    },
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button size="sm">
          <Plus className="size-4" />
          Add Permission
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add Permission</DialogTitle>
          <DialogDescription>Create a new permission for this role.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div>
            <Label htmlFor="perm-name">Name</Label>
            <Input id="perm-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="users:read" />
          </div>
          <div>
            <Label htmlFor="perm-description">Description</Label>
            <Input id="perm-description" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Read user data" />
          </div>
          <div>
            <Label htmlFor="perm-resource">Resource</Label>
            <Input id="perm-resource" value={resource} onChange={(e) => setResource(e.target.value)} placeholder="users" />
          </div>
          <div>
            <Label>Action</Label>
            <Select value={action} onValueChange={setAction}>
              <SelectTrigger>
                <SelectValue placeholder="Select action" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="read">Read</SelectItem>
                <SelectItem value="write">Write</SelectItem>
                <SelectItem value="delete">Delete</SelectItem>
                <SelectItem value="manage">Manage</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button
            onClick={() => createPermission.mutate()}
            disabled={!name || !resource || !action || createPermission.isPending}
          >
            {createPermission.isPending && <Loader2 className="animate-spin" />}
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
