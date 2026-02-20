# @bastion/sample-app

## Purpose

A minimal React SPA demonstrating how to integrate with the Bastion authentication and authorization platform using `@bastion/auth-sdk`.

## Getting Started

```bash
# Install dependencies (from monorepo root)
pnpm install

# Start the dev server
pnpm --filter @bastion/sample-app dev
```

The app runs on [http://localhost:5174](http://localhost:5174).

## Configuration

| Environment Variable   | Description                          | Default        |
| ---------------------- | ------------------------------------ | -------------- |
| `VITE_TENANT_ID`       | Bastion tenant ID for this app       | —              |
| `VITE_SAMPLE_API_URL`  | Base URL for the sample API backend  | `/sample-api`  |

Create a `.env.local` file in this directory to set these values.

## Scripts

| Command      | Description                      |
| ------------ | -------------------------------- |
| `dev`        | Start Vite dev server            |
| `build`      | Type-check and build for prod    |
| `preview`    | Preview production build         |
| `test`       | Run tests                        |
| `typecheck`  | TypeScript compilation check     |
| `lint`       | ESLint                           |

## Architecture

- **React 19** with React Router v7 for routing
- **Zustand** for lightweight state management
- **Tailwind CSS v4** for styling
- **Vite** as the build tool with proxy configuration for local API development
- **@bastion/auth-sdk** for authentication integration
- **@bastion/auth-types** for shared TypeScript types

## Proxy Configuration

| Path           | Target                | Description            |
| -------------- | --------------------- | ---------------------- |
| `/api`         | `http://localhost:3000` | Bastion auth server  |
| `/sample-api`  | `http://localhost:4000` | Sample API backend   |
