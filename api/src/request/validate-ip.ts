import { getEnv } from '../env.js';
import { IpBlocklist } from '../utils/ip-blocklist.js';

export const validateIP = async (ip: string, url: string) => {
	const env = getEnv();

	const ipDenyList = (env['IMPORT_IP_DENY_LIST'] ?? []) as string[];

	if (ipDenyList.length === 0) return;

	const blockList = new IpBlocklist();
	let blockNetworkInterfaces = false;

	try {
		for (const blockNetworkRaw of ipDenyList) {
			const blockNetwork = blockNetworkRaw.trim();

			if (blockNetwork === '0.0.0.0') {
				blockNetworkInterfaces = true;
				blockList.parseSubnet('0.0.0.0/8');
				blockList.parseAddress('::');
				continue;
			}

			if (blockNetwork.includes('-')) {
				blockList.parseRange(blockNetwork);
				continue;
			}

			if (blockNetwork.includes('/')) {
				blockList.parseSubnet(blockNetwork);
				continue;
			}

			blockList.parseAddress(blockNetwork);
		}

		if (blockNetworkInterfaces) {
			blockList.addLocalNetworkInterfaces();
		}
	} catch (error) {
		// error adding blocked ranges to the blocklist; fail closed
		throw new Error(`Requested URL "${url}" resolves to a denied IP address`);
	}

	if (blockList.checkAddress(ip)) {
		throw new Error(`Requested URL "${url}" resolves to a denied IP address`);
	}
};