"use strict";
/* StayFund static demo — client-side port of app/app.py (Flask scaffold).
 * Same flow: pet form -> prediction + care plan -> sponsor page ->
 * SIMULATED donation -> sponsor wall -> shelter dashboard.
 * State lives in localStorage (the Flask version used an in-memory dict).
 * All payments are simulated and labelled; nothing leaves the browser.
 */
const SF = window.StayFund;
const STORE_KEY = "stayfund_demo_v1";
let MODEL = null;

/* Real listings (profiles) from the competition data, paired with
 * freely-licensed CC0 photos (illustrative — the photos do not depict the
 * profiled animals; see img/CREDITS.md). Swapped in 2026-12-23. */
const DEMO_PETS = [
  { img: "img/pet-ollie.jpg", petId: "0008c5398",
    blurb: "Cat · 6 months · this profile waited in the 31–100 day band",
    profile: { Name: "Ollie", Type: 2, Age: 6, Breed1: 265, Breed2: 0, Gender: 1, Color1: 4, Color2: 7, Color3: 0, MaturitySize: 2, FurLength: 2, Vaccinated: 1, Dewormed: 1, Sterilized: 1, Health: 1, Quantity: 1, Fee: 100, State: 41326, VideoAmt: 0, PhotoAmt: 6, Description: "Ollie was rescued from the construction site behind my house. He is quite the manja type and loves to play. He makes a good companion and playmate for young children. He is quite the handsome chap with a distinct mark on his face like a beauty mark." } },
  { img: "img/pet-cutie-pie.jpg", petId: "000a290e4",
    blurb: "Dog · 2 months · this profile waited in the 8–30 day band",
    profile: { Name: "Cutie Pie", Type: 1, Age: 2, Breed1: 307, Breed2: 0, Gender: 2, Color1: 1, Color2: 2, Color3: 7, MaturitySize: 2, FurLength: 2, Vaccinated: 2, Dewormed: 2, Sterilized: 2, Health: 1, Quantity: 1, Fee: 0, State: 41327, VideoAmt: 0, PhotoAmt: 2, Description: "went to teluk kumba kuanthai restaurant saw this female puppies alone by the beach.. Adopters must vaccinate, spay and keep puppy indoors/fenced Call/WhatsApp: Address: teluk kumba" } },
  { img: "img/pet-minnie.jpg", petId: "000fb9572",
    blurb: "Dog · 2 months · this profile waited in the 31–100 day band",
    profile: { Name: "Minnie", Type: 1, Age: 2, Breed1: 307, Breed2: 0, Gender: 2, Color1: 1, Color2: 0, Color3: 0, MaturitySize: 2, FurLength: 1, Vaccinated: 2, Dewormed: 1, Sterilized: 2, Health: 1, Quantity: 1, Fee: 0, State: 41401, VideoAmt: 0, PhotoAmt: 6, Description: "This puppy rescued from DBKL pound last wednesday, and been sent to vet for check out. Pls give this lovely puppy a loving home if you can." } },
];
const MILO = { Name: "Milo", Type: 1, Age: 24, Breed1: 307, Breed2: 0, Gender: 1,
  Color1: 1, Color2: 0, Color3: 0, MaturitySize: 2, FurLength: 2, Vaccinated: 2,
  Dewormed: 2, Sterilized: 2, Health: 1, Quantity: 1, Fee: 0, State: 41326,
  VideoAmt: 0, PhotoAmt: 3, Description: "Friendly rescued dog, good with kids." };

/* ---------- store ---------- */
function loadStore() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY));
    if (s && s.pets) return s;
  } catch (e) { /* fresh start */ }
  return { pets: {}, order: [] };
}
function saveStore() { localStorage.setItem(STORE_KEY, JSON.stringify(store)); }
let store = loadStore();

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(4)))
    .map((b) => b.toString(16).padStart(2, "0")).join("");
}
function makePet(profile, photo, img) {
  const pred = SF.predictAdoption(MODEL, profile);
  const pet = { id: newId(), profile: profile, img: img || null,
    pred: pred, plan: SF.carePlan(profile, pred),
    coach: SF.photoCoach(MODEL, photo || SF.DEFAULT_PHOTO),
    raised: 0, donations: [] };
  store.pets[pet.id] = pet; store.order.push(pet.id); saveStore();
  return pet;
}
// Seed (Milo) happens in the fetch handler below, once MODEL exists —
// seeding here would call predictAdoption on a null model and halt the script.

