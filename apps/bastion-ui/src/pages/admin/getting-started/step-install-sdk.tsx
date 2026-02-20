import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { copyToClipboard } from './copy-utils';
import { StepNavigation } from './step-navigation';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';


interface StepInstallSdkProps {
  onNext: () => void;
  onBack: () => void;
}

const INSTALL_COMMANDS = {
  npm: 'npm install @bastion/auth-sdk',
  pnpm: 'pnpm add @bastion/auth-sdk',
  yarn: 'yarn add @bastion/auth-sdk',
} as const;

/** Step 3: Install the SDK via a package manager. */
export function StepInstallSdk({ onNext, onBack }: StepInstallSdkProps) {
  const [copiedManager, setCopiedManager] = useState<string | null>(null);

  async function handleCopyCmd(cmd: string, manager: string) {
    const ok = await copyToClipboard(cmd);
    if (ok) {
      setCopiedManager(manager);
      setTimeout(() => setCopiedManager(null), 2000);
    }
  }

  return (
    <Card data-testid="step-3">
      <CardHeader>
        <CardTitle>Step 3: Install the SDK</CardTitle>
        <CardDescription>
          Add the Bastion SDK to your project using your preferred package manager.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs defaultValue="npm">
          <TabsList>
            <TabsTrigger value="npm">npm</TabsTrigger>
            <TabsTrigger value="pnpm">pnpm</TabsTrigger>
            <TabsTrigger value="yarn">yarn</TabsTrigger>
          </TabsList>
          {(
            Object.entries(INSTALL_COMMANDS) as Array<[keyof typeof INSTALL_COMMANDS, string]>
          ).map(([manager, cmd]) => (
            <TabsContent key={manager} value={manager}>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-md border bg-muted px-3 py-2 font-mono text-sm">
                  {cmd}
                </code>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => handleCopyCmd(cmd, manager)}
                  data-testid={`copy-${manager}`}
                >
                  {copiedManager === manager ? (
                    <Check className="size-4" />
                  ) : (
                    <Copy className="size-4" />
                  )}
                </Button>
              </div>
            </TabsContent>
          ))}
        </Tabs>

        <StepNavigation onBack={onBack} onNext={onNext} />
      </CardContent>
    </Card>
  );
}
