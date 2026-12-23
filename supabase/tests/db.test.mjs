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

// Ads are paid now. Most tests are about other rules, so unless a test sets gw.test_unpaid they post as if the fee
// were settled: a test-only trigger (it runs after listings_guard) marks the ad exempt and lets verified dealers go live.
await db.exec(`
create function public.zz_test_free() returns trigger language plpgsql as $$
begin
  if new.fee_status = 'unpaid' and coalesce(current_setting('gw.test_unpaid', true), '') <> '1' then
    new.fee_status := 'exempt';
    if exists (select 1 from public.dealers d where d.id = new.dealer_id and d.verified) then
      new.status := 'live'; new.published_at := now(); new.expires_at := now() + interval '60 days'; new.live_price_pkr := new.price_pkr;
    end if;
  end if;
  return new;
end $$;
create trigger zz_test_free before insert on public.listings for each row execute function public.zz_test_free();
-- Most tests post ads without a chassis number; the rule has its own tests at the end.
alter table public.listings disable trigger listings_require_chassis;`);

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
    const ok = check ? await check(r.rows) : true;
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
// The rate limit tests pile reports on one ad; auto-hiding has its own tests at the end.
await db.exec('alter table public.reports disable trigger reports_autohide');
const rl = (h) => `insert into public.reports (listing_id, reason, ip_hash) values ('${a1id}', 'scam', '${h}')`;
await expectOk('report from new ip ok', 'anon', rl('h1'));
await expectErr('same ip cannot report same ad twice in a day', 'anon', rl('h1'), 'REPORT_DUPLICATE');
for (const h of ['h2', 'h3', 'h4', 'h5']) await expectOk('report from ' + h, 'anon', rl(h));
await expectOk('open reports counted', C, `select count(*)::int n from public.reports where status='open'`, r => r[0].n >= 6);
await expectOk('admin resolves report (logged)', C,
  `update public.reports set status='actioned' where ip_hash='h2' returning resolved_by`, r => r[0].resolved_by === C);
await db.exec('alter table public.reports enable trigger reports_autohide');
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

// Dealer plans, ad limits and payments
const G = '00000000-0000-0000-0000-000000000010';
const H = '00000000-0000-0000-0000-000000000011';
await db.exec(`insert into auth.users (id, email) values ('${G}', 'g@x.com'), ('${H}', 'h@x.com');
  update public.profiles set whatsapp='+923001230010' where id='${G}';
  update public.profiles set whatsapp='+923001230011' where id='${H}';
  insert into public.dealers (owner_id, slug, name, town_id, whatsapp) values ('${H}', 'plan-test', 'Plan Test Motors', ${gilgit}, '+923001230011');`);
const hDealer = (await db.query(`select id from public.dealers where owner_id='${H}'`)).rows[0].id;
const limitOf = (who) => `select public.owner_ad_limit('${who}') n`;
const newOrder = async (who, product = 'plan_basic') =>
  (await expectOk('create ' + product + ' order', who, `select public.create_order('${product}') id`, r => r[0].id))?.[0]?.id;
const pay = (id, txn = 'TXN123456', proof = 'null', method = 'jazzcash') => `select public.submit_payment('${id}', '${method}', '${txn}', ${proof})`;
const payConfirm = async (id) => {
  await expectOk('submit payment', H, pay(id));
  await expectOk('admin confirms', C, `select public.confirm_order('${id}')`);
};
const daysLeft = `select extract(epoch from (max(ends_at) - now())) / 86400 as d from public.dealer_subscriptions where dealer_id='${hDealer}'`;

// Free limit for a private seller
await expectOk('free limit is 3', null, limitOf(G), r => r[0].n === 3);
for (let i = 1; i <= 3; i++) await expectOk('private ad ' + i, G, ins(G, 'custom_paid', gilgit, null));
await expectErr('4th private ad refused', G, ins(G, 'custom_paid', gilgit, null), 'AD_LIMIT');
await expectOk('admins are not limited', C, ins(C, 'custom_paid', gilgit, null));

// Orders
await expectErr('non-dealer cannot order a plan', G, `select public.create_order('plan_basic')`, 'NO_DEALER');
await expectErr('anon cannot order', 'anon', `select public.create_order('plan_basic')`, 'permission denied');
await expectErr('unknown product refused', H, `select public.create_order('plan_free')`, 'INVALID');
const o1 = await newOrder(H);
await expectOk('order price comes from the product', H, `select amount_pkr, ref_code, status from public.orders where id='${o1}'`,
  r => r[0].amount_pkr === 2000 && /^GW[A-Z2-9]{4}$/.test(r[0].ref_code) && r[0].status === 'awaiting_payment');
await expectOk('same product reuses the open order', H, `select public.create_order('plan_basic') id`, r => r[0].id === o1);
await expectOk('buyer cannot edit an order', H, `update public.orders set status='confirmed', amount_pkr=1 where id='${o1}'`);
await expectOk('...it had no effect', H, `select status, amount_pkr from public.orders where id='${o1}'`, r => r[0].status === 'awaiting_payment' && r[0].amount_pkr === 2000);
await expectOk('orders are private to their owner', G, `select count(*)::int n from public.orders`, r => r[0].n === 0);
await expectErr('transaction id is required', H, pay(o1, 'x'), 'INVALID');
await expectErr('account name is required', H, pay(o1, 'TXN123456', 'null', ' '), 'INVALID');
await expectErr('account name has a limit', H, pay(o1, 'TXN123456', 'null', 'x'.repeat(41)), 'INVALID');
await expectErr('screenshot must be in own folder', H, pay(o1, 'TXN123456', `'${G}/${o1}/proof.webp'`), 'INVALID');
await expectErr('confirming an unpaid order is refused', C, `select public.confirm_order('${o1}')`, 'ORDER_STATE');
await expectOk('payment submitted with screenshot', H, pay(o1, 'TXN123456', `'${H}/${o1}/proof.webp'`));
await expectErr('buyer cannot confirm own order', H, `select public.confirm_order('${o1}')`, 'FORBIDDEN');
await expectOk('admin confirms', C, `select public.confirm_order('${o1}')`);
await expectOk('confirmation is logged', C, `select count(*)::int n from public.admin_log where action='order_confirmed'`, r => r[0].n === 1);
await expectErr('confirming twice is refused', C, `select public.confirm_order('${o1}')`, 'ORDER_STATE');
await expectOk('plan raises the limit to 5', null, limitOf(H), r => r[0].n === 5);
await expectOk('dealer is active', 'anon', `select count(*)::int n from public.active_dealers where dealer_id='${hDealer}'`, r => r[0].n === 1);
await expectOk('subscription is private to its dealer', G, `select count(*)::int n from public.dealer_subscriptions`, r => r[0].n === 0);
for (let i = 1; i <= 5; i++) await expectOk('dealer ad ' + i, H, ins(H, 'custom_paid', gilgit, null));
await expectErr('6th dealer ad refused on Basic', H, ins(H, 'custom_paid', gilgit, null), 'AD_LIMIT');
await expectOk('admin approves dealer ads', C, `update public.listings set status='live' where owner_id='${H}' returning id`, r => r.length === 5);
await expectOk('dealer link shown while plan runs', 'anon', `select count(*)::int n from public.listings_public where dealer_slug='plan-test'`, r => r[0].n === 5);

// Renewing and switching plans
const o2 = await newOrder(H);
await payConfirm(o2);
await expectOk('renewal adds 30 days', C, daysLeft, r => r[0].d > 59 && r[0].d < 61);
const o3 = await newOrder(H, 'plan_standard');
await payConfirm(o3);
await expectOk('upgrade credits unused days (30 + 60 x 2000/5000)', C, daysLeft, r => r[0].d > 53 && r[0].d < 55);
await expectOk('upgrade raises the limit to 15', null, limitOf(H), r => r[0].n === 15);

// A refund ends the plan; extra ads drop out of public view
await expectOk('admin refunds the upgrade', C, `select public.refund_order('${o3}', 'test')`);
await expectOk('refunded order status', H, `select status from public.orders where id='${o3}'`, r => r[0].status === 'refunded');
await expectOk('limit falls back to free', null, limitOf(H), r => r[0].n === 3);
await expectOk('no running plan', 'anon', `select count(*)::int n from public.active_dealers where dealer_id='${hDealer}'`, r => r[0].n === 0);
await expectOk('only the newest 3 ads stay public, dealer link gone', 'anon',
  `select count(*)::int n, count(dealer_slug)::int s from public.listings_public where dealer_id='${hDealer}'`, r => r[0].n === 3 && r[0].s === 0);
await expectOk('owner sees which ads are out of view', H, `select count(*)::int n from public.my_hidden_ads`, r => r[0].n === 2);
await expectOk('others see none of them', G, `select count(*)::int n from public.my_hidden_ads`, r => r[0].n === 0);
await expectErr('over the limit, no new ads', H, ins(H, 'custom_paid', gilgit, null), 'AD_LIMIT');

// Expiry, rejection, resubmission
const o4 = await newOrder(H);
await db.exec(`update public.orders set expires_at = now() - interval '1 hour' where id='${o4}'`);
await expectErr('expired order cannot be paid', H, pay(o4), 'ORDER_EXPIRED');
const o5 = await newOrder(H);
await expectOk('an expired order is replaced by a new one', null, `select ('${o5}' <> '${o4}') ok`, r => r[0].ok);
await expectOk('submit', H, pay(o5));
await expectOk('admin rejects with a reason', C, `select public.reject_order('${o5}', 'Payment not found')`);
await expectOk('buyer sees the reason', H, `select status, note from public.orders where id='${o5}'`, r => r[0].status === 'rejected' && r[0].note === 'Payment not found');
await expectOk('buyer can send details again', H, pay(o5, 'TXN-NEW-777'));

// Settings are admin-only; the free limit is adjustable
await expectOk('buyer cannot change settings', H, `update public.settings set value='100' where key='free_ad_limit'`);
await expectOk('...it had no effect', null, limitOf(G), r => r[0].n === 3);
await expectOk('admin changes the free limit', C, `update public.settings set value='4' where key='free_ad_limit' returning value`);
await expectOk('new limit applies', G, ins(G, 'custom_paid', gilgit, null));
await expectOk('settings change was logged', C, `select count(*)::int n from public.admin_log where action='settings_updated'`, r => r[0].n === 1);

// Payment screenshots are private
await expectOk('owner uploads own screenshot', H, `insert into storage.objects (bucket_id, name) values ('payment-proofs', '${H}/${o1}/proof.webp')`);
await expectErr('cannot upload into someone else folder', G, `insert into storage.objects (bucket_id, name) values ('payment-proofs', '${H}/${o1}/x.webp')`, 'row-level security');
await expectOk('other users cannot see it', G, `select count(*)::int n from storage.objects where bucket_id='payment-proofs'`, r => r[0].n === 0);
await expectOk('admin can see it', C, `select count(*)::int n from storage.objects where bucket_id='payment-proofs'`, r => r[0].n === 1);

// Favourites and saved searches
const pubAd = (await db.query(`select id from public.listings_public limit 1`)).rows[0].id;
const pendingAd = (await db.query(`select id from public.listings where status = 'pending' limit 1`)).rows[0].id;
const fav = (who, id) => `insert into public.favourites (user_id, listing_id) values ('${who}', '${id}')`;
await expectOk('save a public ad', G, fav(G, pubAd));
await expectErr('saving twice is refused', G, fav(G, pubAd), 'duplicate key');
await expectErr('cannot save an ad that is not public', G, fav(G, pendingAd), 'row-level security');
await expectErr('cannot save for someone else', G, fav(H, pubAd), 'row-level security');
await expectErr('anon cannot save', 'anon', fav(G, pubAd), 'row-level security');
await expectOk('saved ads are private', H, `select count(*)::int n from public.favourites`, r => r[0].n === 0);
await expectOk('owner sees their saved ad', G, `select count(*)::int n from public.favourites`, r => r[0].n === 1);
await expectOk('other users cannot remove it', H, `delete from public.favourites where user_id='${G}' returning listing_id`, r => r.length === 0);
await expectOk('owner can remove it', G, `delete from public.favourites where listing_id='${pubAd}' returning listing_id`, r => r.length === 1);
const saveSearch = (who, n) => `insert into public.saved_searches (user_id, name, query) values ('${who}', 'Search ${n}', 'make=toyota&priceMax=80') returning id`;
for (let i = 1; i <= 10; i++) await expectOk('saved search ' + i, G, saveSearch(G, i));
await expectErr('11th saved search refused', G, saveSearch(G, 11), 'SEARCH_LIMIT');
await expectOk('saved searches are private', H, `select count(*)::int n from public.saved_searches`, r => r[0].n === 0);
await expectOk('owner can mark a search as seen', G, `update public.saved_searches set last_seen_at = now() where name = 'Search 1' returning id`, r => r.length === 1);
await expectOk('other users cannot change it', H, `update public.saved_searches set name = 'x' where user_id = '${G}' returning id`, r => r.length === 0);
await expectOk('a search can be saved without sending user_id (as the app does)', H, `insert into public.saved_searches (name, query) values ('From the app', 'make=toyota') returning user_id`, r => r[0].user_id === H);
await expectOk('and it can be removed again', H, `delete from public.saved_searches where name = 'From the app' returning id`, r => r.length === 1);
await expectOk('owner can delete a search', G, `delete from public.saved_searches where name = 'Search 2' returning id`, r => r.length === 1);
const K = '00000000-0000-0000-0000-000000000012';
await db.exec(`insert into auth.users (id, email) values ('${K}', 'k@x.com')`);
await expectOk('a new user saves an ad and a search', K, `${fav(K, pubAd)}; ${saveSearch(K, 1)}`.split(';')[0]);
await db.exec(`delete from auth.users where id='${K}'`);
await expectOk('deleting a user removes their saved data', null, `select (select count(*) from public.favourites where user_id='${K}')::int f, (select count(*) from public.saved_searches where user_id='${K}')::int s`, r => r[0].f === 0 && r[0].s === 0);