/* ---------- helpers ---------- */
const $view = document.getElementById("view");
function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}
const pct = (x) => (x * 100).toFixed(1) + "%";
const BAND_LABELS = ["Same day", "1–7 days", "8–30 days", "31–100 days", "100+ days / never"];

/* ---------- home: hero + demo pets + form ---------- */
const YN = [[1, "Yes"], [2, "No"], [3, "Not sure"]];
const FIELDS = [
  { n: "Name", label: "Name", t: "text", def: "Milo" },
  { n: "Type", label: "Type", t: "sel", opts: [[1, "Dog"], [2, "Cat"]], def: 1 },
  { n: "Age", label: "Age (months)", t: "num", def: 24 },
  { n: "Breed1", label: "Breed1 code (PetFinder breed list)", t: "num", def: 307 },
  { n: "Gender", label: "Gender", t: "sel", opts: [[1, "Male"], [2, "Female"], [3, "Mixed group"]], def: 1 },
  { n: "MaturitySize", label: "Maturity size", t: "sel", opts: [[1, "Small"], [2, "Medium"], [3, "Large"], [4, "Extra large"]], def: 2 },
  { n: "FurLength", label: "Fur length", t: "sel", opts: [[1, "Short"], [2, "Medium"], [3, "Long"]], def: 2 },
  { n: "Vaccinated", label: "Vaccinated", t: "sel", opts: YN, def: 2 },
  { n: "Dewormed", label: "Dewormed", t: "sel", opts: YN, def: 2 },
  { n: "Sterilized", label: "Sterilized", t: "sel", opts: YN, def: 2 },
  { n: "Health", label: "Health", t: "sel", opts: [[1, "Healthy"], [2, "Minor injury"], [3, "Serious injury"]], def: 1 },
  { n: "Fee", label: "Adoption fee (RM)", t: "num", def: 0 },
  { n: "PhotoAmt", label: "Number of listing photos", t: "num", def: 3 },
  { n: "Description", label: "Description", t: "area", def: "Friendly rescued dog, good with kids.", wide: 1 },
];
const DETAIL_FIELDS = [
  { n: "Breed2", label: "Breed2 code", def: 0 }, { n: "Color1", label: "Color1 code", def: 1 },
  { n: "Color2", label: "Color2 code", def: 0 }, { n: "Color3", label: "Color3 code", def: 0 },
  { n: "Quantity", label: "Quantity (pets in listing)", def: 1 },
  { n: "State", label: "State code", def: 41326 }, { n: "VideoAmt", label: "Number of videos", def: 0 },
];
const PHOTO_LABELS = { "Subject Focus": "Subject in focus", "Eyes": "Eyes visible",
  "Face": "Face visible", "Near": "Near / close-up", "Action": "Action shot",
  "Accessory": "Accessory / costume", "Group": "Group photo", "Collage": "Collage",
  "Human": "Human in photo", "Occlusion": "Occlusion / blocked",
  "Info": "Info / text overlay", "Blur": "Blurry" };

function fieldHTML(f) {
  const id = "f_" + f.n;
  let input;
  if (f.t === "sel") {
    input = '<select id="' + id + '" name="' + f.n + '">' + f.opts.map((o) =>
      '<option value="' + o[0] + '"' + (o[0] === f.def ? " selected" : "") + ">" + o[1] + "</option>").join("") + "</select>";
  } else if (f.t === "area") {
    input = '<textarea id="' + id + '" name="' + f.n + '" rows="2">' + esc(f.def) + "</textarea>";
  } else if (f.t === "text") {
    input = '<input id="' + id + '" name="' + f.n + '" type="text" value="' + esc(f.def) + '">';
  } else {
    input = '<input id="' + id + '" name="' + f.n + '" type="number" value="' + f.def + '">';
  }
  return '<label class="' + (f.wide ? "wide" : "") + '">' + f.label + input + "</label>";
}

