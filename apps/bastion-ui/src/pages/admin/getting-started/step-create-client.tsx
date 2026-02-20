import { ArrowRight, Loader2 } from 'lucide-react';
import { useState } from 'react';

import type { AdminCreateClientRequest, ClientApp } from '@bastion/auth-types';

import { ClientForm } from '@/components/forms/client-form';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface StepCreateClientProps {
  clients: ClientApp[];
  isLoading: boolean;
  onCreateClient: (values: AdminCreateClientRequest) => Promise<void>;
  onSelectExisting: (client: ClientApp) => void;
}

/** Step 1: Create a new client or choose an existing one. */
export function StepCreateClient({
  clients,
  isLoading,
  onCreateClient,
  onSelectExisting,
}: StepCreateClientProps) {
  const [modeOverride, setModeOverride] = useState<'choose' | 'create' | null>(null);
  const mode = modeOverride ?? (clients.length > 0 ? 'choose' : 'create');

  return (
    <Card data-testid="step-1">
      <CardHeader>
        <CardTitle>Step 1: Create or Choose a Client</CardTitle>
        <CardDescription>
          A client represents your application in Bastion. Choose an existing one or create a new
          one.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {clients.length > 0 && (
          <div className="flex gap-2">
            <Button
              variant={mode === 'choose' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setModeOverride('choose')}
            >
              Use existing
            </Button>
            <Button
              variant={mode === 'create' ? 'default' : 'outline'}
              size="sm"
              onClick={() => setModeOverride('create')}
            >
              Create new
            </Button>
          </div>
        )}

        {mode === 'choose' && !isLoading && clients.length > 0 && (
          <div className="space-y-2">
            {clients.map((client) => (
              <button
                key={client.id}
                type="button"
                onClick={() => onSelectExisting(client)}
                className="flex w-full items-center justify-between rounded-lg border p-4 text-left transition-colors hover:bg-accent"
                data-testid={`client-option-${client.id}`}
              >
                <div>
                  <p className="font-medium">{client.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {client.type} &middot; {client.id}
                  </p>
                </div>
                <ArrowRight className="size-4 text-muted-foreground" />
              </button>
            ))}
          </div>
        )}

        {isLoading && (
          <div className="flex justify-center py-8">
            <Loader2 className="size-8 animate-spin text-muted-foreground" />
          </div>
        )}

        {mode === 'create' && <ClientForm onSubmit={onCreateClient} />}
      </CardContent>
    </Card>
  );
}
