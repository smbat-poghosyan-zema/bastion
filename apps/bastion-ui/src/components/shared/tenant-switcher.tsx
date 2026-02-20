import { Building2, Check, ChevronsUpDown } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';

import type { Tenant } from '@bastion/auth-types';

import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useTenant } from '@/hooks/use-tenant';
import { queryClient } from '@/lib/query-client';
import { cn } from '@/lib/utils';

/**
 * Tenant switcher component that displays the current tenant and allows
 * switching between available tenants via a popover dropdown.
 *
 * - Shows nothing when no tenants are available.
 * - Shows a static label when only one tenant exists.
 * - Shows a popover dropdown when multiple tenants are available.
 *
 * On switch: updates the tenant store, invalidates all TanStack Query caches,
 * and shows a toast notification.
 */
export function TenantSwitcher() {
  const { currentTenant, availableTenants, setCurrentTenant } = useTenant();
  const [open, setOpen] = useState(false);

  if (availableTenants.length === 0) {
    return null;
  }

  const displayName = currentTenant?.name ?? 'Select tenant';

  if (availableTenants.length === 1) {
    return (
      <div className="flex items-center gap-2 text-sm" data-testid="tenant-switcher-static">
        <Building2 className="size-4 text-muted-foreground" />
        <span className="max-w-[150px] truncate font-medium">{displayName}</span>
      </div>
    );
  }

  async function handleTenantSwitch(tenant: Tenant): Promise<void> {
    if (tenant.id === currentTenant?.id) {
      setOpen(false);
      return;
    }

    await setCurrentTenant(tenant.id);
    await queryClient.invalidateQueries();
    setOpen(false);
    toast.success(`Switched to ${tenant.name}`);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          className="flex items-center gap-2"
          data-testid="tenant-switcher-trigger"
        >
          <Building2 className="size-4" />
          <span className="max-w-[150px] truncate">{displayName}</span>
          <ChevronsUpDown className="ml-1 size-3 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-56 p-1" align="start">
        <div className="space-y-0.5" data-testid="tenant-switcher-list">
          {availableTenants.map((tenant) => (
            <button
              key={tenant.id}
              type="button"
              className={cn(
                'flex w-full items-center gap-2 rounded-sm px-2 py-1.5 text-sm transition-colors',
                'hover:bg-accent hover:text-accent-foreground',
                tenant.id === currentTenant?.id && 'bg-accent text-accent-foreground',
              )}
              onClick={() => void handleTenantSwitch(tenant)}
              data-testid={`tenant-option-${tenant.id}`}
            >
              <Check
                className={cn(
                  'size-3.5',
                  tenant.id === currentTenant?.id ? 'opacity-100' : 'opacity-0',
                )}
              />
              <span className="truncate">{tenant.name}</span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
