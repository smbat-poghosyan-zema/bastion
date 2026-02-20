import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Rocket } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import { StepAddAuth } from './getting-started/step-add-auth';
import { StepCreateClient } from './getting-started/step-create-client';
import { StepCredentials } from './getting-started/step-credentials';
import { StepInstallSdk } from './getting-started/step-install-sdk';
import { StepTestChecklist } from './getting-started/step-test-checklist';

import type { AdminCreateClientRequest, ClientApp } from '@bastion/auth-types';

import { PageHeader } from '@/components/shared/page-header';
import { Badge } from '@/components/ui/badge';
import { useTenant } from '@/hooks/use-tenant';
import { clientsApi } from '@/services/clients-api';


type WizardStep = 1 | 2 | 3 | 4 | 5;

const STEP_LABELS = [
  'Create Client',
  'Your Credentials',
  'Install SDK',
  'Add Auth',
  'Test & Verify',
] as const;

/** Onboarding wizard for new tenants. */
export function GettingStartedPage() {
  const queryClient = useQueryClient();
  const { currentTenantId } = useTenant();
  const [step, setStep] = useState<WizardStep>(1);
  const [selectedClient, setSelectedClient] = useState<ClientApp | null>(null);

  const clientsQuery = useQuery({
    queryKey: ['clients'],
    queryFn: () => clientsApi.listClients(),
    staleTime: 30_000,
  });

  const createMutation = useMutation({
    mutationFn: (data: AdminCreateClientRequest) => clientsApi.createClient(data),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Client created');
      setSelectedClient(result.data);
      setStep(2);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to create client');
    },
  });

  async function handleCreateClient(values: AdminCreateClientRequest) {
    await createMutation.mutateAsync(values);
  }

  function handleSelectExisting(client: ClientApp) {
    setSelectedClient(client);
    setStep(2);
  }

  const tenantId = currentTenantId ?? null;
  const clientId = selectedClient?.id ?? null;
  const clientSecret = selectedClient?.clientSecret ?? null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Getting Started"
        description="Set up authentication for your application in 5 steps."
        action={
          <Badge variant="secondary">
            <Rocket className="mr-1 size-3" />
            Onboarding
          </Badge>
        }
      />

      {/* Progress indicator */}
      <div
        className="flex items-center justify-center gap-1 sm:gap-2"
        data-testid="wizard-progress"
      >
        {STEP_LABELS.map((label, index) => {
          const stepNum = (index + 1) as WizardStep;
          const isCompleted = stepNum < step;
          const isCurrent = stepNum === step;

          return (
            <div key={label} className="flex items-center gap-1 sm:gap-2">
              <button
                type="button"
                onClick={() => {
                  if (stepNum < step || (stepNum === 2 && selectedClient)) {
                    setStep(stepNum);
                  }
                }}
                disabled={stepNum > step && !(stepNum <= 2 && selectedClient !== null)}
                className="flex items-center gap-1.5"
                data-testid={`wizard-step-${stepNum}`}
              >
                <div
                  className={`flex size-8 items-center justify-center rounded-full text-sm font-medium transition-colors ${
                    isCompleted
                      ? 'bg-primary text-primary-foreground'
                      : isCurrent
                        ? 'bg-primary text-primary-foreground'
                        : 'bg-muted text-muted-foreground'
                  }`}
                >
                  {isCompleted ? <Check className="size-4" /> : stepNum}
                </div>
                <span
                  className={`hidden text-sm sm:inline ${
                    isCurrent ? 'font-medium' : 'text-muted-foreground'
                  }`}
                >
                  {label}
                </span>
              </button>
              {index < STEP_LABELS.length - 1 && (
                <div
                  className={`h-0.5 w-4 sm:w-8 ${isCompleted ? 'bg-primary' : 'bg-muted'}`}
                />
              )}
            </div>
          );
        })}
      </div>

      {step === 1 && (
        <StepCreateClient
          clients={clientsQuery.data?.data ?? []}
          isLoading={clientsQuery.isLoading}
          onCreateClient={handleCreateClient}
          onSelectExisting={handleSelectExisting}
        />
      )}

      {step === 2 && (
        <StepCredentials
          tenantId={tenantId}
          clientId={clientId}
          clientSecret={clientSecret}
          onNext={() => setStep(3)}
          onBack={() => setStep(1)}
        />
      )}

      {step === 3 && (
        <StepInstallSdk onNext={() => setStep(4)} onBack={() => setStep(2)} />
      )}

      {step === 4 && (
        <StepAddAuth
          tenantId={tenantId ?? 'your-tenant-id'}
          clientId={clientId ?? 'your-client-id'}
          onNext={() => setStep(5)}
          onBack={() => setStep(3)}
        />
      )}

      {step === 5 && (
        <StepTestChecklist
          clientId={clientId ?? 'your-client-id'}
          onBack={() => setStep(4)}
        />
      )}
    </div>
  );
}