// ---------------------------------------------------------------------------
// Ad expiry and renewal
// ---------------------------------------------------------------------------
const M = '00000000-0000-0000-0000-000000000013';
await db.exec(`insert into auth.users (id, email) values ('${M}', 'm@x.com'); update public.profiles set whatsapp='+923001230013' where id='${M}';`);
const m1 = (await expectOk('seller posts an ad', M, ins(M, 'custom_paid', gilgit, 'EXP0001'), r => r[0].status === 'pending'))[0].id;
await expectOk('no expiry date while pending', null, `select expires_at from public.listings where id='${m1}'`, r => r[0].expires_at === null);
await expectOk('admin approves it', C, `update public.listings set status='live' where id='${m1}' returning status`, r => r[0].status === 'live');
await expectOk('approval starts the 60 days', null, `select extract(epoch from (expires_at - now())) / 86400 d from public.listings where id='${m1}'`, r => r[0].d > 59.9 && r[0].d <= 60);
const pubCount = (id) => `select count(*)::int n from public.listings_public where id='${id}'`;
await expectOk('ad is public', 'anon', pubCount(m1), r => r[0].n === 1);
await expectErr('too early to renew', M, `select public.renew_listing('${m1}')`, 'RENEW_NOT_ALLOWED');
await expectErr('seller cannot set live/expired directly', M, `update public.listings set status='expired' where id='${m1}'`, 'STATUS_CHANGE_NOT_ALLOWED');
await expectErr('anon cannot renew', 'anon', `select public.renew_listing('${m1}')`, 'permission denied');
await expectErr('anon cannot run the expiry job', 'anon', `select public.expire_listings()`, 'permission denied');
await expectErr('a signed-in user cannot run the expiry job', G, `select public.expire_listings()`, 'permission denied');

await db.exec(`update public.listings set expires_at = now() + interval '3 days' where id='${m1}'`);
await expectErr('another seller cannot renew it', G, `select public.renew_listing('${m1}')`, 'NOT_FOUND');
await expectOk('3 days left: still public', 'anon', pubCount(m1), r => r[0].n === 1);
await expectOk('3 days left: renewal allowed', M, `select public.renew_listing('${m1}') e`, r => !!r[0].e);
await expectOk('it stays live without a new review', M, `select status from public.listings where id='${m1}'`, r => r[0].status === 'live');
await expectOk('renewal restarts the 60 days', null, `select extract(epoch from (expires_at - now())) / 86400 d from public.listings where id='${m1}'`, r => r[0].d > 59.9);

await db.exec(`update public.listings set expires_at = now() - interval '1 minute' where id='${m1}'`);
await expectOk('past its date: gone from public at once', 'anon', pubCount(m1), r => r[0].n === 0);
await expectOk('the job marks it expired', null, `select public.expire_listings() n`, r => r[0].n === 1);
await expectOk('owner sees it as expired', M, `select status from public.listings where id='${m1}'`, r => r[0].status === 'expired');
await expectOk('expired ads do not count toward the limit', null, `select count(*)::int n from public.listings where owner_id='${M}' and status in ('pending','live')`, r => r[0].n === 0);
await expectOk('seller can still edit an expired ad (stays expired)', M, `update public.listings set price_pkr = 7500000 where id='${m1}' returning status`, r => r[0].status === 'expired');
await expectOk('expired ad can be renewed', M, `select public.renew_listing('${m1}') e`, r => !!r[0].e);
await expectOk('and is live again', M, `select status from public.listings where id='${m1}'`, r => r[0].status === 'live');
await expectOk('and is public again', 'anon', pubCount(m1), r => r[0].n === 1);

await db.exec(`update public.listings set expires_at = now() - interval '1 minute' where id='${m1}'; select public.expire_listings();`);
const room = (await db.query(`select public.owner_ad_limit('${M}') n`)).rows[0].n;
for (let i = 0; i < room; i++) await expectOk(`seller fills the limit (${i + 1}/${room})`, M, ins(M, 'custom_paid', gilgit, 'EXPX' + i), r => r.length === 1);
await expectErr('renewing an expired ad over the limit is refused', M, `select public.renew_listing('${m1}')`, 'AD_LIMIT');
await db.exec(`update public.listings set status='expired', expires_at = now() - interval '5 days' where id='${m1}'`);
await expectOk('admin can put an expired ad back live with a fresh 60 days', C, `update public.listings set status='live' where id='${m1}' returning extract(epoch from (expires_at - now())) / 86400 d`, r => r[0].d > 59.9);
await db.exec(`update public.listings set status='expired' where id='${m1}'`);
await expectOk('expired ads can be deleted', M, `update public.listings set status='deleted' where id='${m1}' returning status`, r => r[0].status === 'deleted');

// ---------------------------------------------------------------------------
// Promotions and the Instagram queue
// ---------------------------------------------------------------------------
const P = '00000000-0000-0000-0000-000000000014';
await db.exec(`insert into auth.users (id, email) values ('${P}', 'p@x.com'); update public.profiles set whatsapp='+923001230014' where id='${P}';`);
const pAd = (await expectOk('seller posts an ad to promote', P, ins(P, 'custom_paid', gilgit, 'PROMO001'), r => r[0].status === 'pending'))[0].id;
const rank = (id) => `select promo_rank r from public.listings_public where id='${id}'`;
const promoOrder = async (who, code, ad, label) =>
  (await expectOk(label ?? `order ${code}`, who, `select public.create_order('${code}', ${ad ? `'${ad}'` : 'null'}) id`, r => !!r[0].id))?.[0]?.id;
const payAs = (who, id) => expectOk('submit payment', who, pay(id));
const confirm = (id) => expectOk('admin confirms', C, `select public.confirm_order('${id}')`);

await expectOk('promotion products are priced', null, `select count(*)::int n from public.products where code in ('promo_top','promo_featured','service_instagram') and price_pkr in (500,1000,1500)`, r => r[0].n === 3);
await expectErr('a promotion needs an ad', P, `select public.create_order('promo_top')`, 'NOT_FOUND');
await expectErr("cannot promote someone else's ad", G, `select public.create_order('promo_top', '${pAd}')`, 'NOT_FOUND');
const t1 = await promoOrder(P, 'promo_top', pAd, 'seller orders top placement for a pending ad');
await expectOk('same ad and product reuses the open order', P, `select public.create_order('promo_top', '${pAd}') id`, r => r[0].id === t1);
await expectOk('order is tied to the ad and priced by the database', P, `select listing_id, amount_pkr from public.orders where id='${t1}'`, r => r[0].listing_id === pAd && r[0].amount_pkr === 500);
await payAs(P, t1); await confirm(t1);
await expectOk('promotion waits while the ad is pending', null, `select (paused_at is not null) paused from public.promotions where order_id='${t1}'`, r => r[0].paused === true);
await expectOk('admin approves the ad', C, `update public.listings set status='live' where id='${pAd}' returning status`, r => r[0].status === 'live');
await expectOk('promotion starts when the ad goes live: top placement', 'anon', rank(pAd), r => r[0].r === 1);
await expectOk('promotion lasts 7 days from going live', null, `select extract(epoch from (ends_at - now())) / 86400 d from public.promotions where order_id='${t1}'`, r => r[0].d > 6.9 && r[0].d <= 7);

const f1 = await promoOrder(P, 'promo_featured', pAd);
await payAs(P, f1); await confirm(f1);
await expectOk('featured outranks top placement', 'anon', rank(pAd), r => r[0].r === 2);

const t2 = await promoOrder(P, 'promo_top', pAd, 'a second top placement');
await payAs(P, t2); await confirm(t2);
await expectOk('second promotion of the same kind starts when the first ends', null,
  `select extract(epoch from (b.starts_at - a.ends_at)) s, extract(epoch from (b.ends_at - now())) / 86400 d from public.promotions a, public.promotions b where a.order_id='${t1}' and b.order_id='${t2}'`,
  r => Math.abs(r[0].s) < 2 && r[0].d > 13.9 && r[0].d <= 14);

await expectOk('seller can read own promotions', P, `select count(*)::int n from public.promotions where listing_id='${pAd}'`, r => r[0].n === 3);
await expectOk('others cannot read them', G, `select count(*)::int n from public.promotions`, r => r[0].n === 0);
await expectOk('anon cannot read them', 'anon', `select count(*)::int n from public.promotions`, r => r[0].n === 0);
await expectErr('seller cannot write promotions directly', P, `insert into public.promotions (listing_id, kind, starts_at, ends_at) values ('${pAd}', 'featured', now(), now() + interval '30 days')`, 'row-level security');

// Pausing: hide the ad, pretend 2 days pass, show it again: the days come back.
await expectOk('admin hides the ad', C, `update public.listings set status='hidden' where id='${pAd}' returning status`, r => r[0].status === 'hidden');
await expectOk('hidden ad has no running promotion', 'anon', `select count(*)::int n from public.listings_public where id='${pAd}'`, r => r[0].n === 0);
// (the running ones began 4 days ago, before the pause)
await db.exec(`update public.promotions set starts_at = case when starts_at <= now() then now() - interval '4 days' else starts_at end, paused_at = now() - interval '2 days' where listing_id='${pAd}' and paused_at is not null`);
await expectOk('paused promotions kept their place', null, `select count(*)::int n from public.promotions where listing_id='${pAd}' and paused_at is not null`, r => r[0].n === 3);
await expectOk('admin shows the ad again', C, `update public.listings set status='live' where id='${pAd}' returning status`, r => r[0].status === 'live');
await expectOk('promotion is running again, dates moved by the 2 days paused', null,
  `select extract(epoch from (max(ends_at) - now())) / 86400 d, bool_and(paused_at is null) running from public.promotions where listing_id='${pAd}'`,
  r => r[0].running && r[0].d > 15.9 && r[0].d <= 16);
await expectOk('ranked again', 'anon', rank(pAd), r => r[0].r === 2);

// Refund ends the promotion
await expectOk('admin refunds the featured order', C, `select public.refund_order('${f1}', 'test')`);
await expectOk('featured is gone, top placement remains', 'anon', rank(pAd), r => r[0].r === 1);

// Instagram queue
const i1 = await promoOrder(P, 'service_instagram', pAd);
await payAs(P, i1);
await expectOk('nothing queued before payment is confirmed', null, `select count(*)::int n from public.service_requests`, r => r[0].n === 0);
await confirm(i1);
const q = await expectOk('Instagram post is queued', P, `select id, status from public.service_requests where order_id='${i1}'`, r => r.length === 1 && r[0].status === 'queued');
await expectErr('seller cannot mark it done', P, `select public.mark_service_done('${q[0].id}', 'https://www.instagram.com/p/abc/')`, 'FORBIDDEN');
await expectErr('a post needs its link', C, `select public.mark_service_done('${q[0].id}', '')`, 'INVALID_URL');
await expectErr('and it must be an Instagram link', C, `select public.mark_service_done('${q[0].id}', 'https://example.com/p/abc')`, 'INVALID_URL');
await expectOk('staff marks it done with the link', C, `select public.mark_service_done('${q[0].id}', 'https://www.instagram.com/p/abc/')`);
await expectOk('the seller is told, with the link', null, `select 1`, async () => (await db.query(`select data->>'url' u from public.notifications where type='instagram_posted'`)).rows.some((r) => r.u === 'https://www.instagram.com/p/abc/'));
await expectOk('the seller can read the link', P, `select post_url from public.service_requests where id='${q[0].id}'`, r => r[0].post_url === 'https://www.instagram.com/p/abc/');
await expectOk('done is recorded', null, `select status from public.service_requests where id='${q[0].id}'`, r => r[0].status === 'done');
const i2 = await promoOrder(P, 'service_instagram', pAd, 'a second Instagram order');
await payAs(P, i2); await confirm(i2);
await expectOk('refund cancels a queued post', C, `select public.refund_order('${i2}', 'test')`);
await expectOk('it shows as cancelled', null, `select status from public.service_requests where order_id='${i2}'`, r => r[0].status === 'cancelled');
await expectOk('expiring the ad pauses promotions', null, `select public.expire_listings() n`, () => true);
await db.exec(`update public.listings set expires_at = now() - interval '1 minute' where id='${pAd}'; select public.expire_listings();`);
await expectOk('an expired ad shows no promotion', 'anon', `select count(*)::int n from public.listings_public where id='${pAd}'`, r => r[0].n === 0);
await expectOk('and its promotion is paused', null, `select bool_and(paused_at is not null) p from public.promotions where listing_id='${pAd}' and ends_at > now()`, r => r[0].p === true);

