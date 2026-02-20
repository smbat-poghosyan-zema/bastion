import { useMutation } from '@tanstack/react-query';
import { ArrowLeft } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import type { AdminCreateTenantRequest } from '@bastion/auth-types';

import { TenantForm } from '@/components/forms/tenant-form';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { tenantsApi } from '@/services/tenants-api';
import { useTenantStore } from '@/stores/tenant-store';

/** Page for creating a new tenant. */
export function TenantCreatePage() {
  const navigate = useNavigate();

  const createMutation = useMutation({
    mutationFn: (data: AdminCreateTenantRequest) => tenantsApi.createTenant(data),
    onSuccess: (result) => {
      toast.success('Tenant created');
      void useTenantStore.getState().fetchAvailableTenants();
      navigate(`/admin/tenants/${result.data.id}`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create tenant');
    },
  });

  async function handleSubmit(values: AdminCreateTenantRequest) {
    await createMutation.mutateAsync(values);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Tenant"
        description="Add a new tenant to the platform."
        action={
          <Button variant="outline" onClick={() => navigate('/admin/tenants')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />
      <Card>
        <CardContent className="pt-6">
          <TenantForm onSubmit={handleSubmit} />
        </CardContent>
      </Card>
    </div>
  );
}
