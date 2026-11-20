const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const Dish = require('../models/Dish');
const MenuPlan = require('../models/MenuPlan');
const Item = require('../models/Item');
const Beneficiary = require('../models/Beneficiary');
const inv = require('../utils/inventory');
const { matchAllergens } = require('../utils/allergens');
const { localDateStr, addDays, dayParts } = require('../utils/attendance');

const TYPES = ['Meal', 'Snack', 'Drink'];
const EMOJIS = ['🍲', '🥣', '🍚', '🍗', '🥚', '🍞', '🍪', '🥛', '🥗', '🍌', '🍛', '🌽'];
const isId = (id) => mongoose.isValidObjectId(id);
const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || '') && !isNaN(new Date(s + 'T00:00:00Z'));

// Lunes ng linggo na kinabibilangan ng petsa
function mondayOf(str) {
  const dow = new Date(str + 'T00:00:00Z').getUTCDay(); // 0 = Linggo
  return addDays(str, dow === 0 ? -6 : 1 - dow);
}

const sortDishes = (list) =>
  [...list].sort(
    (a, b) => TYPES.indexOf(a.type) - TYPES.indexOf(b.type) || a.name.localeCompare(b.name)
  );

function dishBody(b) {
  const ids = [].concat(b.ing_item || []);
  const qtys = [].concat(b.ing_qty || []);
  const seen = new Set();
  const ingredients = [];
  ids.forEach((id, i) => {
    const q = Number(qtys[i]);
    if (isId(id) && q > 0 && !seen.has(id)) {
      seen.add(id);
      ingredients.push({ item: id, qtyPerServing: Math.round(q * 10000) / 10000 });
    }
  });
  const allergens = String(b.allergens || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean)
    .slice(0, 12);
  return {
    name: (b.name || '').trim(),
    type: TYPES.includes(b.type) ? b.type : 'Meal',
    emoji: EMOJIS.includes(b.emoji) ? b.emoji : EMOJIS[0],
    allergens,
    ingredients,
    notes: (b.notes || '').trim() || undefined,
  };
}

async function renderForm(res, { dish, action, isEdit, error = '' }) {
  res.render('menu-dish-form', {
    title: 'Menu',
    dish,
    action,
    isEdit,
    error,
    items: await Item.find().sort({ name: 1 }),
    EMOJIS,
    TYPES,
  });
}

// ---------- LINGGUHANG ISKEDYUL ----------
router.get('/', async (req, res) => {
  const locale = res.locals.lang === 'fil' ? 'fil-PH' : 'en-PH';
  const todayStr = localDateStr();
  const anyDate = validDate(req.query.week) ? req.query.week : todayStr;
  const monday = mondayOf(anyDate);
  const dates = [0, 1, 2, 3, 4].map((i) => addDays(monday, i));

  const [plans, dishes, activeCount, withAllergy, hasSample] = await Promise.all([
    MenuPlan.find({ date: { $in: dates } }).populate({
      path: 'dish',
      populate: { path: 'ingredients.item', model: 'Item' },
    }),
    Dish.find(),
    Beneficiary.countDocuments({ status: 'Active' }),
    Beneficiary.find({ status: 'Active', allergies: { $nin: [null, ''] } })
      .select('firstName lastName allergies section avatar')
      .populate('section'),
    Dish.exists({ isSample: true }),
  ]);

  // Magagamit na stock ng mga item na nasa iskedyul ngayong linggo
  const itemIds = new Set();
  plans.forEach((p) => p.dish && p.dish.ingredients.forEach((i) => i.item && itemIds.add(String(i.item._id))));
  const sums = await inv.summarize([...itemIds]);

  const days = dates.map((date) => {
    const dayPlans = plans.filter((p) => p.dish && p.date === date);

    // Kailangang dami ng bawat sangkap = qty kada serving × bilang ng Active na bata
    const need = new Map();
    dayPlans.forEach((p) =>
      p.dish.ingredients.forEach((ing) => {
        if (!ing.item) return;
        const k = String(ing.item._id);
        const cur = need.get(k) || { item: ing.item, qty: 0 };
        cur.qty += ing.qtyPerServing * activeCount;
        need.set(k, cur);
      })
    );
    const shortages = [];
    need.forEach(({ item, qty }, k) => {
      const have = (sums[k] && sums[k].usable) || 0;
      if (qty > have + 1e-9) {
        shortages.push({ name: item.name, need: inv.r2(qty), have: inv.r2(have), unit: item.unit });
      }
    });

    // Allergy heads-up
    const dishAllergens = [...new Set(dayPlans.flatMap((p) => p.dish.allergens))];
    const alerts = [];
    if (dishAllergens.length) {
      withAllergy.forEach((c) => {
        const matched = matchAllergens(dishAllergens, c.allergies);
        if (matched.length) alerts.push({ child: c, matched });
      });
    }

    return {
      date,
      ...dayParts(date, locale),
      isToday: date === todayStr,
      plans: dayPlans,
      shortages,
      alerts,
      hasIngredients: need.size > 0,
    };
  });

  res.render('menu', {
    title: 'Menu',
    days,
    dishes: sortDishes(dishes),
    activeCount,
    hasSample: !!hasSample,
    weekLabel: { a: dayParts(dates[0], locale).md, b: dayParts(dates[4], locale).md },
    prevWeek: addDays(monday, -7),
    nextWeek: addDays(monday, 7),
    thisWeek: mondayOf(todayStr),
    currentWeek: monday,
  });
});

