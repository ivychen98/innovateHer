export const topics = {
  work: ['Work & ambition', '工作与抱负'], study: ['Study pressure', '学业压力'],
  motherhood: ['Motherhood', '母职'], caregiving: ['Caregiving', '照顾责任'],
  money: ['Money', '经济压力'], relationships: ['Relationships', '人际关系'],
  solo: ['Living alone', '独居'], identity: ['Identity', '身份认同'], move: ['Moving abroad', '移居海外'],
}
export const regions = {
  asia: ['Asia', '亚洲'], americas: ['Americas', '美洲'], oceania: ['Oceania', '大洋洲'],
  europe: ['Europe', '欧洲'], africa: ['Africa', '非洲'],
}
export const languages = { en: 'English', zh: '简体中文', 'zh-Hant': '繁體中文', ko: '한국어', ja: '日本語', es: 'Español', fr: 'Français', pt: 'Português', de: 'Deutsch', vi: 'Tiếng Việt', th: 'ไทย', id: 'Bahasa Indonesia', hi: 'हिन्दी', ar: 'العربية', sw: 'Kiswahili' }
export const members = [
  { id: 'mina', name: 'Mina', place: ['Seoul, South Korea', '韩国首尔'], region: 'asia', speech: ['ko','en'], topics: ['work','solo'], lang: 'ko', bio: '회사 일과 내 시간 사이에서 균형을 찾는 중이에요。', translations: { en: 'I’m trying to find a balance between work and my own time.', zh: '我正在寻找工作和个人时间之间的平衡。' }, time: 'evenings', experience: 'similar', zone: 'Asia/Seoul' },
  { id: 'lucia', name: 'Lucía', place: ['Mexico City, Mexico', '墨西哥墨西哥城'], region: 'americas', speech: ['es','en'], topics: ['motherhood','caregiving'], lang: 'es', bio: 'Mamá de dos, trabajo a medio tiempo y aprendo a pedir ayuda.', time: 'weekends', experience: 'different', zone: 'America/Mexico_City' },
  { id: 'aiko', name: 'Aiko', place: ['Osaka, Japan', '日本大阪'], region: 'asia', speech: ['ja'], topics: ['study','money'], lang: 'ja', bio: '大学院とアルバイトの両立について話したいです。', translations: { en: 'I’d like to talk about balancing graduate school and a part-time job.' }, time: 'evenings', experience: 'different', zone: 'Asia/Tokyo' },
  { id: 'grace', name: 'Grace', place: ['Nairobi, Kenya', '肯尼亚内罗毕'], region: 'africa', speech: ['en','sw'], topics: ['study','money'], lang: 'en', bio: 'Final-year student juggling a part-time job. Happy to talk about money worries.', translations: { zh: '我是一名兼顾兼职的毕业年级学生，愿意聊聊经济上的烦恼。' }, time: 'weekends', experience: 'similar', zone: 'Africa/Nairobi' },
]

// Interface menus are translated into English and Simplified Chinese; other choices show English menus for now.
export const languageNames = {
  en: ['English','英语'], zh: ['Chinese (Simplified)','简体中文'], 'zh-Hant': ['Chinese (Traditional)','繁体中文'], ko: ['Korean','韩语'],
  ja: ['Japanese','日语'], es: ['Spanish','西班牙语'], fr: ['French','法语'], pt: ['Portuguese','葡萄牙语'], de: ['German','德语'],
  vi: ['Vietnamese','越南语'], th: ['Thai','泰语'], id: ['Indonesian','印度尼西亚语'], hi: ['Hindi','印地语'], ar: ['Arabic','阿拉伯语'], sw: ['Swahili','斯瓦希里语'],
}
