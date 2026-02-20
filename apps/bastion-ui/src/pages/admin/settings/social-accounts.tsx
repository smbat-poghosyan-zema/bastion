import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link2, Link2Off, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import type { LinkedSocialAccount, SocialProvider } from '@bastion/auth-types';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { authApi } from '@/services/auth-api';

/** Human-readable labels for social providers. */
const PROVIDER_LABELS: Record<SocialProvider, string> = {
  google: 'Google',
};

/** SVG icon for Google (small inline version). */
function GoogleIcon() {
  return (
    <svg className="size-5" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

/** Map of provider to icon component. */
const PROVIDER_ICONS: Record<SocialProvider, () => React.ReactNode> = {
  google: GoogleIcon,
};

/**
 * Format a date string for display.
 *
 * @param dateValue - ISO date string or Date
 * @returns Formatted date string
 */
function formatDate(dateValue: string | Date): string {
  const date = typeof dateValue === 'string' ? new Date(dateValue) : dateValue;
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

/** Connected social accounts settings page. */
export function SocialAccountsPage() {
  const queryClient = useQueryClient();
  const [unlinkingId, setUnlinkingId] = useState<string | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['social', 'accounts'],
    queryFn: () => authApi.listSocialAccounts(),
  });

  /**
   * Handle unlinking a social account.
   *
   * @param account - The account to unlink
   */
  async function handleUnlink(account: LinkedSocialAccount) {
    setUnlinkingId(account.id);
    try {
      await authApi.unlinkSocialAccount(account.id);
      await queryClient.invalidateQueries({ queryKey: ['social', 'accounts'] });
      toast.success(`${PROVIDER_LABELS[account.provider]} account disconnected`);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to disconnect account';
      toast.error(message);
    } finally {
      setUnlinkingId(null);
    }
  }

  /**
   * Handle connecting a new social provider.
   *
   * @param provider - The social provider to connect
   */
  async function handleConnect(provider: SocialProvider) {
    try {
      const { redirectUrl } = await authApi.socialAuthorize({ provider });
      window.location.href = redirectUrl;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start connection';
      toast.error(message);
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  const accounts = data?.accounts ?? [];
  const linkedProviders = new Set(accounts.map((a) => a.provider));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Connected Accounts"
        description="Manage your linked social sign-in providers."
      />

      {/* Linked accounts */}
      {accounts.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Link2 className="size-5 text-green-600" />
              Linked accounts
            </CardTitle>
            <CardDescription>
              These social accounts are connected to your profile for sign-in.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {accounts.map((account) => {
              const Icon = PROVIDER_ICONS[account.provider];
              return (
                <div
                  key={account.id}
                  className="flex items-center justify-between rounded-lg border p-4"
                  data-testid={`linked-account-${account.provider}`}
                >
                  <div className="flex items-center gap-3">
                    <Icon />
                    <div>
                      <p className="font-medium">{PROVIDER_LABELS[account.provider]}</p>
                      {account.providerEmail && (
                        <p className="text-sm text-muted-foreground">{account.providerEmail}</p>
                      )}
                      <p className="text-xs text-muted-foreground">
                        Connected {formatDate(account.createdAt)}
                        {account.lastUsedAt && ` · Last used ${formatDate(account.lastUsedAt)}`}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge className="bg-green-600 hover:bg-green-600">Connected</Badge>
                    <ConfirmDialog
                      trigger={
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={unlinkingId === account.id}
                          data-testid={`unlink-${account.provider}`}
                        >
                          {unlinkingId === account.id ? (
                            <Loader2 className="size-4 animate-spin" />
                          ) : (
                            <Link2Off className="size-4" />
                          )}
                          Disconnect
                        </Button>
                      }
                      title={`Disconnect ${PROVIDER_LABELS[account.provider]}?`}
                      description={`You will no longer be able to sign in with your ${PROVIDER_LABELS[account.provider]} account. Make sure you have another sign-in method set up.`}
                      onConfirm={() => void handleUnlink(account)}
                      variant="destructive"
                    />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>
      )}

      {/* Available providers to connect */}
      {!linkedProviders.has('google') && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Link2Off className="size-5 text-muted-foreground" />
              Available providers
            </CardTitle>
            <CardDescription>
              Connect a social account for faster sign-in.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              variant="outline"
              className="w-full justify-start gap-3"
              onClick={() => void handleConnect('google')}
              data-testid="connect-google"
            >
              <GoogleIcon />
              Connect Google account
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Empty state */}
      {accounts.length === 0 && linkedProviders.has('google') === false && (
        <p className="text-center text-sm text-muted-foreground">
          No social accounts are connected yet.
        </p>
      )}
    </div>
  );
}