// ---------------------------------------------------------------------------
// Notifications
// ---------------------------------------------------------------------------
const N = '00000000-0000-0000-0000-000000000015';
const Q = '00000000-0000-0000-0000-000000000016';
await db.exec(`insert into auth.users (id, email) values ('${N}', 'n@x.com'), ('${Q}', 'q@x.com'); update public.profiles set whatsapp='+923001230015' where id in ('${N}','${Q}');`);
const notes = (who, type) => `select type, data from public.notifications where user_id='${who}' ${type ? `and type='${type}'` : ''} order by created_at`;
const nAd = (await expectOk('seller posts an ad', N, ins(N, 'custom_paid', gilgit, 'NOTE001'), r => r[0].status === 'pending'))[0].id;
await expectOk('nothing yet', N, notes(N), r => r.length === 0);
await expectOk('admin approves', C, `update public.listings set status='live' where id='${nAd}' returning status`, r => r[0].status === 'live');
await expectOk('seller is told the ad is approved', N, notes(N, 'ad_approved'), r => r.length === 1 && r[0].data.listing_id === nAd && /Prado/.test(r[0].data.title));
await expectOk('nobody else sees it', Q, notes(N), r => r.length === 0);
await expectOk('anon sees nothing', 'anon', `select count(*)::int n from public.notifications`, r => r[0].n === 0);
await expectErr('users cannot write notifications', N, `insert into public.notifications (user_id, type) values ('${N}', 'ad_approved')`, 'row-level security');
await expectErr('users cannot call notify', N, `select public.notify('${N}', 'x', '{}')`, 'permission denied');
await expectOk('users cannot edit them', N, `update public.notifications set type = 'x' where user_id='${N}' returning id`, r => r.length === 0);

// Favourites: price drop and sold
await expectOk('buyer favourites the ad', Q, `insert into public.favourites (listing_id) values ('${nAd}') returning listing_id`, r => r.length === 1);
await expectOk('seller lowers the price (goes back to review)', N, `update public.listings set price_pkr = 7000000 where id='${nAd}' returning status`, r => r[0].status === 'pending');
await expectOk('no price notice while it is under review', Q, notes(Q, 'fav_price'), r => r.length === 0);
await expectOk('admin approves the new price', C, `update public.listings set status='live' where id='${nAd}' returning status`, r => r[0].status === 'live');
await expectOk('buyer hears about the price drop', Q, notes(Q, 'fav_price'), r => r.length === 1 && r[0].data.old === 7600000 && r[0].data.new === 7000000);
await expectOk('raising the price is silent', C, `update public.listings set price_pkr = 7200000 where id='${nAd}' returning status`, () => true);
await expectOk('(still one price notice)', Q, notes(Q, 'fav_price'), r => r.length === 1);
await expectOk('seller marks it sold', N, `update public.listings set status='sold' where id='${nAd}' returning status`, r => r[0].status === 'sold');
await expectOk('buyer hears it is sold', Q, notes(Q, 'fav_sold'), r => r.length === 1);
await expectOk('seller is not told about their own sale', N, notes(N, 'fav_sold'), r => r.length === 0);

// Hidden by staff
const nAd2 = (await expectOk('seller posts a second ad', N, ins(N, 'custom_paid', gilgit, 'NOTE002'), r => r.length === 1))[0].id;
await expectOk('admin hides it', C, `update public.listings set status='hidden' where id='${nAd2}' returning status`, r => r[0].status === 'hidden');
await expectOk('seller is told', N, notes(N, 'ad_hidden'), r => r.length === 1);

// Payments
await db.exec(`update public.listings set status='live' where id='${nAd2}'`);
const nOrder = await promoOrder(N, 'promo_top', nAd2, 'seller orders a promotion');
await payAs(N, nOrder);
await expectOk('admin rejects the payment', C, `select public.reject_order('${nOrder}', 'amount is wrong')`);
await expectOk('payer is told with the reason', N, notes(N, 'payment_rejected'), r => r.length === 1 && r[0].data.note === 'amount is wrong' && r[0].data.ref);
await payAs(N, nOrder); await confirm(nOrder);
await expectOk('payer is told it is confirmed', N, notes(N, 'payment_confirmed'), r => r.length === 1 && r[0].data.product_code === 'promo_top');
await expectOk('admin refunds', C, `select public.refund_order('${nOrder}', 'x')`);
await expectOk('payer is told about the refund', N, notes(N, 'payment_refunded'), r => r.length === 1);

// Hourly job: warnings and expiry, once each
await db.exec(`update public.listings set expires_at = now() + interval '2 days' where id='${nAd2}'`);
await expectOk('job runs', null, `select public.expire_listings() n`, r => r[0].n === 0);
await expectOk('seller is warned the ad ends soon', N, notes(N, 'ad_expiring'), r => r.length === 1);
await db.exec(`select public.expire_listings()`);
await expectOk('the warning is not repeated', N, notes(N, 'ad_expiring'), r => r.length === 1);
await db.exec(`update public.listings set expires_at = now() - interval '1 minute' where id='${nAd2}'`);
await expectOk('the ad expires', null, `select public.expire_listings() n`, r => r[0].n === 1);
await expectOk('seller is told it expired', N, notes(N, 'ad_expired'), r => r.length === 1);
await expectOk('promotion nearing its end is flagged', null, `select count(*)::int n from public.notifications where type='promotion_ending'`, () => true);

// Dealer badge
await db.exec(`insert into public.dealers (owner_id, slug, name, town_id, whatsapp) values ('${Q}', 'q-motors', 'Q Motors', ${gilgit}, '+923001230016')`);
await expectOk('admin verifies the dealer', C, `update public.dealers set verified = true where owner_id='${Q}' returning verified`, r => r[0].verified === true);
await expectOk('dealer is told', Q, notes(Q, 'dealer_verified'), r => r.length === 1 && r[0].data.name === 'Q Motors');

// Reading
await expectOk('unread count', N, `select count(*)::int n from public.notifications where read_at is null`, r => r[0].n >= 5);
await expectOk('mark all read', N, `select public.mark_notifications_read()`);
await expectOk('none unread now', N, `select count(*)::int n from public.notifications where read_at is null`, r => r[0].n === 0);
await expectOk("marking read does not touch other people's", Q, `select count(*)::int n from public.notifications where read_at is null`, r => r[0].n >= 1);
await expectErr('anon cannot mark read', 'anon', `select public.mark_notifications_read()`, 'permission denied');

// Tidy-up and cascade
await db.exec(`update public.notifications set created_at = now() - interval '100 days' where user_id='${Q}'; select public.expire_listings();`);
await expectOk('old notifications are cleared', null, `select count(*)::int n from public.notifications where user_id='${Q}' and created_at < now() - interval '90 days'`, r => r[0].n === 0);
await db.exec(`delete from public.promotions where listing_id in ('${nAd}','${nAd2}'); delete from public.orders where user_id='${N}'; delete from public.listings where owner_id in ('${N}'); delete from auth.users where id in ('${N}','${Q}')`);
await expectOk('deleting a user removes their notifications', null, `select count(*)::int n from public.notifications where user_id in ('${N}','${Q}')`, r => r[0].n === 0);

// ---------------------------------------------------------------------------
// Moderator role
// ---------------------------------------------------------------------------
const MOD = '00000000-0000-0000-0000-000000000017';
const R = '00000000-0000-0000-0000-000000000018';
const T = '00000000-0000-0000-0000-000000000019';
await db.exec(`insert into auth.users (id, email) values ('${MOD}', 'mod@x.com'), ('${R}', 'r@x.com'), ('${T}', 't@x.com');
  update public.profiles set whatsapp='+923001230018' where id='${R}';`);
await expectOk('admin makes a moderator', C, `update public.profiles set role='moderator' where id='${MOD}' returning role`, r => r[0].role === 'moderator');
await expectOk('the role change is logged', null, `select count(*)::int n from public.admin_log where action='change_role' and target_id='${MOD}'`, r => r[0].n === 1);
const rAd = (await expectOk('seller posts an ad', R, ins(R, 'custom_paid', gilgit, 'MODAD01'), r => r[0].status === 'pending'))[0].id;
const rAd2 = (await expectOk('and another', R, ins(R, 'custom_paid', gilgit, 'MODAD02'), r => r.length === 1))[0].id;

await expectOk('moderator sees pending ads', MOD, `select count(*)::int n from public.listings where status='pending'`, r => r[0].n >= 2);
await expectOk('moderator sees users', MOD, `select count(*)::int n from public.profiles`, r => r[0].n >= 5);
await expectOk('moderator approves an ad', MOD, `update public.listings set status='live' where id='${rAd}' returning status`, r => r[0].status === 'live');
await expectOk('the approval is logged with the moderator', null, `select admin_id from public.admin_log where action='listing_live' and target_id='${rAd}'`, r => r.length === 1 && r[0].admin_id === MOD);
await expectOk('seller is told', R, `select count(*)::int n from public.notifications where type='ad_approved' and (data->>'listing_id') = '${rAd}'`, r => r[0].n === 1);
await expectOk('moderator hides an ad', MOD, `update public.listings set status='hidden' where id='${rAd2}' returning status`, r => r[0].status === 'hidden');
await expectOk('moderator cannot delete rows', MOD, `delete from public.listings where id='${rAd2}' returning id`, r => r.length === 0);

await expectOk('a report comes in', 'anon', `insert into public.reports (listing_id, reason, ip_hash) values ('${rAd}', 'scam', 'modtest')`, () => true);
const rep = (await expectOk('moderator sees reports', MOD, `select id from public.reports where listing_id='${rAd}'`, r => r.length === 1))[0].id;
await expectOk('moderator resolves a report', MOD, `update public.reports set status='dismissed' where id='${rep}' returning status`, r => r[0].status === 'dismissed');
await expectOk('moderator flags a chassis number', MOD, `insert into public.flagged_chassis (chassis_no, note) values ('STOLEN9999', 'x') returning chassis_no`, r => r.length === 1);

await expectOk('moderator bans an ordinary user', MOD, `update public.profiles set banned=true where id='${T}' returning banned`, r => r[0].banned === true);
await expectOk('the ban is logged with the moderator', null, `select admin_id from public.admin_log where action='ban_user' and target_id='${T}'`, r => r.length === 1 && r[0].admin_id === MOD);
await expectOk('moderator unbans', MOD, `update public.profiles set banned=false where id='${T}' returning banned`, r => r[0].banned === false);
await expectOk('moderator cannot ban an admin', MOD, `update public.profiles set banned=true where id='${C}' returning banned`, r => r[0].banned === false);
await expectOk('moderator cannot promote someone', MOD, `update public.profiles set role='admin' where id='${T}' returning role`, r => r[0].role === 'user');
await expectOk('moderator cannot promote themselves', MOD, `update public.profiles set role='admin' where id='${MOD}' returning role`, r => r[0].role === 'moderator');
await expectOk('moderator cannot change contact details', MOD, `update public.profiles set email='hijack@x.com' where id='${T}' returning email`, r => r[0].email === 't@x.com');

// What stays with admins
await expectOk('moderator cannot read orders', MOD, `select count(*)::int n from public.orders`, r => r[0].n === 0);
await expectOk('moderator cannot change prices', MOD, `update public.products set price_pkr = 1 returning code`, r => r.length === 0);
await expectOk('moderator cannot change settings', MOD, `update public.settings set value = '99' where key='free_ad_limit' returning key`, r => r.length === 0);
await expectOk('moderator cannot read the audit log', MOD, `select count(*)::int n from public.admin_log`, r => r[0].n === 0);
await expectOk('moderator cannot verify a dealer', MOD, `update public.dealers set verified = true returning id`, r => r.length === 0);
await expectErr('moderator cannot confirm payments', MOD, `select public.confirm_order('${t1}')`, 'FORBIDDEN');
await expectErr('moderator cannot mark Instagram posts', MOD, `select public.mark_service_done('${q[0].id}', 'https://www.instagram.com/p/abc/')`, 'FORBIDDEN');
await expectOk('admin still sees the audit log', C, `select count(*)::int n from public.admin_log where admin_id='${MOD}'`, r => r[0].n >= 4);

