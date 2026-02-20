import { PasswordResetRequestForm } from '@/components/forms/password-reset-request-form';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** Password reset request page. */
export function PasswordResetRequestPage() {
  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>Reset your password</CardTitle>
        <CardDescription>Enter your email to receive a reset link</CardDescription>
      </CardHeader>
      <CardContent>
        <PasswordResetRequestForm />
      </CardContent>
    </>
  );
}
