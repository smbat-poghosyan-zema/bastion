import { PasswordResetConfirmForm } from '@/components/forms/password-reset-confirm-form';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** Password reset confirmation page. */
export function PasswordResetConfirmPage() {
  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>Set new password</CardTitle>
        <CardDescription>Choose a strong password for your account</CardDescription>
      </CardHeader>
      <CardContent>
        <PasswordResetConfirmForm />
      </CardContent>
    </>
  );
}