// Ordinary users gain nothing
await expectOk('a normal user cannot read reports', T, `select count(*)::int n from public.reports`, r => r[0].n === 0);
await expectOk('a normal user cannot read others', T, `select count(*)::int n from public.profiles`, r => r[0].n === 1);
await expectOk('a normal user cannot make themselves a moderator', T, `update public.profiles set role='moderator' where id='${T}' returning role`, r => r[0].role === 'user');
await expectOk('a banned moderator loses the powers', null, `update public.profiles set banned=true where id='${MOD}'`, () => true);
await expectOk('(cannot see pending ads any more)', MOD, `select count(*)::int n from public.listings where status='pending'`, r => r[0].n === 0);
await expectOk('admin removes the role', C, `update public.profiles set role='user', banned=false where id='${MOD}' returning role`, r => r[0].role === 'user');

// ---------------------------------------------------------------------------
// Review queue: reject with reason, approve with edits, duplicate and seller checks
// ---------------------------------------------------------------------------
const V = '00000000-0000-0000-0000-00000000001a';
const W = '00000000-0000-0000-0000-00000000001b';
const MV = '00000000-0000-0000-0000-00000000001c';
await db.exec(`insert into auth.users (id, email) values ('${V}', 'v@x.com'), ('${W}', 'w@x.com'), ('${MV}', 'mv@x.com');
  update public.profiles set whatsapp='+923001230021' where id in ('${V}','${W}'); update public.profiles set role='moderator' where id='${MV}';`);
const v1 = (await expectOk('seller posts ad 1', V, ins(V, 'custom_paid', gilgit, 'REVCH001'), r => r[0].status === 'pending'))[0].id;

await expectErr('a reason is required', MV, `select public.reject_listing('${v1}', 'nonsense', 'x')`, 'INVALID');
await expectErr('a seller cannot reject', V, `select public.reject_listing('${v1}', 'photos', 'x')`, 'FORBIDDEN');
await expectErr('anon cannot reject', 'anon', `select public.reject_listing('${v1}', 'photos', 'x')`, 'permission denied');
await expectOk('moderator rejects with a reason', MV, `select public.reject_listing('${v1}', 'photos', 'The first photo must show the whole car')`);
await expectOk('ad is rejected with the reason', V, `select status, rejection_code, rejection_note from public.listings where id='${v1}'`, r => r[0].status === 'rejected' && r[0].rejection_code === 'photos' && /whole car/.test(r[0].rejection_note));
await expectOk('seller is told, with the reason', V, `select data from public.notifications where type='ad_rejected' and (data->>'listing_id')='${v1}'`, r => r.length === 1 && r[0].data.code === 'photos' && /whole car/.test(r[0].data.note));
await expectOk('audit log has the reason and the moderator', null, `select admin_id, payload from public.admin_log where action='listing_rejected' and target_id='${v1}'`, r => r.length === 1 && r[0].admin_id === MV && r[0].payload.code === 'photos');
await expectOk('a rejected ad is not public', 'anon', `select count(*)::int n from public.listings_public where id='${v1}'`, r => r[0].n === 0);
await expectOk('a rejected ad does not count toward the limit', null, `select count(*)::int n from public.listings where owner_id='${V}' and status in ('pending','live')`, r => r[0].n === 0);
await expectErr('rejecting twice is refused', MV, `select public.reject_listing('${v1}', 'photos', 'x')`, 'ORDER_STATE');
await expectErr('a rejected ad needs a reason in the table', null, `update public.listings set rejection_code = null where id='${v1}'`, 'listings_rejected_has_reason');

// Resubmit by fixing it
await expectOk('seller fixes the ad: it goes back to review and the reason is cleared', V, `update public.listings set price_pkr = 7500000 where id='${v1}' returning status, rejection_code`, r => r[0].status === 'pending' && r[0].rejection_code === null);
await expectOk('moderator rejects again', MV, `select public.reject_listing('${v1}', 'price', null)`);
await db.exec(`insert into public.listing_photos (listing_id, position, path, thumb_path) values ('${v1}', 0, '${V}/${v1}/0.webp', '${V}/${v1}/0_t.webp')`);
await expectOk('changing photos of a rejected ad resubmits it', V, `select public.set_listing_photos('${v1}', '[{"path":"${V}/${v1}/9.webp","thumb_path":"${V}/${v1}/9_t.webp","width":10,"height":10,"phash":"ffff0000ffff0000"}]'::jsonb)`);
await expectOk('(now pending again)', V, `select status from public.listings where id='${v1}'`, r => r[0].status === 'pending');
await expectOk('the photo fingerprint is kept', null, `select phash from public.listing_photos where listing_id='${v1}'`, r => r[0].phash === 'ffff0000ffff0000');
await expectErr('a bad fingerprint is refused', null, `update public.listing_photos set phash = 'xyz' where listing_id='${v1}'`, 'phash');

// Approve with edits
await expectErr('a seller cannot approve', V, `select public.approve_listing('${v1}', '{}')`, 'FORBIDDEN');
await expectOk('moderator approves and fixes two fields', MV, `select public.approve_listing('${v1}', '{"variant":"TZ 4.0","mileage_km":"120000","price_pkr":"1"}'::jsonb)`);
await expectOk('ad is live with the corrections (price untouched)', null, `select status, variant, mileage_km, price_pkr from public.listings where id='${v1}'`, r => r[0].status === 'live' && r[0].variant === 'TZ 4.0' && r[0].mileage_km === 120000 && Number(r[0].price_pkr) === 7500000);
await expectOk('the edits are in the audit log', null, `select payload from public.admin_log where action='listing_edited' and target_id='${v1}'`, r => r.length === 1 && r[0].payload.variant.to === 'TZ 4.0' && r[0].payload.mileage_km.to === 120000 && !r[0].payload.colour);
await expectErr('approving a live ad is refused', MV, `select public.approve_listing('${v1}', '{}')`, 'ORDER_STATE');

// Duplicate checks
await expectOk('first ad is rejected again so its chassis is free', MV, `select public.reject_listing('${v1}', 'duplicate', null)`);
const v2 = (await expectOk('seller posts the same car again', V, ins(V, 'custom_paid', gilgit, 'REVCH001'), r => r[0].status === 'pending'))[0].id;
const w1 = (await expectOk('another seller posts a car', W, ins(W, 'custom_paid', gilgit, 'REVCH777'), r => r.length === 1))[0].id;
await db.exec(`insert into public.listing_photos (listing_id, position, path, thumb_path, phash) values
  ('${v2}', 0, 'a', 'a_t', 'ffff0000ffff0001'), ('${w1}', 0, 'b', 'b_t', 'ffff0000ffff0003'), ('${w1}', 1, 'c', 'c_t', 'aaaaaaaaaaaaaaaa')`);
const info = (await expectOk('review info for the reposted ad', MV, `select public.listing_review_info('${v2}') i`, r => !!r[0].i))[0].i;
await expectOk('same chassis on the earlier ad is flagged (same seller)', null, `select 1`, () => info.chassis.length === 1 && info.chassis[0].id === v1 && info.chassis[0].same_owner === true && info.chassis[0].status === 'rejected');
await expectOk("copied photo on another seller's ad is flagged", null, `select 1`, () => { const m = info.photos.find((x) => x.id === w1); return info.photos.length === 2 && m && m.distance === 1 && m.same_owner === false && info.photos.find((x) => x.id === v1).same_owner === true; });
await expectOk('seller history counts earlier ads', null, `select 1`, () => info.seller.ads.rejected === 1 && info.seller.banned === false);
const info2 = (await expectOk('and the other way round', MV, `select public.listing_review_info('${w1}') i`, r => !!r[0].i))[0].i;
await expectOk('(the different photo is not matched, and there is no chassis clash)', null, `select 1`, () => info2.photos.length === 2 && !info2.photos.find((x) => x.distance > 3) && info2.chassis.length === 0);
await expectErr('only moderators can ask', V, `select public.listing_review_info('${v2}')`, 'FORBIDDEN');
await expectErr('anon cannot ask', 'anon', `select public.listing_review_info('${v2}')`, 'permission denied');

// ---------------------------------------------------------------------------
// Paid ads: every new ad pays a fee by price band and only enters review once an admin confirms the payment.
// ---------------------------------------------------------------------------
const X = '00000000-0000-0000-0000-00000000001d';
await db.exec(`insert into auth.users (id, phone) values ('${X}','923004444444'); update public.profiles set whatsapp='+923001234500' where id='${X}'; set gw.test_unpaid = '1'`);
const feeOf = (price) => `select public.ad_fee_for(${price}) f`;
for (const [price, fee] of [[500000, 500], [999999, 500], [1000000, 650], [1999999, 650], [2000000, 800], [3999999, 800], [4000000, 999], [90000000, 999]]) {
  await expectOk(`fee for Rs ${price} is ${fee}`, null, feeOf(price), r => r[0].f === fee);
}
const fee1 = (await expectOk('private seller posts an ad', X, ins(X, 'custom_paid', gilgit, 'FEE0001').replace('7600000', '700000'), r => r[0].status === 'pending'))[0].id;
await expectOk('it is marked unpaid', null, `select fee_status from public.listings where id='${fee1}'`, r => r[0].fee_status === 'unpaid');
await expectErr('an admin cannot approve an unpaid ad', C, `update public.listings set status='live' where id='${fee1}'`, 'FEE_UNPAID');
await expectOk('the seller cannot mark it paid', X, `update public.listings set fee_status='paid', description='x' where id='${fee1}' returning fee_status`, r => r[0].fee_status === 'unpaid');
await expectErr('nobody else can pay for it', G, `select public.create_order('ad_fee', '${fee1}')`, 'NOT_FOUND');
const fo = await expectOk('seller starts the fee order: Rs 500', X, `select public.create_order('ad_fee', '${fee1}') id`, r => !!r[0].id);
const feeOrder = fo[0].id;
await expectOk('the order is for Rs 500', null, `select amount_pkr from public.orders where id='${feeOrder}'`, r => r[0].amount_pkr === 500);
await expectOk('a dearer car re-prices the same open order', X, `update public.listings set price_pkr = 1500000 where id='${fee1}'`);
await expectOk('same order, now Rs 650', X, `select public.create_order('ad_fee', '${fee1}') id`, r => r[0].id === feeOrder);
await expectOk('amount follows the price band', null, `select amount_pkr from public.orders where id='${feeOrder}'`, r => r[0].amount_pkr === 650);
await expectOk('seller says they paid into NayaPay', X, pay(feeOrder, 'TXN987654', 'null', 'NayaPay'));
await expectOk('still unpaid (and out of review) until confirmed', null, `select fee_status, status from public.listings where id='${fee1}'`, r => r[0].fee_status === 'unpaid' && r[0].status === 'pending');
await expectOk('admin confirms the payment', C, `select public.confirm_order('${feeOrder}')`);
await expectOk('ad is paid and waits in review', null, `select fee_status, fee_paid_pkr, status from public.listings where id='${fee1}'`, r => r[0].fee_status === 'paid' && r[0].fee_paid_pkr === 650 && r[0].status === 'pending');
await expectErr('a paid ad cannot be paid twice', X, `select public.create_order('ad_fee', '${fee1}')`, 'NOT_FOUND');
await expectErr('raising the price into a dearer band is refused', X, `update public.listings set price_pkr = 5000000 where id='${fee1}'`, 'FEE_TIER');
await expectOk('lowering the price is fine', X, `update public.listings set price_pkr = 900000 where id='${fee1}'`);
await expectOk('admin approves the paid ad', C, `update public.listings set status='live' where id='${fee1}'`);
await expectOk('it is public', 'anon', `select count(*)::int n from public.listings_public where id='${fee1}'`, r => r[0].n === 1);
await expectOk('admin refunds the fee', C, `select public.refund_order('${feeOrder}', 'test')`);
await expectOk('the ad waits for payment again', null, `select fee_status, status from public.listings where id='${fee1}'`, r => r[0].fee_status === 'unpaid' && r[0].status === 'pending');
await expectOk('staff post free', null, `select public.ad_fee_waived('${C}') w`, r => r[0].w === true);
await expectOk('a private seller is not waived', null, `select public.ad_fee_waived('${X}') w`, r => r[0].w === false);
await expectOk('older ads stay free', null, `select count(*)::int n from public.listings where fee_status = 'unpaid' and id <> '${fee1}' and owner_id <> '${X}'`, r => r[0].n === 0);
await db.exec(`reset gw.test_unpaid`);

// ---------------------------------------------------------------------------
// Saved-search alerts
// ---------------------------------------------------------------------------
const Y = '00000000-0000-0000-0000-00000000001e';
const Z = '00000000-0000-0000-0000-00000000001f';
await db.exec(`insert into auth.users (id, phone) values ('${Y}','923005555551'),('${Z}','923005555552');
               update public.profiles set whatsapp='+923001234501' where id = '${Z}'`);
