import { Loader2 } from 'lucide-react';
import { useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface MfaBackupCodeFormProps {
  onSubmit: (code: string) => void;
  isLoading: boolean;
  error?: string | undefined;
}

/** Backup code input form for MFA fallback. */
export function MfaBackupCodeForm({ onSubmit, isLoading, error }: MfaBackupCodeFormProps) {
  const [code, setCode] = useState('');

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = code.trim();
    if (trimmed.length > 0) {
      onSubmit(trimmed);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="backup-code">Backup code</Label>
        <Input
          id="backup-code"
          type="text"
          maxLength={20}
          placeholder="Enter your backup code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          disabled={isLoading}
          autoFocus
          autoComplete="off"
          className="font-mono"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'backup-code-error' : undefined}
        />
        {error && (
          <p id="backup-code-error" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <Button type="submit" className="w-full" disabled={isLoading || code.trim().length === 0}>
        {isLoading && <Loader2 className="animate-spin" />}
        Verify
      </Button>
    </form>
  );
}
