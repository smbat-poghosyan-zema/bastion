import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Check, Copy } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import type { AdminCreateClientRequest, ClientApp } from '@bastion/auth-types';

import { ClientForm } from '@/components/forms/client-form';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { clientsApi } from '@/services/clients-api';

/** Page for creating a new OAuth client. */
export function ClientCreatePage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [createdClient, setCreatedClient] = useState<ClientApp | null>(null);
  const [copied, setCopied] = useState(false);

  const createMutation = useMutation({
    mutationFn: (data: AdminCreateClientRequest) => clientsApi.createClient(data),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Client created');
      setCreatedClient(result.data);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create client');
    },
  });

  async function handleSubmit(values: AdminCreateClientRequest) {
    await createMutation.mutateAsync(values);
  }

  async function handleCopySecret() {
    if (createdClient?.clientSecret) {
      await navigator.clipboard.writeText(createdClient.clientSecret);
      setCopied(true);
      toast.success('Secret copied to clipboard');
      setTimeout(() => setCopied(false), 2000);
    }
  }

  // Show the secret screen after creation
  if (createdClient) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Client Created"
          description="Your client application has been registered."
        />

        {createdClient.clientSecret && (
          <Card className="border-amber-300 dark:border-amber-800">
            <CardHeader>
              <CardTitle className="text-base text-amber-700 dark:text-amber-400">
                Client Secret
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <p className="text-sm text-amber-700 dark:text-amber-400">
                Save this secret — it won&apos;t be shown again.
              </p>
              <div className="flex gap-2">
                <Input
                  readOnly
                  value={createdClient.clientSecret}
                  className="font-mono text-sm"
                />
                <Button variant="outline" size="icon" onClick={handleCopySecret}>
                  {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
                </Button>
              </div>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle className="text-base">Client Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <p className="text-sm text-muted-foreground">Client ID</p>
                <p className="font-mono text-sm">{createdClient.id}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Name</p>
                <p className="font-medium">{createdClient.name}</p>
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Type</p>
                <p className="font-medium">{createdClient.type}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Button onClick={() => navigate(`/admin/clients/${createdClient.id}`)}>
          Go to Client Details
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Client"
        description="Register a new OAuth client application."
        action={
          <Button variant="outline" onClick={() => navigate('/admin/clients')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />
      <Card>
        <CardContent className="pt-6">
          <ClientForm onSubmit={handleSubmit} />
        </CardContent>
      </Card>
    </div>
  );
}