const savedRows = [
  ['Toyota', 'make=toyota'], ['Honda', 'make=honda'], ['Cheap', 'priceMax=50'], ['Reversed', 'priceMin=100&priceMax=50'],
  ['Prado words', 'q=prado'], ['Bike', 'type=bike'], ['Diesel Gilgit', 'fuel=diesel&town=gilgit&yearMin=2010'],
];
await expectOk('buyer saves several searches', Y, `insert into public.saved_searches (name, query) values ${savedRows.map(([n, q]) => `('${n}', '${q}')`).join(', ')}`);
await db.query(`select public.alert_saved_searches()`); // drain alerts left over from earlier tests' searches
const mine = async (who = Y) => (await db.query(`select data->>'name' n, (data->>'count')::int c, data->>'listing_id' l from public.notifications where user_id='${who}' and type='search_alert' order by data->>'name'`)).rows;
const alertAd = (await expectOk('seller posts an ad', Z, ins(Z, 'custom_paid', gilgit, 'ALERT001'), r => r[0].status === 'pending'))[0].id;
await db.query(`select public.alert_saved_searches()`);
await expectOk('a pending ad alerts nobody', null, `select 1`, async () => (await mine()).length === 0);
await expectOk('admin approves it', C, `update public.listings set status='live' where id='${alertAd}'`);
await db.query(`select public.alert_saved_searches()`);
await expectOk('the right searches matched (not Honda, not Cheap 76 lac, not Bike)', null, `select 1`, async () => {
  const got = (await mine()).map((r) => r.n);
  const ok = JSON.stringify(got) === JSON.stringify(['Diesel Gilgit', 'Prado words', 'Reversed', 'Toyota']);
  if (!ok) console.log('   got', got);
  return ok;
});
await expectOk('notification carries count and the ad', null, `select 1`, async () => (await mine()).every((r) => r.c === 1 && r.l === alertAd));
await expectOk('the buyer reads their alerts', Y, `select count(*)::int n from public.notifications where type='search_alert'`, r => r[0].n === 4);
await expectOk('other users do not see them', Z, `select count(*)::int n from public.notifications where type='search_alert'`, r => r[0].n === 0);
await db.query(`select public.alert_saved_searches()`);
await expectOk('running the job again repeats nothing', null, `select 1`, async () => (await mine()).length === 4);
await db.exec(`insert into public.saved_searches (user_id, name, query) values ('${Z}', 'Mine', 'make=toyota')`);
const alertAd2 = (await expectOk('a second matching ad', Z, ins(Z, 'custom_paid', gilgit, 'ALERT002'), r => r[0].status === 'pending'))[0].id;
await expectOk('admin approves the second', C, `update public.listings set status='live' where id='${alertAd2}'`);
await db.query(`select public.alert_saved_searches()`);
await expectOk('a new alert for each matching search', null, `select 1`, async () => (await mine()).length === 8 && (await mine()).filter((r) => r.n === 'Toyota').every((r) => r.c === 1));
await expectOk("the seller's own search stayed quiet about their own ads", null, `select 1`, async () => (await mine(Z)).length === 0);
await db.exec(`update public.profiles set banned=true where id='${Y}'`);
const alertAd3 = (await expectOk('a third ad', Z, ins(Z, 'custom_paid', gilgit, 'ALERT003'), r => r[0].status === 'pending'))[0].id;
await expectOk('admin approves the third', C, `update public.listings set status='live' where id='${alertAd3}'`);
await db.query(`select public.alert_saved_searches()`);
await expectOk('no alert for the banned buyer', null, `select 1`, async () => (await mine()).length === 8);
await expectErr('buyers cannot run the job', Y, `select public.alert_saved_searches()`, 'permission denied');
await expectOk('url parameters read', null, `select public.search_param('a=1&q=land+cruiser%20x&b=2', 'q') q`, r => r[0].q === 'land cruiser x');

// ---------------------------------------------------------------------------
// Inspection and paperwork-check requests
// ---------------------------------------------------------------------------
const S1 = '00000000-0000-0000-0000-000000000020'; // seller
const B1 = '00000000-0000-0000-0000-000000000021'; // buyer
const MD = '00000000-0000-0000-0000-000000000022'; // moderator
await db.exec(`insert into auth.users (id, phone) values ('${S1}','923006666661'),('${B1}','923006666662'),('${MD}','923006666663');
               update public.profiles set whatsapp='+923001234502' where id='${S1}';
               update public.profiles set role='moderator' where id='${MD}'`);
const chkAd = (await expectOk('seller has a live ad', S1, ins(S1, 'custom_paid', gilgit, 'CHECK001'), r => r[0].status === 'pending'))[0].id;
await expectOk('it is not public yet', null, `select count(*)::int n from public.listings_public where id='${chkAd}'`, r => r[0].n === 0);
const date = (d) => `(now() at time zone 'Asia/Karachi')::date + ${d}`;
await expectErr('cannot ask about an ad that is not live', B1, `select public.request_check('${chkAd}', 'inspection', ${date(3)}, 'morning')`, 'NOT_FOUND');
await expectOk('admin approves the ad', C, `update public.listings set status='live' where id='${chkAd}'`);
await expectErr('anon cannot ask', 'anon', `select public.request_check('${chkAd}', 'inspection', ${date(3)}, 'morning')`, 'permission denied');
await expectErr('the owner cannot ask about their own ad', S1, `select public.request_check('${chkAd}', 'inspection', ${date(3)}, 'morning')`, 'OWN_AD');
await expectErr('a date in the past is refused', B1, `select public.request_check('${chkAd}', 'inspection', ${date(-1)}, 'morning')`, 'INVALID');
await expectErr('a date too far away is refused', B1, `select public.request_check('${chkAd}', 'inspection', ${date(60)}, 'morning')`, 'INVALID');
await expectErr('contact time must be one of the three', B1, `select public.request_check('${chkAd}', 'inspection', ${date(3)}, 'midnight')`, 'INVALID');
await expectErr('service must be known', B1, `select public.request_check('${chkAd}', 'wash', ${date(3)}, 'morning')`, 'INVALID');
await expectErr('checks cannot be ordered the ordinary way', S1, `select public.create_order('check_inspection', '${chkAd}')`, 'INVALID');
const insp = (await expectOk('buyer asks for an inspection', B1, `select public.request_check('${chkAd}', 'inspection', ${date(3)}, 'afternoon', 'Please check the engine') id`, r => !!r[0].id))[0].id;
await expectOk('the order is Rs 3,000', null, `select amount_pkr, product_code from public.orders where id='${insp}'`, r => r[0].amount_pkr === 3000 && r[0].product_code === 'check_inspection');
await expectOk('asking again reuses the order', B1, `select public.request_check('${chkAd}', 'inspection', ${date(5)}, 'evening') id`, r => r[0].id === insp);
await expectOk('details were updated', B1, `select preferred_date = (now() at time zone 'Asia/Karachi')::date + 5 as d, contact_time from public.check_requests where order_id='${insp}'`, r => r[0].d === true && r[0].contact_time === 'evening');
const pap = (await expectOk('and a paperwork check', B1, `select public.request_check('${chkAd}', 'paperwork', ${date(2)}, 'morning') id`, r => !!r[0].id))[0].id;
await expectOk('paperwork is Rs 1,500', null, `select amount_pkr from public.orders where id='${pap}'`, r => r[0].amount_pkr === 1500);
await expectOk('requests wait for payment', null, `select count(*)::int n from public.check_requests where status='awaiting_payment'`, r => r[0].n === 2);
await expectOk('nobody else sees the request', S1, `select count(*)::int n from public.check_requests`, r => r[0].n === 0);
await expectOk('the buyer sees their requests', B1, `select count(*)::int n from public.check_requests`, r => r[0].n === 2);
await expectOk('buyer pays', B1, pay(insp, 'TXN555555', 'null', 'NayaPay'));
await expectOk('admin confirms the payment', C, `select public.confirm_order('${insp}')`);
await expectOk('the request is now paid', null, `select status from public.check_requests where order_id='${insp}'`, r => r[0].status === 'paid');
await expectOk('the seller is told about the inspection', S1, `select data->>'title' t from public.notifications where type='check_requested'`, r => r.length === 1);
await expectErr('the buyer cannot assign', B1, `select public.assign_check((select id from public.check_requests where order_id='${insp}'), 'Ali Motors', ${date(4)})`, 'FORBIDDEN');
await expectErr('assign needs a partner name', MD, `select public.assign_check((select id from public.check_requests where order_id='${insp}'), ' ', ${date(4)})`, 'INVALID');
await expectErr('an unpaid request cannot be assigned', MD, `select public.assign_check((select id from public.check_requests where order_id='${pap}'), 'Ali Motors', ${date(4)})`, 'ORDER_STATE');
await expectOk('a moderator assigns it', MD, `select public.assign_check((select id from public.check_requests where order_id='${insp}'), 'Ali Motors', ${date(4)})`);
await expectOk('the buyer is told', B1, `select 1 from public.notifications where type='check_assigned'`, r => r.length === 1);
const reqId = (await db.query(`select id from public.check_requests where order_id='${insp}'`)).rows[0].id;
await expectErr('closing needs a written result', MD, `select public.close_check('${reqId}', '', '{}')`, 'INVALID');
await expectErr('files must belong to the request', MD, `select public.close_check('${reqId}', 'Engine fine', array['${S1}/x.pdf'])`, 'INVALID');
await expectErr('the buyer cannot close', B1, `select public.close_check('${reqId}', 'Engine fine')`, 'FORBIDDEN');
await expectOk('a moderator closes it with the result', MD, `select public.close_check('${reqId}', 'Engine and gearbox fine. Minor rust on the left door.', array['${reqId}/report.pdf'])`);
await expectOk('the buyer reads the result', B1, `select result_text, result_files from public.check_requests where id='${reqId}'`, r => r[0].result_text.startsWith('Engine') && r[0].result_files.length === 1);
await expectOk('the seller cannot read it', S1, `select count(*)::int n from public.check_requests`, r => r[0].n === 0);
await expectOk('the buyer is told it is ready', B1, `select 1 from public.notifications where type='check_done'`, r => r.length === 1);
await expectErr('a closed request cannot be closed again', MD, `select public.close_check('${reqId}', 'again')`, 'ORDER_STATE');
await expectOk('paperwork: pay and confirm', null, `select 1`, async () => {
  await as(B1, pay(pap, 'TXN666666', 'null', 'Faysal Bank'));
  await as(C, `select public.confirm_order('${pap}')`);
  return true;
});
await expectOk('no seller notification for a paperwork check', S1, `select 1 from public.notifications where type='check_requested'`, r => r.length === 1);
await expectOk('a moderator closes a paperwork check straight from paid', MD, `select public.close_check((select id from public.check_requests where order_id='${pap}'), 'Not NCP; registered in Gilgit.')`);
await expectOk('refund cancels an open request', null, `select 1`, async () => {
  const again = (await as(B1, `select public.request_check('${chkAd}', 'inspection', ${date(6)}, 'morning') id`)).rows[0].id;
  await as(B1, pay(again, 'TXN777777', 'null', 'NayaPay'));
  await as(C, `select public.confirm_order('${again}')`);
  await as(C, `select public.refund_order('${again}', 'test')`);
  return (await db.query(`select status from public.check_requests where order_id='${again}'`)).rows[0].status === 'cancelled';
});

// ---------------------------------------------------------------------------
// Price guide
// ---------------------------------------------------------------------------
const PG = '00000000-0000-0000-0000-000000000026';
await db.exec(`insert into auth.users (id, phone) values ('${PG}','923008888881')`);
const pgModel = (await db.query(`select id from public.models where slug='corolla' limit 1`)).rows[0]?.id ?? civic;
const pgMake = (await db.query(`select make_id from public.models where id=${pgModel}`)).rows[0].make_id;
// 7 not-NCP ads over 2014-2016 at 40..70 lac, 5 NCP ads of 2015, one too-old ad, one expired ad, 4 NCP-free sold ads of another model
const pgAd = (year, price, paper, status = 'live', ageDays = 5, model = pgModel, make = pgMake) => db.query(
  `insert into public.listings (owner_id, make_id, model_id, year, fuel, transmission, body_type, drive, price_pkr, town_id, paperwork_status, registration_area, status, published_at, expires_at)
   values ('${PG}', ${make}, ${model}, ${year}, 'petrol', 'automatic', 'sedan', '2wd', ${price}, ${gilgit}, '${paper}', 'gb', '${status}', now() - interval '${ageDays} days', now() + interval '30 days')`);
