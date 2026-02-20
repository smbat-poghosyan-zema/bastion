import { adminEventSchema, authEventSchema, ValidationError } from '@bastion/auth-types';

import type { AdminEvent, AuthEvent } from '@bastion/auth-types';

export type BastionEvent = AuthEvent | AdminEvent;

const bastionEventSchema = authEventSchema.or(adminEventSchema);

/**
 * Validates and serializes a Bastion event for stream transport.
 *
 * @param event - Event payload to serialize
 * @returns JSON-serialized event string with ISO timestamp
 * @throws {ValidationError} When the event shape is invalid
 */
export function serializeEvent(event: BastionEvent): string {
  const validatedEvent = parseEvent(event);

  return JSON.stringify({
    ...validatedEvent,
    timestamp: validatedEvent.timestamp.toISOString(),
  });
}

/**
 * Parses and validates a serialized Bastion event.
 *
 * @param serializedEvent - JSON-serialized event payload
 * @returns Validated Bastion event
 * @throws {ValidationError} When JSON parsing or schema validation fails
 */
export function deserializeEvent(serializedEvent: string): BastionEvent {
  const parsedJson = parseJson(serializedEvent);
  return parseEvent(parsedJson);
}

function parseJson(serializedEvent: string): unknown {
  try {
    return JSON.parse(serializedEvent);
  } catch {
    throw new ValidationError(
      'Event payload must be valid JSON.',
      [{ field: 'event', message: 'Invalid JSON payload.' }],
      'EVENT_INVALID_JSON',
    );
  }
}

function parseEvent(event: unknown): BastionEvent {
  const parsedEvent = bastionEventSchema.safeParse(event);

  if (parsedEvent.success) {
    return parsedEvent.data;
  }

  throw new ValidationError(
    'Event payload failed schema validation.',
    parsedEvent.error.issues.map((issue) => ({
      field: issue.path.map(String).join('.'),
      message: issue.message,
    })),
    'EVENT_VALIDATION_ERROR',
  );
}
