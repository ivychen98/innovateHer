// UW-33 support directory. Every entry was checked against the source URL on the date in `verified`.
// Prefer government pages; `review: true` marks entries whose best source was not a government page.
// Recheck numbers, hours and cost before each release: services change. See docs/support-sources.md.
export const verifiedOn = '2026-12-13'

export const resourceWho = {
  distress: ['Anyone feeling overwhelmed or in distress', '感到难以承受或情绪困扰的任何人'],
  suicide: ['Anyone thinking about suicide, and people worried about them', '有自杀念头的人，以及担心他们的亲友'],
  violence: ['Women facing violence, and people supporting them', '遭受暴力的女性，以及支持她们的人'],
  anyViolence: ['Anyone affected by violence or abuse', '受到暴力或虐待影响的任何人'],
  sexualHarm: ['Anyone affected by sexual harm', '受到性伤害影响的任何人'],
  indigenous: ['Indigenous Peoples across Canada', '加拿大各地的原住民'],
  children: ['Children and young people', '儿童与青少年'],
}
export const resourceCosts = {
  free: ['Free', '免费'],
  freeMobile: ['Free from mobiles; local call rate from landlines', '手机拨打免费；座机按本地通话计费'],
  airtime: ['Free from landlines; mobile airtime may apply', '座机免费；手机可能产生通话费'],
}
export const resourceHours = {
  always: ['24 hours, every day', '每天 24 小时'],
  eighteen: ['At least 18 hours a day (varies by city)', '每天至少 18 小时（各地不同）'],
  local: ['Hours vary by local office', '时间因当地机构而异'],
}
export const resourceNotes = {
  interpreters: ['Interpreters available', '可提供口译'],
  noTrace: ['Does not appear on the phone bill', '不会出现在话费账单上'],
  areaCode: ['Dial your area code first', '请先拨区号'],
  chatHours: ['Chat 12:00–22:00; foreign-language chat 24 hours', '在线聊天 12:00–22:00；外语聊天 24 小时'],
}