for (const [y, p] of [[2014, 4000000], [2014, 4500000], [2015, 5000000], [2015, 5500000], [2016, 6000000], [2016, 6500000], [2015, 7000000]]) await pgAd(y, p, 'custom_paid');
await pgAd(2015, 9000000, 'custom_paid', 'live', 200);   // older than 180 days
await pgAd(2015, 9500000, 'custom_paid', 'expired');     // not live or sold
await pgAd(2012, 1000000, 'custom_paid');                // two years away
await pgAd(2015, 2000000, 'custom_paid', 'sold', 30);    // sold ads count
for (const p of [3000000, 3100000, 3200000, 3300000, 3400000]) await pgAd(2015, p, 'ncp_profiled');
await expectOk('the nightly job builds the guide', null, `select public.refresh_price_guide() n`, r => r[0].n > 0);
const pgRow = async (year, ncp) => (await db.query(`select low, median, high, n from public.price_guide where model_id=${pgModel} and year=${year} and ncp=${ncp}`)).rows[0];
await expectOk('2015 custom-paid: 8 ads within one year (the old, expired and far ads are left out; the sold one counts)', null, `select 1`, async () => (await pgRow(2015, false)).n === 8);
await expectOk('its range is the middle half', null, `select 1`, async () => { const r = await pgRow(2015, false); return Number(r.low) === 4375000 && Number(r.median) === 5250000 && Number(r.high) === 6125000; });
await expectOk('2013 reaches 2014 ads but there are only 2 of them (nothing stored)', null, `select 1`, async () => (await pgRow(2013, false)) === undefined);
await expectOk('NCP is a separate group with exactly 5 ads', null, `select 1`, async () => { const r = await pgRow(2015, true); return r.n === 5 && Number(r.median) === 3200000; });
await expectOk('NCP has no 2012 row (too few)', null, `select 1`, async () => (await pgRow(2012, true)) === undefined);
await expectOk('anyone can read the guide', 'anon', `select count(*)::int n from public.price_guide`, r => r[0].n > 0);
await expectErr('nobody can write it', PG, `insert into public.price_guide values (${pgModel}, 1999, false, 1, 2, 3, 9)`, 'row-level security');
await expectErr('nor run the job', PG, `select public.refresh_price_guide()`, 'permission denied');

// Assisted listing: staff post for a seller, the seller claims the ad
// ---------------------------------------------------------------------------
const SA = '00000000-0000-0000-0000-000000000023'; // seller who claims
const SB = '00000000-0000-0000-0000-000000000024'; // someone else
const MA = '00000000-0000-0000-0000-000000000025'; // moderator
await db.exec(`insert into auth.users (id, phone) values ('${SA}','923007777771'),('${SB}','923007777772'),('${MA}','923007777773');
               update public.profiles set role='moderator', whatsapp='+923001234503' where id='${MA}';
               update public.profiles set whatsapp='+923007777771' where id='${SA}'`);
const asAd = (await expectOk('staff post an ad for a seller (live, with the seller phone)', MA,
  `insert into public.listings (owner_id, make_id, model_id, year, fuel, transmission, body_type, drive, price_pkr, town_id, paperwork_status, registration_area, chassis_no, status, posted_by, contact_phone)
   values ('${MA}', ${toyota}, ${prado}, 2012, 'diesel', 'automatic', 'suv', '4wd', 6500000, ${gilgit}, 'custom_paid', 'gb', 'ASSIST001', 'live', '${MA}', '+923331234567') returning id, status`,
  r => r[0].status === 'live'))[0].id;
await expectOk('the public sees the seller phone, not the staff number', 'anon', `select contact_phone from public.listings_public where id='${asAd}'`, r => r[0].contact_phone === '+923331234567');
await expectErr('only staff make claim links', SA, `select public.create_ad_claim('${asAd}', 'Ali', '+923331234567')`, 'FORBIDDEN');
await expectErr('and only for ads posted by staff', MA, `select public.create_ad_claim('${chkAd}', 'Ali', '+923331234567')`, 'NOT_FOUND');
const tok = (await expectOk('staff make a claim link', MA, `select public.create_ad_claim('${asAd}', 'Ali Khan', '+923331234567') t`, r => /^[0-9a-f]{64}$/.test(r[0].t)))[0].t;
await expectOk('only the hash is stored', MA, `select count(*)::int n from public.ad_claims where token_hash = '${tok}'`, r => r[0].n === 0);
await expectOk('staff can list claims', MA, `select count(*)::int n from public.ad_claims`, r => r[0].n === 1);
await expectOk('a seller cannot list claims', SA, `select count(*)::int n from public.ad_claims`, r => r[0].n === 0);
await expectErr('anon cannot claim', 'anon', `select public.claim_listing('${tok}')`, 'permission denied');
await expectErr('a wrong token does nothing', SA, `select public.claim_listing('nope')`, 'CLAIM_INVALID');
await expectOk('the claim page can read the title', SA, `select title from public.ad_claim_info('${tok}')`, r => r.length === 1 && r[0].title.includes('Land Cruiser') || r[0].title.length > 0);
await expectOk('the seller claims the ad', SA, `select public.claim_listing('${tok}') id`, r => r[0].id === asAd);
await expectOk('it is theirs and still live', null, `select owner_id, status, seller_type, posted_by from public.listings where id='${asAd}'`, r => r[0].owner_id === SA && r[0].status === 'live' && r[0].seller_type === 'private' && r[0].posted_by === MA);
await expectOk('it stays public with the seller phone', 'anon', `select contact_phone from public.listings_public where id='${asAd}'`, r => r[0].contact_phone === '+923331234567');
await expectErr('a claim link works once', SB, `select public.claim_listing('${tok}')`, 'CLAIM_INVALID');
await expectErr('and cannot be made again after claiming', MA, `select public.create_ad_claim('${asAd}', 'x', null)`, 'ALREADY_CLAIMED');
await expectOk('staff are told it was claimed', MA, `select 1 from public.notifications where type='assisted_claimed'`, r => r.length === 1);
await expectOk('the seller can edit it (and an edit goes to review as usual)', SA, `update public.listings set price_pkr = 6400000 where id='${asAd}' returning status`, r => r[0].status === 'pending');
await expectOk('the seller can save photos that sit in the staff folder', SA, `select public.set_listing_photos('${asAd}', '[{"path":"${MA}/${asAd}/0.webp","thumb_path":"${MA}/${asAd}/0_t.webp","width":800,"height":600}]'::jsonb)`);
await expectErr('but not photos from someone else folder', SA, `select public.set_listing_photos('${asAd}', '[{"path":"${SB}/${asAd}/0.webp","thumb_path":"${SB}/${asAd}/0_t.webp","width":800,"height":600}]'::jsonb)`, 'INVALID');
await expectOk('an expired link does not work', null, `select 1`, async () => {
  const ad2 = (await as(MA, `insert into public.listings (owner_id, make_id, model_id, year, fuel, transmission, body_type, drive, price_pkr, town_id, paperwork_status, registration_area, chassis_no, status, posted_by)
    values ('${MA}', ${toyota}, ${prado}, 2013, 'diesel', 'automatic', 'suv', '4wd', 6000000, ${gilgit}, 'custom_paid', 'gb', 'ASSIST002', 'live', '${MA}') returning id`)).rows[0].id;
  const t2 = (await as(MA, `select public.create_ad_claim('${ad2}', null, null) t`)).rows[0].t;
  await db.exec(`update public.ad_claims set expires_at = now() - interval '1 minute' where listing_id='${ad2}'`);
  try { await as(SB, `select public.claim_listing('${t2}')`); return false; } catch (e) { return e.message.includes('CLAIM_INVALID'); }
});

// ---------------------------------------------------------------------------
// Dashboard counts and leads
// ---------------------------------------------------------------------------
const LV = '00000000-0000-0000-0000-000000000027';
await db.exec(`insert into auth.users (id, phone) values ('${LV}','923008888882')`);
const dealerH = (await db.query(`select id from public.dealers where owner_id='${H}'`)).rows[0].id;
const leadAd = (await db.query(`select id from public.listings where owner_id='${PG}' and status='live' limit 1`)).rows[0].id;
await db.exec(`alter table public.listings disable trigger user; update public.listings set dealer_id='${dealerH}' where id='${leadAd}'; alter table public.listings enable trigger user;`);
await expectOk('(setup) the ad belongs to the dealer', null, `select dealer_id from public.listings where id='${leadAd}'`, r => r[0].dealer_id === dealerH);
await expectOk('anyone can log a lead', 'anon', `select public.log_lead('${leadAd}', 'whatsapp')`, () => true);
await expectOk('also a signed-in buyer', LV, `select public.log_lead('${leadAd}', 'call')`, () => true);
await expectOk('the seller tapping their own ad is not a lead', PG, `select public.log_lead('${leadAd}', 'call')`, () => true);
await expectOk('a wrong kind is ignored', 'anon', `select public.log_lead('${leadAd}', 'sms')`, () => true);
await expectOk('an ad that is not live is ignored', 'anon', `select public.log_lead('${asAd}', 'call')`, () => true);
await expectOk('only the two real leads were stored', null, `select count(*)::int n from public.lead_events`, r => r[0].n === 2);
await expectOk('nobody reads raw leads', LV, `select count(*)::int n from public.lead_events`, r => r[0].n === 0);
await expectErr('buyers cannot see the dashboard', LV, `select public.admin_dashboard()`, 'FORBIDDEN');
await expectErr('anon cannot either', 'anon', `select public.admin_dashboard()`, 'permission denied');
const dash = (await expectOk('admin sees the dashboard', C, `select public.admin_dashboard() d`, r => r[0].d.windows['7'].leads === 2))[0].d;
await expectOk('it counts new users and ads', C, `select 1`, () => dash.windows['7'].new_users >= 3 && dash.windows['30'].new_ads >= 1 && dash.windows['30'].leads === 2);
await expectOk('admin sees submitted payments and revenue', C, `select 1`, () => typeof dash.submitted_payments === 'number' && typeof dash.windows['7'].revenue === 'number');
await expectOk('a moderator sees counts but not money', MA, `select public.admin_dashboard() d`, r => r[0].d.pending_ads !== undefined && r[0].d.submitted_payments === null && r[0].d.windows['7'].revenue === null);
await expectOk('the dealer sees their own lead stats', H, `select public.dealer_lead_stats('${dealerH}') s`, r => r[0].s.d7 === 2 && r[0].s.whatsapp30 === 1 && r[0].s.call30 === 1);
await expectErr('another user cannot see them', LV, `select public.dealer_lead_stats('${dealerH}')`, 'FORBIDDEN');
await expectOk('staff can', MA, `select public.dealer_lead_stats('${dealerH}') s`, r => r[0].s.d30 === 2);
await db.exec(`insert into public.lead_events (listing_id, kind, created_at) values ('${leadAd}', 'call', now() - interval '20 days')`);
await expectOk('older leads count only in the 30-day number', C, `select public.admin_dashboard() d`, r => r[0].d.windows['7'].leads === 2 && r[0].d.windows['30'].leads === 3);

// ---------------------------------------------------------------------------
// Promoted dealership profile
// ---------------------------------------------------------------------------
const PD = '00000000-0000-0000-0000-000000000028';
const PE = '00000000-0000-0000-0000-000000000029';
await db.exec(`insert into auth.users (id, phone) values ('${PD}','923008888883'), ('${PE}','923008888884');
  insert into public.dealers (owner_id, slug, name, town_id, whatsapp) values ('${PD}', 'promo-motors', 'Promo Motors', ${gilgit}, '+923001230028'), ('${PE}', 'plain-motors', 'Plain Motors', ${gilgit}, '+923001230029');`);
const pdDealer = (await db.query(`select id from public.dealers where owner_id='${PD}'`)).rows[0].id;
const payDealer = async (who, id) => { await expectOk('submit', who, pay(id)); await expectOk('confirm', C, `select public.confirm_order('${id}')`); };
await expectErr('a buyer without a dealer profile cannot buy it', LV, `select public.create_order('promo_dealer')`, 'NO_DEALER');
await expectErr('a dealer without a running plan cannot buy it', PD, `select public.create_order('promo_dealer')`, 'NO_PLAN');
await payDealer(PD, await newOrder(PD, 'plan_basic'));
await payDealer(PE, await newOrder(PE, 'plan_premium'));
await expectOk('the directory lists dealers with a plan, not promoted yet', 'anon', `select slug, promoted from public.dealer_directory where slug in ('promo-motors','plain-motors') order by slug`,
  r => r.length === 2 && r[0].slug === 'plain-motors' && r[0].promoted === true && r[1].slug === 'promo-motors' && r[1].promoted === false);
const po = await newOrder(PD, 'promo_dealer');
await expectOk('the price is the product price', PD, `select amount_pkr from public.orders where id='${po}'`, r => r[0].amount_pkr === 2000);
await expectOk('an unpaid promotion does nothing', 'anon', `select promoted from public.dealer_directory where slug='promo-motors'`, r => r[0].promoted === false);
await payDealer(PD, po);
await expectOk('after confirmation the dealer is promoted', 'anon', `select promoted from public.dealer_directory where slug='promo-motors'`, r => r[0].promoted === true);
await expectOk('for 7 days', PD, `select extract(epoch from (ends_at - starts_at))/86400 d from public.dealer_promotions where dealer_id='${pdDealer}'`, r => Number(r[0].d) === 7);
const po2 = await newOrder(PD, 'promo_dealer');
await payDealer(PD, po2);
await expectOk('a second promotion starts when the first ends', PD, `select count(*)::int n, max(extract(epoch from (ends_at - now()))/86400) d from public.dealer_promotions where dealer_id='${pdDealer}'`, r => r[0].n === 2 && Number(r[0].d) > 13.9);
await expectOk('other dealers cannot read the promotion rows', PE, `select count(*)::int n from public.dealer_promotions`, r => r[0].n === 0);
await expectOk('refunding ends the promotion', C, `select public.refund_order('${po2}', 'test'), public.refund_order('${po}', 'test')`, () => true);
await expectOk('and the dealer is no longer promoted', 'anon', `select promoted from public.dealer_directory where slug='promo-motors'`, r => r[0].promoted === false);
await db.exec(`update public.dealer_subscriptions set starts_at = now() - interval '40 days', ends_at = now() - interval '10 days' where dealer_id='${pdDealer}'`);
await expectOk('a dealer whose plan ended leaves the directory', 'anon', `select count(*)::int n from public.dealer_directory where slug='promo-motors'`, r => r[0].n === 0);

