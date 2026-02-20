import { Navigate } from 'react-router-dom';

import { SignInForm } from '@/components/forms/sign-in-form';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { useAuth } from '@/hooks/use-auth';

/** Sign-in page. Redirects to dashboard if already authenticated. */
export function SignInPage() {
  const { isAuthenticated } = useAuth();

  if (isAuthenticated) {
    return <Navigate to="/admin/dashboard" replace />;
  }

  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>Sign in to Bastion</CardTitle>
        <CardDescription>Enter your credentials</CardDescription>
      </CardHeader>
      <CardContent>
        <SignInForm />
      </CardContent>
    </>
  );
}
