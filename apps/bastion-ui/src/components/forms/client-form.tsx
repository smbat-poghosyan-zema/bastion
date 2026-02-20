import { zodResolver } from '@hookform/resolvers/zod';
import { ChevronDown, Loader2, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useFieldArray, useForm } from 'react-hook-form';
import { z } from 'zod';

import type { AdminCreateClientRequest } from '@bastion/auth-types';

import { Button } from '@/components/ui/button';
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';

/** Local Zod schema mirroring adminCreateClientRequestSchema. */
const clientFormSchema = z.object({
  name: z.string().min(1, 'Name is required').max(255),
  type: z.enum(['web', 'spa', 'mobile', 'service']),
  redirectUris: z.array(z.object({ value: z.string().url('Must be a valid URL') })),
  allowedScopes: z.array(z.object({ value: z.string().min(1, 'Scope cannot be empty') })),
  refreshTokenEnabled: z.boolean().default(true),
  accessTokenTTL: z.coerce.number().int().positive().default(900),
  refreshTokenTTL: z.coerce.number().int().positive().default(604_800),
  dpopRequired: z.boolean().default(false),
  mfaRequired: z.boolean().default(false),
});

interface ClientFormProps {
  onSubmit: (values: AdminCreateClientRequest) => Promise<void>;
}

const SCOPE_SUGGESTIONS = ['openid', 'profile', 'email', 'offline_access'];

/** Form for creating a new OAuth client application. */
export function ClientForm({ onSubmit }: ClientFormProps) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const form = useForm({
    resolver: zodResolver(clientFormSchema),
    defaultValues: {
      name: '',
      type: 'web',
      redirectUris: [],
      allowedScopes: [],
      refreshTokenEnabled: true,
      accessTokenTTL: 900,
      refreshTokenTTL: 604_800,
      dpopRequired: false,
      mfaRequired: false,
    },
  });

  const redirectUrisField = useFieldArray({ control: form.control, name: 'redirectUris' });
  const allowedScopesField = useFieldArray({ control: form.control, name: 'allowedScopes' });

  async function handleSubmit(values: z.infer<typeof clientFormSchema>) {
    const payload: AdminCreateClientRequest = {
      name: values.name,
      type: values.type,
      redirectUris: values.redirectUris.map((u) => u.value),
      allowedScopes: values.allowedScopes.map((s) => s.value),
      settings: {
        refreshTokenEnabled: values.refreshTokenEnabled,
        accessTokenTTL: values.accessTokenTTL,
        refreshTokenTTL: values.refreshTokenTTL,
        dpopRequired: values.dpopRequired,
        mfaRequired: values.mfaRequired,
        allowedGrantTypes: ['authorization_code', 'refresh_token'],
      },
    };
    await onSubmit(payload);
  }

  /** Adds a scope from suggestions if not already present. */
  function addScopeSuggestion(scope: string) {
    const existing = form.getValues('allowedScopes').map((s) => s.value);
    if (!existing.includes(scope)) {
      allowedScopesField.append({ value: scope });
    }
  }

  return (
    <Form {...form}>
      <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-4">
        <FormField
          control={form.control}
          name="name"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Name</FormLabel>
              <FormControl>
                <Input placeholder="My Web App" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="type"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Type</FormLabel>
              <Select onValueChange={field.onChange} defaultValue={field.value}>
                <FormControl>
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                </FormControl>
                <SelectContent>
                  <SelectItem value="web">Web</SelectItem>
                  <SelectItem value="spa">SPA</SelectItem>
                  <SelectItem value="mobile">Mobile</SelectItem>
                  <SelectItem value="service">Service</SelectItem>
                </SelectContent>
              </Select>
              <FormMessage />
            </FormItem>
          )}
        />

        {/* Redirect URIs - dynamic list */}
        <div className="space-y-2">
          <FormLabel>Redirect URIs</FormLabel>
          {redirectUrisField.fields.map((item, index) => (
            <FormField
              key={item.id}
              control={form.control}
              name={`redirectUris.${index}.value`}
              render={({ field }) => (
                <FormItem>
                  <div className="flex gap-2">
                    <FormControl>
                      <Input placeholder="https://example.com/callback" {...field} />
                    </FormControl>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => redirectUrisField.remove(index)}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => redirectUrisField.append({ value: '' })}
          >
            <Plus className="size-4" />
            Add URI
          </Button>
        </div>

        {/* Allowed Scopes - dynamic list with suggestions */}
        <div className="space-y-2">
          <FormLabel>Allowed Scopes</FormLabel>
          {allowedScopesField.fields.map((item, index) => (
            <FormField
              key={item.id}
              control={form.control}
              name={`allowedScopes.${index}.value`}
              render={({ field }) => (
                <FormItem>
                  <div className="flex gap-2">
                    <FormControl>
                      <Input placeholder="openid" {...field} />
                    </FormControl>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => allowedScopesField.remove(index)}
                    >
                      <X className="size-4" />
                    </Button>
                  </div>
                  <FormMessage />
                </FormItem>
              )}
            />
          ))}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => allowedScopesField.append({ value: '' })}
            >
              <Plus className="size-4" />
              Add scope
            </Button>
            {SCOPE_SUGGESTIONS.map((scope) => (
              <Button
                key={scope}
                type="button"
                variant="secondary"
                size="sm"
                onClick={() => addScopeSuggestion(scope)}
              >
                {scope}
              </Button>
            ))}
          </div>
        </div>

        {/* Advanced Settings - collapsible */}
        <div className="rounded-md border p-4">
          <button
            type="button"
            className="flex w-full items-center justify-between text-sm font-medium"
            onClick={() => setShowAdvanced(!showAdvanced)}
          >
            Advanced Settings
            <ChevronDown className={`size-4 transition-transform ${showAdvanced ? 'rotate-180' : ''}`} />
          </button>

          {showAdvanced && (
            <div className="mt-4 space-y-4">
              <FormField
                control={form.control}
                name="refreshTokenEnabled"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between">
                    <FormLabel>Refresh token enabled</FormLabel>
                    <FormControl>
                      <Switch checked={field.value ?? true} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="accessTokenTTL"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Access token TTL (seconds)</FormLabel>
                    <FormControl>
                      <Input type="number" {...field} value={field.value as number ?? 900} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="refreshTokenTTL"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Refresh token TTL (seconds)</FormLabel>
                    <FormControl>
                      <Input type="number" {...field} value={field.value as number ?? 604_800} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="dpopRequired"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between">
                    <FormLabel>DPoP required</FormLabel>
                    <FormControl>
                      <Switch checked={field.value ?? false} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="mfaRequired"
                render={({ field }) => (
                  <FormItem className="flex items-center justify-between">
                    <FormLabel>MFA required</FormLabel>
                    <FormControl>
                      <Switch checked={field.value ?? false} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
          )}
        </div>

        <Button type="submit" disabled={form.formState.isSubmitting}>
          {form.formState.isSubmitting && <Loader2 className="animate-spin" />}
          Create client
        </Button>
      </form>
    </Form>
  );
}