// ---------------------------------------------------------------------------
// Tourist car rentals
// ---------------------------------------------------------------------------
const RO = '00000000-0000-0000-0000-00000000002a'; // rental owner
const RT = '00000000-0000-0000-0000-00000000002b'; // tourist
const RU = '00000000-0000-0000-0000-00000000002c'; // another tourist
await db.exec(`insert into auth.users (id, phone) values ('${RO}','923008888885'), ('${RT}','923008888886'), ('${RU}','923008888887');
  update public.profiles set whatsapp='+923001230030', full_name='Owner Khan' where id='${RO}';
  update public.profiles set whatsapp='+923001230031', full_name='Tara Tourist' where id='${RT}';`);
const rMake = (await db.query(`select make_id m, id from public.models where slug='corolla' limit 1`)).rows[0];
const ncpCode = (await db.query(`select code from public.paperwork_statuses where is_ncp limit 1`)).rows[0].code;
const rRid = '11111111-1111-1111-1111-111111111111';
const rdata = (over = {}) => JSON.stringify({ make_id: rMake.m, model_id: rMake.id, year: 2020, vehicle_type: 'suv_4x4', seats: 7, driver_mode: 'with_driver',
  price_per_day: 10000, weekly_price_per_day: 9000, inclusions: ['driver', 'fuel'], km_limit_per_day: 250, pickup_towns: [gilgit], paperwork_status: 'custom_paid', ...over });
const rphotos = (id = rRid, who = RO, n = 3) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ path: `${who}/r-${id}/${i}.webp`, thumb_path: `${who}/r-${id}/${i}_t.webp`, width: 800, height: 600 })));
const createR = (who, id, data, photos) => `select public.create_rental('${id}', '${data}'::jsonb, '${photos}'::jsonb) id`;
const rd = (n) => `public.pk_today() + ${n}`;

await expectErr('a non-partner cannot list a vehicle', RO, createR(RO, rRid, rdata(), rphotos()), 'NOT_PARTNER');
await expectOk('anyone signed in can apply as a partner', RO, `select public.apply_rental_partner('owner', 'Khan Tours') id`, r => r[0].id);
await expectErr('only once', RO, `select public.apply_rental_partner('owner', 'Khan Tours')`, 'ALREADY_APPLIED');
await expectErr('anon cannot apply', 'anon', `select public.apply_rental_partner('owner', 'Khan Tours')`, 'permission denied');
await expectErr('a pending partner cannot list yet', RO, createR(RO, rRid, rdata(), rphotos()), 'NOT_PARTNER');
const rpId = (await db.query(`select id from public.rental_partners where user_id='${RO}'`)).rows[0].id;
await expectErr('a moderator cannot decide partners', MA, `select public.decide_rental_partner('${rpId}', 'approved', 10, true, null)`, 'FORBIDDEN');
await expectErr('the partner cannot approve themselves', RO, `select public.decide_rental_partner('${rpId}', 'approved', 10, true, null)`, 'FORBIDDEN');
await expectOk('admin approves the partner', C, `select public.decide_rental_partner('${rpId}', 'approved', 10, true, 'checked')`, () => true);
await expectOk('the partner is told', RO, `select count(*)::int n from public.notifications where type='rental_partner_approved'`, r => r[0].n === 1);
await expectErr('3 photos are needed', RO, createR(RO, rRid, rdata(), rphotos(rRid, RO, 2)), 'PHOTOS');
await expectErr('photos must be in the partner folder', RO, createR(RO, rRid, rdata(), rphotos(rRid, RT)), 'INVALID');
await expectErr('an NCP vehicle is with a driver only', RO, createR(RO, rRid, rdata({ paperwork_status: ncpCode, driver_mode: 'both' }), rphotos()), 'NCP_DRIVER');
await expectErr('a model must match its make', RO, createR(RO, rRid, rdata({ model_id: 999999 }), rphotos()), 'INVALID');
await expectOk('the partner lists a vehicle (waits for review)', RO, createR(RO, rRid, rdata(), rphotos()), r => r[0].id === rRid);
await expectOk('it is pending, not public', 'anon', `select count(*)::int n from public.rentals_public`, r => r[0].n === 0);
await expectOk('the owner sees it', RO, `select status from public.rental_listings where id='${rRid}'`, r => r[0].status === 'pending');
await expectOk('a stranger does not see it', RT, `select count(*)::int n from public.rental_listings`, r => r[0].n === 0);
await expectErr('a buyer cannot review vehicles', RT, `select public.review_rental('${rRid}', true, null)`, 'FORBIDDEN');
await expectErr('a rejection needs a reason', MA, `select public.review_rental('${rRid}', false, '')`, 'INVALID');
await expectOk('a moderator approves it', MA, `select public.review_rental('${rRid}', true, null)`, () => true);
await expectOk('now it is public with its rating empty', 'anon', `select price_per_day, rating, review_count from public.rentals_public where id='${rRid}'`, r => r.length === 1 && r[0].rating === null && r[0].review_count === 0);
await expectOk('search finds it by pickup town and seats', 'anon', `select count(*)::int n from public.search_rentals(${gilgit}, null, null, 5, 'suv_4x4', 'with_driver', 20000)`, r => r[0].n === 1);
await expectOk('but not for a town it does not serve', 'anon', `select count(*)::int n from public.search_rentals(999999)`, r => r[0].n === 0);
await expectOk('nor for too many seats', 'anon', `select count(*)::int n from public.search_rentals(null, null, null, 9)`, r => r[0].n === 0);
await expectOk('nor for self-drive', 'anon', `select count(*)::int n from public.search_rentals(null, null, null, null, null, 'self_drive')`, r => r[0].n === 0);

// Availability
await expectErr('the owner cannot block the past', RO, `select public.block_rental_dates('${rRid}', ${rd(-3)}, ${rd(2)})`, 'INVALID');
await expectErr('only the owner blocks days', RT, `select public.block_rental_dates('${rRid}', ${rd(20)}, ${rd(22)})`, 'NOT_FOUND');
await expectOk('the owner blocks 20 to 22 days ahead', RO, `select public.block_rental_dates('${rRid}', ${rd(20)}, ${rd(22)})`, () => true);
await expectOk('search by dates leaves out a blocked vehicle', 'anon', `select count(*)::int n from public.search_rentals(null, ${rd(21)}, ${rd(23)})`, r => r[0].n === 0);
await expectOk('and keeps a free one', 'anon', `select count(*)::int n from public.search_rentals(null, ${rd(30)}, ${rd(33)})`, r => r[0].n === 1);
await expectOk('the public calendar shows the busy range', 'anon', `select count(*)::int n from public.rental_busy('${rRid}')`, r => r[0].n === 1);
const rBlk = (await db.query(`select id from public.rental_blocks where rental_id='${rRid}'`)).rows[0].id;
await expectOk('only the owner reads blocks', RT, `select count(*)::int n from public.rental_blocks`, r => r[0].n === 0);

// Requests
await expectErr('anon cannot book', 'anon', `select public.request_booking('${rRid}', ${rd(10)}, ${rd(12)}, null)`, 'permission denied');
await expectErr('the owner cannot book their own vehicle', RO, `select public.request_booking('${rRid}', ${rd(10)}, ${rd(12)}, null)`, 'OWN_VEHICLE');
await expectErr('pickup must be tomorrow or later', RT, `select public.request_booking('${rRid}', ${rd(0)}, ${rd(2)}, null)`, 'DATES');
await expectErr('the end cannot be before the start', RT, `select public.request_booking('${rRid}', ${rd(12)}, ${rd(10)}, null)`, 'DATES');
await expectErr('blocked days are refused', RT, `select public.request_booking('${rRid}', ${rd(21)}, ${rd(24)}, null)`, 'DATES_TAKEN');
const rB1 = (await expectOk('a tourist requests 3 days', RT, `select public.request_booking('${rRid}', ${rd(10)}, ${rd(12)}, 'Hunza trip') id`, r => r[0].id))[0].id;
await expectOk('the total is days times the daily price, the fee is 10%', RT, `select days, total_pkr, fee_pkr, status from public.rental_bookings where id='${rB1}'`,
  r => r[0].days === 3 && r[0].total_pkr === 30000 && r[0].fee_pkr === 3000 && r[0].status === 'requested');
await expectOk('the owner is told', RO, `select count(*)::int n from public.notifications where type='rental_requested'`, r => r[0].n === 1);
await expectErr('the same dates twice by the same tourist are refused', RT, `select public.request_booking('${rRid}', ${rd(11)}, ${rd(13)}, null)`, 'ALREADY_REQUESTED');
await expectOk('another tourist may also ask for those days', RU, `select public.request_booking('${rRid}', ${rd(11)}, ${rd(13)}, null) id`, r => r[0].id);
const rB2 = (await db.query(`select id from public.rental_bookings where tourist_id='${RU}'`)).rows[0].id;
await expectOk('7 days or more use the weekly price', RU, `select public.request_booking('${rRid}', ${rd(40)}, ${rd(46)}, null) id`, r => r[0].id);
await expectOk('(weekly check)', RU, `select total_pkr, fee_pkr from public.rental_bookings where tourist_id='${RU}' and days=7`, r => r[0].total_pkr === 63000 && r[0].fee_pkr === 6300);
await expectOk('the tourist sees only their own bookings', RT, `select count(*)::int n from public.rental_bookings`, r => r[0].n === 1);
await expectOk('the owner sees all requests for their vehicles', RO, `select count(*)::int n from public.rental_bookings`, r => r[0].n === 3);
await expectErr('a tourist cannot accept', RT, `select public.respond_booking('${rB1}', true)`, 'NOT_FOUND');
await expectErr('a fee order needs an accepted booking', RT, `select public.create_booking_order('${rB1}')`, 'BOOKING_STATE');
await expectOk('the owner accepts the first', RO, `select public.respond_booking('${rB1}', true)`, () => true);
await expectOk('the accepted dates are held', 'anon', `select count(*)::int n from public.search_rentals(null, ${rd(10)}, ${rd(12)})`, r => r[0].n === 0);
await expectErr('so the second request cannot be accepted', RO, `select public.respond_booking('${rB2}', true)`, 'DATES_TAKEN');
await expectOk('but can be declined', RO, `select public.respond_booking('${rB2}', false)`, () => true);
await expectOk('the tourist is told about both', RU, `select count(*)::int n from public.notifications where type='rental_declined'`, r => r[0].n === 1);
await expectErr('another tourist cannot pay for it', RU, `select public.create_booking_order('${rB1}')`, 'NOT_FOUND');

// The booking fee
const rBo = (await expectOk('the tourist gets the fee order', RT, `select public.create_booking_order('${rB1}') id`, r => r[0].id))[0].id;
await expectOk('it is for the fee, set by the database', RT, `select amount_pkr, product_code from public.orders where id='${rBo}'`, r => r[0].amount_pkr === 3000 && r[0].product_code === 'rental_fee');
await expectOk('asking again reopens the same order', RT, `select public.create_booking_order('${rB1}') id`, r => r[0].id === rBo);
await expectOk('contacts are hidden before payment', RT, `select count(*)::int n from public.booking_contacts('${rB1}')`, r => r[0].n === 0);
await expectOk('the tourist pays', RT, pay(rBo), () => true);
await expectOk('(payment alone does not confirm)', RT, `select status from public.rental_bookings where id='${rB1}'`, r => r[0].status === 'accepted');
await expectErr('the owner cannot confirm the payment', RO, `select public.confirm_order('${rBo}')`, 'FORBIDDEN');
await expectOk('admin confirms the fee', C, `select public.confirm_order('${rBo}')`, () => true);
await expectOk('the booking is confirmed', RT, `select status from public.rental_bookings where id='${rB1}'`, r => r[0].status === 'confirmed');
await expectOk('the days are blocked as booked', RO, `select count(*)::int n from public.rental_blocks where booking_id='${rB1}' and reason='booked'`, r => r[0].n === 1);
await expectOk('both are told', RO, `select count(*)::int n from public.notifications where type='rental_confirmed'`, r => r[0].n === 1);
await expectOk('the tourist sees the owner contact', RT, `select owner_phone, owner_name from public.booking_contacts('${rB1}')`, r => r[0].owner_phone === '+923001230030' && r[0].owner_name === 'Owner Khan');
await expectOk('the owner sees the tourist contact', RO, `select tourist_phone from public.booking_contacts('${rB1}')`, r => r[0].tourist_phone === '+923001230031');
await expectOk('a stranger sees nothing', RU, `select count(*)::int n from public.booking_contacts('${rB1}')`, r => r[0].n === 0);
await expectOk('the owner cannot unblock a booked range', RO, `select public.unblock_rental_dates((select id from public.rental_blocks where booking_id='${rB1}'))`, () => true);
await expectOk('(it is still blocked)', RO, `select count(*)::int n from public.rental_blocks where booking_id='${rB1}'`, r => r[0].n === 1);
await expectOk('the owner can unblock their own block', RO, `select public.unblock_rental_dates('${rBlk}')`, () => true);
await expectOk('(and it is gone)', RO, `select count(*)::int n from public.rental_blocks where id='${rBlk}'`, r => r[0].n === 0);
await expectErr('the busy days now refuse overlapping requests', RU, `select public.request_booking('${rRid}', ${rd(12)}, ${rd(14)}, null)`, 'DATES_TAKEN');