function homeView() {
  const demoCards = DEMO_PETS.map((d, i) =>
    '<div class="demo-pet"><img src="' + d.img + '" alt="Photo of ' + esc(d.profile.Name) + '">' +
    '<div class="body"><h3>' + esc(d.profile.Name) + '</h3><p>' + esc(d.blurb) + "</p>" +
    '<button class="secondary" data-demo="' + i + '">Run StayFund on this real listing</button></div></div>').join("");
  $view.innerHTML =
    '<section class="hero"><div>' +
    "<h1>Every pet gets a <em>price tag on its wait</em>.</h1>" +
    "<p>Shelters bleed money on the pets who wait 100+ days — and nobody fundraises for them, because a general appeal gives donors nothing concrete to fund.</p>" +
    "<p><b>StayFund predicts the wait</b> from the pet's listing, turns it into an itemised care plan, and gives that one named pet a sponsor page. Donors don't fund a shelter. They fund <b>a pet's wait</b>.</p>" +
    '<p><a class="btn big-cta" href="#form">Predict a pet\'s wait</a> <a class="btn secondary big-cta" href="#/dashboard">Shelter dashboard</a></p></div>' +
    '<div class="hero-photos">' + DEMO_PETS.map((d) =>
      '<img src="' + d.img + '" alt="Photo of ' + esc(d.profile.Name) + '">').join("") + "</div></section>" +

    '<section class="card"><h2>Start with a real listing</h2>' +
    "<p>Three real PetFinder.my listings (competition data). Load one and see the model's forecast, care plan and Photo Coach — then try your own pet below.</p>" +
    '<div class="demo-pets">' + demoCards + "</div></section>" +

    '<section class="card" id="form"><h2>Enter a pet profile</h2>' +
    "<p>Same fields as a PetFinder.my listing. The model predicts how long this pet is likely to wait and builds its sponsor page.</p>" +
    '<form class="pet-form" id="petForm">' +
    FIELDS.map(fieldHTML).join("") +
    "<fieldset><legend>More listing details</legend><div class=\"grid\">" +
    DETAIL_FIELDS.map((f) => '<label>' + f.label +
      '<input name="' + f.n + '" type="number" value="' + f.def + '"></label>').join("") +
    "</div></fieldset>" +
    "<fieldset><legend>Photo Coach — describe the listing's main photo</legend><div class=\"grid\">" +
    Object.keys(SF.DEFAULT_PHOTO).map((k) =>
      '<label>' + PHOTO_LABELS[k] + '<select name="pf_' + k.replace(/ /g, "_") + '">' +
      [1, 0].map((v) => '<option value="' + v + '"' +
        (SF.DEFAULT_PHOTO[k] === v ? " selected" : "") + ">" + (v ? "Yes" : "No") + "</option>").join("") +
      "</select></label>").join("") +
    "</div></fieldset>" +
    '<div class="wide"><button class="big-cta" type="submit">Predict the wait &amp; build the sponsor page</button></div>' +
    "</form></section>";

  document.getElementById("petForm").addEventListener("submit", (ev) => {
    ev.preventDefault();
    const fd = new FormData(ev.target);
    const profile = {}, photo = {};
    for (const [k, v] of fd.entries()) {
      if (k.startsWith("pf_")) photo[k.slice(3).replace(/_/g, " ")] = parseInt(v, 10) || 0;
      else if (k === "Name" || k === "Description") profile[k] = v;
      else profile[k] = parseInt(v, 10) || 0;
    }
    const pet = makePet(profile, photo, null);
    location.hash = "#/pet/" + pet.id;
  });
  document.querySelectorAll("[data-demo]").forEach((b) =>
    b.addEventListener("click", () => {
      const d = DEMO_PETS[Number(b.getAttribute("data-demo"))];
      const pet = makePet(Object.assign({}, d.profile), SF.DEFAULT_PHOTO, d.img);
      location.hash = "#/pet/" + pet.id;
    }));
}

