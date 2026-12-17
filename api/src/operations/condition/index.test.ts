import { FailedValidationException } from '@directus/exceptions';
import type { OperationContext } from '@directus/types';
import { describe, expect, test } from 'vitest';

import config from './index.js';

// Cast needed: OperationContext requires fields the operation handler never reads
const asContext = (data: Record<string, unknown>) => ({ data }) as unknown as OperationContext;

describe('Operations / Condition', () => {
	test('returns null when condition passes', () => {
		const filter = {
			status: {
				_eq: true,
			},
		};

		const data = {
			status: true,
		};

		expect(config.handler({ filter }, asContext(data))).toBe(null);
	});

	test('throws sanitized validation errors when conditions fails', () => {
		const filter = {
			status: {
				_eq: true,
			},
		};

		const data = {
			status: false,
		};

		expect.assertions(4); // ensure catch block is reached

		try {
			config.handler({ filter }, asContext(data));
		} catch (err) {
			const errors = err as FailedValidationException[];
			expect(Array.isArray(errors)).toBe(true);
			expect(errors).toHaveLength(1);
			expect(errors[0]).toBeInstanceOf(FailedValidationException);
			expect((errors[0] as FailedValidationException).extensions).toMatchObject({
				field: 'status',
				type: 'eq',
				valid: true,
			});
		}
	});

	test('throws sanitized validation errors when condition is checking for a field that is not included in data', () => {
		const filter = {
			status: {
				_eq: true,
			},
		};

		const data = {};

		expect.assertions(4); // ensure catch block is reached

		try {
			config.handler({ filter }, asContext(data));
		} catch (err) {
			const errors = err as FailedValidationException[];
			expect(Array.isArray(errors)).toBe(true);
			expect(errors).toHaveLength(1);
			expect(errors[0]).toBeInstanceOf(FailedValidationException);
			expect((errors[0] as FailedValidationException).extensions).toMatchObject({
				field: 'status',
				type: 'required',
			});
		}
	});
});