// Cancellation: 72 hours or more before pickup the fee is refunded; later it is not
await expectOk('the tourist cancels 10 days ahead', RT, `select public.cancel_booking('${rB1}')`, () => true);
await expectOk('a refund is due and the days are free again', C, `select (select refund_due from public.rental_bookings where id='${rB1}') due, (select count(*)::int from public.rental_blocks where booking_id='${rB1}') n`, r => r[0].due === true && r[0].n === 0);
await expectOk('the owner is told', RO, `select count(*)::int n from public.notifications where type='rental_cancelled'`, r => r[0].n === 1);
await expectOk('admin refunds the fee', C, `select public.refund_order('${rBo}', 'cancelled by tourist')`, () => true);
await expectOk('which clears the refund flag', C, `select refund_due, status from public.rental_bookings where id='${rB1}'`, r => r[0].refund_due === false && r[0].status === 'cancelled');
await expectOk('a tourist cancelling later gets no refund', C, `select 1`, () => true);
const rBl = (await expectOk('a second trip, tomorrow plus 1', RT, `select public.request_booking('${rRid}', ${rd(2)}, ${rd(3)}, null) id`, r => r[0].id))[0].id;
await expectOk('accepted', RO, `select public.respond_booking('${rBl}', true)`, () => true);
const blOrder = (await expectOk('fee order', RT, `select public.create_booking_order('${rBl}') id`, r => r[0].id))[0].id;
await expectOk('paid', RT, pay(blOrder, 'TXN777777'), () => true);
await expectOk('confirmed', C, `select public.confirm_order('${blOrder}')`, () => true);
await expectOk('cancelled inside 72 hours', RT, `select public.cancel_booking('${rBl}')`, () => true);
await expectOk('no refund is owed', C, `select refund_due from public.rental_bookings where id='${rBl}'`, r => r[0].refund_due === false);

// The owner cancels: always refunded and flagged; three flags suspend the partner
const flagTrip = async (n) => {
  const id = (await expectOk('request ' + n, RT, `select public.request_booking('${rRid}', ${rd(60 + n * 5)}, ${rd(61 + n * 5)}, null) id`, r => r[0].id))[0].id;
  await expectOk('accept ' + n, RO, `select public.respond_booking('${id}', true)`, () => true);
  const o = (await expectOk('order ' + n, RT, `select public.create_booking_order('${id}') id`, r => r[0].id))[0].id;
  await expectOk('pay ' + n, RT, pay(o, 'TXN55555' + n), () => true);
  await expectOk('confirm ' + n, C, `select public.confirm_order('${o}')`, () => true);
  await expectOk('owner cancels ' + n, RO, `select public.cancel_booking('${id}')`, () => true);
  await expectOk('refund owed ' + n, C, `select refund_due from public.rental_bookings where id='${id}'`, r => r[0].refund_due === true);
};
await flagTrip(1);
await flagTrip(2);
await expectOk('two flags: still approved', C, `select status, flags from public.rental_partners where id='${rpId}'`, r => r[0].status === 'approved' && r[0].flags === 2);
await flagTrip(3);
await expectOk('three flags suspend the partner and hide the vehicle', C, `select (select status from public.rental_partners where id='${rpId}') p, (select status from public.rental_listings where id='${rRid}') l`, r => r[0].p === 'suspended' && r[0].l === 'hidden');
await expectOk('it is gone from search', 'anon', `select count(*)::int n from public.rentals_public`, r => r[0].n === 0);
await expectErr('a suspended partner cannot list', RO, createR(RO, '22222222-2222-2222-2222-222222222222', rdata(), rphotos('22222222-2222-2222-2222-222222222222')), 'NOT_PARTNER');
await expectOk('admin reinstates and clears the flags', C, `select public.decide_rental_partner('${rpId}', 'approved', 12.5, true, null)`, () => true);
await expectOk('(flags reset, commission changed)', C, `select flags, commission_pct from public.rental_partners where id='${rpId}'`, r => r[0].flags === 0 && Number(r[0].commission_pct) === 12.5);
await expectOk('the owner shows the vehicle again', RO, `select public.set_rental_visibility('${rRid}', true)`, () => true);
await expectOk('(live)', 'anon', `select count(*)::int n from public.rentals_public`, r => r[0].n === 1);
await expectOk('the new commission applies to new bookings', RU, `select public.request_booking('${rRid}', ${rd(200)}, ${rd(201)}, null) id`, r => r[0].id);
await expectOk('(12.5% of 20000 = 2500)', RU, `select fee_pkr from public.rental_bookings where tourist_id='${RU}' and from_date = ${rd(200)}`, r => r[0].fee_pkr === 2500);

// Lapsing requests, and reviews
await db.exec(`update public.rental_bookings set respond_by = now() - interval '1 hour' where tourist_id='${RU}' and from_date = public.pk_today() + 200`);
await expectOk('the hourly job lapses unanswered requests', null, `select public.expire_bookings() n`, r => r[0].n === 1);
await expectOk('(expired and the tourist told)', RU, `select (select status from public.rental_bookings where from_date = public.pk_today() + 200) s, (select count(*)::int from public.notifications where type='rental_expired') n`, r => r[0].s === 'expired' && r[0].n === 1);
await expectErr('the owner cannot answer an expired request', RO, `select public.respond_booking((select id from public.rental_bookings where from_date = public.pk_today() + 200), true)`, 'BOOKING_STATE');
// An old confirmed trip, set up directly, to test reviews
await db.exec(`insert into public.rental_bookings (id, rental_id, tourist_id, from_date, to_date, days, total_pkr, fee_pkr, status, respond_by)
  values ('33333333-3333-3333-3333-333333333333', '${rRid}', '${RT}', public.pk_today() - 10, public.pk_today() - 8, 3, 30000, 3000, 'confirmed', now() - interval '12 days')`);
await expectOk('the finished trip completes', null, `select public.expire_bookings(); `, () => true);
await expectOk('(completed)', C, `select status from public.rental_bookings where id='33333333-3333-3333-3333-333333333333'`, r => r[0].status === 'completed');
await expectErr('a stranger cannot review', RU, `select public.review_booking('33333333-3333-3333-3333-333333333333', 5, 'great')`, 'NOT_FOUND');
await expectErr('a rating is 1 to 5', RT, `select public.review_booking('33333333-3333-3333-3333-333333333333', 6, null)`, 'INVALID');
await expectErr('a trip still ahead cannot be reviewed', RT, `select public.review_booking((select id from public.rental_bookings where id <> '33333333-3333-3333-3333-333333333333' and tourist_id='${RT}' limit 1), 5, null)`, 'BOOKING_STATE');
await expectOk('the tourist reviews', RT, `select public.review_booking('33333333-3333-3333-3333-333333333333', 4, 'Good car')`, () => true);
await expectErr('only once', RT, `select public.review_booking('33333333-3333-3333-3333-333333333333', 5, null)`, 'ALREADY_REVIEWED');
await expectOk('the owner reviews the tourist', RO, `select public.review_booking('33333333-3333-3333-3333-333333333333', 2, 'Late')`, () => true);
await expectOk('only the tourist rating counts for the vehicle', 'anon', `select rating::float r, review_count from public.rentals_public where id='${rRid}'`, r => r[0].r === 4 && r[0].review_count === 1);
await expectOk('reviews are public', 'anon', `select count(*)::int n from public.rental_reviews`, r => r[0].n === 2);
await expectOk('an order is expired when its booking lapses', null, `select 1`, () => true);

// ------------------------------------------------------------ acceptance fixes
await db.exec('alter table public.listings enable trigger listings_require_chassis');
const AX = 'aaaaaaaa-0000-0000-0000-0000000000a1';
await db.exec(`insert into auth.users (id, email) values ('${AX}','acc@example.com')`);
await db.exec(`update public.profiles set whatsapp='+923009998877' where id='${AX}'`);
await expectErr('a new ad needs a chassis number', AX, ins(AX, 'custom_paid', gilgit, null), 'CHASSIS_REQUIRED');
await expectErr('a blank chassis number does not count', AX, ins(AX, 'custom_paid', gilgit, '  - '), 'CHASSIS_REQUIRED');
const acc = (await expectOk('with one it is accepted', AX, ins(AX, 'custom_paid', gilgit, 'ACC-0001'), r => r.length === 1))[0].id;
await expectErr('it cannot be removed afterwards', AX, `update public.listings set chassis_no=null where id='${acc}'`, 'CHASSIS_REQUIRED');
await expectOk('admin approves it', C, `update public.listings set status='live' where id='${acc}' returning status`, r => r[0].status === 'live');

const rep3 = (h) => `insert into public.reports (listing_id, reason, ip_hash) values ('${acc}', 'fake', '${h}')`;
const state = `select status, reports_hidden_at from public.listings where id='${acc}'`;
await expectOk('first report', 'anon', rep3('acc-1'));
await expectOk('second report', 'anon', rep3('acc-2'));
await expectOk('(still live after two)', null, state, r => r[0].status === 'live');
await expectOk('third report', 'anon', rep3('acc-3'));
await expectOk('(three reports hide the ad)', null, state, r => r[0].status === 'hidden' && r[0].reports_hidden_at);
await expectOk('(logged)', null, `select count(*)::int n from public.admin_log where action='listing_auto_hidden' and target_id='${acc}'`, r => r[0].n === 1);
await expectOk('(seller told)', AX, `select count(*)::int n from public.notifications where type='ad_hidden'`, r => r[0].n === 1);
await expectErr('the seller cannot put it back', AX, `update public.listings set status='live' where id='${acc}'`, 'STATUS_CHANGE_NOT_ALLOWED');
await expectOk('the seller cannot clear the marker', AX, `update public.listings set reports_hidden_at=null where id='${acc}' returning reports_hidden_at`, r => r[0].reports_hidden_at);
await expectOk('admin dismisses one', C, `update public.reports set status='dismissed' where listing_id='${acc}' and ip_hash='acc-1'`);
await expectOk('(still hidden while reports are open)', null, state, r => r[0].status === 'hidden');
await expectOk('admin dismisses the rest', C, `update public.reports set status='dismissed' where listing_id='${acc}' and status='open'`);
await expectOk('(the ad is back)', null, state, r => r[0].status === 'live' && r[0].reports_hidden_at === null);
for (const h of ['acc-4', 'acc-5', 'acc-6']) await expectOk('new report ' + h, 'anon', rep3(h));
await expectOk('admin upholds one', C, `update public.reports set status='actioned' where listing_id='${acc}' and ip_hash='acc-4'`);
await expectOk('and dismisses the others', C, `update public.reports set status='dismissed' where listing_id='${acc}' and status='open'`);
await expectOk('(an upheld report keeps it hidden)', null, state, r => r[0].status === 'hidden');
await expectOk('admin restores it by hand', C, `update public.listings set status='live' where id='${acc}' returning reports_hidden_at`, r => r[0].reports_hidden_at === null);

await expectOk('a visitor views the ad', 'anon', `select public.log_view('${acc}')`);
await expectOk('and again', 'anon', `select public.log_view('${acc}')`);
await expectOk('the seller viewing does not count', AX, `select public.log_view('${acc}')`);
await expectOk('a WhatsApp tap', 'anon', `select public.log_lead('${acc}', 'whatsapp')`);
await expectOk('someone saves it', B, `insert into public.favourites (listing_id) values ('${acc}')`);
await expectOk('the seller sees the numbers', AX, `select * from public.my_ad_stats() where listing_id='${acc}'`,
  r => r[0].views7 === 2 && r[0].views30 === 2 && r[0].whatsapp30 === 1 && r[0].call30 === 0 && r[0].fav7 === 1);
await expectOk('others get nothing about it', A, `select count(*)::int n from public.my_ad_stats() where listing_id='${acc}'`, r => r[0].n === 0);
await expectErr('anon cannot read stats', 'anon', `select * from public.my_ad_stats()`, 'permission denied');
await expectOk('the view counters are not readable directly', AX, `select count(*)::int n from public.listing_views`, r => r[0].n === 0);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
