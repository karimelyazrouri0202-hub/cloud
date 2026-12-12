import type { Pool, PoolConfig } from 'pg';

/**
 * Public certificate of Supabase, which signs the certificates of its own servers: without it, they cannot be checked
 * and the connection is refused. Same file as «Download certificate» in Supabase (Database settings, SSL
 * configuration). Valid until April 2031.
 */
const SUPABASE_CA = `-----BEGIN CERTIFICATE-----
MIIDxDCCAqygAwIBAgIUbLxMod62P2ktCiAkxnKJwtE9VPYwDQYJKoZIhvcNAQEL
BQAwazELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5l
dyBDYXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJh
c2UgUm9vdCAyMDIxIENBMB4XDTIxMDQyODEwNTY1M1oXDTMxMDQyNjEwNTY1M1ow
azELMAkGA1UEBhMCVVMxEDAOBgNVBAgMB0RlbHdhcmUxEzARBgNVBAcMCk5ldyBD
YXN0bGUxFTATBgNVBAoMDFN1cGFiYXNlIEluYzEeMBwGA1UEAwwVU3VwYWJhc2Ug
Um9vdCAyMDIxIENBMIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEAqQXW
QyHOB+qR2GJobCq/CBmQ40G0oDmCC3mzVnn8sv4XNeWtE5XcEL0uVih7Jo4Dkx1Q
DmGHBH1zDfgs2qXiLb6xpw/CKQPypZW1JssOTMIfQppNQ87K75Ya0p25Y3ePS2t2
GtvHxNjUV6kjOZjEn2yWEcBdpOVCUYBVFBNMB4YBHkNRDa/+S4uywAoaTWnCJLUi
cvTlHmMw6xSQQn1UfRQHk50DMCEJ7Cy1RxrZJrkXXRP3LqQL2ijJ6F4yMfh+Gyb4
O4XajoVj/+R4GwywKYrrS8PrSNtwxr5StlQO8zIQUSMiq26wM8mgELFlS/32Uclt
NaQ1xBRizkzpZct9DwIDAQABo2AwXjALBgNVHQ8EBAMCAQYwHQYDVR0OBBYEFKjX
uXY32CztkhImng4yJNUtaUYsMB8GA1UdIwQYMBaAFKjXuXY32CztkhImng4yJNUt
aUYsMA8GA1UdEwEB/wQFMAMBAf8wDQYJKoZIhvcNAQELBQADggEBAB8spzNn+4VU
tVxbdMaX+39Z50sc7uATmus16jmmHjhIHz+l/9GlJ5KqAMOx26mPZgfzG7oneL2b
VW+WgYUkTT3XEPFWnTp2RJwQao8/tYPXWEJDc0WVQHrpmnWOFKU/d3MqBgBm5y+6
jB81TU/RG2rVerPDWP+1MMcNNy0491CTL5XQZ7JfDJJ9CCmXSdtTl4uUQnSuv/Qx
Cea13BX2ZgJc7Au30vihLhub52De4P/4gonKsNHYdbWjg7OWKwNv/zitGDVDB9Y2
CMTyZKG3XEu5Ghl1LEnI3QmEKsqaCLv12BnVjbkSeZsMnevJPs1Ye6TjjJwdik5P
o/bKiIz+Fq8=
-----END CERTIFICATE-----`;

/** What Supabase writes in place of the password, in the address it gives to copy. */
const PASSWORD_PLACEHOLDER = /\[[A-Z-]*PASSWORD\]/i;

/** The address copied from Supabase as it is, with the password in its place. */
export function withPassword(url: string, password: string): string {
  return url.replace(PASSWORD_PLACEHOLDER, encodeURIComponent(password));
}

/**
 * Address of the online PostgreSQL server (DATABASE_URL), or null to use the local database. An address copied from
 * Supabase can keep its [YOUR-PASSWORD]: the password is then in DATABASE_PASSWORD.
 */
export function databaseUrl(): string | null {
  const url = process.env.DATABASE_URL?.trim() ?? '';
  if (!/^postgres(ql)?:\/\//.test(url)) return null;
  if (!PASSWORD_PLACEHOLDER.test(url)) return url;
  const password = process.env.DATABASE_PASSWORD?.trim();
  if (!password) throw new Error('DATABASE_PASSWORD is missing: DATABASE_URL has [YOUR-PASSWORD] in place of the password');
  return withPassword(url, password);
}

/** Supabase accepts connections that are not encrypted: always encrypt them, and check that the server is Supabase's. */
function connectionOptions(url: string): PoolConfig {
  const address = new URL(url);
  if (!/\.supabase\.(com|co)$/.test(address.hostname)) return { connectionString: url };
  // These would replace the `ssl` option below.
  for (const name of ['ssl', 'sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) address.searchParams.delete(name);
  return { connectionString: address.href, ssl: { ca: SUPABASE_CA } };
}

/** Opens connections to a PostgreSQL server, for the store and the scripts. */
export async function createPool(url: string, options: PoolConfig = {}): Promise<Pool> {
  const { Pool } = await import('pg');
  const pool = new Pool({ ...connectionOptions(url), connectionTimeoutMillis: 15_000, ...options });
  // The server closed a connection that was waiting (a restart, for example): the next query opens another one.
  // Without this listener, Node would stop the whole store.
  pool.on('error', (error) => console.warn(`[db] a waiting connection was closed: ${error.message}`));
  return pool;
}
