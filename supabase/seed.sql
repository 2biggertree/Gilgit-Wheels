-- Reference data for GilgitWheels.
-- Urdu names need a native-speaker review before launch.

insert into public.districts (slug, name_en, name_ur, region) values
  ('gilgit',   'Gilgit',   'گلگت',   'GB'),
  ('skardu',   'Skardu',   'سکردو',  'GB'),
  ('hunza',    'Hunza',    'ہنزہ',   'GB'),
  ('nagar',    'Nagar',    'نگر',    'GB'),
  ('ghizer',   'Ghizer',   'غذر',    'GB'),
  ('astore',   'Astore',   'استور',  'GB'),
  ('diamer',   'Diamer',   'دیامر',  'GB'),
  ('ghanche',  'Ghanche',  'گانچھے', 'GB'),
  ('shigar',   'Shigar',   'شگر',    'GB'),
  ('kharmang', 'Kharmang', 'کھرمنگ', 'GB'),
  ('swat',     'Swat',     'سوات',   'KP'),
  ('dir',      'Dir',      'دیر',    'KP'),
  ('malakand', 'Malakand', 'ملاکنڈ', 'KP'),
  ('chitral',  'Chitral',  'چترال',  'KP')
on conflict (slug) do nothing;

insert into public.towns (district_id, slug, name_en, name_ur)
select d.id, t.slug, t.name_en, t.name_ur
from (values
  ('gilgit',   'gilgit',       'Gilgit',        'گلگت'),
  ('gilgit',   'jutial',       'Jutial',        'جوٹیال'),
  ('gilgit',   'danyore',      'Danyore',       'دنیور'),
  ('skardu',   'skardu',       'Skardu',        'سکردو'),
  ('hunza',    'aliabad',      'Aliabad',       'علی آباد'),
  ('hunza',    'karimabad',    'Karimabad',     'کریم آباد'),
  ('hunza',    'gulmit',       'Gulmit',        'گلمت'),
  ('nagar',    'nagar',        'Nagar',         'نگر'),
  ('ghizer',   'gahkuch',      'Gahkuch',       'گاہکوچ'),
  ('ghizer',   'gupis',        'Gupis',         'گوپس'),
  ('astore',   'astore',       'Astore',        'استور'),
  ('diamer',   'chilas',       'Chilas',        'چلاس'),
  ('ghanche',  'khaplu',       'Khaplu',        'خپلو'),
  ('shigar',   'shigar',       'Shigar',        'شگر'),
  ('kharmang', 'kharmang',     'Kharmang',      'کھرمنگ'),
  ('swat',     'mingora',      'Mingora',       'مینگورہ'),
  ('swat',     'saidu-sharif', 'Saidu Sharif',  'سیدو شریف'),
  ('swat',     'matta',        'Matta',         'مٹہ'),
  ('swat',     'kabal',        'Kabal',         'کبل'),
  ('dir',      'timergara',    'Timergara',     'تیمرگرہ'),
  ('dir',      'dir',          'Dir',           'دیر'),
  ('malakand', 'batkhela',     'Batkhela',      'بٹ خیلہ'),
  ('malakand', 'dargai',       'Dargai',        'درگئی'),
  ('chitral',  'chitral',      'Chitral',       'چترال'),
  ('chitral',  'drosh',        'Drosh',         'دروش')
) as t(district_slug, slug, name_en, name_ur)
join public.districts d on d.slug = t.district_slug
on conflict (slug) do nothing;

insert into public.makes (slug, name) values
  ('toyota', 'Toyota'), ('suzuki', 'Suzuki'), ('honda', 'Honda'), ('nissan', 'Nissan'),
  ('mitsubishi', 'Mitsubishi'), ('daihatsu', 'Daihatsu'), ('hyundai', 'Hyundai'),
  ('kia', 'KIA'), ('haval', 'Haval'), ('land-rover', 'Land Rover'), ('jeep', 'Jeep'),
  ('isuzu', 'Isuzu'), ('mazda', 'Mazda'), ('changan', 'Changan'), ('other', 'Other')
on conflict (slug) do nothing;

