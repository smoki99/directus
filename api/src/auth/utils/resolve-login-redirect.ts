import { toArray } from '@directus/utils';
import env from '../../env.js';
import isUrlAllowed from '../../utils/is-url-allowed.js';

/**
 * Resolves and validates the redirect URL after a successful SSO login.
 * Returns a safe redirect path or URL, or throws if the redirect is invalid or not allowed.
 * @param redirect URL or relative path to redirect to after login
 * @param opts.provider SSO provider name, used to check provider-specific allow lists
 * @returns Resolved redirect path or URL string
 * @throws If the redirect is not a string, PUBLIC_URL is not defined, or the redirect is not allowed
 */
export function resolveLoginRedirect(redirect: unknown, opts: { provider?: string | undefined } = {}) {
	const publicURL = env['PUBLIC_URL'] as string;

	// Default empty redirect to root
	if (!redirect) return '/';

	if (typeof redirect !== 'string') throw new Error('"redirect" must be a string');

	if (!publicURL) throw new Error('"PUBLIC_URL" must be defined');

	// Absolute redirect; anything that doesn't parse as absolute is treated as a relative path
	let parsedAbsoluteURL: URL;

	try {
		parsedAbsoluteURL = new URL(redirect);
	} catch {
		// Relative URL
		try {
			const dummyDomain = 'http://dummy.local';
			const { protocol: dummyProtocol, host: dummyHost } = new URL(dummyDomain);
			const parsedRelativeURL = new URL(redirect, dummyDomain);

			if (dummyProtocol !== parsedRelativeURL.protocol || dummyHost !== parsedRelativeURL.host) {
				throw new Error('Relative URL mismatch');
			}

			// If the protocol & host match then it is a safe relative path
			return parsedRelativeURL.toString().replace(dummyDomain, '');
		} catch {
			// Unparsable URL
			throw new Error('Invalid relative URL');
		}
	}

	if (!['http:', 'https:'].includes(parsedAbsoluteURL.protocol)) {
		throw new Error('Only http/https redirect protocols are allowed');
	}

	if (opts.provider) {
		const envKey = `AUTH_${opts.provider.toUpperCase()}_REDIRECT_ALLOW_LIST`;

		if (envKey in env) {
			const allowedList = toArray(String(env[envKey]));
			allowedList.push(publicURL);

			if (isUrlAllowed(redirect, allowedList)) {
				return parsedAbsoluteURL.toString();
			}
		}
	}

	let parsedPublicURL: URL;

	try {
		parsedPublicURL = new URL(publicURL);
	} catch {
		throw new Error('PUBLIC_URL must be a valid URL');
	}

	const { protocol: publicProtocol, host: publicHost } = parsedPublicURL;

	// Reject "app" redirects not matching PUBLIC_URL
	if (publicProtocol !== parsedAbsoluteURL.protocol || publicHost !== parsedAbsoluteURL.host) {
		throw new Error('App "redirect" must match PUBLIC_URL');
	}

	return parsedAbsoluteURL.toString();
}