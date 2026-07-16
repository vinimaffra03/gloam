import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { readSupabaseEnv, root } from './supabase-env.mjs';

const apiRequire = createRequire(pathToFileURL(path.join(root, 'apps', 'api', 'package.json')));
const { createClient } = apiRequire('@supabase/supabase-js');
const { Client } = apiRequire('pg');

const PILOT_ORGANIZATION_ID = '00000000-0000-4000-8000-000000000001';
const PILOT_EMAIL = process.env.GLOAM_PILOT_EMAIL ?? 'operator@gloam.local';

const local = readSupabaseEnv();
const apiUrl = process.env.SUPABASE_URL ?? local.apiUrl;
const secretKey = process.env.SUPABASE_SECRET_KEY ?? local.secretKey;
const databaseUrl = process.env.GLOAM_DATABASE_URL ?? local.databaseUrl;

if (!apiUrl || !secretKey || !databaseUrl) {
  throw new Error('Supabase URL, secret key, and database URL are required to seed the pilot.');
}

const supabase = createClient(apiUrl, secretKey, {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
});

let page = 1;
let pilotUser;
while (!pilotUser) {
  const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 });
  if (error) throw error;
  pilotUser = data.users.find((user) => user.email?.toLowerCase() === PILOT_EMAIL.toLowerCase());
  if (pilotUser || data.users.length < 100) break;
  page += 1;
}

if (!pilotUser) {
  const { data, error } = await supabase.auth.admin.createUser({
    email: PILOT_EMAIL,
    email_confirm: true,
  });
  if (error) throw error;
  pilotUser = data.user;
}

const db = new Client({ connectionString: databaseUrl });
await db.connect();
try {
  await db.query('begin');
  await db.query(
    `insert into gloam_private.organizations (id, name)
     values ($1, 'Gloam Pilot')
     on conflict (id) do update set name = excluded.name`,
    [PILOT_ORGANIZATION_ID],
  );
  await db.query(
    `insert into gloam_private.organization_members (organization_id, user_id, role)
     values ($1, $2, 'operator')
     on conflict (organization_id, user_id) do update set role = excluded.role`,
    [PILOT_ORGANIZATION_ID, pilotUser.id],
  );
  await db.query('commit');
} catch (error) {
  await db.query('rollback');
  throw error;
} finally {
  await db.end();
}

console.log(JSON.stringify({ ok: true, email: PILOT_EMAIL, organizationId: PILOT_ORGANIZATION_ID }));
