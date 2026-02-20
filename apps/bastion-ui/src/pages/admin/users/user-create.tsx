import { useMutation } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import type { AdminCreateUserRequest } from '@bastion/auth-types';

import { UserForm } from '@/components/forms/user-form';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { usersApi } from '@/services/users-api';

/** Page for creating a new user. */
export function UserCreatePage() {
  const navigate = useNavigate();

  const createMutation = useMutation({
    mutationFn: (data: AdminCreateUserRequest) => usersApi.createUser(data),
    onSuccess: (result) => {
      toast.success('User created');
      navigate(`/admin/users/${result.data.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create user');
    },
  });

  async function handleSubmit(values: AdminCreateUserRequest) {
    await createMutation.mutateAsync(values);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create User"
        description="Add a new user to your tenant."
        action={
          <Button variant="outline" onClick={() => navigate('/admin/users')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />
      <Card>
        <CardContent className="pt-6">
          <UserForm mode="create" onSubmit={handleSubmit} />
        </CardContent>
      </Card>
    </div>
  );
}
