import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';

/** 404 not-found page. */
export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 p-4 text-center">
      <h1 className="text-6xl font-bold text-muted-foreground">404</h1>
      <p className="text-lg text-muted-foreground">
        The page you&apos;re looking for doesn&apos;t exist.
      </p>
      <Button asChild>
        <Link to="/admin/dashboard">Back to Dashboard</Link>
      </Button>
    </div>
  );
}
