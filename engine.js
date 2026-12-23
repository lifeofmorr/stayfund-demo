"use strict";
/* StayFund inference engine — dependency-free port of app/app.py logic.
 *
 * Runs in the browser (window.StayFund) and in Node (module.exports) so the
 * parity harness exercises the exact code the static site ships.
 *
 * Model format (model.json, produced by export_models.py from LightGBM
 * dump_model): per tree {"n":[nodes]} preorder, node 0 = root.
 *   leaf:            {"v": value}
 *   numerical split: {"f","t","l","r","d","m"}  go left iff x[f] <= t
 *   categorical:     {"f","c":[codes],"l","r","d","m"} go left iff x[f] in c
 *   "d" = default_left for missing values, "m" = missing type (0 None, 1 Zero, 2 NaN)
 * Adoption: multiclass — tree i belongs to class i % num_class, class raw
 * score = sum of leaf values, probabilities = softmax(raw). Verified against
 * booster.predict: raw-score diff 0.0 (see PARITY.md).
 */

function pyRound(x, nd) {
  // Python round(): round-half-even on the double value.
  const p = Math.pow(10, nd);
  const y = x * p;
  const f = Math.floor(y);
  const diff = y - f;
  let r;
  if (diff > 0.5) r = f + 1;
  else if (diff < 0.5) r = f;
  else r = (Math.abs(f) % 2 === 0) ? f : f + 1;
  return r / p;
}

function traverse(tree, x) {
  const nodes = tree.n;
  let i = 0;
  for (;;) {
    const node = nodes[i];
    if ("v" in node) return node.v;
    const v = x[node.f];
    const missing = (typeof v !== "number" || Number.isNaN(v)) || (node.m === 1 && v === 0);
    if (missing) {
      i = node.d ? node.l : node.r;
    } else if ("c" in node) {
      i = node.c.indexOf(v) >= 0 ? node.l : node.r;
    } else {
      i = v <= node.t ? node.l : node.r;
    }
  }
}

function buildAdoptionVector(profile, meta) {
  // Mirror app.py predict(): defaults 0, engineered desc features, then
  // categorical raw values -> training codes (unknown code -> 0).
  const row = {};
  for (const f of meta.features) row[f] = profile[f] !== undefined ? profile[f] : 0;
  const desc = profile.Description || "";
  row.desc_len = desc.length;
  row.desc_words = desc.trim() === "" ? 0 : desc.trim().split(/\s+/).length;
  row.has_name = profile.Name ? 1 : 0;
  for (const c of meta.categorical) {
    const v = Math.trunc(Number(row[c]) || 0);
    const idx = meta.categories[c].indexOf(v);
    row[c] = idx >= 0 ? idx : 0;
  }
  return meta.features.map((f) => Number(row[f]));
}

function predictAdoption(model, profile) {
  const meta = model.adoption;
  const x = buildAdoptionVector(profile, meta);
  const raw = new Array(meta.num_class).fill(0);
  meta.trees.forEach((tree, i) => { raw[i % meta.num_class] += traverse(tree, x); });
  const m = Math.max.apply(null, raw);
  const exps = raw.map((v) => Math.exp(v - m));
  const z = exps.reduce((a, b) => a + b, 0);
  const proba = exps.map((v) => v / z);
  const expDays = proba.reduce((s, p, i) => s + p * meta.band_days[i], 0);
  const risk = proba[3] + proba[4];
  return {
    raw: raw,
    probaRaw: proba,
    riskRaw: risk,
    daysRaw: expDays,
    // app.py's returned (display) shape:
    proba: proba.map((p) => pyRound(p, 4)),
    longstay_risk: pyRound(risk, 4),
    expected_days: pyRound(expDays, 1),
    expected_weeks: Math.max(1, Math.ceil(expDays / 7)),
  };
}

/* ---------- care plan (port of app.py care_plan) ---------- */
const WEEKLY_FOOD = 25, WEEKLY_BOARDING = 15;
const ONE_OFF = { vaccination: 60, deworming: 30, neutering: 120 };

