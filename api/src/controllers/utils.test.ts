import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';

// argon2's native binding is unavailable in the test environment; the utils router
// only needs it for the unrelated /utils/hash/generate endpoint
vi.mock('argon2', () => ({ default: { hash: vi.fn(), verify: vi.fn() } }));

import router from './utils.js';

function createApp() {
	const app = express();
	app.use(router);
	app.use((error: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
		res.status(400).json({ message: error.message });
	});
	return app;
}

describe('/random/string', () => {
	it('returns a string of 32 characters when no length is given', async () => {
		const response = await request(createApp()).get('/random/string');

		expect(response.status).toBe(200);
		expect(response.body.data).toHaveLength(32);
	});

	it('returns a string of the given length', async () => {
		const response = await request(createApp()).get('/random/string?length=10');

		expect(response.status).toBe(200);
		expect(response.body.data).toHaveLength(10);
	});

	it.each([
		['0', 'greater than or equal to 1'],
		['-1', 'greater than or equal to 1'],
		['501', 'less than or equal to 500'],
		['abc', 'must be a number'],
		['', 'must be a number'],
	])('rejects an invalid length of "%s"', async (length, message) => {
		const response = await request(createApp()).get(`/random/string?length=${length}`);

		expect(response.status).toBe(400);
		expect(response.body.message).toContain(message);
	});
});