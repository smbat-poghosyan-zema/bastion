import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import type { SocialProvider } from '@bastion/auth-types';
import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';
import { authApi } from '@/services/auth-api';

/** Props for the SocialSignInButton component. */
interface SocialSignInButtonProps {
  /** The social provider to sign in with. */
  readonly provider: SocialProvider;
  /** Optional label override. */
  readonly label?: string;
  /** Whether the button is disabled. */
  readonly disabled?: boolean;
}

/** SVG icon for Google. */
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
const providerIcons: Record<SocialProvider, () => ReactNode> = {
  google: GoogleIcon,
};

/** Map of provider to default label. */
const providerLabels: Record<SocialProvider, string> = {
  google: 'Continue with Google',
};

/**
 * A social sign-in button that initiates the OAuth flow for the given provider.
 * Calls the social authorize API and redirects the browser to the OAuth provider authorization URL.
 */
export function SocialSignInButton({ provider, label, disabled }: SocialSignInButtonProps) {
  const [isLoading, setIsLoading] = useState(false);

  const Icon = providerIcons[provider];
  const buttonLabel = label ?? providerLabels[provider];

  async function handleClick() {
    setIsLoading(true);
    try {
      const { redirectUrl } = await authApi.socialAuthorize({ provider });
      // WHY: Full page redirect to the OAuth provider authorization URL.
      // The user will be redirected back to our callback URL after authentication.
      window.location.href = redirectUrl;
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Failed to start social sign-in';
      toast.error(message);
      setIsLoading(false);
    }
  }

  return (
    <Button
      type="button"
      variant="outline"
      className="w-full"
      disabled={disabled ?? isLoading}
      onClick={handleClick}
      data-testid={`social-sign-in-${provider}`}
    >
      {isLoading ? <Loader2 className="size-5 animate-spin" /> : <Icon />}
      <span className="ml-2">{buttonLabel}</span>
    </Button>
  );
}
