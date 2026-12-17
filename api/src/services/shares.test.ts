import type { Accountability, SchemaOverview } from '@directus/types';
import knex from 'knex';
import { createTracker, MockClient } from 'knex-mock-client';
import type { MockInstance } from 'vitest';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { InvalidPayloadException } from '../exceptions/index.js';
import { ItemsService } from './items.js';
import { SharesService } from './shares.js';

// Mock needed: argon2's native binding is not built in the test environment and shares.ts imports it eagerly
vi.mock('argon2', () => ({
	default: {
		verify: vi.fn(),
		hash: vi.fn(),
	},
}));
vi.mock('../cache', () => ({
	getCache: vi.fn().mockReturnValue({
		cache: {
			clear: vi.fn(),
		},
		systemCache: {
			clear: vi.fn(),
		},
	}),
}));

const checkAccess = vi.fn();

vi.mock('./authorization.js', () => ({
	AuthorizationService: vi.fn(() => ({
		checkAccess,
	})),
}));

describe('SharesService', () => {
	const schema = { collections: {}, relations: [] } as SchemaOverview;
	const accountability = { role: 'test', admin: false } as Accountability;

	const db = vi.mocked(knex.default({ client: MockClient }));
	const tracker = createTracker(db);

	const service = new SharesService({ knex: db, schema, accountability });

	let updateManySpy: MockInstance;

	beforeEach(() => {
		updateManySpy = vi.spyOn(ItemsService.prototype, 'updateMany').mockResolvedValue([]);
	});

	afterEach(() => {
		tracker.reset();
		vi.restoreAllMocks();
		checkAccess.mockClear();
	});

	test('rejects changing user_created before mutating', async () => {
		await expect(service.updateMany(['1'], { user_created: 'admin' })).rejects.toThrow(InvalidPayloadException);

		expect(updateManySpy).not.toHaveBeenCalled();
	});

	test('validates the given pair without fetching when item and collection are both provided', async () => {
		await service.updateMany(['1'], { collection: 'articles', item: '2' });

		expect(tracker.history.select).toHaveLength(0);

		expect(checkAccess).toHaveBeenCalledWith('share', 'articles', ['2']);
		expect(updateManySpy).toHaveBeenCalledWith(['1'], { collection: 'articles', item: '2' }, undefined);
	});

	test('fetches the missing side and validates each collection once', async () => {
		tracker.on.select('directus_shares').response([
			{ collection: 'articles', item: '1' },
			{ collection: 'posts', item: '9' },
		]);

		await service.updateMany(['1', '2'], { item: '5' });

		expect(checkAccess).toHaveBeenCalledTimes(2);

		expect(checkAccess).toHaveBeenCalledWith('share', 'articles', ['5']);
		expect(checkAccess).toHaveBeenCalledWith('share', 'posts', ['5']);
	});

	test('groups items under a single collection when only collection changes', async () => {
		tracker.on.select('directus_shares').response([
			{ collection: 'articles', item: '1' },
			{ collection: 'posts', item: '9' },
		]);

		await service.updateMany(['1', '2'], { collection: 'reviews' });

		expect(checkAccess).toHaveBeenCalledTimes(1);

		expect(checkAccess).toHaveBeenCalledWith('share', 'reviews', ['1', '9']);
	});

	test('does not run share access checks for regular field updates', async () => {
		await service.updateMany(['1'], { name: 'renamed' });

		expect(checkAccess).not.toHaveBeenCalled();
		expect(updateManySpy).toHaveBeenCalled();
	});
});