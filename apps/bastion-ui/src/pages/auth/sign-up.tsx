import { RegisterTenantForm } from '@/components/forms/register-tenant-form';
import { CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** Sign-up page for creating a new organization. */
export function SignUpPage() {
  return (
    <>
      <CardHeader className="text-center">
        <CardTitle>Create Your Organization</CardTitle>
        <CardDescription>Start managing your application's authentication</CardDescription>
      </CardHeader>
      <CardContent>
        <RegisterTenantForm />
      </CardContent>
    </>
  );
}
