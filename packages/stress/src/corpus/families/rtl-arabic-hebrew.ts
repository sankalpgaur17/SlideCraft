import { scriptCase } from '../scripts.js';
import type { ScriptSpec } from '../scripts.js';
import type { Family } from '../types.js';

const ARABIC: ScriptSpec = {
  family: 'rtl-arabic-hebrew',
  lang: 'ar-SA',
  rtl: true,
  fonts: ['Arial', 'Tahoma', 'Times New Roman', 'Segoe UI'],
  titles: ['ملخص تنفيذي', 'نتائج الربع الثالث', 'خطة العمل لعام 2027', 'فريق العمل'],
  lines: [
    'نمت الإيرادات بنسبة 18% لتصل إلى 4.2 مليون دولار',
    'افتتحنا 3 مكاتب جديدة في الرياض ودبي والقاهرة',
    'عدد العملاء الجدد 1,240 عميلا خلال الربع',
    'للتواصل: sales@example.com أو زوروا موقعنا',
    'الهدف هو خفض التكاليف بنسبة 7% قبل 30/06/2027',
  ],
};

const HEBREW: ScriptSpec = {
  family: 'rtl-arabic-hebrew',
  lang: 'he-IL',
  rtl: true,
  fonts: ['Arial', 'David', 'Segoe UI'],
  titles: ['סיכום מנהלים', 'תוצאות רבעון שלישי', 'תוכנית עבודה 2027'],
  lines: [
    'ההכנסות צמחו ב-18% והגיעו ל-4.2 מיליון דולר',
    'פתחנו 3 משרדים חדשים בתל אביב, חיפה וירושלים',
    'מספר הלקוחות החדשים: 1,240 ברבעון',
    'יעד: הפחתת עלויות ב-7% עד 30/06/2027',
  ],
};

export const family: Family = {
  name: 'rtl-arabic-hebrew',
  cases: [
    scriptCase(ARABIC, 'ar-plain', { slides: 4, seed: 11 }),
    scriptCase(ARABIC, 'ar-mixed', { slides: 5, seed: 12, mixLatin: true, table: true }),
    scriptCase(ARABIC, 'ar-placeholders', { slides: 4, seed: 13, placeholders: true }),
    scriptCase(HEBREW, 'he-plain', { slides: 3, seed: 14, table: true }),
    scriptCase(HEBREW, 'he-mixed', { slides: 4, seed: 15, mixLatin: true, placeholders: true }),
  ],
};
