// Mga magkakasingkahulugang allergen (Filipino at English)
// para magtugma kahit magkaiba ang salitang ginamit sa ulam at sa allergy ng bata
const GROUPS = [
  ['itlog', 'egg'],
  ['hipon', 'shrimp', 'prawn'],
  ['isda', 'fish'],
  ['gatas', 'milk', 'dairy'],
  ['mani', 'peanut'],
  ['toyo', 'soy', 'soya', 'soybean'],
  ['alimango', 'alimasag', 'crab'],
  ['trigo', 'wheat', 'gluten'],
  ['tahong', 'mussel', 'shellfish'],
  ['manok', 'chicken'],
  ['baboy', 'pork'],
];

const clean = (s) => String(s || '').toLowerCase().trim();

function expand(term) {
  const t = clean(term);
  if (!t) return [];
  const g = GROUPS.find((grp) =>
    grp.some((w) => w === t || (t.length >= 3 && (t.includes(w) || w.includes(t))))
  );
  return g ? [...new Set([t, ...g])] : [t];
}

// Ibabalik ang mga allergen ng ulam na tumutugma sa allergy ng bata
function matchAllergens(dishAllergens, childText) {
  const text = clean(childText);
  if (!text) return [];
  return (dishAllergens || []).filter((a) => expand(a).some((w) => text.includes(w)));
}

module.exports = { matchAllergens, expand };