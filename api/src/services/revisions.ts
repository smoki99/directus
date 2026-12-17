import { ForbiddenException, InvalidPayloadException } from '../exceptions/index.js';
import type { AbstractServiceOptions, PrimaryKey, Revision } from '../types/index.js';
import type { Query } from '@directus/types';
import { ItemsService, type QueryOptions } from './items.js';

export class RevisionsService extends ItemsService {
	constructor(options: AbstractServiceOptions) {
		super('directus_revisions', options);
	}

	// ItemsService isn't generic over the collection name; revision rows are Revision-shaped
	override async readOne(key: PrimaryKey, query?: Query, opts?: QueryOptions): Promise<Revision> {
		return maskConcealedInRevision((await super.readOne(key, query, opts)) as unknown as Revision, this.schema);
	}

	override async readMany(keys: PrimaryKey[], query?: Query, opts?: QueryOptions): Promise<Revision[]> {
		return (await super.readMany(keys, query, opts) as unknown as Revision[]).map((revision) =>
			maskConcealedInRevision(revision, this.schema)
		);
	}

	override async readByQuery(query: Query, opts?: QueryOptions): Promise<Revision[]> {
		return (await super.readByQuery(query, opts) as unknown as Revision[]).map((revision) =>
			maskConcealedInRevision(revision, this.schema)
		);
	}

	async revert(pk: PrimaryKey): Promise<void> {
		const revision = await super.readOne(pk);

		if (!revision) throw new ForbiddenException();

		if (!revision['data']) throw new InvalidPayloadException(`Revision doesn't contain data to revert to`);

		const service = new ItemsService(revision['collection'], {
			accountability: this.accountability,
			knex: this.knex,
			schema: this.schema,
		});

		await service.updateOne(revision['item'], revision['data']);
	}
}

/**
 * Revision `data`/`delta` snapshots are stored as raw JSON, which bypasses the
 * field sanitization applied to regular item reads. Mask concealed fields here
 * so revision history can't be used to extract redacted values.
 */
export function maskConcealedInRevision(
	revision: Revision,
	schema: AbstractServiceOptions['schema']
): Revision {
	const fields = schema?.collections?.[revision['collection'] as string]?.fields;

	if (!fields) return revision;

	const concealed = new Set<string>(
		Object.entries(fields)
			.filter(([, field]) => field.special?.includes('conceal'))
			.map(([name]) => name)
	);

	if (concealed.size === 0) return revision;

	const data = revision['data'];

	if (data && typeof data === 'object' && !Array.isArray(data)) {
		for (const key of concealed) {
			if (key in data) data[key] = '**********';
		}
	}

	const delta = revision['delta'];

	// prepareDelta stores the transformed payload as a plain field-keyed object, not a JSON-patch array
	if (delta && typeof delta === 'object') {
		for (const key of concealed) {
			if (key in delta) delta[key] = '**********';
		}
	}

	return revision;
}
