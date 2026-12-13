// Runs the GilgitWheels migration + seed in PGlite with Supabase stubs, then
// exercises the RLS policies and triggers as different users.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync, readdirSync } from 'node:fs';

const root = process.argv[2] ?? process.cwd();
const db = new PGlite();

const stubs = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema storage;
create table auth.users (id uuid primary key, phone text, email text, raw_user_meta_data jsonb);
create function auth.uid() returns uuid language sql stable as $$
  select nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid $$;
create table storage.buckets (id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
create table storage.objects (id serial primary key, bucket_id text, name text);
alter table storage.objects enable row level security;
create function storage.foldername(name text) returns text[] language sql immutable as $$
  select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
grant usage on schema public, auth, storage to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;
grant all on storage.objects to anon, authenticated;
grant usage on all sequences in schema storage to anon, authenticated;
`;

await db.exec(stubs);
const migrations = readdirSync(`${root}/supabase/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) await db.exec(readFileSync(`${root}/supabase/migrations/${f}`, 'utf8'));
await db.exec(readFileSync(`${root}/supabase/seed.sql`, 'utf8'));

const A = '00000000-0000-0000-0000-00000000000a';
const B = '00000000-0000-0000-0000-00000000000b';
const C = '00000000-0000-0000-0000-00000000000c';
const D = '00000000-0000-0000-0000-00000000000d';
await db.exec(`insert into auth.users (id, phone) values ('${A}','923001111111'),('${B}','923002222222'),('${C}','923003333333');
               insert into auth.users (id, email) values ('${D}','Seller.D@Example.com');
               update public.profiles set role='admin' where id='${C}';
               update public.profiles set whatsapp='+923001111111' where id in ('${A}','${B}');`);

