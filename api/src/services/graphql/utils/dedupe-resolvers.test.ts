import type { GraphQLResolveInfo, OperationDefinitionNode } from 'graphql';
import { parse } from 'graphql';
import { describe, expect, it, vi } from 'vitest';
import type { GraphQLParams } from '../../../types/index.js';
import { dedupeRelationalResolver, dedupeResolver, resolverCacheKey } from './dedupe-resolvers.js';

type DedupeResolverParams = {
	source: unknown;
	args: Record<string, unknown>;
	context: GraphQLParams['contextValue'];
	info: GraphQLResolveInfo;
};


function makeContext() {
	return { cache: new Map<string, Promise<unknown>>() } as GraphQLParams['contextValue'];
}

function makeInfo(fieldName: string, selectionSetSource?: string): GraphQLResolveInfo {
	const source = selectionSetSource ? `{ ${fieldName} ${selectionSetSource} }` : `{ ${fieldName} }`;
	const operation = parse(source).definitions[0] as OperationDefinitionNode;
	const fieldNode = operation.selectionSet.selections[0];

	// Narrowed to the fields the cache key actually reads
	return { fieldName, fieldNodes: [fieldNode] } as unknown as GraphQLResolveInfo;
}

describe('resolverCacheKey', () => {
	it('produces a stable key for the same field, args, and selection', () => {
		const info1 = makeInfo('articles', '{ id title }');
		const info2 = makeInfo('articles', '{ id title }');
		const args = { filter: { status: 'published' } };

		expect(resolverCacheKey(args, info1)).toBe(resolverCacheKey(args, info2));
	});

	it('produces different keys for different selections', () => {
		const info1 = makeInfo('articles', '{ id title }');
		const info2 = makeInfo('articles', '{ id body }');
		const args = {};

		expect(resolverCacheKey(args, info1)).not.toBe(resolverCacheKey(args, info2));
	});

	it('produces different keys for different args', () => {
		const info = makeInfo('articles');

		expect(resolverCacheKey({ limit: 1 }, info)).not.toBe(resolverCacheKey({ limit: 2 }, info));
	});
});

describe('dedupeResolver', () => {
	it('deduplicates concurrent calls with identical inputs', async () => {
		const resolver = vi.fn(async () => 'result');
		const wrapped = dedupeResolver(resolver);
		const context = makeContext();
		const info = makeInfo('testField', '{ id }');
		const args = { a: 1 };

		const [r1, r2] = await Promise.all([
			wrapped({}, args, context, info),
			wrapped({}, args, context, info),
		]);

		expect(resolver).toHaveBeenCalledTimes(1);
		expect(r1).toBe('result');
		expect(r2).toBe('result');
	});

	it('does not deduplicate calls with different args', async () => {
		const resolver = vi.fn(async (_: unknown, args: Record<string, unknown>) => args['a']);
		const wrapped = dedupeResolver(resolver);
		const context = makeContext();
		const info = makeInfo('testField', '{ id }');

		const [r1, r2] = await Promise.all([
			wrapped({}, { a: 1 }, context, info),
			wrapped({}, { a: 2 }, context, info),
		]);

		expect(resolver).toHaveBeenCalledTimes(2);
		expect(r1).toBe(1);
		expect(r2).toBe(2);
	});

	it('does not deduplicate calls with different selections', async () => {
		const resolver = vi.fn(async () => 'result');
		const wrapped = dedupeResolver(resolver);
		const context = makeContext();

		await Promise.all([
			wrapped({}, {}, context, makeInfo('testField', '{ id }')),
			wrapped({}, {}, context, makeInfo('testField', '{ title }')),
		]);

		expect(resolver).toHaveBeenCalledTimes(2);
	});

	it('uses the override key when provided', async () => {
		const resolver = vi.fn(async () => 'result');
		const wrapped = dedupeResolver(resolver, 'fixed-key');
		const context = makeContext();

		await Promise.all([
			wrapped({}, { a: 1 }, context, makeInfo('fieldA', '{ id }')),
			wrapped({}, { b: 2 }, context, makeInfo('fieldB', '{ title }')),
		]);

		expect(resolver).toHaveBeenCalledTimes(1);
	});

	it('re-invokes the resolver on subsequent calls with different args', async () => {
		let count = 0;
		const resolver = vi.fn(async () => ++count);
		const wrapped = dedupeResolver(resolver);
		const context = makeContext();
		const info = makeInfo('testField', '{ id }');

		expect(await wrapped({}, { a: 1 }, context, info)).toBe(1);
		expect(await wrapped({}, { a: 2 }, context, info)).toBe(2);
		expect(resolver).toHaveBeenCalledTimes(2);
	});
});

describe('dedupeRelationalResolver', () => {
	it('deduplicates concurrent calls with identical inputs', async () => {
		const resolver = vi.fn(async (_rp: DedupeResolverParams) => 'result');
		const wrapped = dedupeRelationalResolver(resolver);
		const context = makeContext();
		const info = makeInfo('testField', '{ id }');

		const [r1, r2] = await Promise.all([
			wrapped({ source: undefined, args: {}, context, info }),
			wrapped({ source: undefined, args: {}, context, info }),
		]);

		expect(resolver).toHaveBeenCalledTimes(1);
		expect(r1).toBe('result');
		expect(r2).toBe('result');
	});

	it('writes the resolved value to context.data', async () => {
		const resolver = vi.fn(async (_rp: DedupeResolverParams) => ({ id: 1 }));
		const wrapped = dedupeRelationalResolver(resolver);
		const context = makeContext();
		const info = makeInfo('testField', '{ id }');

		await wrapped({ source: undefined, args: {}, context, info });

		expect(context.data).toEqual({ id: 1 });
	});

	it('does not deduplicate calls with different args', async () => {
		const resolver = vi.fn(async ({ args }: DedupeResolverParams) => args['a']);
		const wrapped = dedupeRelationalResolver(resolver);
		const context = makeContext();
		const info = makeInfo('testField', '{ id }');

		const [r1, r2] = await Promise.all([
			wrapped({ source: undefined, args: { a: 1 }, context, info }),
			wrapped({ source: undefined, args: { a: 2 }, context, info }),
		]);

		expect(resolver).toHaveBeenCalledTimes(2);
		expect(r1).toBe(1);
		expect(r2).toBe(2);
	});
});