/* ---------- sponsor page ---------- */
function petView(id) {
  const pet = store.pets[id];
  if (!pet) {
    $view.innerHTML = '<section class="card"><h2>Pet not found</h2><p>This sponsor page lives in the browser that created it (the demo stores pets locally). <a href="#/">Add a pet</a> to start.</p></section>';
    return;
  }
  const p = pet.profile, pred = pet.pred, plan = pet.plan;
  const fundedPct = plan.total ? Math.round(1000 * pet.raised / plan.total) / 10 : 0;
  const pageURL = location.href.split("#")[0] + "#/pet/" + pet.id;
  const shareText = "Help " + (p.Name || "this pet") + " fund their wait — predicted ~" +
    pred.expected_days + " days, goal RM " + plan.total + ".";
  const probaRows = pred.proba.map((pr, i) =>
    '<div class="row' + (i >= 3 ? " hot" : "") + '"><span>' + BAND_LABELS[i] + '</span>' +
    '<span class="bar"><i style="width:' + Math.round(pr * 100) + '%"></i></span><span>' +
    (pr * 100).toFixed(1) + "%</span></div>").join("");
  $view.innerHTML =
    '<section class="card"><div class="sponsor-head">' +
    (pet.img ? '<img src="' + pet.img + '" alt="Photo of ' + esc(p.Name || "the pet") + '">' : "") +
    "<div><h1>" + esc(p.Name || "Unnamed") + " — sponsor this wait</h1>" +
    (p.Description ? "<p>" + esc(p.Description) + "</p>" : "") +
    '<div class="stat-row">' +
    '<div class="stat"><b>' + pct(pred.longstay_risk) + '</b><span>long-stay risk (31+ days)</span></div>' +
    '<div class="stat"><b>~' + pred.expected_days + " days</b><span>expected wait (" + pred.expected_weeks + " weeks)</span></div>" +
    '<div class="stat"><b>RM ' + plan.total + "</b><span>cost of the wait</span></div></div>" +
    '<h3>Where the model puts this pet</h3><div class="proba">' + probaRows + "</div>" +
    "<p class=\"beta\">AdoptionSpeed bands from a LightGBM model trained on 14,993 historical PetFinder.my listings (local validation: QWK 0.356, long-stay AUC 0.715). A forecast, not a promise.</p>" +
    "</div></div></section>" +

    '<section class="card coach"><h3>📸 Photo Coach — listing photo score ' +
    pet.coach.score + "/100 (" + esc(pet.coach.band) + ")</h3><ul>" +
    pet.coach.tips.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul>" +
    "<p class=\"beta\">Beta: the score is the Pawpularity model running on photo metadata. Honest note: the 12 annotations alone carry weak predictive signal (the notebook has the numbers) — treat the tips as listing-photo best practice, ranked by the model.</p></section>" +

    '<section class="card"><h2>The wait costs RM ' + plan.total + "</h2><ul class=\"plan-lines\">" +
    plan.lines.map((l) => "<li><span>" + esc(l.item) + "</span><span>RM " + l.amount + "</span></li>").join("") +
    '<li class="total"><span>Total goal</span><span>RM ' + plan.total + "</span></li></ul>" +
    "<p><b>Funded: RM " + pet.raised + " of RM " + plan.total + " (" + fundedPct + "%)</b></p>" +
    '<div class="progress"><i style="width:' + Math.min(100, fundedPct) + '%"></i></div>' +
    "<h3>Sponsor a tier</h3>" +
    '<p class="sim-note">🧪 <b>SIMULATED checkout</b> — this demo moves no real money. Each click adds a simulated donation to this pet\'s ledger, exactly as the production flow would record a real one.</p>' +
    '<div class="tiers">' + plan.tiers.map((t) =>
      '<button data-donate="' + t.amount + '">' + esc(t.name) + " — RM " + t.amount + "</button>").join("") + "</div>" +
    "<h3>Sponsor wall</h3><ul class=\"wall\">" +
    (pet.donations.length
      ? pet.donations.map((d) => "<li>RM " + d.amount + " — " + esc(d.note) + "</li>").join("")
      : "<li>No sponsors yet — be the first.</li>") +
    "</ul>" +
    '<div class="share"><span>Share this page:</span>' +
    '<a target="_blank" rel="noopener" href="https://wa.me/?text=' + encodeURIComponent(shareText + " " + pageURL) + '">WhatsApp</a>' +
    '<a target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(pageURL) + '">Facebook</a>' +
    '<button class="ghost" id="copyLink">Copy link</button></div>' +
    '<p><a href="#/">Add another pet</a> · <a href="#/dashboard">Shelter dashboard</a></p></section>';

  document.querySelectorAll("[data-donate]").forEach((b) =>
    b.addEventListener("click", () => {
      const amt = parseInt(b.getAttribute("data-donate"), 10) || 0;
      pet.raised += amt;
      pet.donations.push({ amount: amt, note: "SIMULATED donation (demo)" });
      saveStore(); petView(id);
    }));
  const copyBtn = document.getElementById("copyLink");
  if (copyBtn) copyBtn.addEventListener("click", () => {
    if (navigator.clipboard) navigator.clipboard.writeText(pageURL);
    copyBtn.textContent = "Link copied ✓";
  });
}

