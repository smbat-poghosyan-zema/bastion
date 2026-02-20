export const AUTH_EVENTS_VERSION = '0.0.0';

export { createEventBus } from './event-bus.js';
export type {
  EventBus,
  EventBusConfig,
  EventBusMessage,
  ReadEventsOptions,
  StreamReadResponse,
  ValkeyStreamClient,
} from './event-bus.js';

export { createRetryHandler } from './event-handler.js';
export type { EventHandler, RetryAttemptContext, RetryHandlerConfig } from './event-handler.js';

export { deserializeEvent, serializeEvent } from './event-schemas.js';
export type { BastionEvent } from './event-schemas.js';
