import { Loader2 } from 'lucide-react';
import { useRef, useState } from 'react';

import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface MfaTotpFormProps {
  onSubmit: (code: string) => void;
  isLoading: boolean;
  error?: string | undefined;
}

/** 6-digit TOTP code input form with auto-submit. */
export function MfaTotpForm({ onSubmit, isLoading, error }: MfaTotpFormProps) {
  const [code, setCode] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);

  function handleChange(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 6);
    setCode(digits);

    if (digits.length === 6) {
      onSubmit(digits);
    }
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (code.length === 6) {
      onSubmit(code);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="totp-code">Verification code</Label>
        <Input
          ref={inputRef}
          id="totp-code"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          placeholder="000000"
          value={code}
          onChange={(e) => handleChange(e.target.value)}
          disabled={isLoading}
          autoFocus
          autoComplete="one-time-code"
          className="text-center text-2xl tracking-[0.5em] font-mono"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'totp-error' : undefined}
        />
        {error && (
          <p id="totp-error" className="text-sm text-destructive">
            {error}
          </p>
        )}
      </div>

      <Button type="submit" className="w-full" disabled={isLoading || code.length !== 6}>
        {isLoading && <Loader2 className="animate-spin" />}
        Verify
      </Button>
    </form>
  );
}
