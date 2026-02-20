import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy, Loader2, Trash2 } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';

import type { AdminUpdateTenantRequest } from '@bastion/auth-types';

import { TenantEditForm } from '@/components/forms/tenant-edit-form';
import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { tenantsApi } from '@/services/tenants-api';

const SDK_INSTALL_SNIPPET = 'npm install @bastion/auth-sdk';

const SDK_INIT_SNIPPET = `import { BastionClient } from '@bastion/auth-sdk';

const bastion = new BastionClient({
  tenantId: 'YOUR_TENANT_ID',
  endpoint: 'https://auth.example.com',
});`;

const SDK_AUTH_SNIPPET = `// Sign in a user
const tokens = await bastion.signIn({
  email: 'user@example.com',
  password: 'secure-password',
});

// Verify a token
const claims = await bastion.verifyToken(tokens.accessToken);`;

/** Tenant detail page with edit form, delete, and integration guide tabs. */
export function TenantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const tenantQuery = useQuery({
    queryKey: ['tenant', id],
    queryFn: () => tenantsApi.getTenant(id!),
    enabled: Boolean(id),
  });

  const updateMutation = useMutation({
    mutationFn: (data: AdminUpdateTenantRequest) => tenantsApi.updateTenant(id!, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant', id] });
      queryClient.invalidateQueries({ queryKey: ['tenants'] });
      toast.success('Tenant updated');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to update tenant');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: () => tenantsApi.deleteTenant(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tenant', id] });
      toast.success('Tenant deleted');
      navigate('/admin/tenants');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete tenant');
    },
  });

  async function handleUpdate(values: AdminUpdateTenantRequest) {
    await updateMutation.mutateAsync(values);
  }

  if (tenantQuery.isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!tenantQuery.data) {
    return (
      <div className="py-12 text-center text-muted-foreground">Tenant not found.</div>
    );
  }

  const tenant = tenantQuery.data.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={tenant.name}
        description={tenant.slug}
        action={
          <Button variant="outline" onClick={() => navigate('/admin/tenants')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />

      <Tabs defaultValue="details">
        <TabsList>
          <TabsTrigger value="details">Details</TabsTrigger>
          <TabsTrigger value="integration">Integration Guide</TabsTrigger>
        </TabsList>

        <TabsContent value="details">
          <Card>
            <CardContent className="pt-6">
              <TenantEditForm tenant={tenant} onSubmit={handleUpdate} />
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="integration">
          <IntegrationGuideTab tenantId={tenant.id} />
        </TabsContent>
      </Tabs>

      <Separator />

      <div>
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <Trash2 className="size-4" />
              Delete tenant
            </Button>
          }
          title="Delete tenant?"
          description="This action cannot be undone. The tenant and all associated data will be permanently removed."
          onConfirm={() => deleteMutation.mutate()}
          variant="destructive"
        />
      </div>
    </div>
  );
}

/** Copy-to-clipboard button for inline use. */
function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(async () => {
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [text]);

  return (
    <Button variant="ghost" size="icon" className="size-7" onClick={handleCopy}>
      {copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
    </Button>
  );
}

/** Integration Guide tab with tenant ID copy and SDK quick start steps. */
function IntegrationGuideTab({ tenantId }: { tenantId: string }) {
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Tenant ID</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <code className="rounded bg-muted px-3 py-2 font-mono text-sm">{tenantId}</code>
            <CopyButton text={tenantId} />
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Quick Start</CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          <div>
            <h4 className="mb-2 text-sm font-semibold">1. Install the SDK</h4>
            <div className="relative">
              <pre className="overflow-x-auto rounded bg-muted p-4 font-mono text-sm">
                {SDK_INSTALL_SNIPPET}
              </pre>
              <div className="absolute right-2 top-2">
                <CopyButton text={SDK_INSTALL_SNIPPET} />
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-2 text-sm font-semibold">2. Initialize the client</h4>
            <div className="relative">
              <pre className="overflow-x-auto rounded bg-muted p-4 font-mono text-sm">
                {SDK_INIT_SNIPPET.replace('YOUR_TENANT_ID', tenantId)}
              </pre>
              <div className="absolute right-2 top-2">
                <CopyButton text={SDK_INIT_SNIPPET.replace('YOUR_TENANT_ID', tenantId)} />
              </div>
            </div>
          </div>

          <div>
            <h4 className="mb-2 text-sm font-semibold">3. Authenticate users</h4>
            <div className="relative">
              <pre className="overflow-x-auto rounded bg-muted p-4 font-mono text-sm">
                {SDK_AUTH_SNIPPET}
              </pre>
              <div className="absolute right-2 top-2">
                <CopyButton text={SDK_AUTH_SNIPPET} />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
