import { FailedValidationException } from '@directus/exceptions';
import type { Filter } from '@directus/types';
import { defineOperationApi, validatePayload } from '@directus/utils';

type Options = {
	filter: Filter;
};

export default defineOperationApi<Options>({
	id: 'condition',

	handler: ({ filter }, { data }) => {
		const errors = validatePayload(filter, data, { requireAll: true });

		if (errors.length > 0) {
			// sanitize and format errors; never leak raw validation errors into the response
			const validationErrors = errors
				.map((error) => error.details.map((details) => new FailedValidationException(details)))
				.flat();

			throw validationErrors;
		} else {
			return null;
		}
	},
});
