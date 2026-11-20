const fs = require('fs');
const path = require('path');

const LANG_CODES = { taglish: 'tl', en: 'en', fil: 'fil' };
const DICT = { taglish: {}, en: {}, fil: {} };

// Awtomatikong binabasa ang lahat ng file sa folder na /locales
const dir = path.join(__dirname, '..', 'locales');
for (const file of fs.readdirSync(dir)) {
  if (!file.endsWith('.js')) continue;
  const mod = require(path.join(dir, file));
  for (const lang of Object.keys(DICT)) Object.assign(DICT[lang], mod[lang] || {});
}

// t('key', { n: 3 })  →  papalitan ang {n} ng 3
// Kung walang salin sa napiling wika, Taglish ang gagamitin; kung wala pa rin, ang key mismo.
function makeT(lang) {
  const dict = DICT[lang] || DICT.taglish;
  const t = (key, vars) => {
    let s = dict[key] ?? DICT.taglish[key] ?? key;
    if (vars) s = s.replace(/\{(\w+)\}/g, (_, k) => (vars[k] !== undefined ? vars[k] : ''));
    return s;
  };
  // t.has('key') → may salin ba ang key na ito?
  t.has = (key) => key in dict || key in DICT.taglish;
  return t;
}

module.exports = { makeT, LANG_CODES };