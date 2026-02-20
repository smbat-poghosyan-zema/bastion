import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

import type { DataTableColumn } from '@/components/shared/data-table';
import type { Session } from '@bastion/auth-types';

import { ConfirmDialog } from '@/components/shared/confirm-dialog';
import { DataTable } from '@/components/shared/data-table';
import { PageHeader } from '@/components/shared/page-header';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { formatDate, formatRelativeTime, truncate } from '@/lib/format';
import { sessionsApi } from '@/services/sessions-api';

/** Attempts to parse a user-agent string into a readable browser name. */
function parseUserAgent(ua: string): string {
  if (ua.includes('Firefox/')) return 'Firefox';
  if (ua.includes('Edg/')) return 'Edge';
  if (ua.includes('OPR/') || ua.includes('Opera/')) return 'Opera';
  if (ua.includes('Chrome/') && ua.includes('Safari/')) return 'Chrome';
  if (ua.includes('Safari/') && !ua.includes('Chrome/')) return 'Safari';
  return truncate(ua, 30);
}

/** Admin sessions list page with revoke and revoke-all actions. */
export function SessionsListPage() {
  const queryClient = useQueryClient();

  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ['sessions'],
    queryFn: () => sessionsApi.listSessions(),
  });

  const revokeMutation = useMutation({
    mutationFn: (id: string) => sessionsApi.revokeSession(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast.success('Session revoked');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke session');
    },
  });

  const revokeAllMutation = useMutation({
    mutationFn: () => sessionsApi.revokeAllSessions(),
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['sessions'] });
      toast.success(`Revoked ${String(result.destroyed)} sessions`);
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Failed to revoke sessions');
    },
  });

  const columns: DataTableColumn<Session>[] = [
    {
      header: 'Session ID',
      accessor: 'id',
      cell: (row) => (
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="cursor-default font-mono text-xs">{row.id.slice(0, 8)}</span>
            </TooltipTrigger>
            <TooltipContent>
              <p className="font-mono text-xs">{row.id}</p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ),
    },
    { header: 'IP Address', accessor: 'ipAddress' },
    {
      header: 'User Agent',
      accessor: 'userAgent',
      cell: (row) => <span title={row.userAgent}>{parseUserAgent(row.userAgent)}</span>,
    },
    {
      header: 'Created',
      accessor: 'createdAt',
      cell: (row) => formatRelativeTime(row.createdAt),
    },
    {
      header: 'Last Active',
      accessor: 'lastActiveAt',
      cell: (row) => formatRelativeTime(row.lastActiveAt),
    },
    {
      header: 'Expires',
      accessor: 'expiresAt',
      cell: (row) => formatDate(row.expiresAt),
    },
    {
      header: 'Actions',
      accessor: () => null,
      cell: (row) => (
        <ConfirmDialog
          trigger={
            <Button variant="destructive" size="sm">
              Revoke
            </Button>
          }
          title="Revoke session?"
          description="This will immediately end the session. The user will need to sign in again."
          onConfirm={() => revokeMutation.mutate(row.id)}
          variant="destructive"
        />
      ),
    },
  ];

  if (isError) {
    return (
      <div className="space-y-6">
        <PageHeader title="Sessions" description="View and manage active sessions." />
        <div className="flex flex-col items-center justify-center gap-4 rounded-md border p-12 text-center">
          <p className="text-muted-foreground">Failed to load sessions.</p>
          <Button variant="outline" onClick={() => refetch()}>
            Retry
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Sessions"
        description="View and manage active sessions."
        action={
          <ConfirmDialog
            trigger={
              <Button variant="destructive">Revoke All Sessions</Button>
            }
            title="Revoke all sessions?"
            description="This will log out ALL users, including yourself. You will need to sign in again. This action cannot be undone."
            onConfirm={() => revokeAllMutation.mutate()}
            variant="destructive"
          />
        }
      />
      <DataTable<Session>
        columns={columns}
        data={data?.sessions ?? []}
        isLoading={isLoading}
        emptyMessage="No active sessions."
      />
    </div>
  );
}