function carePlan(profile, pred) {
  const weeks = pred.expected_weeks;
  const items = [
    { item: "Food (" + weeks + " wk × RM " + WEEKLY_FOOD + ")", amount: weeks * WEEKLY_FOOD },
    { item: "Boarding / foster care (" + weeks + " wk × RM " + WEEKLY_BOARDING + ")", amount: weeks * WEEKLY_BOARDING },
  ];
  if (Math.trunc(Number(profile.Vaccinated !== undefined ? profile.Vaccinated : 3)) !== 1)
    items.push({ item: "Vaccination", amount: ONE_OFF.vaccination });
  if (Math.trunc(Number(profile.Dewormed !== undefined ? profile.Dewormed : 3)) !== 1)
    items.push({ item: "Deworming", amount: ONE_OFF.deworming });
  if (Math.trunc(Number(profile.Sterilized !== undefined ? profile.Sterilized : 3)) !== 1)
    items.push({ item: "Neutering / spaying", amount: ONE_OFF.neutering });
  const total = items.reduce((s, i) => s + i.amount, 0);
  const vet = items.slice(2).reduce((s, i) => s + i.amount, 0);
  const weekly = WEEKLY_FOOD + WEEKLY_BOARDING;
  return {
    lines: items, total: total,
    tiers: [
      { name: "Fund a Day", amount: Math.ceil(weekly / 7) },
      { name: "Fund a Week", amount: weekly },
      { name: "Fund the Vet Bill", amount: vet },
      { name: "Fund the Whole Wait", amount: total },
    ],
  };
}

/* ---------- Photo Coach (port of app.py photo_coach) ---------- */
const TIP_RULES = {
  "Near": [0, "Move closer — the pet should fill most of the frame; thumbnails are tiny and a pet that fills the frame gets clicked."],
  "Occlusion": [1, "Clear anything blocking the pet — bars, hands or furniture in front of the animal hide the subject."],
  "Group": [1, "Lead with a solo shot — group photos make it unclear which pet is actually up for adoption."],
  "Face": [0, "Show the face front-on — a visible face reads as far more engaging than a side or rear view."],
  "Info": [1, "Skip text overlays and watermarks — text on the photo distracts from the pet."],
  "Eyes": [0, "Get the eyes visible and looking toward the camera — eye contact is what stops the scroll."],
  "Human": [1, "Keep people out of the hero photo — hands and faces pull attention off the pet."],
  "Collage": [1, "Use one clean photo, not a collage — collages shrink every image and look cluttered."],
  "Blur": [1, "Retake it sharp — tap to focus on the eyes and shoot in brighter light to kill the blur."],
  "Accessory": [1, "Lose the costumes and props for the main photo — accessories date the listing and distract."],
  "Action": [1, "Use a calm, settled pose for the hero shot — mid-action frames are often blurry or awkward."],
  "Subject Focus": [0, "Make the pet the clear subject — one animal, uncluttered background, nothing competing for attention."],
};
const DEFAULT_PHOTO = { "Subject Focus": 1, "Eyes": 1, "Face": 1, "Near": 0,
  "Action": 0, "Accessory": 0, "Group": 0, "Collage": 0, "Human": 0,
  "Occlusion": 0, "Info": 0, "Blur": 1 };

function photoCoach(model, photo) {
  const meta = model.pawpularity;
  const vals = {};
  for (const f of meta.features)
    vals[f] = Math.trunc(Number(photo && photo[f] !== undefined ? photo[f] : DEFAULT_PHOTO[f])) || 0;
  const x = meta.features.map((f) => vals[f]);
  let rawScore = 0;
  for (const tree of meta.trees) rawScore += traverse(tree, x);
  const score = pyRound(Math.min(100.0, Math.max(1.0, rawScore)), 1);
  const band = score >= 50 ? "Strong"
    : score >= 35 ? "Average — a couple of fixes would help"
    : "Weak — a retake is worth it";
  const bad = meta.features.filter((f) => TIP_RULES[f] && vals[f] === TIP_RULES[f][0]);
  bad.sort((a, b) => (meta.importance_gain_share[b] || 0) - (meta.importance_gain_share[a] || 0));
  let tips = bad.slice(0, 3).map((f) => TIP_RULES[f][1]);
  if (!tips.length)
    tips = ["This photo already follows the main listing-photo practices — keep it as the hero shot."];
  return { score: score, band: band, tips: tips, photo: vals, rawScore: rawScore };
}

const StayFund = { pyRound, traverse, buildAdoptionVector, predictAdoption,
                   carePlan, photoCoach, TIP_RULES, DEFAULT_PHOTO };
if (typeof module !== "undefined" && module.exports) module.exports = StayFund;
if (typeof window !== "undefined") window.StayFund = StayFund;
