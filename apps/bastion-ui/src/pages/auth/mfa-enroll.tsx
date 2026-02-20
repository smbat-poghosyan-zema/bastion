import { AlertTriangle, Check, ClipboardCopy, Loader2 } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';

import { MfaTotpForm } from '@/components/forms/mfa-totp-form';
import { Button } from '@/components/ui/button';
import {
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card';
import { useAuth } from '@/hooks/use-auth';
import { mfaApi } from '@/services/mfa-api';

type EnrollStep = 1 | 2 | 3;

const STEP_LABELS = ['Set up authenticator', 'Verify setup', 'Backup codes'] as const;

/** Format a base32 secret into groups of 4 for readability. */
function formatSecret(secret: string): string {
  return secret.replace(/(.{4})/g, '$1 ').trim();
}

/** MFA enrollment page with multi-step wizard. */
export function MfaEnrollPage() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [step, setStep] = useState<EnrollStep>(1);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  // Step 1 state
  const [enrollData, setEnrollData] = useState<{
    secret: string;
    uri: string;
    enrollmentToken: string;
  } | null>(null);
  const [enrollError, setEnrollError] = useState<string | undefined>();

  // Step 3 state
  const [backupCodes, setBackupCodes] = useState<string[]>([]);

  const enrollTotp = useCallback(async () => {
    if (!user?.email) return;
    setIsLoading(true);
    setEnrollError(undefined);

    try {
      const data = await mfaApi.enrollTOTP({ accountName: user.email });
      setEnrollData(data);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to start TOTP enrollment';
      setEnrollError(message);
    } finally {
      setIsLoading(false);
    }
  }, [user?.email]);

  useEffect(() => {
    if (step === 1) {
      void enrollTotp();
    }
  }, [step, enrollTotp]);

  async function handleVerify(code: string) {
    if (!enrollData) return;
    setError(undefined);
    setIsLoading(true);

    try {
      await mfaApi.verifyTOTPEnrollment({
        enrollmentToken: enrollData.enrollmentToken,
        code,
      });
      // Generate backup codes after successful enrollment
      const codesResult = await mfaApi.generateBackupCodes();
      setBackupCodes(codesResult.codes);
      setStep(3);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Verification failed';
      setError(message);
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCopyCodes() {
    try {
      await navigator.clipboard.writeText(backupCodes.join('\n'));
      toast.success('Backup codes copied to clipboard');
    } catch {
      toast.error('Failed to copy codes');
    }
  }

  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>{STEP_LABELS[step - 1]}</CardTitle>
        <CardDescription>Step {step} of 3</CardDescription>
      </CardHeader>
      <CardContent>
        {/* Progress indicator */}
        <div className="mb-6 flex items-center justify-center gap-2">
          {STEP_LABELS.map((label, index) => (
            <div key={label} className="flex items-center gap-2">
              <div
                className={`flex size-8 items-center justify-center rounded-full text-sm font-medium ${
                  index + 1 < step
                    ? 'bg-primary text-primary-foreground'
                    : index + 1 === step
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                {index + 1 < step ? <Check className="size-4" /> : index + 1}
              </div>
              {index < STEP_LABELS.length - 1 && (
                <div
                  className={`h-0.5 w-8 ${
                    index + 1 < step ? 'bg-primary' : 'bg-muted'
                  }`}
                />
              )}
            </div>
          ))}
        </div>

        {/* Step 1: Show QR code */}
        {step === 1 && (
          <div className="space-y-4">
            {isLoading && (
              <div className="flex justify-center py-8">
                <Loader2 className="size-8 animate-spin text-muted-foreground" />
              </div>
            )}

            {enrollError && (
              <p className="text-center text-sm text-destructive">{enrollError}</p>
            )}

            {enrollData && !isLoading && (
              <>
                <p className="text-center text-sm text-muted-foreground">
                  Scan this QR code with your authenticator app
                </p>
                <div className="flex justify-center rounded-lg bg-white p-4">
                  <QRCodeSVG value={enrollData.uri} size={200} />
                </div>
                <div className="space-y-2 rounded-lg border border-border p-3">
                  <p className="text-xs text-muted-foreground">
                    Can&apos;t scan? Enter this code manually:
                  </p>
                  <code className="block break-all text-center font-mono text-sm">
                    {formatSecret(enrollData.secret)}
                  </code>
                </div>
                <Button className="w-full" onClick={() => setStep(2)}>
                  Next
                </Button>
              </>
            )}
          </div>
        )}

        {/* Step 2: Verify TOTP code */}
        {step === 2 && (
          <div className="space-y-4">
            <p className="text-center text-sm text-muted-foreground">
              Enter the 6-digit code from your authenticator app
            </p>
            <MfaTotpForm onSubmit={handleVerify} isLoading={isLoading} error={error} />
          </div>
        )}

        {/* Step 3: Backup codes */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="flex items-start gap-2 rounded-lg border border-yellow-500/50 bg-yellow-500/10 p-3">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-yellow-600" />
              <p className="text-sm text-yellow-600">
                Save these codes in a safe place. You won&apos;t be able to see them again.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2">
              {backupCodes.map((code) => (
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

            <Button className="w-full" onClick={() => navigate('/admin/settings/mfa')}>
              Done
            </Button>
          </div>
        )}
      </CardContent>
    </>
  );
}
