import { Loader2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';

import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuthStore } from '@/stores/auth-store';
import { useTenantStore } from '@/stores/tenant-store';

/**
 * Social auth callback page. Receives a ticket from the URL params,
 * exchanges it for tokens, and redirects to the dashboard.
 */
export function SocialCallbackPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { completeSocialSignIn, fetchUser } = useAuthStore();
  const [error, setError] = useState<string | null>(null);
  // WHY: Prevent double-execution in React StrictMode (dev mode renders twice)
  const exchangedRef = useRef(false);

  useEffect(() => {
    if (exchangedRef.current) return;

    const ticket = searchParams.get('ticket');

    if (!ticket) {
      setError('No ticket found in the callback URL.');
      return;
    }

    exchangedRef.current = true;

    void (async () => {
      try {
        await completeSocialSignIn(ticket);
        fetchUser();
        void useTenantStore.getState().fetchAvailableTenants();
        void useTenantStore.getState().checkPlatformAdmin();
        navigate('/admin/dashboard', { replace: true });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Social sign-in failed';
        setError(message);
        toast.error(message);
      }
    })();
  }, [searchParams, completeSocialSignIn, fetchUser, navigate]);

  if (error) {
    return (
      <>
        <CardHeader className="text-center">
          <CardTitle>Sign-in Failed</CardTitle>
          <CardDescription>{error}</CardDescription>
        </CardHeader>
        <CardContent className="text-center">
          <a href="/sign-in" className="text-primary hover:underline">
            Back to sign in
          </a>
        </CardContent>
      </>
    );
  }

  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>Completing Sign-in</CardTitle>
        <CardDescription>Please wait while we complete your authentication...</CardDescription>
      </CardHeader>
      <CardContent className="flex justify-center py-8">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </CardContent>
    </>
  );
}
