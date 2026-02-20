import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Loader2, Trash2 } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import type { ClientApp, SingleItemResponse } from '@bastion/auth-types';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { clientsApi } from '@/services/clients-api';
import { platformApi } from '@/services/platform-api';

const TYPE_BADGE_MAP: Record<ClientApp['type'], string> = {
  web: 'bg-blue-500 hover:bg-blue-500 text-white',
  spa: 'bg-green-600 hover:bg-green-600 text-white',
  mobile: 'bg-purple-600 hover:bg-purple-600 text-white',
  service: 'bg-amber-600 hover:bg-amber-600 text-white',
};

/** Formats a Date for display. */
function formatDate(date: Date | string): string {
  return new Date(date).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Client application detail page. */
export function ClientDetailPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // WHY: When navigating from the "All Tenants" tab the tenantId query param indicates a
  // cross-tenant view, so we use the platform endpoint that doesn't require tenant scoping.
  const isCrossTenant = searchParams.has('tenantId');

  const clientQuery = useQuery<SingleItemResponse<ClientApp>>({
    queryKey: ['client', id, isCrossTenant],
    queryFn: () =>
      isCrossTenant
        ? platformApi.getPlatformClient(id!)
        : clientsApi.getClient(id!),
    enabled: Boolean(id),
  });

  const deleteMutation = useMutation({
    mutationFn: () => clientsApi.deleteClient(id!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Client deleted');
      navigate('/admin/clients');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to delete client');
    },
  });

  if (clientQuery.isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!clientQuery.data) {
    return (
      <div className="py-12 text-center text-muted-foreground">Client not found.</div>
    );
  }

  const client = clientQuery.data.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={client.name}
        description={`${client.type} client`}
        action={
          <Button variant="outline" onClick={() => navigate('/admin/clients')}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>Client Details</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted-foreground">Client ID</p>
              <p className="font-mono text-sm">{client.id}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Name</p>
              <p className="font-medium">{client.name}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Type</p>
              <Badge className={TYPE_BADGE_MAP[client.type]}>{client.type}</Badge>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Created</p>
              <p className="font-medium">{formatDate(client.createdAt)}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Updated</p>
              <p className="font-medium">{formatDate(client.updatedAt)}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Redirect URIs */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Redirect URIs</CardTitle>
        </CardHeader>
        <CardContent>
          {client.redirectUris.length === 0 ? (
            <p className="text-sm text-muted-foreground">No redirect URIs configured.</p>
          ) : (
            <ul className="space-y-1">
              {client.redirectUris.map((uri, i) => (
                <li key={i} className="font-mono text-sm">{uri}</li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Scopes */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Allowed Scopes</CardTitle>
        </CardHeader>
        <CardContent>
          {client.allowedScopes.length === 0 ? (
            <p className="text-sm text-muted-foreground">No scopes configured.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {client.allowedScopes.map((scope) => (
                <Badge key={scope} variant="secondary">{scope}</Badge>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Settings</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-sm text-muted-foreground">Refresh token enabled</p>
              <p className="font-medium">{client.settings.refreshTokenEnabled ? 'Yes' : 'No'}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Access token TTL</p>
              <p className="font-medium">{client.settings.accessTokenTTL}s</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Refresh token TTL</p>
              <p className="font-medium">{client.settings.refreshTokenTTL}s</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">DPoP required</p>
              <p className="font-medium">{client.settings.dpopRequired ? 'Yes' : 'No'}</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">MFA required</p>
              <p className="font-medium">{client.settings.mfaRequired ? 'Yes' : 'No'}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      <Separator />

      <div>
        <ConfirmDialog
          trigger={
            <Button variant="destructive">
              <Trash2 className="size-4" />
              Delete client
            </Button>
          }
          title="Delete client?"
          description="This action cannot be undone. The client application will be permanently removed."
          onConfirm={() => deleteMutation.mutate()}
          variant="destructive"
        />
      </div>
    </div>
  );
}
