import { Shield } from 'lucide-react';
import { Outlet } from 'react-router-dom';

import { Card } from '@/components/ui/card';

/** Centered layout for authentication pages (sign-in, sign-up, MFA, password reset). */
export function AuthLayout() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-br from-muted/50 to-muted p-4">
      <div className="w-full max-w-md">
        <div className="mb-6 flex flex-col items-center gap-2">
          <div className="flex size-12 items-center justify-center rounded-xl bg-primary text-primary-foreground">
            <Shield className="size-6" />
          </div>
          <h1 className="text-2xl font-bold">Bastion</h1>
        </div>
        <Card>
          <Outlet />
        </Card>
      </div>
    </div>
  );
}