// type: community (peer or volunteer listeners) · professional (trained counsellors) · situations (specific situations such as violence)
export const resources = [
  { id: 'au-lifeline', country: 'au', type: 'community', name: 'Lifeline', who: 'distress', contacts: [['call','13 11 14'],['text','0477 13 11 14']], hours: 'always', cost: 'freeMobile', langs: ['en'], notes: ['interpreters'], url: 'https://www.lifeline.org.au/', source: 'https://www.betterhealth.vic.gov.au/health/serviceprofiles/lifeline-service' },
  { id: 'au-1800respect', country: 'au', type: 'situations', name: '1800RESPECT', who: 'anyViolence', contacts: [['call','1800 737 732'],['text','0458 737 732']], hours: 'always', cost: 'free', langs: ['en'], notes: ['interpreters'], url: 'https://www.1800respect.org.au/', source: 'https://www.healthdirect.gov.au/partners/1800respect' },
  { id: 'nz-1737', country: 'nz', type: 'professional', name: '1737, Need to talk?', who: 'distress', contacts: [['call','1737'],['text','1737']], hours: 'always', cost: 'free', langs: ['en'], url: 'https://1737.org.nz/', source: 'https://www.southernhealth.nz/node/181396' },
  { id: 'nz-refuge', country: 'nz', type: 'situations', name: 'Women’s Refuge', who: 'violence', contacts: [['call','0800 733 843']], hours: 'always', cost: 'free', langs: ['en'], url: 'https://womensrefuge.org.nz/', source: 'https://www.justice.govt.nz/family/family-violence/services-for-family-violence/' },
  { id: 'nz-safetotalk', country: 'nz', type: 'situations', name: 'Safe to talk', who: 'sexualHarm', contacts: [['call','0800 044 334'],['text','4334']], hours: 'always', cost: 'free', langs: ['en'], url: 'https://safetotalk.nz/', source: 'https://msd.govt.nz/about-msd-and-our-work/work-programmes/initiatives/family-and-sexual-violence/specialist-services/helpline.html' },
  { id: 'us-988', country: 'us', type: 'professional', name: '988 Suicide & Crisis Lifeline', who: 'suicide', contacts: [['call','988'],['text','988']], hours: 'always', cost: 'free', langs: ['en','es'], notes: ['interpreters'], url: 'https://988lifeline.org/', source: 'https://www.samhsa.gov/mental-health/988/key-messages' },
  { id: 'us-ndvh', country: 'us', type: 'situations', name: 'National Domestic Violence Hotline', who: 'anyViolence', contacts: [['call','1-800-799-7233'],['text','START → 88788']], hours: 'always', cost: 'free', langs: ['en'], url: 'https://www.thehotline.org/', source: 'https://acf.gov/programs-services/acf-hotlines-helplines' },
  { id: 'ca-988', country: 'ca', type: 'professional', name: '9-8-8 Suicide Crisis Helpline', who: 'suicide', contacts: [['call','988'],['text','988']], hours: 'always', cost: 'free', langs: ['en','fr'], url: 'https://988.ca/', source: 'https://crtc.gc.ca/eng/phone/988.htm' },
  { id: 'ca-hope', country: 'ca', type: 'situations', name: 'Hope for Wellness Helpline', who: 'indigenous', contacts: [['call','1-855-242-3310']], hours: 'always', langs: ['en','fr'], source: 'https://crtc.gc.ca/eng/phone/988.htm' },
  { id: 'mx-vida', country: 'mx', type: 'professional', name: 'Línea de la Vida', who: 'distress', contacts: [['call','800 911 2000']], hours: 'always', cost: 'free', langs: ['es'], url: 'https://www.gob.mx/conasama/articulos/linea-de-la-vida-800-911-2000', source: 'https://www.cndh.org.mx/sites/default/files/documentos/2023-08/FRI_SEP_10-1.pdf' },
  { id: 'mx-mujeres', country: 'mx', type: 'situations', name: 'Línea de las Mujeres (079, opción 1)', who: 'violence', contacts: [['call','079 → 1']], hours: 'always', cost: 'free', langs: ['es'], source: 'https://www.cronica.com.mx/nacional/2026/10/05/gobierno-federal-reporta-riesgo-feminicida-en-una-de-cada-tres-llamadas-al-079/', review: true },
  { id: 'br-cvv', country: 'br', type: 'community', name: 'CVV – Centro de Valorização da Vida', who: 'suicide', contacts: [['call','188']], hours: 'always', cost: 'free', langs: ['pt'], url: 'https://cvv.org.br/', source: 'https://www.conass.org.br/prevencao-ao-suicidio-conta-com-ligacao-gratuita-em-todo-pais/' },
  { id: 'br-180', country: 'br', type: 'situations', name: 'Ligue 180 – Central de Atendimento à Mulher', who: 'violence', contacts: [['call','180'],['whatsapp','+55 61 9610-0180']], hours: 'always', cost: 'free', langs: ['pt'], url: 'https://www.gov.br/mulheres/pt-br/ligue180', source: 'https://www.gov.br/pt-br/servicos/denunciar-e-buscar-ajuda-a-vitimas-de-violencia-contra-mulheres' },
  { id: 'cn-12356', country: 'cn', type: 'professional', name: '12356 全国统一心理援助热线', who: 'distress', contacts: [['call','12356']], hours: 'eighteen', langs: ['zh'], source: 'https://www.news.cn/20250508/41e0836a641449099f4a218a84122d94/c.html' },
  { id: 'cn-12338', country: 'cn', type: 'situations', name: '12338 妇女维权公益服务热线', who: 'violence', contacts: [['call','12338']], hours: 'local', langs: ['zh'], notes: ['areaCode'], source: 'https://www.thepaper.cn/newsDetail_forward_4322858' },
  { id: 'in-telemanas', country: 'in', type: 'professional', name: 'Tele-MANAS', who: 'distress', contacts: [['call','14416'],['call','1-800-891-4416']], hours: 'always', cost: 'free', langs: ['en','hi'], notes: ['interpreters'], source: 'https://pib.gov.in/PressReleasePage.aspx?PRID=1866498' },
  { id: 'in-181', country: 'in', type: 'situations', name: 'Women Helpline 181', who: 'violence', contacts: [['call','181']], hours: 'always', cost: 'free', langs: [], url: 'https://www.myscheme.gov.in/schemes/whl-181', source: 'https://www.myscheme.gov.in/schemes/whl-181' },
  { id: 'jp-yorisoi', country: 'jp', type: 'community', name: 'よりそいホットライン', who: 'distress', contacts: [['call','0120-279-338']], hours: 'always', cost: 'free', langs: ['ja'], notes: ['interpreters'], url: 'https://www.since2011.net/yorisoi/', source: 'https://www.mhlw.go.jp/mamorouyokokoro/soudan/tel/index.html' },
  { id: 'jp-dvplus', country: 'jp', type: 'situations', name: 'DV相談＋（プラス）', who: 'anyViolence', contacts: [['call','0120-279-889']], hours: 'always', cost: 'free', langs: ['ja','en','zh','ko','es','pt','vi','th','id'], notes: ['chatHours'], url: 'https://soudanplus.jp/', source: 'https://www.gender.go.jp/policy/sokushin/ouen/safe/dv/' },
  { id: 'kr-109', country: 'kr', type: 'professional', name: '자살예방상담전화 109', who: 'suicide', contacts: [['call','109'],['text','109']], hours: 'always', langs: ['ko'], source: 'https://www.korea.kr/news/policyNewsView.do?newsId=148954797' },
  { id: 'kr-1366', country: 'kr', type: 'situations', name: '여성긴급전화 1366', who: 'violence', contacts: [['call','1366']], hours: 'always', langs: ['ko'], notes: ['interpreters'], url: 'https://www.women1366.kr/', source: 'https://www.mogef.go.kr/sp/hrp/sp_hrp_f002.do' },
  { id: 'id-healing119', country: 'id', type: 'professional', name: 'Healing119.id', who: 'suicide', contacts: [['call','119 → 8']], hours: 'always', cost: 'free', langs: ['id'], url: 'https://www.healing119.id/', source: 'https://kesprimkom.kemkes.go.id/assets/uploads/contents/others/FAQ_Cegah_Bunuh_Diri%2C_Dukung_Kesehatan_Jiwa__Kenali_Layanan_Healing119.id.pdf' },
  { id: 'id-sapa129', country: 'id', type: 'situations', name: 'SAPA 129', who: 'violence', contacts: [['call','129'],['whatsapp','08111-129-129']], langs: ['id'], url: 'https://www.kemenpppa.go.id/', source: 'https://www.kemenpppa.go.id/buku/violence-againts-women-survey-of-2021-survei-pengalaman-hidup-perempuan-nasional-tahun-2021-english-version' },
  { id: 'sg-1771', country: 'sg', type: 'professional', name: 'national mindline 1771', who: 'distress', contacts: [['call','1771'],['whatsapp','+65 6669 1771']], hours: 'always', langs: ['en'], url: 'https://www.mindline.sg/', source: 'https://www.moh.gov.sg/seeking-healthcare/find-a-facility-or-service/mental-health-services/' },
  { id: 'sg-sos', country: 'sg', type: 'community', name: 'Samaritans of Singapore (SOS)', who: 'suicide', contacts: [['call','1767']], hours: 'always', langs: ['en'], source: 'https://www.moh.gov.sg/seeking-healthcare/find-a-facility-or-service/mental-health-services/' },
  { id: 'sg-navh', country: 'sg', type: 'situations', name: 'National Anti-Violence and Sexual Harassment Helpline', who: 'anyViolence', contacts: [['call','1800-777-0000']], hours: 'always', cost: 'airtime', langs: ['en'], url: 'https://www.msf.gov.sg/what-we-do/break-the-silence', source: 'https://www.msf.gov.sg/what-we-do/break-the-silence/get-help/i-want-to-report-domestic-violence' },
  { id: 'th-1323', country: 'th', type: 'professional', name: 'สายด่วนสุขภาพจิต 1323', who: 'distress', contacts: [['call','1323']], hours: 'always', cost: 'free', langs: ['th'], source: 'https://www.posttoday.com/smart-life/738791', review: true },
  { id: 'th-1300', country: 'th', type: 'situations', name: 'ศูนย์ช่วยเหลือสังคม สายด่วน 1300', who: 'anyViolence', contacts: [['call','1300']], hours: 'always', langs: ['th'], source: 'https://www.khaosod.co.th/lifestyle/news_2538558', review: true },
  { id: 'vn-117', country: 'vn', type: 'situations', name: 'Tổng đài quốc gia 117 về phòng, chống bạo lực gia đình', who: 'anyViolence', contacts: [['call','117']], hours: 'always', cost: 'free', langs: ['vi'], url: 'https://daibieunhandan.vn/ra-mat-tong-dai-quoc-gia-117-ho-tro-nguoi-bi-bao-luc-gia-dinh-10429982.html', source: 'https://hatinh.gov.vn/vi/bai-viet/quy-trinh-tiep-nhan-xu-ly-tin-bao-to-giac-hanh-vi-bao-luc-gia-dinh' },
  { id: 'vn-111', country: 'vn', type: 'situations', name: 'Tổng đài quốc gia bảo vệ trẻ em 111', who: 'children', contacts: [['call','111']], hours: 'always', cost: 'free', langs: ['vi'], url: 'https://en.baochinhphu.vn/child-protection-hotline-launched-11131001.htm', source: 'https://en.baochinhphu.vn/child-protection-hotline-launched-11131001.htm' },
  { id: 'za-sadag', country: 'za', type: 'community', name: 'SADAG Suicide Crisis Helpline', who: 'suicide', contacts: [['call','0800 567 567']], hours: 'always', cost: 'free', langs: ['en'], url: 'https://www.sadag.org/', source: 'https://www.gov.za/sites/default/files/gcis_documents/contacts.pdf' },
  { id: 'za-gbvcc', country: 'za', type: 'situations', name: 'Gender-Based Violence Command Centre', who: 'anyViolence', contacts: [['call','0800 428 428'],['ussd','*120*7867#']], hours: 'always', cost: 'free', langs: ['en'], source: 'https://www.gov.za/news/media-statements/social-development-urges-communities-report-abuse-gbv-command-centre-records' },
  { id: 'ke-1195', country: 'ke', type: 'situations', name: 'National GBV Helpline 1195', who: 'anyViolence', contacts: [['call','1195']], hours: 'always', cost: 'free', langs: [], url: 'https://migecah.go.ke/index.php/gbv-prevention-and-response', source: 'https://migecah.go.ke/node/336' },
  { id: 'ng-surpin', country: 'ng', type: 'community', name: 'SURPIN Helpline', who: 'suicide', contacts: [['call','0800 0787 746']], hours: 'always', cost: 'free', langs: ['en'], source: 'https://lifeline-international.com/?p=3042', review: true },
  { id: 'gb-samaritans', country: 'gb', type: 'community', name: 'Samaritans', who: 'distress', contacts: [['call','116 123']], hours: 'always', cost: 'free', langs: ['en'], url: 'https://www.samaritans.org/', source: 'https://www.lambeth.gov.uk/nrpf-services-directory/samaritans' },
  { id: 'gb-ndah', country: 'gb', type: 'situations', name: 'National Domestic Abuse Helpline (Refuge)', who: 'violence', contacts: [['call','0808 2000 247']], hours: 'always', cost: 'free', langs: ['en'], notes: ['interpreters'], url: 'https://www.nationaldahelpline.org.uk/', source: 'https://www.gov.uk/guidance/domestic-abuse-how-to-get-help' },
  { id: 'fr-3114', country: 'fr', type: 'professional', name: '3114 – Numéro national de prévention du suicide', who: 'suicide', contacts: [['call','3114']], hours: 'always', cost: 'free', langs: ['fr'], url: 'https://3114.fr/', source: 'https://www.sante.fr/que-faire-et-qui-sadresser-face-une-crise-suicidaire' },
  { id: 'fr-3919', country: 'fr', type: 'situations', name: '3919 – Violences Femmes Info', who: 'violence', contacts: [['call','3919']], hours: 'always', cost: 'free', langs: ['fr'], url: 'https://arretonslesviolences.gouv.fr/', source: 'https://www.service-public.gouv.fr/particuliers/actualites/A16929?lang=en' },
  { id: 'de-telefonseelsorge', country: 'de', type: 'community', name: 'TelefonSeelsorge', who: 'distress', contacts: [['call','0800 111 0 111'],['call','0800 111 0 222'],['call','116 123']], hours: 'always', cost: 'free', langs: ['de'], url: 'https://www.telefonseelsorge.de/', source: 'https://familienportal.de/familienportal/lebenslagen/krise-und-konflikt/krisetelefone-anlaufstellen' },
  { id: 'de-hilfetelefon', country: 'de', type: 'situations', name: 'Hilfetelefon „Gewalt gegen Frauen“', who: 'violence', contacts: [['call','116 016']], hours: 'always', cost: 'free', langs: ['de','en','fr','es','pt','ar','zh','vi'], notes: ['interpreters'], url: 'https://www.hilfetelefon.de/', source: 'https://www.bmbfsfj.bund.de/bmbfsfj/themen/gleichstellung/frauen-vor-gewalt-schuetzen/hilfe-und-beratung-bei-gewalt-80640' },
  { id: 'es-024', country: 'es', type: 'professional', name: 'Línea 024 de atención a la conducta suicida', who: 'suicide', contacts: [['call','024']], hours: 'always', cost: 'free', langs: ['es'], url: 'https://www.sanidad.gob.es/linea024/home.htm', source: 'https://www.sanidad.gob.es/ca/linea024/home.htm' },
  { id: 'es-016', country: 'es', type: 'situations', name: '016 – Atención a víctimas de violencia de género', who: 'violence', contacts: [['call','016'],['whatsapp','600 000 016']], hours: 'always', cost: 'free', langs: ['es','en','fr','de','pt','zh','ar'], notes: ['interpreters','noTrace'], url: 'https://violenciagenero.igualdad.gob.es/', source: 'https://www.lamoncloa.gob.es/serviciosdeprensa/notasprensa/igualdad/Paginas/2026/telefono-016-que-es.aspx' },
]

// Emergency numbers for every card country, each checked on an official page (government, police or
// telecom regulator) on the date in verifiedOn. any = all emergencies · police · ambulance · mobile = from a mobile phone
export const emergency = {
  au: [['any', '000']], nz: [['any', '111']], us: [['any', '911']], ca: [['any', '911']], mx: [['any', '911']],
  br: [['police', '190']], cn: [['police', '110'], ['ambulance', '120']], in: [['any', '112']],
  jp: [['police', '110'], ['ambulance', '119']], kr: [['police', '112']], id: [['any', '112']],
  sg: [['police', '999']], th: [['police', '191'], ['ambulance', '1669']], vn: [['police', '113'], ['ambulance', '115']],
  za: [['police', '10111'], ['mobile', '112']], ke: [['any', '999'], ['any', '112']], ng: [['any', '112']],
  gb: [['any', '999']], fr: [['any', '112'], ['ambulance', '15']], de: [['any', '112']], es: [['any', '112']],
}
