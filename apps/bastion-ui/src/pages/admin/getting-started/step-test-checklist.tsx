import { ArrowLeft, CheckCircle, Circle, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface StepTestChecklistProps {
  clientId: string;
  onBack: () => void;
}

interface ChecklistItem {
  readonly label: string;
  readonly description: string;
}

const CHECKLIST_ITEMS: readonly ChecklistItem[] = [
  {
    label: 'SDK installed and configured',
    description: 'Verify the Bastion SDK is imported and initialized with your credentials.',
  },
  {
    label: 'Sign-in flow works',
    description: 'Test the login redirect and callback. Users should be able to sign in.',
  },
  {
    label: 'Token refresh works',
    description: 'Access tokens auto-refresh before expiry using the refresh token.',
  },
  {
    label: 'Protected routes secured',
    description: 'Unauthenticated users are redirected to sign in when accessing protected pages.',
  },
  {
    label: 'Sign-out clears session',
    description: 'After signing out, the user is redirected and tokens are cleared.',
  },
];

/** Step 5: Verification checklist and useful navigation links. */
export function StepTestChecklist({ clientId, onBack }: StepTestChecklistProps) {
  const [checked, setChecked] = useState<Record<number, boolean>>({});

  function toggleItem(index: number) {
    setChecked((prev) => ({ ...prev, [index]: !prev[index] }));
  }

  const completedCount = Object.values(checked).filter(Boolean).length;
  const allComplete = completedCount === CHECKLIST_ITEMS.length;

  return (
    <Card data-testid="step-5">
      <CardHeader>
        <CardTitle>Step 5: Test & Verify</CardTitle>
        <CardDescription>
          Run through this checklist to make sure everything is working.
          {completedCount > 0 && (
            <span className="ml-2 font-medium">
              {completedCount}/{CHECKLIST_ITEMS.length} complete
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-3">
          {CHECKLIST_ITEMS.map((item, index) => (
            <button
              key={item.label}
              type="button"
              onClick={() => toggleItem(index)}
              className="flex w-full items-start gap-3 rounded-lg border p-4 text-left transition-colors hover:bg-accent"
              data-testid={`checklist-item-${index}`}
            >
              {checked[index] ? (
                <CheckCircle className="mt-0.5 size-5 shrink-0 text-primary" />
              ) : (
                <Circle className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
              )}
              <div>
                <p className={`font-medium ${checked[index] ? 'line-through opacity-60' : ''}`}>
                  {item.label}
                </p>
                <p className="text-sm text-muted-foreground">{item.description}</p>
              </div>
            </button>
          ))}
        </div>

        {allComplete && (
          <div className="rounded-lg border border-green-300 bg-green-50 p-4 text-center dark:border-green-800 dark:bg-green-950">
            <CheckCircle className="mx-auto mb-2 size-8 text-green-600 dark:text-green-400" />
            <p className="font-medium text-green-800 dark:text-green-400">
              You&apos;re all set! Your integration is complete.
            </p>
          </div>
        )}

        <div className="space-y-3">
          <p className="text-sm font-medium text-muted-foreground">Useful links</p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/users">
                <ExternalLink className="mr-1 size-3" />
                View your users
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/sessions">
                <ExternalLink className="mr-1 size-3" />
                View sessions
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to={`/admin/clients/${clientId}`}>
                <ExternalLink className="mr-1 size-3" />
                Client Settings
              </Link>
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link to="/admin/roles">
                <ExternalLink className="mr-1 size-3" />
                Configure Roles
              </Link>
            </Button>
          </div>
        </div>

        <div className="flex justify-between">
          <Button variant="outline" onClick={onBack}>
            <ArrowLeft className="size-4" />
            Back
          </Button>
          <Button asChild>
            <Link to="/admin/dashboard">Go to Dashboard</Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