// ---------- MAGDAGDAG / MAG-ALIS NG ULAM SA ARAW ----------
router.post('/plan', async (req, res) => {
  const date = String(req.body.date || '');
  const dish = String(req.body.dish || '');
  if (!validDate(date) || !isId(dish)) return res.redirect('/menu');
  if (await Dish.exists({ _id: dish })) {
    if (!(await MenuPlan.exists({ date, dish }))) {
      try {
        await MenuPlan.create({ date, dish });
      } catch (err) {
        /* duplicate: balewalain */
      }
    }
  }
  res.redirect('/menu?week=' + date);
});

router.post('/plan/:id/delete', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/menu');
  const plan = await MenuPlan.findByIdAndDelete(req.params.id);
  res.redirect(plan ? '/menu?week=' + plan.date : '/menu');
});

// ---------- CATALOG NG ULAM ----------
router.get('/dishes', async (req, res) => {
  const dishes = sortDishes(await Dish.find().populate('ingredients.item'));
  res.render('menu-dishes', {
    title: 'Menu',
    dishes,
    hasSample: dishes.some((d) => d.isSample),
    flash: { ok: req.query.ok || '' },
  });
});

router.get('/dishes/new', (req, res) =>
  renderForm(res, {
    dish: { type: 'Meal', emoji: EMOJIS[0], allergens: [], ingredients: [] },
    action: '/menu/dishes',
    isEdit: false,
  })
);

router.post('/dishes', async (req, res) => {
  const t = res.locals.t;
  const data = dishBody(req.body);
  if (!data.name) {
    return renderForm(res, { dish: data, action: '/menu/dishes', isEdit: false, error: t('menu.err_name') });
  }
  try {
    await Dish.create(data);
    res.redirect('/menu/dishes?ok=saved');
  } catch (err) {
    const m = err.code === 11000 ? t('menu.err_dup') : err.message;
    renderForm(res, { dish: data, action: '/menu/dishes', isEdit: false, error: m });
  }
});

router.get('/dishes/:id/edit', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/menu/dishes');
  const dish = await Dish.findById(req.params.id);
  if (!dish) return res.redirect('/menu/dishes');
  renderForm(res, { dish, action: `/menu/dishes/${dish._id}/edit`, isEdit: true });
});

router.post('/dishes/:id/edit', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/menu/dishes');
  const t = res.locals.t;
  const data = dishBody(req.body);
  const action = `/menu/dishes/${req.params.id}/edit`;
  if (!data.name) {
    return renderForm(res, { dish: { ...data, _id: req.params.id }, action, isEdit: true, error: t('menu.err_name') });
  }
  try {
    await Dish.findByIdAndUpdate(req.params.id, data, { runValidators: true });
    res.redirect('/menu/dishes?ok=saved');
  } catch (err) {
    const m = err.code === 11000 ? t('menu.err_dup') : err.message;
    renderForm(res, { dish: { ...data, _id: req.params.id }, action, isEdit: true, error: m });
  }
});

router.post('/dishes/:id/delete', async (req, res) => {
  if (!isId(req.params.id)) return res.redirect('/menu/dishes');
  await MenuPlan.deleteMany({ dish: req.params.id });
  await Dish.findByIdAndDelete(req.params.id);
  res.redirect('/menu/dishes?ok=deleted');
});

// ---------- SAMPLE DATA ----------
router.post('/sample', async (req, res) => {
  if (await Dish.exists({ isSample: true })) return res.redirect('/menu/dishes');

  const names = ['Bigas', 'Monggo', 'Manok', 'Mantika', 'Kalabasa', 'Biskwit', 'Gatas (200ml)'];
  const items = await Item.find({ name: { $in: names } });
  const idOf = (n) => (items.find((i) => i.name === n) || {})._id;

  const SAMPLE = [
    { name: 'Lugaw na Manok', type: 'Meal', emoji: '🍲', allergens: [], ing: [['Bigas', 0.06], ['Manok', 0.03]] },
    { name: 'Arroz Caldo na may Itlog', type: 'Meal', emoji: '🥚', allergens: ['itlog'], ing: [['Bigas', 0.06], ['Manok', 0.03], ['Mantika', 0.005]] },
    { name: 'Ginisang Monggo', type: 'Meal', emoji: '🥣', allergens: [], ing: [['Monggo', 0.04], ['Kalabasa', 0.03], ['Mantika', 0.005]] },
    { name: 'Biskwit at Gatas', type: 'Snack', emoji: '🍪', allergens: ['gatas'], ing: [['Biskwit', 1], ['Gatas (200ml)', 1]] },
  ];

  const created = [];
  for (const s of SAMPLE) {
    try {
      created.push(
        await Dish.create({
          name: s.name,
          type: s.type,
          emoji: s.emoji,
          allergens: s.allergens,
          ingredients: s.ing
            .filter(([n]) => idOf(n))
            .map(([n, q]) => ({ item: idOf(n), qtyPerServing: q })),
          isSample: true,
        })
      );
    } catch (err) {
      created.push(null); // may kapangalan na, laktawan
    }
  }

  // Iskedyul ng kasalukuyang linggo: Lunes hanggang Biyernes
  const monday = mondayOf(localDateStr());
  const order = [0, 2, 1, 0, 3]; // Lugaw, Monggo, Arroz Caldo (may itlog), Lugaw, Biskwit at Gatas
  for (let i = 0; i < 5; i++) {
    const dish = created[order[i]];
    if (!dish) continue;
    try {
      await MenuPlan.create({ date: addDays(monday, i), dish: dish._id, isSample: true });
    } catch (err) {
      /* laktawan */
    }
  }
  res.redirect('/menu?ok=sample');
});

router.post('/sample/clear', async (req, res) => {
  const ids = await Dish.find({ isSample: true }).distinct('_id');
  await MenuPlan.deleteMany({ $or: [{ isSample: true }, { dish: { $in: ids } }] });
  await Dish.deleteMany({ _id: { $in: ids } });
  res.redirect('/menu/dishes?ok=cleared');
});

module.exports = router;