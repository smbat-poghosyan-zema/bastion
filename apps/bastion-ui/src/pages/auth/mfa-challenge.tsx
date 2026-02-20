import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { MfaBackupCodeForm } from '@/components/forms/mfa-backup-code-form';
import { MfaTotpForm } from '@/components/forms/mfa-totp-form';
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useAuth } from '@/hooks/use-auth';

/** MFA challenge page shown during sign-in when MFA is required. */
export function MfaChallengePage() {
  const navigate = useNavigate();
  const { mfaPending, completeMfa } = useAuth();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  if (!mfaPending) {
    return <Navigate to="/sign-in" replace />;
  }

  async function handleVerify(method: 'totp' | 'backup_code', code: string) {
    setError(undefined);
    setIsLoading(true);

    try {
      await completeMfa(mfaPending!.mfaChallengeToken, method, code);
      navigate('/admin/dashboard');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Verification failed';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }

  const hasTOTP = mfaPending.availableMethods.includes('totp');
  const hasBackupCode = mfaPending.availableMethods.includes('backup_code');

  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>Two-factor authentication</CardTitle>
        <CardDescription>Enter your verification code</CardDescription>
      </CardHeader>
      <CardContent>
        {hasTOTP && hasBackupCode ? (
          <Tabs defaultValue="totp" onValueChange={() => setError(undefined)}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="totp">Authenticator</TabsTrigger>
              <TabsTrigger value="backup_code">Backup code</TabsTrigger>
            </TabsList>
            <TabsContent value="totp">
              <MfaTotpForm
                onSubmit={(code) => handleVerify('totp', code)}
                isLoading={isLoading}
                error={error}
              />
            </TabsContent>
            <TabsContent value="backup_code">
              <MfaBackupCodeForm
                onSubmit={(code) => handleVerify('backup_code', code)}
                isLoading={isLoading}
                error={error}
              />
            </TabsContent>
          </Tabs>
        ) : hasTOTP ? (
          <MfaTotpForm
            onSubmit={(code) => handleVerify('totp', code)}
            isLoading={isLoading}
            error={error}
          />
        ) : (
          <MfaBackupCodeForm
            onSubmit={(code) => handleVerify('backup_code', code)}
            isLoading={isLoading}
            error={error}
          />
        )}
      </CardContent>
    </>
  );
}
