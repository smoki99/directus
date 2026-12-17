import os from 'node:os';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { getEnv } from '../env.js';
import { validateIP } from './validate-ip.js';

vi.mock('../env', () => ({ getEnv: vi.fn() }));
vi.mock('node:os');

let sample: {
	ip: string;
	url: string;
};

const loopbackInterface: os.NetworkInterfaceInfo = {
	address: '127.0.0.1',
	netmask: '255.0.0.0',
	family: 'IPv4',
	mac: '00:00:00:00:00:00',
	internal: true,
	cidr: '127.0.0.1/8',
};

beforeEach(() => {
	sample = {
		ip: '203.0.113.5',
		url: 'http://example.com/image.jpg',
	};
});

afterEach(() => {
	vi.resetAllMocks();
});

test(`Does nothing if IP is valid`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: [] });
	await validateIP(sample.ip, sample.url);
});

test(`Throws error if passed IP is denylisted`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: [sample.ip] });
	await expect(validateIP(sample.ip, sample.url)).rejects.toThrow(
		`Requested URL "${sample.url}" resolves to a denied IP address`,
	);
});

test(`Throws error if passed IP is inside a denylisted subnet`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: ['192.168.1.0/24'] });
	await expect(validateIP('192.168.1.100', sample.url)).rejects.toThrow();
	await validateIP('10.0.0.1', sample.url);
});

test(`Throws error if passed IP is inside a denylisted range`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: ['10.0.0.1-10.0.0.50'] });
	await expect(validateIP('10.0.0.25', sample.url)).rejects.toThrow();
	await validateIP('10.0.0.51', sample.url);
});

test(`Throws error if deny list is invalid`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: ['invalid'] });
	await expect(validateIP(sample.ip, sample.url)).rejects.toThrow(
		`Requested URL "${sample.url}" resolves to a denied IP address`,
	);
});

test(`Checks against IPs of local networkInterfaces if IP deny list contains 0.0.0.0`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: ['0.0.0.0'] });
	vi.mocked(os.networkInterfaces).mockReturnValue({});
	await validateIP(sample.ip, sample.url);
	expect(os.networkInterfaces).toHaveBeenCalledOnce();
});

test(`Throws error if IP matches resolved local network interface address`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: ['0.0.0.0'] });

	vi.mocked(os.networkInterfaces).mockReturnValue({
		lo0: [loopbackInterface],
		en0: [
			{
				address: '192.168.1.10',
				netmask: '255.0.0.0',
				family: 'IPv4',
				mac: '00:00:00:00:00:00',
				internal: false,
				cidr: '192.168.1.10/24',
			},
		],
	});

	await expect(validateIP('192.168.1.10', sample.url)).rejects.toThrow();
});

test(`Throws error if IP matches resolved local loopback devices`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: ['0.0.0.0'] });
	vi.mocked(os.networkInterfaces).mockReturnValue({
		lo0: [loopbackInterface],
	});

	await expect(validateIP('127.0.0.1', sample.url)).rejects.toThrow();
	await expect(validateIP('127.8.16.32', sample.url)).rejects.toThrow();
	await expect(validateIP('127.127.127.127', sample.url)).rejects.toThrow();
});

test(`Throws error if IPv4-mapped IPv6 loopback address is checked against 0.0.0.0 deny list`, async () => {
	vi.mocked(getEnv).mockReturnValue({ IMPORT_IP_DENY_LIST: ['0.0.0.0'] });

	vi.mocked(os.networkInterfaces).mockReturnValue({
		lo0: [
			loopbackInterface,
			{
				address: '::1',
				netmask: 'ffff:ffff:ffff:ffff:ffff:ffff:ffff:ffff',
				family: 'IPv6',
				mac: '00:00:00:00:00:00',
				internal: true,
				cidr: '::1/128',
				scopeid: 0,
			},
		],
	});

	// IPv4-mapped IPv6 formats that represent 127.0.0.1
	await expect(validateIP('::ffff:7f00:1', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:127.0.0.1', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:7f00:0001', sample.url)).rejects.toThrow();
	await expect(validateIP('0:0:0:0:0:ffff:7f00:1', sample.url)).rejects.toThrow();
	await expect(validateIP('0000:0000:0000:0000:0000:ffff:7f00:0001', sample.url)).rejects.toThrow();

	// Other loopback addresses in IPv4-mapped format
	await expect(validateIP('::ffff:127.0.0.2', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:127.1.1.1', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:7f7f:7f7f', sample.url)).rejects.toThrow(); // 127.127.127.127

	// Pure IPv6 loopback
	await expect(validateIP('::1', sample.url)).rejects.toThrow();
	await expect(validateIP('0:0:0:0:0:0:0:1', sample.url)).rejects.toThrow();
	await expect(validateIP('0000:0000:0000:0000:0000:0000:0000:0001', sample.url)).rejects.toThrow();
});

test(`Throws error if IPv4-mapped IPv6 private network addresses are checked against explicit deny list`, async () => {
	vi.mocked(getEnv).mockReturnValue({
		IMPORT_IP_DENY_LIST: ['192.168.0.0/16', '10.0.0.0/8', '172.16.0.0/12'],
	});

	// IPv4-mapped versions of private network IPs
	await expect(validateIP('::ffff:192.168.1.1', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:c0a8:101', sample.url)).rejects.toThrow(); // 192.168.1.1 in hex
	await expect(validateIP('::ffff:10.0.0.1', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:a00:1', sample.url)).rejects.toThrow(); // 10.0.0.1 in hex
	await expect(validateIP('::ffff:172.16.0.1', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:ac10:1', sample.url)).rejects.toThrow(); // 172.16.0.1 in hex
});

test(`Throws error if IPv4-mapped AWS metadata IP is checked against explicit deny list`, async () => {
	vi.mocked(getEnv).mockReturnValue({
		IMPORT_IP_DENY_LIST: ['169.254.169.254'],
	});

	// IPv4-mapped versions of the cloud metadata service IP
	await expect(validateIP('::ffff:169.254.169.254', sample.url)).rejects.toThrow();
	await expect(validateIP('::ffff:a9fe:a9fe', sample.url)).rejects.toThrow(); // 169.254.169.254 in hex
	await expect(validateIP('0:0:0:0:0:ffff:a9fe:a9fe', sample.url)).rejects.toThrow();
	await expect(validateIP('0000:0000:0000:0000:0000:ffff:a9fe:a9fe', sample.url)).rejects.toThrow();
});