let pass = 0, fail = 0;
async function as(who, sql) {
  await db.exec('reset role; reset request.jwt.claims;');
  if (who === 'anon') {
    await db.exec(`set request.jwt.claims = '{"role":"anon"}'; set role anon;`);
  } else if (who) {
    await db.exec(`set request.jwt.claims = '{"sub":"${who}","role":"authenticated"}'; set role authenticated;`);
  }
  try { return await db.query(sql); } finally { await db.exec('reset role; reset request.jwt.claims;'); }
}
async function expectOk(name, who, sql, check) {
  try {
    const r = await as(who, sql);
    const ok = check ? check(r.rows) : true;
    if (ok) pass++; else fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' -> ' + JSON.stringify(r.rows)}`);
    return r.rows;
  } catch (e) { fail++; console.log(`FAIL ${name} -> threw ${e.message}`); }
}
async function expectErr(name, who, sql, msg) {
  try { await as(who, sql); fail++; console.log(`FAIL ${name} -> no error`); }
  catch (e) {
    const ok = !msg || e.message.includes(msg);
    if (ok) pass++; else fail++;
    console.log(`${ok ? 'PASS' : 'FAIL'} ${name} (${e.message})`);
  }
}

const ids = async (t, slug) => (await db.query(`select id from public.${t} where slug=$1`, [slug])).rows[0].id;
const toyota = await ids('makes', 'toyota');
const prado = (await db.query(`select id from public.models where slug='prado' and make_id=$1`, [toyota])).rows[0].id;
const civic = (await db.query(`select id from public.models where slug='civic'`)).rows[0].id;
const gilgit = await ids('towns', 'gilgit');
const mingora = await ids('towns', 'mingora');

const ins = (owner, status, town, chassis, model = prado) => `insert into public.listings
  (owner_id, make_id, model_id, year, fuel, transmission, body_type, drive, price_pkr, town_id, paperwork_status, registration_area, chassis_no)
  values ('${owner}', ${toyota}, ${model}, 2015, 'diesel', 'automatic', 'suv', '4wd', 7600000, ${town}, '${status}', 'gb', ${chassis ? `'${chassis}'` : 'null'})
  returning id, status, chassis_no`;

await expectOk('seed loaded', null, `select (select count(*) from public.towns)::int t, (select count(*) from public.paperwork_statuses)::int p`,
  r => r[0].t === 25 && r[0].p === 5);
await expectOk('profiles auto-created with + phone', null, `select phone from public.profiles where id='${A}'`, r => r[0].phone === '+923001111111');

const a1 = await expectOk('private seller ad starts pending; chassis normalised', A, ins(A, 'ncp_gb_temp', gilgit, 'abc-123 456'),
  r => r[0].status === 'pending' && r[0].chassis_no === 'ABC123456');
const a1id = a1?.[0]?.id;
await expectErr('NCP GB-temp ad blocked in Mingora', A, ins(A, 'ncp_gb_temp', mingora, null), 'PAPERWORK_TOWN_NOT_ALLOWED');
await expectOk('custom-paid ad allowed in Mingora', A, ins(A, 'custom_paid', mingora, null), r => r[0].status === 'pending');
await expectErr('model must match make', A, ins(A, 'custom_paid', gilgit, null, civic), 'MODEL_MAKE_MISMATCH');
await expectErr('cannot post as another user', A, ins(B, 'custom_paid', gilgit, null), 'row-level security');
await expectErr('owner cannot self-approve', A, `update public.listings set status='live' where id='${a1id}'`, 'STATUS_CHANGE_NOT_ALLOWED');
await expectOk('anon sees no pending ads', 'anon', `select count(*)::int n from public.listings_public`, r => r[0].n === 0);
await expectOk('anon cannot read base table', 'anon', `select count(*)::int n from public.listings`, r => r[0].n === 0);

await expectOk('admin approves', C, `update public.listings set status='live' where id='${a1id}' returning status, published_at`,
  r => r[0].status === 'live' && r[0].published_at);
await expectOk('approval logged', C, `select action from public.admin_log where target_id='${a1id}'`, r => r[0]?.action === 'listing_live');
await expectOk('anon sees live ad with masked chassis + phone', 'anon',
  `select chassis_masked, contact_phone, drive_note_en from public.listings_public`,
  r => r.length === 1 && r[0].chassis_masked === '•'.repeat(5) + '3456' && r[0].contact_phone === '+923001111111');

await expectErr('duplicate active chassis blocked', B, ins(B, 'custom_paid', gilgit, 'ABC 123456'), 'CHASSIS_DUPLICATE');
await db.exec(`insert into public.flagged_chassis (chassis_no) values ('STOLEN1')`);
await expectErr('flagged chassis blocked', B, ins(B, 'custom_paid', gilgit, 'stolen-1'), 'CHASSIS_FLAGGED');

const dealerSql = `insert into public.dealers (owner_id, slug, name, town_id, whatsapp, verified)
  values ('${B}', 'karakoram-motors', 'Karakoram Motors', ${gilgit}, '+923002222222', true) returning verified`;
await expectOk('dealer cannot self-verify', B, dealerSql, r => r[0].verified === false);
await expectOk('dealer gets dealer role', null, `select role from public.profiles where id='${B}'`, r => r[0].role === 'dealer');
await expectOk('unverified dealer ad is pending', B, ins(B, 'custom_paid', gilgit, null), r => r[0].status === 'pending');
await expectOk('admin verifies dealer (logged)', C,
  `update public.dealers set verified=true where owner_id='${B}' returning verified, verified_at`, r => r[0].verified && r[0].verified_at);
const b1 = await expectOk('verified dealer ad goes live', B, ins(B, 'custom_paid', gilgit, 'XYZ999'), r => r[0].status === 'live');
await expectOk('dealer ad has seller_type dealer', B, `select seller_type, dealer_id from public.listings where id='${b1?.[0]?.id}'`,
  r => r[0].seller_type === 'dealer' && r[0].dealer_id);

await expectOk('editing a live private ad re-queues it', A,
  `update public.listings set price_pkr=7000000 where id='${a1id}' returning status`, r => r[0].status === 'pending');
await expectOk('owner can mark sold', B, `update public.listings set status='sold' where id='${b1?.[0]?.id}' returning status`,
  r => r[0].status === 'sold');
await expectErr('report on non-live ad refused', 'anon',
  `insert into public.reports (listing_id, reason) values ('${a1id}', 'fake')`, 'row-level security');
await expectOk('admin re-approves', C, `update public.listings set status='live' where id='${a1id}' returning status`, r => r[0].status === 'live');
await expectOk('anon can report live ad', 'anon', `insert into public.reports (listing_id, reason) values ('${a1id}', 'fake')`);
await expectOk('anon cannot read reports', 'anon', `select count(*)::int n from public.reports`, r => r[0].n === 0);
await expectOk('admin sees report', C, `select count(*)::int n from public.reports where status='open'`, r => r[0].n === 1);

await expectOk('owner adds photo', A,
  `insert into public.listing_photos (listing_id, position, path, thumb_path) values ('${a1id}', 0, 'p', 't') returning id`);
await expectOk('adding a photo re-queued the live ad', A, `select status from public.listings where id='${a1id}'`, r => r[0].status === 'pending');
await expectOk('admin approves it again', C, `update public.listings set status='live' where id='${a1id}' returning status`, r => r[0].status === 'live');
await expectOk('anon sees photo of live ad', 'anon', `select count(*)::int n from public.listing_photos`, r => r[0].n === 1);
await expectErr('other user cannot add photo', B,
  `insert into public.listing_photos (listing_id, position, path, thumb_path) values ('${a1id}', 1, 'p', 't')`, 'row-level security');
await expectOk('anon sees cover thumb', 'anon', `select cover_thumb from public.listings_public where id='${a1id}'`, r => r[0].cover_thumb === 't');

await expectOk('user cannot make self admin', A, `update public.profiles set role='admin', full_name='Ali' where id='${A}' returning role, full_name`,
  r => r[0].role === 'user' && r[0].full_name === 'Ali');
await expectOk('user cannot read other profiles', A, `select count(*)::int n from public.profiles`, r => r[0].n === 1);
await expectOk('admin bans user (logged)', C, `update public.profiles set banned=true where id='${A}' returning banned`, r => r[0].banned);
await expectOk('ban log exists', C, `select count(*)::int n from public.admin_log where action='ban_user'`, r => r[0].n === 1);
await expectErr('banned user cannot post', A, ins(A, 'custom_paid', gilgit, null), 'row-level security');
await expectOk('banned seller ads hidden from public', 'anon', `select count(*)::int n from public.listings_public where id='${a1id}'`, r => r[0].n === 0);

await expectOk('user uploads to own folder', B,`insert into storage.objects (bucket_id, name) values ('listing-photos', '${B}/x/0.webp')`);
await expectErr('user cannot upload to other folder', B, `insert into storage.objects (bucket_id, name) values ('listing-photos', '${C}/x/0.webp')`, 'row-level security');

await expectOk('email-only user gets a profile with email, no phone, no whatsapp', null,
  `select email, phone, whatsapp from public.profiles where id='${D}'`,
  r => r[0].email === 'Seller.D@Example.com' && r[0].phone === null && r[0].whatsapp === null);
await expectErr('email seller without WhatsApp cannot post', D, ins(D, 'custom_paid', gilgit, null), 'WHATSAPP_REQUIRED');
await expectOk('user can set own WhatsApp number', D, `update public.profiles set whatsapp='+923451234567' where id='${D}' returning whatsapp`, r => r[0].whatsapp === '+923451234567');
await expectErr('invalid WhatsApp number rejected', D, `update public.profiles set whatsapp='0345' where id='${D}'`, 'check');
await expectOk('user cannot change own email', D, `update public.profiles set email='x@y.com' where id='${D}' returning email`, r => r[0].email === 'Seller.D@Example.com');
const d1 = await expectOk('email seller can post once WhatsApp is set', D, ins(D, 'custom_paid', gilgit, 'EMAILCAR1'), r => r[0].status === 'pending');
await expectOk('admin approves email seller ad', C, `update public.listings set status='live' where id='${d1?.[0]?.id}' returning status`, r => r[0].status === 'live');
await expectOk('public contact number is the seller WhatsApp', 'anon', `select contact_phone from public.listings_public where id='${d1?.[0]?.id}'`, r => r[0]?.contact_phone === '+923451234567');

// Photo edits
const d1id = d1?.[0]?.id;
const ph = (uid, lid, ...names) => `'${JSON.stringify(names.map((n) => ({ path: `${uid}/${lid}/${n}.webp`, thumb_path: `${uid}/${lid}/${n}_t.webp`, width: 10, height: 10 })))}'::jsonb`;
await expectOk('owner sets photos', D, `select public.set_listing_photos('${d1id}', ${ph(D, d1id, 'a', 'b')})`);
await expectOk('photo change on a live ad re-queues it', D, `select status from public.listings where id='${d1id}'`, r => r[0].status === 'pending');
await expectOk('photos keep the given order', D, `select path, position from public.listing_photos where listing_id='${d1id}' order by position`,
  r => r.length === 2 && r[0].path.endsWith('a.webp') && r[1].position === 1);
await expectErr('photo paths must be in own folder', D, `select public.set_listing_photos('${d1id}', ${ph(B, d1id, 'a')})`, 'INVALID');
await expectErr('empty photo list refused', D, `select public.set_listing_photos('${d1id}', '[]'::jsonb)`, 'INVALID');
await expectErr('cannot change another seller photos', B, `select public.set_listing_photos('${d1id}', ${ph(B, d1id, 'z')})`, 'NOT_FOUND');
await expectErr('anon cannot call photo function', 'anon', `select public.set_listing_photos('${d1id}', ${ph(D, d1id, 'z')})`, 'permission denied');
await expectOk('admin re-approves after photo change', C, `update public.listings set status='live' where id='${d1id}' returning status`, r => r[0].status === 'live');
await expectOk('direct photo delete by owner', D, `delete from public.listing_photos where listing_id='${d1id}' and position=1 returning id`, r => r.length === 1);
await expectOk('direct photo delete also re-queues', D, `select status from public.listings where id='${d1id}'`, r => r[0].status === 'pending');


// Report limits
const rl = (h) => `insert into public.reports (listing_id, reason, ip_hash) values ('${a1id}', 'scam', '${h}')`;
await expectOk('report from new ip ok', 'anon', rl('h1'));
await expectErr('same ip cannot report same ad twice in a day', 'anon', rl('h1'), 'REPORT_DUPLICATE');
for (const h of ['h2', 'h3', 'h4', 'h5']) await expectOk('report from ' + h, 'anon', rl(h));
await expectOk('open reports counted', C, `select count(*)::int n from public.reports where status='open'`, r => r[0].n >= 6);
await expectOk('admin resolves report (logged)', C,
  `update public.reports set status='actioned' where ip_hash='h2' returning resolved_by`, r => r[0].resolved_by === C);
await expectOk('resolution log exists', C, `select count(*)::int n from public.admin_log where action='report_actioned'`, r => r[0].n === 1);

// Sign-up details
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000000000e', 'e@x.com', '{"full_name":"  Ali Khan ","whatsapp":"+923001234567","town_id":"1"}'),
  ('00000000-0000-0000-0000-00000000000f', 'f@x.com', '{"full_name":"","whatsapp":"12345","town_id":"99999"}')`);
