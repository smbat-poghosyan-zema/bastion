import { useEffect, useState } from 'react';

import { apiClient, ApiError } from '@/lib/api-client';

interface UserInfo {
  id: string;
  email: string;
  displayName: string;
  tenantId: string;
}

/** Shape returned by the sample-api /api/me endpoint. */
interface MeResponse {
  user: {
    sub: string;
    email: string;
    display_name: string;
    tenant_id: string;
  };
}

interface Note {
  id: string;
  title: string;
  body: string;
  ownerId: string;
}

/** Shape returned by the sample-api /api/notes endpoint. */
interface NotesResponse {
  notes: Note[];
}

/**
 * Profile page that fetches and displays user info and notes from the sample API.
 *
 * @returns The profile page component
 */
export function ProfilePage(): React.JSX.Element {
  const [user, setUser] = useState<UserInfo | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [userError, setUserError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    const fetchData = async (): Promise<void> => {
      const userPromise = apiClient
        .get<MeResponse>('/api/me')
        .then((data) => ({
          id: data.user.sub,
          email: data.user.email,
          displayName: data.user.display_name,
          tenantId: data.user.tenant_id,
        }))
        .catch((err: unknown) => {
          if (!cancelled) {
            const message = err instanceof ApiError ? err.message : 'Failed to load user info';
            setUserError(message);
          }
          return null;
        });

      const notesPromise = apiClient
        .get<NotesResponse>('/api/notes')
        .then((data) => data.notes)
        .catch((err: unknown) => {
          if (!cancelled) {
            const message = err instanceof ApiError ? err.message : 'Failed to load notes';
            setNotesError(message);
          }
          return null;
        });

      const [userData, notesData] = await Promise.all([userPromise, notesPromise]);

      if (!cancelled) {
        if (userData) setUser(userData);
        if (notesData) setNotes(notesData);
        setLoading(false);
      }
    };

    void fetchData();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return <p className="text-gray-500">Loading profile…</p>;
  }

  return (
    <div className="space-y-8">
      <h1 className="text-2xl font-bold text-gray-900">Profile</h1>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-gray-800">User Info</h2>
        {userError ? (
          <p className="text-sm text-red-600">{userError}</p>
        ) : user ? (
          <div className="overflow-hidden rounded border border-gray-200">
            <table className="w-full text-left text-sm">
              <tbody className="divide-y divide-gray-200">
                <tr>
                  <td className="px-4 py-2 font-medium text-gray-600">ID</td>
                  <td className="px-4 py-2 font-mono text-gray-900">{user.id}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 font-medium text-gray-600">Email</td>
                  <td className="px-4 py-2 text-gray-900">{user.email}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 font-medium text-gray-600">Display Name</td>
                  <td className="px-4 py-2 text-gray-900">{user.displayName}</td>
                </tr>
                <tr>
                  <td className="px-4 py-2 font-medium text-gray-600">Tenant ID</td>
                  <td className="px-4 py-2 font-mono text-gray-900">{user.tenantId}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : (
          <p className="text-sm text-gray-500">No user data available.</p>
        )}
      </section>

      <section>
        <h2 className="mb-3 text-lg font-semibold text-gray-800">Notes</h2>
        {notesError ? (
          <p className="text-sm text-red-600">{notesError}</p>
        ) : notes.length > 0 ? (
          <ul className="space-y-3">
            {notes.map((note) => (
              <li
                key={note.id}
                className="rounded border border-gray-200 bg-white p-4 shadow-sm"
              >
                <h3 className="font-semibold text-gray-900">{note.title}</h3>
                <p className="mt-1 text-sm text-gray-600">{note.body}</p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-500">No notes found.</p>
        )}
      </section>
    </div>
  );
}
