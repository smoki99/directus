import type { SchemaOverview } from '@directus/types';
import { describe, expect, test } from 'vitest';
import type { Revision } from '../types/index.js';
import { maskConcealedInRevision } from './revisions.js';

const schema = {
	collections: {
		users: {
			collection: 'users',
			fields: {
				email: { type: 'string', field: 'email', special: null },
				password: { type: 'string', field: 'password', special: ['conceal'] },
			},
		},
	},
	relations: [],
} as unknown as SchemaOverview;

// prepareDelta stores the transformed payload as a plain field-keyed object
function revision(): Revision {
	return {
		collection: 'users',
		item: '1',
		data: { email: 'a@b.c', password: 'secret' },
		delta: { email: 'x@y.z', password: 'secret' },
	} as unknown as Revision;
}

describe('maskConcealedInRevision', () => {
	test('masks concealed fields in revision data', () => {
		const masked = maskConcealedInRevision(revision(), schema);

		expect(masked['data']?.['password']).toBe('**********');
		expect(masked['data']?.['email']).toBe('a@b.c');
	});

	test('masks concealed fields in revision delta', () => {
		const masked = maskConcealedInRevision(revision(), schema);

		expect(masked['delta']?.['password']).toBe('**********');
		expect(masked['delta']?.['email']).toBe('x@y.z');
	});

	test('leaves revisions of collections without concealed fields untouched', () => {
		const rev = { collection: 'articles', data: { password: 'x' }, delta: { password: 'x' } } as unknown as Revision;

		expect(maskConcealedInRevision(rev, schema)).toBe(rev);
	});
});