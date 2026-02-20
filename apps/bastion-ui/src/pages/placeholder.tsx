import { PageHeader } from '@/components/shared/page-header';

/** Creates a placeholder page component that displays its title. */
function createPlaceholder(title: string, description?: string) {
  function PlaceholderPage() {
    return <PageHeader title={title} description={description ?? `${title} page — coming soon.`} />;
  }
  PlaceholderPage.displayName = title.replace(/\s/g, '');
  return PlaceholderPage;
}

// Admin pages
export const SessionsListPage = createPlaceholder('Sessions', 'View and manage active sessions.');
