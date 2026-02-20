import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { RoleForm } from '@/components/forms/role-form';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { rolesApi } from '@/services/roles-api';

/** Page for creating a new role. */
export function RoleCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const createMutation = useMutation({
    mutationFn: (data: { name: string; description: string }) => rolesApi.createRole(data),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['roles'] });
      toast.success('Role created');
      navigate(`/admin/roles/${result.data.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create role');
    },
  });

  async function handleSubmit(values: { name: string; description: string }) {
    await createMutation.mutateAsync(values);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Role"
        description="Define a new role."
        action={
          <Button variant="outline" onClick={() => navigate('/admin/roles')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />
      <Card>
        <CardContent className="pt-6">
          <RoleForm onSubmit={handleSubmit} />
        </CardContent>
      </Card>
    </div>
  );
}
