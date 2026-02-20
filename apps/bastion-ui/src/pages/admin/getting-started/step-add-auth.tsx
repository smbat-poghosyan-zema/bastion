import { Check, Copy } from 'lucide-react';
import { useState } from 'react';

import { copyToClipboard } from './copy-utils';
import { StepNavigation } from './step-navigation';

import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';


interface StepAddAuthProps {
  tenantId: string;
  clientId: string;
  onNext: () => void;
  onBack: () => void;
}

/**
 * Build framework-specific code snippets with real tenant/client IDs.
 *
 * @param tenantId - The tenant identifier
 * @param clientId - The client application identifier
 * @returns A record of framework name to code string
 */
function getCodeSnippets(
  tenantId: string,
  clientId: string,
): Record<string, { label: string; code: string }> {
  return {
    react: {
      label: 'React',
      code: `import { BastionProvider, useAuth } from '@bastion/auth-sdk/react';

function App() {
  return (
    <BastionProvider
      tenantId="${tenantId}"
      clientId="${clientId}"
      redirectUri={window.location.origin + '/callback'}
    >
      <MyApp />
    </BastionProvider>
  );
}

function MyApp() {
  const { user, isAuthenticated, signIn, signOut } = useAuth();

  if (!isAuthenticated) {
    return <button onClick={signIn}>Sign In</button>;
  }

  return (
    <div>
      <p>Welcome, {user?.displayName}</p>
      <button onClick={signOut}>Sign Out</button>
    </div>
  );
}`,
    },
    nextjs: {
      label: 'Next.js',
      code: `// app/layout.tsx
import { BastionProvider } from '@bastion/auth-sdk/next';

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html>
      <body>
        <BastionProvider
          tenantId="${tenantId}"
          clientId="${clientId}"
        >
          {children}
        </BastionProvider>
      </body>
    </html>
  );
}

// app/page.tsx
import { withAuth } from '@bastion/auth-sdk/next';

export default withAuth(function HomePage({ user }) {
  return <h1>Welcome, {user.displayName}</h1>;
});`,
    },
    fastify: {
      label: 'Fastify',
      code: `import Fastify from 'fastify';
import { bastionPlugin } from '@bastion/auth-sdk/fastify';

const app = Fastify();

app.register(bastionPlugin, {
  tenantId: '${tenantId}',
  clientId: '${clientId}',
  clientSecret: process.env.BASTION_CLIENT_SECRET,
});

app.get('/protected', {
  preHandler: app.bastionAuth(),
}, async (request) => {
  return { user: request.user };
});

app.listen({ port: 3000 });`,
    },
    express: {
      label: 'Express',
      code: `import express from 'express';
import { bastionMiddleware, requireAuth } from '@bastion/auth-sdk/express';

const app = express();

app.use(bastionMiddleware({
  tenantId: '${tenantId}',
  clientId: '${clientId}',
  clientSecret: process.env.BASTION_CLIENT_SECRET,
}));

app.get('/protected', requireAuth(), (req, res) => {
  res.json({ user: req.user });
});

app.listen(3000);`,
    },
  };
}

/** Step 4: Code snippets for integrating the SDK with various frameworks. */
export function StepAddAuth({ tenantId, clientId, onNext, onBack }: StepAddAuthProps) {
  const snippets = getCodeSnippets(tenantId, clientId);
  const [copiedFramework, setCopiedFramework] = useState<string | null>(null);

  async function handleCopySnippet(code: string, framework: string) {
    const ok = await copyToClipboard(code);
    if (ok) {
      setCopiedFramework(framework);
      setTimeout(() => setCopiedFramework(null), 2000);
    }
  }

  return (
    <Card data-testid="step-4">
      <CardHeader>
        <CardTitle>Step 4: Add Authentication</CardTitle>
        <CardDescription>
          Choose your framework and add the Bastion SDK to your application.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Tabs defaultValue="react">
          <TabsList>
            {Object.entries(snippets).map(([key, { label }]) => (
              <TabsTrigger key={key} value={key}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
          {Object.entries(snippets).map(([framework, { code }]) => (
            <TabsContent key={framework} value={framework}>
              <div className="relative">
                <Button
                  variant="outline"
                  size="icon"
                  className="absolute right-2 top-2"
                  onClick={() => handleCopySnippet(code, framework)}
                  data-testid={`copy-snippet-${framework}`}
                >
                  {copiedFramework === framework ? (
                    <Check className="size-4" />
                  ) : (
                    <Copy className="size-4" />
                  )}
                </Button>
                <pre className="overflow-x-auto rounded-md border bg-muted p-4 pr-12 text-sm">
                  <code>{code}</code>
                </pre>
              </div>
            </TabsContent>
          ))}
        </Tabs>

        <StepNavigation onBack={onBack} onNext={onNext} />
      </CardContent>
    </Card>
  );
}
