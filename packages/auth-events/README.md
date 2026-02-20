# @bastion/auth-events

## Purpose

`@bastion/auth-events` provides a typed event bus abstraction for Bastion using Valkey Streams. It standardizes event serialization/validation, stream publishing/consumption, and retry behavior for event handlers.

## API

```typescript
export const AUTH_EVENTS_VERSION: string;

export type BastionEvent = AuthEvent | AdminEvent;

export interface ValkeyStreamClient {
  xadd(stream: string, entryId: string, ...fieldValues: string[]): Promise<string>;
  xreadgroup(...args: ReadonlyArray<string | number>): Promise<StreamReadResponse | null>;
  xack(stream: string, group: string, ...entryIds: string[]): Promise<number>;
}

export interface EventBus {
  publish(event: BastionEvent): Promise<string>;
  read(options?: ReadEventsOptions): Promise<ReadonlyArray<EventBusMessage>>;
  acknowledge(entryIds: string | ReadonlyArray<string>): Promise<number>;
}

export function createEventBus(config: EventBusConfig): EventBus;
export function serializeEvent(event: BastionEvent): string;
export function deserializeEvent(serializedEvent: string): BastionEvent;

export type EventHandler<TEvent> = (event: TEvent) => Promise<void>;
export function createRetryHandler<TEvent>(
  config: RetryHandlerConfig<TEvent>,
): EventHandler<TEvent>;
```

## Usage

```typescript
import Redis from 'ioredis';

import {
  createEventBus,
  createRetryHandler,
  deserializeEvent,
  serializeEvent,
} from '@bastion/auth-events';

const redis = new Redis(process.env.VALKEY_URL ?? 'redis://localhost:6379');

const eventBus = createEventBus({
  client: redis,
  streamKey: 'bastion:events',
  consumerGroup: 'auth-workers',
  consumerName: 'consumer-1',
});

const event = {
  id: '11111111-1111-4111-8111-111111111111',
  timestamp: new Date(),
  tenantId: '22222222-2222-4222-8222-222222222222',
  userId: '33333333-3333-4333-8333-333333333333',
  type: 'user.signed_in',
  payload: { sessionId: '44444444-4444-4444-8444-444444444444' },
};

const streamId = await eventBus.publish(event);
const messages = await eventBus.read({ count: 10, blockMs: 1000, startId: '>' });
await eventBus.acknowledge(messages.map((message) => message.id));

const retryingHandler = createRetryHandler({
  handler: async (message) => {
    const parsed = deserializeEvent(message.serializedEvent);
    // process parsed event
  },
  maxAttempts: 3,
  initialDelayMs: 100,
  maxDelayMs: 5000,
  backoffMultiplier: 2,
});

await retryingHandler(messages[0]);
```

## Configuration

This package does not read environment variables directly. Required settings are injected through `createEventBus`:

- `streamKey`: Valkey stream name
- `consumerGroup`: stream consumer group
- `consumerName`: consumer identifier
- `streamField`: field used for serialized event payload (default: `event`)
- `defaultReadCount`: default `COUNT` value for `XREADGROUP` (default: `10`)
- `defaultReadBlockMs`: default `BLOCK` value for `XREADGROUP` (default: `1000`)

## Testing

```bash
pnpm --filter @bastion/auth-events test
pnpm --filter @bastion/auth-events test:coverage
pnpm --filter @bastion/auth-events typecheck
```

## Architecture Decisions

- Events are validated against `@bastion/auth-types` schemas both before publish and after read to fail closed on malformed payloads.
- Stream operations are limited to `XADD`, `XREADGROUP`, and `XACK` to keep the abstraction focused on producer/consumer flow.
- Retry logic is separated from the stream client and exposed as a composable wrapper (`createRetryHandler`) with configurable exponential backoff.