await expectOk('sign-up details are saved', null, `select full_name, whatsapp, town_id from public.profiles where id='00000000-0000-0000-0000-00000000000e'`,
  r => r[0].full_name === 'Ali Khan' && r[0].whatsapp === '+923001234567' && r[0].town_id === 1);
await expectOk('invalid sign-up details are dropped, account still made', null, `select full_name, whatsapp, town_id from public.profiles where id='00000000-0000-0000-0000-00000000000f'`,
  r => r[0].full_name === null && r[0].whatsapp === null && r[0].town_id === null);

// Motorbikes
const honda = await ids('makes', 'honda');
const cg125 = (await db.query(`select id from public.models where slug='cg-125'`)).rows[0].id;
const bikeAd = (model, body) => ins(D, 'custom_paid', gilgit, null, model)
  .replace(`${toyota}, `, `${honda}, `).replace("'suv', '4wd'", `'${body}', '2wd'`);
await expectOk('bike can be posted', D, bikeAd(cg125, 'bike'));
await expectOk('bike shows publicly as a bike once live', null,
  `with a as (update public.listings set status='live' where model_id=${cg125} returning id) select id from a`, r => r.length === 1);
await expectOk('bike is in the public view', 'anon', `select body_type from public.listings_public where model_slug='cg-125'`, r => r[0]?.body_type === 'bike');
await expectErr('bike model cannot be posted as a car', D, bikeAd(cg125, 'sedan'), 'MODEL_MAKE_MISMATCH');
await expectErr('car model cannot be posted as a bike', D, bikeAd(civic, 'bike'), 'MODEL_MAKE_MISMATCH');

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
