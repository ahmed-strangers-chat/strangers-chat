// Message safety filter. Edit the BAD_WORDS list to add or remove words.
const BAD_WORDS = [
  // English
  'fuck', 'shit', 'bitch', 'asshole', 'dick', 'pussy', 'cunt', 'nigger', 'whore', 'slut', 'porn', 'sex',
  // Arabic (common insults / sexual words)
  'شرموط', 'شرموطة', 'متناك', 'منيوك', 'كس', 'زب', 'عرص', 'خول', 'نيك', 'قحبة', 'ابن الكلب', 'ابن المتناكة', 'سكس'
];

const ARABIC_DIGITS = { '٠':0,'١':1,'٢':2,'٣':3,'٤':4,'٥':5,'٦':6,'٧':7,'٨':8,'٩':9,'۰':0,'۱':1,'۲':2,'۳':3,'۴':4,'۵':5,'۶':6,'۷':7,'۸':8,'۹':9 };

function normalize(text) {
  return text
    .replace(/[٠-٩۰-۹]/g, c => ARABIC_DIGITS[c])
    .replace(/[\u064B-\u0652\u0640]/g, '')          // Arabic diacritics / tatweel
    .replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه')
    .toLowerCase();
}

function hasPhone(text) {
  const t = normalize(text);
  // count digits even if separated by spaces, dots, dashes
  const digits = t.replace(/[^0-9]/g, '');
  if (digits.length >= 7) return true;
  // digits spelled with separators like "0 1 0 6 6"
  return false;
}

function hasLink(text) {
  const t = normalize(text).replace(/\s+/g, ' ');
  if (/(https?:|www\.|ftp:)/.test(t)) return true;
  if (/\b[a-z0-9-]+\s?\.\s?(com|net|org|io|me|ly|co|info|xyz|app|tv|gg|social|eg|link)\b/.test(t)) return true;
  if (/(t\.me|wa\.me|bit\.ly|tiktok|instagram|snapchat|telegram|whatsapp|واتساب|واتس|تليجرام|تيليجرام|انستا|سناب)/.test(t)) return true;
  if (/@[a-z0-9_.]{3,}/.test(t)) return true;   // @usernames
  return false;
}

function hasBadWord(text) {
  const t = normalize(text);
  const words = t.split(/[^a-z\u0600-\u06FF0-9]+/).filter(Boolean);
  const squashed = t.replace(/[^a-z\u0600-\u06FF]/g, '');
  for (const bad of BAD_WORDS) {
    const b = normalize(bad);
    if (b.includes(' ')) { if (t.includes(b)) return true; continue; }
    if (words.includes(b)) return true;
    // long English words are also caught when letters are spaced/dotted: f.u.c.k
    if (/^[a-z]{4,}$/.test(b) && squashed.includes(b)) return true;
  }
  return false;
}

// Returns null if OK, or a reason string if the message must be blocked.
function check(text) {
  if (hasPhone(text)) return 'ممنوع إرسال أرقام تليفون';
  if (hasLink(text)) return 'ممنوع إرسال روابط أو حسابات';
  if (hasBadWord(text)) return 'الرسالة فيها ألفاظ غير مسموحة';
  return null;
}

module.exports = { check };