/* ---------- dashboard ---------- */
function dashboardView() {
  const pets = store.order.map((id) => store.pets[id]).filter(Boolean);
  const ranked = pets.slice().sort((a, b) =>
    (b.plan.total - b.raised) * b.pred.longstay_risk - (a.plan.total - a.raised) * a.pred.longstay_risk);
  const totalGoal = pets.reduce((s, p) => s + p.plan.total, 0);
  const totalRaised = pets.reduce((s, p) => s + p.raised, 0);
  $view.innerHTML =
    '<section class="card"><h1>Shelter dashboard — push effort where the wait is worst</h1>' +
    '<div class="stat-row">' +
    '<div class="stat"><b>' + pets.length + '</b><span>pets fundraising</span></div>' +
    '<div class="stat"><b>RM ' + totalGoal + '</b><span>total wait cost</span></div>' +
    '<div class="stat"><b>RM ' + totalRaised + '</b><span>raised (simulated)</span></div></div>' +
    '<table class="dash"><tr><th>Pet</th><th>Long-stay risk</th><th>Expected wait</th><th>Goal RM</th><th>Raised RM</th><th>Unfunded × risk</th></tr>' +
    ranked.map((p) => '<tr><td><a href="#/pet/' + p.id + '">' + esc(p.profile.Name || p.id) + "</a></td>" +
      "<td>" + pct(p.pred.longstay_risk) + "</td><td>~" + p.pred.expected_days + "d</td>" +
      "<td>" + p.plan.total + "</td><td>" + p.raised + "</td>" +
      "<td>" + Math.round((p.plan.total - p.raised) * p.pred.longstay_risk) + "</td></tr>").join("") +
    '</table><p><a href="#/">Add a pet</a></p></section>';
}

/* ---------- router / boot ---------- */
function render() {
  const h = location.hash || "#/";
  if (h.startsWith("#/pet/")) petView(h.slice(6));
  else if (h.startsWith("#/dashboard")) dashboardView();
  else homeView();
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", render);

fetch("model.json")
  .then((r) => { if (!r.ok) throw new Error("model.json HTTP " + r.status); return r.json(); })
  .then((m) => { MODEL = m; if (!store.order.length) makePet(MILO, SF.DEFAULT_PHOTO, null); render(); })
  .catch((e) => {
    $view.innerHTML = '<section class="card loading"><h1>Could not load the model</h1><p>' +
      esc(e.message) + "</p><p>Serve this folder over HTTP (e.g. <code>python3 -m http.server</code>) — " +
      "browsers block fetch() on file:// pages.</p></section>";
  });
