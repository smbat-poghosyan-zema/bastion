import { CheckCircle, XCircle } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

import { LoadingSpinner } from '@/components/shared/loading-spinner';
import { CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { authApi } from '@/services/auth-api';

/** Email verification page. Verifies token from URL on mount. */
export function EmailVerifyPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (!token) {
      setStatus('error');
      setErrorMessage('Missing verification token.');
      return;
    }

    authApi.verifyEmail(token).then(
      () => setStatus('success'),
      (error: unknown) => {
        setStatus('error');
        setErrorMessage(error instanceof Error ? error.message : 'Verification failed');
      },
    );
  }, [token]);

  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>Email Verification</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col items-center gap-4 py-4">
          {status === 'loading' && (
            <>
              <LoadingSpinner className="size-8" />
              <p className="text-sm text-muted-foreground">Verifying your email...</p>
            </>
          )}

          {status === 'success' && (
            <>
              <CheckCircle className="size-12 text-green-500" />
              <p className="text-sm font-medium">Email verified!</p>
              <Link to="/sign-in" className="text-sm text-primary hover:underline">
                Continue to sign in
              </Link>
            </>
          )}

          {status === 'error' && (
            <>
              <XCircle className="size-12 text-destructive" />
              <p className="text-sm text-destructive">{errorMessage}</p>
              <Link to="/sign-in" className="text-sm text-primary hover:underline">
                Back to sign in
              </Link>
            </>
          )}
        </div>
      </CardContent>
    </>
  );
}
