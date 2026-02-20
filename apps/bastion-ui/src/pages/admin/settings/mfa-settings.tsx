import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ClipboardCopy, Loader2, Shield, ShieldOff } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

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
import { mfaApi } from '@/services/mfa-api';

/** MFA settings page for managing TOTP and backup codes. */
export function MfaSettingsPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [isDisabling, setIsDisabling] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [newBackupCodes, setNewBackupCodes] = useState<string[] | null>(null);

  const { data: status, isLoading } = useQuery({
    queryKey: ['mfa', 'status'],
    queryFn: () => mfaApi.getStatus(),
  });

  async function handleDisableTOTP() {
    setIsDisabling(true);
    try {
      await mfaApi.disableTOTP();
      await queryClient.invalidateQueries({ queryKey: ['mfa', 'status'] });
      toast.success('TOTP has been disabled');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to disable TOTP';
      toast.error(message);
    } finally {
      setIsDisabling(false);
    }
  }

  async function handleRegenerateCodes() {
    setIsRegenerating(true);
    try {
      const result = await mfaApi.generateBackupCodes();
      setNewBackupCodes(result.codes);
      await queryClient.invalidateQueries({ queryKey: ['mfa', 'status'] });
      toast.success('Backup codes regenerated');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to generate backup codes';
      toast.error(message);
    } finally {
      setIsRegenerating(false);
    }
  }

  async function handleCopyCodes() {
    if (!newBackupCodes) return;
    try {
      await navigator.clipboard.writeText(newBackupCodes.join('\n'));
      toast.success('Backup codes copied to clipboard');
    } catch {
      toast.error('Failed to copy codes');
    }
  }

  if (isLoading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="MFA Settings" description="Manage your multi-factor authentication." />

      {/* TOTP Section */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2">
                {status?.totpEnabled ? (
                  <Shield className="size-5 text-green-600" />
                ) : (
                  <ShieldOff className="size-5 text-muted-foreground" />
                )}
                Authenticator app (TOTP)
              </CardTitle>
              <CardDescription>
                {status?.totpEnabled
                  ? 'Your account is protected with an authenticator app.'
                  : 'Add an extra layer of security to your account.'}
              </CardDescription>
            </div>
            {status?.totpEnabled && <Badge className="bg-green-600 hover:bg-green-600">Enabled</Badge>}
          </div>
        </CardHeader>
        <CardContent>
          {status?.totpEnabled ? (
            <ConfirmDialog
              trigger={
                <Button variant="destructive" disabled={isDisabling}>
                  {isDisabling && <Loader2 className="animate-spin" />}
                  Disable TOTP
                </Button>
              }
              title="Disable two-factor authentication?"
              description="Are you sure? This will make your account less secure. You will need to set it up again if you want to re-enable it."
              onConfirm={handleDisableTOTP}
              variant="destructive"
            />
          ) : (
            <Button onClick={() => navigate('/mfa/enroll')}>Enable TOTP</Button>
          )}
        </CardContent>
      </Card>

      {/* Backup Codes Section */}
      {status?.totpEnabled && (
        <Card>
          <CardHeader>
            <CardTitle>Backup codes</CardTitle>
            <CardDescription>
              {status.backupCodesEnabled
                ? `${status.backupCodesRemaining} backup code${status.backupCodesRemaining === 1 ? '' : 's'} remaining.`
                : 'No backup codes generated yet.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {newBackupCodes && (
              <>
                <div className="flex items-start gap-2 rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-3">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0 text-yellow-600" />
                  <p className="text-sm text-yellow-600">
                    Save these codes in a safe place. You won&apos;t be able to see them again.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {newBackupCodes.map((code) => (
                    <code
                      key={code}
                      className="rounded border border-border bg-muted px-2 py-1 text-center font-mono text-sm"
                    >
                      {code}
                    </code>
                  ))}
                </div>
                <Button variant="outline" className="w-full" onClick={handleCopyCodes}>
                  <ClipboardCopy className="size-4" />
                  Copy all codes
                </Button>
              </>
            )}

            <ConfirmDialog
              trigger={
                <Button variant="outline" disabled={isRegenerating}>
                  {isRegenerating && <Loader2 className="animate-spin" />}
                  {status.backupCodesEnabled ? 'Regenerate backup codes' : 'Generate backup codes'}
                </Button>
              }
              title="Regenerate backup codes?"
              description="This will invalidate all existing backup codes and generate new ones. Make sure to save the new codes."
              onConfirm={handleRegenerateCodes}
            />
          </CardContent>
        </Card>
      )}
    </div>
  );
}
