# @bastion/bastion-ui

Bastion UI is a single-page React application that serves as both the **admin dashboard** and the **login/authentication** interface for the Bastion AuthN/AuthZ platform.

## Purpose

This app combines:

- **Login & Auth Pages** — Sign-in, sign-up, MFA enrollment, password reset, consent screens
- **Admin Dashboard** — Tenant management, user management, application configuration, audit logs

## Tech Stack

- **React 19** with TypeScript strict mode
- **Vite** for development and builds
- **Tailwind CSS v4** for styling
- **shadcn/ui** component patterns (Radix UI + CVA)
- **React Router v7** for client-side routing
- **TanStack React Query** for server state management
- **Zustand** for client state management
- **React Hook Form** + Zod for form validation

## Development

```bash
# Install dependencies (from repo root)
pnpm install

# Start dev server (proxies /api to auth-server on :3000)
pnpm --filter @bastion/bastion-ui dev

# Type checking
pnpm --filter @bastion/bastion-ui typecheck

# Linting
pnpm --filter @bastion/bastion-ui lint

# Build for production
pnpm --filter @bastion/bastion-ui build
```

## Testing

```bash
# Run all tests
pnpm --filter @bastion/bastion-ui test

# Run with coverage
pnpm --filter @bastion/bastion-ui test:coverage

# Watch mode (for development)
cd apps/bastion-ui && npx vitest --watch
```

## Available Pages & Routes

### Public (Auth)

| Route                    | Page                  |
| ------------------------ | --------------------- |
| `/sign-in`               | Sign In               |
| `/sign-up`               | Sign Up               |
| `/password-reset`        | Password Reset Request |
| `/password-reset/confirm`| Password Reset Confirm |
| `/verify-email`          | Email Verification    |
| `/mfa/challenge`         | MFA Challenge         |
| `/mfa/enroll`            | MFA Enrollment (protected) |

### Protected (Admin Dashboard)

| Route                  | Page            |
| ---------------------- | --------------- |
| `/admin/dashboard`     | Dashboard       |
| `/admin/users`         | Users List      |
| `/admin/users/new`     | Create User     |
| `/admin/users/:id`     | User Detail     |
| `/admin/tenants`       | Tenants List    |
| `/admin/tenants/new`   | Create Tenant   |
| `/admin/tenants/:id`   | Tenant Detail   |
| `/admin/clients`       | Clients List    |
| `/admin/clients/new`   | Create Client   |
| `/admin/clients/:id`   | Client Detail   |
| `/admin/roles`         | Roles List      |
| `/admin/roles/new`     | Create Role     |
| `/admin/roles/:id`     | Role Detail     |
| `/admin/sessions`      | Sessions List   |
| `/admin/settings/mfa`  | MFA Settings    |

Unknown routes display a 404 page with a link back to the dashboard.

## Environment Variables

| Variable              | Description                             | Default              |
| --------------------- | --------------------------------------- | -------------------- |
| `VITE_API_BASE_URL`   | Base URL for the auth-server API        | `""` (uses Vite proxy) |
| `VITE_TENANT_ID`      | Default tenant ID for requests          | `""`                 |

### Connecting to auth-server in Development

The Vite dev server proxies `/api` requests to `http://localhost:3000` (the auth-server default port). Start both services:

```bash
# Terminal 1: Start auth-server
pnpm --filter @bastion/auth-server dev

# Terminal 2: Start bastion-ui
pnpm --filter @bastion/bastion-ui dev
```

No extra environment variables are needed for local development — the proxy handles API routing automatically.

## Project Structure

```
src/
├── app.tsx              # Root application component with routing
├── main.tsx             # Entry point
├── globals.css          # Tailwind + shadcn CSS variables
├── vite-env.d.ts        # Vite type declarations
├── config/
│   └── env.ts           # Environment variable config
├── lib/
│   ├── api-client.ts    # Fetch wrapper with token refresh
│   ├── format.ts        # Date/time formatting utilities
│   └── utils.ts         # cn() utility for className merging
├── components/
│   ├── ui/              # shadcn/ui-style base components
│   ├── shared/          # Reusable app components (DataTable, PageHeader, etc.)
│   ├── layout/          # Admin & auth layout shells
│   └── forms/           # Form components (user, tenant, client, role, MFA)
├── pages/
│   ├── admin/           # Protected admin pages
│   ├── auth/            # Public auth pages
│   └── not-found.tsx    # 404 page
├── services/            # API service modules
├── stores/              # Zustand state stores
├── hooks/               # Custom React hooks
└── tests/
    ├── setup.ts         # Test setup (jest-dom matchers)
    ├── mocks/           # MSW handlers and server
    ├── unit/            # Unit tests
    └── integration/     # Integration tests
```
