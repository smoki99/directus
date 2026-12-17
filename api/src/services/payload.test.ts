import type { SchemaOverview } from '@directus/types';
import type { Knex } from 'knex';
import knex from 'knex';
import { MockClient, Tracker, createTracker } from 'knex-mock-client';
import type { MockedFunction } from 'vitest';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Helpers } from '../../src/database/helpers/index.js';
import { getHelpers } from '../../src/database/helpers/index.js';
import { PayloadService } from '../../src/services/index.js';

vi.mock('../../src/database/index', () => ({
	getDatabaseClient: vi.fn().mockReturnValue('postgres'),
}));

// argon2's native binding is unavailable in the test environment; it's only pulled in
// transitively through the services barrel import
vi.mock('argon2', () => ({ default: { hash: vi.fn(), verify: vi.fn() } }));

describe('Integration Tests', () => {
	let db: MockedFunction<Knex>;
	let tracker: Tracker;

	beforeAll(async () => {
		db = vi.mocked(knex.default({ client: MockClient }));
		tracker = createTracker(db);
	});

	afterEach(() => {
		tracker.reset();
	});

	describe('Services / PayloadService', () => {
		describe('transformers', () => {
			let service: PayloadService;
			let helpers: Helpers;

			beforeEach(() => {
				service = new PayloadService('test', {
					knex: db,
					schema: { collections: {}, relations: [] },
				});

				helpers = getHelpers(db);
			});

			describe('csv', () => {
				it('Returns undefined for illegal values', async () => {
					const result = await service.transformers['cast-csv']!({
						value: 123,
						action: 'read',
						payload: {},
						accountability: { role: null },
						specials: [],
						helpers,
					});

					expect(result).toBe(undefined);
				});

				it('Returns [] for empty strings', async () => {
					const result = await service.transformers['cast-csv']!({
						value: '',
						action: 'read',
						payload: {},
						accountability: { role: null },
						specials: [],
						helpers,
					});

					expect(result).toMatchObject([]);
				});

				it('Returns array values as is', async () => {
					const result = await service.transformers['cast-csv']!({
						value: ['test', 'directus'],
						action: 'read',
						payload: {},
						accountability: { role: null },
						specials: [],
						helpers,
					});

					expect(result).toEqual(['test', 'directus']);
				});

				it('Splits the CSV string', async () => {
					const result = await service.transformers['cast-csv']!({
						value: 'test,directus',
						action: 'read',
						payload: {},
						accountability: { role: null },
						specials: [],
						helpers,
					});

					expect(result).toMatchObject(['test', 'directus']);
				});

				it('Saves array values as joined string', async () => {
					const result = await service.transformers['cast-csv']!({
						value: ['test', 'directus'],
						action: 'create',
						payload: {},
						accountability: { role: null },
						specials: [],
						helpers,
					});

					expect(result).toBe('test,directus');
				});

				it('Saves string values as is', async () => {
					const result = await service.transformers['cast-csv']!({
						value: 'test,directus',
						action: 'create',
						payload: {},
						accountability: { role: null },
						specials: [],
						helpers,
					});

					expect(result).toBe('test,directus');
				});
			});
		});

		describe('processDates', () => {
			let service: PayloadService;

			const dateFieldId = 'date_field';
			const dateTimeFieldId = 'datetime_field';
			const timestampFieldId = 'timestamp_field';

			beforeEach(() => {
				service = new PayloadService('test', {
					knex: db,
					schema: {
						collections: {
							test: {
								collection: 'test',
								primary: 'id',
								singleton: false,
								sortField: null,
								note: null,
								accountability: null,
								fields: {
									[dateFieldId]: {
										field: dateFieldId,
										defaultValue: null,
										nullable: true,
										generated: false,
										type: 'date',
										dbType: 'date',
										precision: null,
										scale: null,
										special: [],
										note: null,
										validation: null,
										alias: false,
									},
									[dateTimeFieldId]: {
										field: dateTimeFieldId,
										defaultValue: null,
										nullable: true,
										generated: false,
										type: 'dateTime',
										dbType: 'datetime',
										precision: null,
										scale: null,
										special: [],
										note: null,
										validation: null,
										alias: false,
									},
									[timestampFieldId]: {
										field: timestampFieldId,
										defaultValue: null,
										nullable: true,
										generated: false,
										type: 'timestamp',
										dbType: 'timestamp',
										precision: null,
										scale: null,
										special: [],
										note: null,
										validation: null,
										alias: false,
									},
								},
							},
						},
						relations: [],
					},
				});
			});

			describe('processes dates', () => {
				it('with zero values', () => {
					const result = service.processDates(
						[
							{
								[dateFieldId]: '0000-00-00',
								[dateTimeFieldId]: '0000-00-00 00:00:00',
								[timestampFieldId]: '0000-00-00 00:00:00.000',
							},
						],
						'read'
					);

					expect(result).toMatchObject([
						{
							[dateFieldId]: null,
							[dateTimeFieldId]: null,
							[timestampFieldId]: null,
						},
					]);
				});

				it('with typical values', () => {
					const result = service.processDates(
						[
							{
								[dateFieldId]: '2022-01-10',
								[dateTimeFieldId]: '2021-09-31 12:34:56',
								[timestampFieldId]: '1980-12-08 00:11:22.333',
							},
						],
						'read'
					);

					expect(result).toMatchObject([
						{
							[dateFieldId]: '2022-01-10',
							[dateTimeFieldId]: '2021-10-01T12:34:56',
							[timestampFieldId]: new Date('1980-12-08 00:11:22.333').toISOString(),
						},
					]);
				});

				it('with date object values', () => {
					const result = service.processDates(
						[
							{
								[dateFieldId]: new Date(1666777777000),
								[dateTimeFieldId]: new Date(1666666666000),
								[timestampFieldId]: new Date(1666555444333),
							},
						],
						'read'
					);

					expect(result).toMatchObject([
						{
							[dateFieldId]: toLocalISOString(new Date(1666777777000)).slice(0, 10),
							[dateTimeFieldId]: toLocalISOString(new Date(1666666666000)),
							[timestampFieldId]: new Date(1666555444333).toISOString(),
						},
					]);
				});
			});
		});

		describe('processAggregates', () => {
			let service: PayloadService;

			const REDACT_STR = '**********';

			const concealSchema = {
				collections: {
					test: {
						collection: 'test',
						primary: 'id',
						fields: {
							id: { type: 'integer', field: 'id', special: null },
							name: { type: 'string', field: 'name', special: null },
							secret: { type: 'string', field: 'secret', special: ['conceal'] },
						},
					},
				},
				relations: [],
			} as unknown as SchemaOverview;

			beforeEach(() => {
				service = new PayloadService('test', {
					knex: db,
					schema: concealSchema,
				});
			});

			it('redacts concealed fields in aggregate results', async () => {
				const payload: Record<string, unknown>[] = [{ 'min->secret': 'actual-secret' }];

				await service.processAggregates(payload);

				expect(payload[0]!['min']).toMatchObject({ secret: REDACT_STR });
			});

			it('redacts concealed fields with a null value', async () => {
				const payload: Record<string, unknown>[] = [{ 'max->secret': null }];

				await service.processAggregates(payload);

				expect(payload[0]!['max']).toMatchObject({ secret: null });
			});

			it('does not modify non-special fields', async () => {
				const payload: Record<string, unknown>[] = [{ 'count->name': 42 }];

				await service.processAggregates(payload);

				expect(payload[0]!['count']).toMatchObject({ name: 42 });
			});

			it('removes the flat arrow-delimited keys from the payload', async () => {
				const payload: Record<string, unknown>[] = [{ 'min->secret': 'actual-secret' }];

				await service.processAggregates(payload);

				expect(payload[0]).not.toHaveProperty('min->secret');
			});

			it('handles multiple aggregate operations on the same concealed field', async () => {
				const payload: Record<string, unknown>[] = [{ 'min->secret': 'min-value', 'max->secret': 'max-value' }];

				await service.processAggregates(payload);

				expect(payload[0]!['min']).toMatchObject({ secret: REDACT_STR });
				expect(payload[0]!['max']).toMatchObject({ secret: REDACT_STR });
			});

			it('preserves all fields when multiple fields share the same aggregate operation', async () => {
				const payload: Record<string, unknown>[] = [{ 'min->secret': 'actual-secret', 'min->name': 'Alice' }];

				await service.processAggregates(payload);

				expect(payload[0]!['min']).toMatchObject({ secret: REDACT_STR, name: 'Alice' });
			});

			it('leaves plain aggregate keys untouched', async () => {
				// When count(*) is used, the DB returns { count: '1' } and not { 'count->*': '1' }
				const payload: Record<string, unknown>[] = [{ count: '1' }];

				await service.processAggregates(payload);

				expect(payload).toMatchObject([{ count: '1' }]);
			});
		});
	});
});

function toLocalISOString(date: Date) {
	const year = String(date.getFullYear());
	const month = String(date.getMonth() + 1).padStart(2, '0');
	const day = String(date.getDate()).padStart(2, '0');
	const hours = String(date.getHours()).padStart(2, '0');
	const minutes = String(date.getMinutes()).padStart(2, '0');
	const seconds = String(date.getSeconds()).padStart(2, '0');

	return `${year}-${month}-${day}T${hours}:${minutes}:${seconds}`;
}
