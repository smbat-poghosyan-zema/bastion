import { ValidationError } from '@bastion/auth-types';

import { deserializeEvent, serializeEvent } from './event-schemas.js';

import type { BastionEvent } from './event-schemas.js';

const DEFAULT_STREAM_FIELD = 'event';
const DEFAULT_READ_COUNT = 10;
const DEFAULT_READ_BLOCK_MS = 1_000;
const DEFAULT_START_ID = '>';

type StreamEntry = readonly [entryId: string, fields: ReadonlyArray<string>];

export type StreamReadResponse = ReadonlyArray<
  readonly [stream: string, entries: ReadonlyArray<StreamEntry>]
>;

export interface ValkeyStreamClient {
  xadd(stream: string, entryId: string, ...fieldValues: string[]): Promise<string>;
  xreadgroup(...args: ReadonlyArray<string | number>): Promise<StreamReadResponse | null>;
  xack(stream: string, group: string, ...entryIds: string[]): Promise<number>;
}

export interface EventBusConfig {
  client: ValkeyStreamClient;
  streamKey: string;
  consumerGroup: string;
  consumerName: string;
  streamField?: string;
  defaultReadCount?: number;
  defaultReadBlockMs?: number;
}

export interface EventBusMessage {
  id: string;
  event: BastionEvent;
  serializedEvent: string;
}

export interface ReadEventsOptions {
  count?: number;
  blockMs?: number;
  startId?: string;
}

export interface EventBus {
  publish(event: BastionEvent): Promise<string>;
  read(options?: ReadEventsOptions): Promise<ReadonlyArray<EventBusMessage>>;
  acknowledge(entryIds: string | ReadonlyArray<string>): Promise<number>;
}

interface ResolvedEventBusConfig {
  client: ValkeyStreamClient;
  streamKey: string;
  consumerGroup: string;
  consumerName: string;
  streamField: string;
  defaultReadCount: number;
  defaultReadBlockMs: number;
}

/**
 * Creates a Valkey Streams event bus using XADD, XREADGROUP, and XACK.
 *
 * @param config - Event bus configuration
 * @returns Event bus abstraction for publish/read/acknowledge operations
 * @throws {ValidationError} When configuration is invalid
 */
export function createEventBus(config: EventBusConfig): EventBus {
  const resolvedConfig = resolveEventBusConfig(config);

  return {
    async publish(event: BastionEvent): Promise<string> {
      const payload = serializeEvent(event);
      return resolvedConfig.client.xadd(
        resolvedConfig.streamKey,
        '*',
        resolvedConfig.streamField,
        payload,
      );
    },
    async read(options: ReadEventsOptions = {}): Promise<ReadonlyArray<EventBusMessage>> {
      const count = resolveReadCount(options.count, resolvedConfig.defaultReadCount);
      const blockMs = resolveReadBlockMs(options.blockMs, resolvedConfig.defaultReadBlockMs);
      const startId = resolveStartId(options.startId);
      const response = await resolvedConfig.client.xreadgroup(
        'GROUP',
        resolvedConfig.consumerGroup,
        resolvedConfig.consumerName,
        'COUNT',
        count,
        'BLOCK',
        blockMs,
        'STREAMS',
        resolvedConfig.streamKey,
        startId,
      );

      return parseReadResponse(response, resolvedConfig.streamField);
    },
    async acknowledge(entryIds: string | ReadonlyArray<string>): Promise<number> {
      const normalizedIds = normalizeEntryIds(entryIds);

      if (normalizedIds.length === 0) {
        return 0;
      }

      return resolvedConfig.client.xack(
        resolvedConfig.streamKey,
        resolvedConfig.consumerGroup,
        ...normalizedIds,
      );
    },
  };
}

function parseReadResponse(
  response: StreamReadResponse | null,
  streamField: string,
): ReadonlyArray<EventBusMessage> {
  if (response === null) {
    return [];
  }

  const messages: EventBusMessage[] = [];

  for (const [, entries] of response) {
    for (const [id, fields] of entries) {
      const serializedEvent = readStreamField(fields, streamField, id);
      messages.push({
        id,
        event: deserializeEvent(serializedEvent),
        serializedEvent,
      });
    }
  }

  return messages;
}

function readStreamField(
  fields: ReadonlyArray<string>,
  streamField: string,
  entryId: string,
): string {
  if (fields.length % 2 !== 0) {
    throw new ValidationError(
      'Stream entry fields are malformed.',
      [{ field: entryId, message: 'Field/value pairs must be even.' }],
      'EVENT_STREAM_FIELDS_INVALID',
    );
  }

  for (let index = 0; index < fields.length; index += 2) {
    const fieldName = fields[index];
    const fieldValue = fields[index + 1];

    if (fieldName === streamField && fieldValue !== undefined) {
      return fieldValue;
    }
  }

  throw new ValidationError(
    'Stream entry does not include the configured event field.',
    [{ field: entryId, message: `Missing stream field "${streamField}".` }],
    'EVENT_STREAM_FIELD_MISSING',
  );
}

function resolveEventBusConfig(config: EventBusConfig): ResolvedEventBusConfig {
  const streamField = config.streamField ?? DEFAULT_STREAM_FIELD;
  const defaultReadCount = config.defaultReadCount ?? DEFAULT_READ_COUNT;
  const defaultReadBlockMs = config.defaultReadBlockMs ?? DEFAULT_READ_BLOCK_MS;

  assertNonEmptyString(config.streamKey, 'streamKey');
  assertNonEmptyString(config.consumerGroup, 'consumerGroup');
  assertNonEmptyString(config.consumerName, 'consumerName');
  assertNonEmptyString(streamField, 'streamField');
  assertPositiveInteger(defaultReadCount, 'defaultReadCount');
  assertNonNegativeInteger(defaultReadBlockMs, 'defaultReadBlockMs');

  return {
    client: config.client,
    streamKey: config.streamKey,
    consumerGroup: config.consumerGroup,
    consumerName: config.consumerName,
    streamField,
    defaultReadCount,
    defaultReadBlockMs,
  };
}

function normalizeEntryIds(entryIds: string | ReadonlyArray<string>): string[] {
  const normalizedIds = typeof entryIds === 'string' ? [entryIds] : [...entryIds];

  for (const entryId of normalizedIds) {
    assertNonEmptyString(entryId, 'entryId');
  }

  return normalizedIds;
}

function resolveReadCount(value: number | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  assertPositiveInteger(value, 'count');
  return value;
}

function resolveReadBlockMs(value: number | undefined, fallback: number): number {
  if (value === undefined) {
    return fallback;
  }

  assertNonNegativeInteger(value, 'blockMs');
  return value;
}

function resolveStartId(value: string | undefined): string {
  if (value === undefined) {
    return DEFAULT_START_ID;
  }

  assertNonEmptyString(value, 'startId');
  return value;
}

function assertNonEmptyString(value: string, field: string): void {
  if (value.trim().length === 0) {
    throw invalidEventBusConfigError(field);
  }
}

function assertPositiveInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 1) {
    throw invalidEventBusConfigError(field);
  }
}

function assertNonNegativeInteger(value: number, field: string): void {
  if (!Number.isInteger(value) || value < 0) {
    throw invalidEventBusConfigError(field);
  }
}

function invalidEventBusConfigError(field: string): ValidationError {
  return new ValidationError(
    'Event bus configuration is invalid.',
    [{ field, message: `Invalid value for ${field}.` }],
    'EVENT_BUS_CONFIG_INVALID',
  );
}
