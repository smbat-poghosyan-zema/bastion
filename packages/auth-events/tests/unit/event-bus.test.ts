import { ValidationError } from '@bastion/auth-types';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createEventBus } from '../../src/event-bus.js';
import { serializeEvent } from '../../src/event-schemas.js';
import type { BastionEvent } from '../../src/event-schemas.js';
import type { StreamReadResponse, ValkeyStreamClient } from '../../src/event-bus.js';

const VALID_EVENT: BastionEvent = {
  id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  timestamp: new Date('2026-01-03T00:00:00.000Z'),
  tenantId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
  userId: 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
  type: 'user.signed_out',
  payload: {
    sessionId: 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
  },
};

interface EventBusTestContext {
  client: ValkeyStreamClient;
  xaddMock: ReturnType<
    typeof vi.fn<(stream: string, entryId: string, ...fieldValues: string[]) => Promise<string>>
  >;
  xreadgroupMock: ReturnType<
    typeof vi.fn<(...args: ReadonlyArray<string | number>) => Promise<StreamReadResponse | null>>
  >;
  xackMock: ReturnType<
    typeof vi.fn<(stream: string, group: string, ...entryIds: string[]) => Promise<number>>
  >;
}

describe('event-bus', () => {
  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should publish event with XADD when publish is called', async () => {
    const { xaddMock, client } = createTestContext();
    xaddMock.mockResolvedValueOnce('1710000000000-0');
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    const entryId = await eventBus.publish(VALID_EVENT);

    expect(entryId).toBe('1710000000000-0');
    expect(xaddMock).toHaveBeenCalledTimes(1);
    expect(xaddMock).toHaveBeenCalledWith('bastion:events', '*', 'event', expect.any(String));
  });

  it('should read and deserialize stream entries when XREADGROUP returns entries', async () => {
    const { xreadgroupMock, client } = createTestContext();
    const serializedEvent = serializeEvent(VALID_EVENT);
    xreadgroupMock.mockResolvedValueOnce([
      ['bastion:events', [['1710000000000-0', ['event', serializedEvent]]]],
    ]);
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    const messages = await eventBus.read();

    expect(messages).toHaveLength(1);
    expect(messages[0]?.id).toBe('1710000000000-0');
    expect(messages[0]?.event.type).toBe('user.signed_out');
    expect(messages[0]?.serializedEvent).toBe(serializedEvent);
    expect(xreadgroupMock).toHaveBeenCalledWith(
      'GROUP',
      'auth-workers',
      'consumer-a',
      'COUNT',
      10,
      'BLOCK',
      1000,
      'STREAMS',
      'bastion:events',
      '>',
    );
  });

  it('should return empty array when XREADGROUP does not return entries', async () => {
    const { xreadgroupMock, client } = createTestContext();
    xreadgroupMock.mockResolvedValueOnce(null);
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    const messages = await eventBus.read();

    expect(messages).toEqual([]);
  });

  it('should read using custom options when count blockMs and startId are provided', async () => {
    const { xreadgroupMock, client } = createTestContext();
    xreadgroupMock.mockResolvedValueOnce([]);
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
      defaultReadCount: 25,
      defaultReadBlockMs: 500,
    });

    await eventBus.read({ count: 2, blockMs: 0, startId: '0' });

    expect(xreadgroupMock).toHaveBeenCalledWith(
      'GROUP',
      'auth-workers',
      'consumer-a',
      'COUNT',
      2,
      'BLOCK',
      0,
      'STREAMS',
      'bastion:events',
      '0',
    );
  });

  it('should acknowledge multiple entries with XACK when entry IDs are provided', async () => {
    const { xackMock, client } = createTestContext();
    xackMock.mockResolvedValueOnce(2);
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    const acknowledged = await eventBus.acknowledge(['1710000000000-0', '1710000000001-0']);

    expect(acknowledged).toBe(2);
    expect(xackMock).toHaveBeenCalledWith(
      'bastion:events',
      'auth-workers',
      '1710000000000-0',
      '1710000000001-0',
    );
  });

  it('should return zero acknowledgements when no entry IDs are provided', async () => {
    const { xackMock, client } = createTestContext();
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    const acknowledged = await eventBus.acknowledge([]);

    expect(acknowledged).toBe(0);
    expect(xackMock).not.toHaveBeenCalled();
  });

  it('should throw ValidationError when event field is missing from stream entry', async () => {
    const { xreadgroupMock, client } = createTestContext();
    xreadgroupMock.mockResolvedValueOnce([
      ['bastion:events', [['1710000000000-0', ['other', 'value']]]],
    ]);
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    await expect(eventBus.read()).rejects.toMatchObject({
      code: 'EVENT_STREAM_FIELD_MISSING',
    });
  });

  it('should throw ValidationError when stream fields are not key value pairs', async () => {
    const { xreadgroupMock, client } = createTestContext();
    xreadgroupMock.mockResolvedValueOnce([['bastion:events', [['1710000000000-0', ['event']]]]]);
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    await expect(eventBus.read()).rejects.toMatchObject({
      code: 'EVENT_STREAM_FIELDS_INVALID',
    });
  });

  it('should throw ValidationError when read options are invalid', async () => {
    const { client } = createTestContext();
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    await expect(eventBus.read({ count: 0 })).rejects.toThrow(ValidationError);
    await expect(eventBus.read({ blockMs: -1 })).rejects.toThrow(ValidationError);
    await expect(eventBus.read({ startId: '   ' })).rejects.toThrow(ValidationError);
  });

  it('should throw ValidationError when event bus configuration is invalid', () => {
    const { client } = createTestContext();

    expect(() =>
      createEventBus({
        client,
        streamKey: '',
        consumerGroup: 'auth-workers',
        consumerName: 'consumer-a',
      }),
    ).toThrow(ValidationError);
    expect(() =>
      createEventBus({
        client,
        streamKey: 'bastion:events',
        consumerGroup: '',
        consumerName: 'consumer-a',
      }),
    ).toThrow(ValidationError);
    expect(() =>
      createEventBus({
        client,
        streamKey: 'bastion:events',
        consumerGroup: 'auth-workers',
        consumerName: '',
      }),
    ).toThrow(ValidationError);
    expect(() =>
      createEventBus({
        client,
        streamKey: 'bastion:events',
        consumerGroup: 'auth-workers',
        consumerName: 'consumer-a',
        defaultReadCount: 0,
      }),
    ).toThrow(ValidationError);
    expect(() =>
      createEventBus({
        client,
        streamKey: 'bastion:events',
        consumerGroup: 'auth-workers',
        consumerName: 'consumer-a',
        defaultReadBlockMs: -1,
      }),
    ).toThrow(ValidationError);
  });

  it('should throw ValidationError when acknowledge receives blank entry ID', async () => {
    const { client } = createTestContext();
    const eventBus = createEventBus({
      client,
      streamKey: 'bastion:events',
      consumerGroup: 'auth-workers',
      consumerName: 'consumer-a',
    });

    await expect(eventBus.acknowledge('   ')).rejects.toThrow(ValidationError);
  });
});

function createTestContext(): EventBusTestContext {
  const xaddMock = vi.fn(
    async (_stream: string, _entryId: string, ..._fieldValues: string[]): Promise<string> => '0-0',
  );
  const xreadgroupMock = vi.fn(
    async (..._args: ReadonlyArray<string | number>): Promise<StreamReadResponse | null> => null,
  );
  const xackMock = vi.fn(
    async (_stream: string, _group: string, ..._entryIds: string[]): Promise<number> => 0,
  );

  return {
    client: {
      xadd: (stream, entryId, ...fieldValues) => xaddMock(stream, entryId, ...fieldValues),
      xreadgroup: (...args) => xreadgroupMock(...args),
      xack: (stream, group, ...entryIds) => xackMock(stream, group, ...entryIds),
    },
    xaddMock,
    xreadgroupMock,
    xackMock,
  };
}
