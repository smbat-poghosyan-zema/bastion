import { AlertTriangle, Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { copyToClipboard } from './copy-utils';
import { StepNavigation } from './step-navigation';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';


interface StepCredentialsProps {
  tenantId: string | null;
  clientId: string | null;
  clientSecret: string | null;
  onNext: () => void;
  onBack: () => void;
}

/** Step 2: Display tenant/client credentials with copy buttons. */
export function StepCredentials({
  tenantId,
  clientId,
  clientSecret,
  onNext,
  onBack,
}: StepCredentialsProps) {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  async function handleCopy(value: string, field: string) {
    const ok = await copyToClipboard(value);
    if (ok) {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    }
  }

  const credentials = [
    { label: 'Tenant ID', value: tenantId, field: 'tenantId' },
    { label: 'Client ID', value: clientId, field: 'clientId' },
    { label: 'Client Secret', value: clientSecret, field: 'clientSecret' },
  ] as const;

  return (
    <Card data-testid="step-2">
      <CardHeader>
        <CardTitle>Step 2: Your Credentials</CardTitle>
        <CardDescription>
          Save these credentials — you will need them to configure your application.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {clientSecret && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-400">
            The client secret is only shown once. Copy it now.
          </div>
        )}

        {credentials.map(({ label, value, field }) => (
          <div key={field} className="space-y-1">
            <p className="text-sm font-medium text-muted-foreground">{label}</p>
            {value ? (
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md border bg-muted px-3 py-2 font-mono text-sm">
                  {value}
                </code>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => handleCopy(value, field)}
                  data-testid={`copy-${field}`}
                >
                  {copiedField === field ? (
                    <Check className="size-4" />
                  ) : (
                    <Copy className="size-4" />
                  )}
                </Button>
              </div>
            ) : (
              <div
                className="flex items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-400"
                data-testid={`missing-${field}`}
              >
                <AlertTriangle className="size-4 shrink-0" />
                Value not available — go back to Step 1
              </div>
            )}
          </div>
        ))}

        <StepNavigation onBack={onBack} onNext={onNext} />
      </CardContent>
    </Card>
  );
}
