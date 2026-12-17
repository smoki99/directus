import type { Accountability, Permission, SchemaOverview } from '@directus/types';
import knex from 'knex';
import { describe, expect, test, vi } from 'vitest';
import { applySearch } from './apply-query.js';

const schema = {
	collections: {
		test: {
			collection: 'test',
			primary: 'id',
			fields: {
				id: { type: 'uuid', field: 'id', special: null },
				text: { type: 'text', field: 'text', special: null },
				string: { type: 'string', field: 'string', special: null },
				float: { type: 'float', field: 'float', special: null },
				integer: { type: 'integer', field: 'integer', special: null },
				secret: { type: 'string', field: 'secret', special: ['conceal'] },
			},
		},
	},
	relations: [],
} as unknown as SchemaOverview;

const admin: Accountability = { role: 'admin', admin: true };

function accountabilityWithFields(fields: string[] | null): Accountability {
	return {
		role: 'tester',
		admin: false,
		permissions: [
			{
				role: 'tester',
				collection: 'test',
				action: 'read',
				permissions: null,
				validation: null,
				presets: null,
				fields,
			} as Permission,
		],
	};
}

function runSearch(searchQuery: string, accountability?: Accountability) {
	const db = vi.mocked(knex.default({ client: 'sqlite3', useNullAsDefault: true }));
	const queryBuilder = db.queryBuilder();

	applySearch(schema, queryBuilder, searchQuery, 'test', accountability);

	return queryBuilder.toSQL();
}

describe('applySearch', () => {
	test('concealed fields are not searched, even for admin', () => {
		const rawQuery = runSearch('directus', admin);

		expect(rawQuery.sql).toEqual('select * where (LOWER(`test`.`text`) LIKE ? or LOWER(`test`.`string`) LIKE ?)');
		expect(rawQuery.bindings).toEqual(['%directus%', '%directus%']);
	});

	test('concealed fields are not searched irrespective of permissions', () => {
		const rawQuery = runSearch('directus', accountabilityWithFields(['text', 'string', 'secret']));

		expect(rawQuery.sql).toEqual('select * where (LOWER(`test`.`text`) LIKE ? or LOWER(`test`.`string`) LIKE ?)');
		expect(rawQuery.bindings).toEqual(['%directus%', '%directus%']);
	});

	test('removes forbidden field(s) from search', () => {
		const rawQuery = runSearch('directus', accountabilityWithFields(['string']));

		expect(rawQuery.sql).toEqual('select * where (LOWER(`test`.`string`) LIKE ?)');
		expect(rawQuery.bindings).toEqual(['%directus%']);
	});

	test('adds all fields when * is present in field rule', () => {
		const rawQuery = runSearch('1', accountabilityWithFields(['*', 'text']));

		expect(rawQuery.sql).toEqual(
			'select * where (LOWER(`test`.`text`) LIKE ? or LOWER(`test`.`string`) LIKE ? or (`test`.`float` = ?) or (`test`.`integer` = ?))'
		);
		expect(rawQuery.bindings).toEqual(['%1%', '%1%', 1, 1]);
	});

	test('adds all fields for admin', () => {
		const rawQuery = runSearch('1', admin);

		expect(rawQuery.sql).toEqual(
			'select * where (LOWER(`test`.`text`) LIKE ? or LOWER(`test`.`string`) LIKE ? or (`test`.`float` = ?) or (`test`.`integer` = ?))'
		);
		expect(rawQuery.bindings).toEqual(['%1%', '%1%', 1, 1]);
	});

	test('prevents non numeric strings from being cast to a number', () => {
		const rawQuery = runSearch('abc123', admin);

		expect(rawQuery.sql).toEqual('select * where (LOWER(`test`.`text`) LIKE ? or LOWER(`test`.`string`) LIKE ?)');
		expect(rawQuery.bindings).toEqual(['%abc123%', '%abc123%']);
	});

	for (const [number, cast] of [
		['1234', 1234],
		['-128', -128],
		['12.34', 12.34],
		['42.000', 42],
	] as [string, number][]) {
		test(`casts ${number} to ${cast} for numeric fields`, () => {
			const rawQuery = runSearch(number, admin);

			expect(rawQuery.sql).toEqual(
				'select * where (LOWER(`test`.`text`) LIKE ? or LOWER(`test`.`string`) LIKE ? or (`test`.`float` = ?) or (`test`.`integer` = ?))'
			);
			expect(rawQuery.bindings).toEqual([`%${number.toLowerCase()}%`, `%${number.toLowerCase()}%`, cast, cast]);
		});
	}

	test('searches uuid field when search query is a valid uuid', () => {
		const rawQuery = runSearch('4b9adc65-4ad8-4242-9144-fbfc58400d74', accountabilityWithFields(['id', 'text']));

		expect(rawQuery.sql).toEqual('select * where ((`test`.`id` = ?) or LOWER(`test`.`text`) LIKE ?)');
		expect(rawQuery.bindings).toEqual(['4b9adc65-4ad8-4242-9144-fbfc58400d74', '%4b9adc65-4ad8-4242-9144-fbfc58400d74%']);
	});

	test('only applies uuid equality to uuid fields', () => {
		const rawQuery = runSearch('4b9adc65-4ad8-4242-9144-fbfc58400d74', admin);

		expect(rawQuery.sql).toEqual(
			'select * where ((`test`.`id` = ?) or LOWER(`test`.`text`) LIKE ? or LOWER(`test`.`string`) LIKE ?)'
		);
		expect(rawQuery.bindings).toEqual([
			'4b9adc65-4ad8-4242-9144-fbfc58400d74',
			'%4b9adc65-4ad8-4242-9144-fbfc58400d74%',
			'%4b9adc65-4ad8-4242-9144-fbfc58400d74%',
		]);
	});

	test('returns falsy query when no field is searchable', () => {
		const rawQuery = runSearch('searchstring', accountabilityWithFields([]));

		expect(rawQuery.sql).toEqual('select * where (1 = 0)');
		expect(rawQuery.bindings).toEqual([]);
	});

	test('returns falsy query when no read permission exists', () => {
		const rawQuery = runSearch('searchstring', { role: 'tester', admin: false, permissions: [] });

		expect(rawQuery.sql).toEqual('select * where (1 = 0)');
		expect(rawQuery.bindings).toEqual([]);
	});
});