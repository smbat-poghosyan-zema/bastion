import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Crown } from 'lucide-react';
import { toast } from 'sonner';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { RequirePermission } from '@/components/shared/require-permission';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { usePermissions } from '@/hooks/use-permissions';
import { usersApi } from '@/services/users-api';

interface PlatformAdminSectionProps {
  readonly userId: string;
  readonly isPlatformAdmin: boolean;
}

/** Platform admin promote/demote controls for the user detail page. */
export function PlatformAdminSection({ userId, isPlatformAdmin }: PlatformAdminSectionProps) {
  const queryClient = useQueryClient();
  const { userId: currentUserId } = usePermissions();
  const isSelf = userId === currentUserId;

  const promoteMutation = useMutation({
    mutationFn: (id: string) => usersApi.promoteToPlatformAdmin(id),
    onSuccess: () => {
      toast.success('User promoted to platform admin');
      void queryClient.invalidateQueries({ queryKey: ['user', userId] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to promote user');
    },
  });

  const demoteMutation = useMutation({
    mutationFn: (id: string) => usersApi.demotePlatformAdmin(id),
    onSuccess: () => {
      toast.success('User demoted from platform admin');
      void queryClient.invalidateQueries({ queryKey: ['user', userId] });
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to demote user');
    },
  });

  return (
    <RequirePermission check={(p) => p.canManageTenants}>
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Crown className="size-4" />
            Platform Admin Status
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isPlatformAdmin ? (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <Badge variant="default" className="bg-amber-500">
                  Platform Admin
                </Badge>
                <span className="text-sm text-muted-foreground">
                  This user has platform-wide administrative access.
                </span>
              </div>
              {isSelf ? (
                <p className="text-sm text-muted-foreground">
                  You cannot change your own platform admin status.
                </p>
              ) : (
                <ConfirmDialog
                  trigger={
                    <Button variant="destructive" size="sm">
                      Demote from Platform Admin
                    </Button>
                  }
                  title="Demote Platform Admin"
                  description="This will revoke platform-wide admin access and terminate all active sessions for this user. They will need to sign in again."
                  onConfirm={() => demoteMutation.mutate(userId)}
                  variant="destructive"
                />
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <span className="text-sm text-muted-foreground">
                This user does not have platform admin access.
              </span>
              {isSelf ? (
                <p className="text-sm text-muted-foreground">
                  You cannot change your own platform admin status.
                </p>
              ) : (
                <ConfirmDialog
                  trigger={
                    <Button variant="default" size="sm">
                      Promote to Platform Admin
                    </Button>
                  }
                  title="Promote to Platform Admin"
                  description="This will grant platform-wide admin access, allowing this user to manage all tenants, view all users and clients, and promote/demote other admins."
                  onConfirm={() => promoteMutation.mutate(userId)}
                />
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </RequirePermission>
  );
}