insert into public.models (make_id, slug, name, is_ncp_common)
select m.id, x.slug, x.name, x.ncp
from (values
  ('toyota', 'land-cruiser', 'Land Cruiser', true),
  ('toyota', 'prado',        'Prado',        true),
  ('toyota', 'hilux',        'Hilux',        true),
  ('toyota', 'surf',         'Surf',         true),
  ('toyota', 'vitz',         'Vitz',         true),
  ('toyota', 'aqua',         'Aqua',         true),
  ('toyota', 'passo',        'Passo',        true),
  ('toyota', 'probox',       'Probox',       true),
  ('toyota', 'corolla',      'Corolla',      false),
  ('toyota', 'fortuner',     'Fortuner',     false),
  ('toyota', 'hiace',        'Hiace',        false),
  ('toyota', 'yaris',        'Yaris',        false),
  ('suzuki', 'mehran',       'Mehran',       false),
  ('suzuki', 'alto',         'Alto',         false),
  ('suzuki', 'cultus',       'Cultus',       false),
  ('suzuki', 'wagon-r',      'Wagon R',      false),
  ('suzuki', 'swift',        'Swift',        false),
  ('suzuki', 'every',        'Every',        true),
  ('suzuki', 'bolan',        'Bolan',        false),
  ('suzuki', 'jimny',        'Jimny',        true),
  ('suzuki', 'potohar',      'Potohar',      false),
  ('toyota', 'mark-x',       'Mark X',       true),
  ('honda', 'civic',         'Civic',        false),
  ('honda', 'city',          'City',         false),
  ('honda', 'vezel',         'Vezel',        true),
  ('honda', 'fit',           'Fit',          true),
  ('honda', 'accord',        'Accord',       false),
  ('honda', 'br-v',          'BR-V',         false),
  ('honda', 'hr-v',          'HR-V',         false),
  ('honda', 'cr-v',          'CR-V',         true),
  ('honda', 'n-one',         'N-One',        true),
  ('honda', 'n-wgn',         'N-WGN',        true),
  ('nissan', 'patrol',       'Patrol',       true),
  ('nissan', 'navara',       'Navara',       true),
  ('nissan', 'dayz',         'Dayz',         true),
  ('nissan', 'note',         'Note',         true),
  ('mitsubishi', 'pajero',   'Pajero',       true),
  ('mitsubishi', 'l200',     'L200',         true),
  ('mitsubishi', 'lancer',   'Lancer',       false),
  ('daihatsu', 'mira',       'Mira',         true),
  ('daihatsu', 'move',       'Move',         true),
  ('daihatsu', 'hijet',      'Hijet',        true),
  ('hyundai', 'tucson',      'Tucson',       false),
  ('kia', 'sportage',        'Sportage',     false),
  ('kia', 'picanto',         'Picanto',      false),
  ('haval', 'h6',            'H6',           true),
  ('haval', 'jolion',        'Jolion',       false),
  ('land-rover', 'defender', 'Defender',     true),
  ('jeep', 'willys',         'Willys',       true),
  ('isuzu', 'd-max',         'D-Max',        false),
  ('mazda', 'bongo',         'Bongo',        true),
  ('changan', 'alsvin',      'Alsvin',       false),
  ('other', 'other',         'Other',        false)
) as x(make_slug, slug, name, ncp)
join public.makes m on m.slug = x.make_slug
on conflict (make_id, slug) do nothing;

-- Paperwork statuses. Driving areas and posting limits are PLACEHOLDERS until
-- the lawyer and GB Excise confirm the 2026 rules: update this table, not code.
insert into public.paperwork_statuses
  (code, label_en, label_ur, is_ncp, drive_note_en, drive_note_ur, allowed_district_ids, sort)
values
  ('custom_paid', 'Custom-paid and registered', 'کسٹم پیڈ اور رجسٹرڈ', false,
   'Can be driven anywhere in Pakistan.',
   'پاکستان میں کہیں بھی چلائی جا سکتی ہے۔',
   null, 1),
  ('auction_documents', 'Auction car with documents', 'نیلامی کی گاڑی، کاغذات کے ساتھ', false,
   'Can be driven anywhere in Pakistan once registered.',
   'رجسٹریشن کے بعد پاکستان میں کہیں بھی چلائی جا سکتی ہے۔',
   null, 2),
  ('ncp_gb_temp', 'NCP, GB temporary registration', 'نان کسٹم پیڈ، جی بی عارضی رجسٹریشن', true,
   'Only within Gilgit-Baltistan (rules pending legal review).',
   'صرف گلگت بلتستان کے اندر (قانونی جائزہ زیر التوا)۔',
   (select array_agg(id) from public.districts where region = 'GB'), 3),
  ('ncp_profiled', 'NCP, profiled', 'نان کسٹم پیڈ، پروفائلڈ', true,
   'Only within the area where it was profiled (rules pending legal review).',
   'صرف اسی علاقے میں جہاں پروفائلنگ ہوئی (قانونی جائزہ زیر التوا)۔',
   (select array_agg(id) from public.districts), 4),
  ('ncp_no_papers', 'NCP, no papers', 'نان کسٹم پیڈ، بغیر کاغذات', true,
   'No documents. Driving may be restricted or seized; check local rules (pending legal review).',
   'کوئی کاغذات نہیں۔ گاڑی چلانے پر پابندی یا ضبطی ہو سکتی ہے؛ مقامی قوانین معلوم کریں (قانونی جائزہ زیر التوا)۔',
   (select array_agg(id) from public.districts), 5)
on conflict (code) do nothing;

-- Motorbikes
insert into public.makes (slug, name) values
  ('yamaha', 'Yamaha'), ('united', 'United'), ('road-prince', 'Road Prince'), ('unique', 'Unique')
on conflict (slug) do nothing;

insert into public.models (make_id, slug, name, is_ncp_common, kind)
select m.id, x.slug, x.name, false, 'bike'
from (values
  ('honda', 'cd-70', 'CD 70'), ('honda', 'cg-125', 'CG 125'), ('honda', 'pridor', 'Pridor'),
  ('honda', 'cb-125f', 'CB 125F'), ('honda', 'cb-150f', 'CB 150F'),
  ('yamaha', 'yb125z', 'YB125Z'), ('yamaha', 'ybr-125', 'YBR 125'), ('yamaha', 'ybr-125g', 'YBR 125G'),
  ('suzuki', 'gd-110s', 'GD 110S'), ('suzuki', 'gs-150', 'GS 150'), ('suzuki', 'gr-150', 'GR 150'),
  ('united', 'us-70', 'US 70'), ('united', 'us-125', 'US 125'),
  ('road-prince', 'rp-70', 'RP 70'), ('road-prince', 'rp-125', 'RP 125'),
  ('unique', 'ud-70', 'UD 70'),
  ('other', 'other-bike', 'Other bike')
) as x (make, slug, name)
join public.makes m on m.slug = x.make
on conflict (make_id, slug) do nothing;
