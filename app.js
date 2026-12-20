/* MYTRIP FAMILY SHARING CORE START — shared unchanged by browser and Apps Script. */
var MyTripFamilySharing = (function () {
  'use strict';
  function key(value) { return String(value || '').trim().toLowerCase(); }
  function parse(value) { if (!value) return null; if (typeof value === 'object') return value; try { return JSON.parse(value); } catch (_) { throw new Error('Saved sharing data is invalid. Review this expense.'); } }
  function cents(value) { var n = Number(value); if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.round(n * 100))) throw new Error('Enter a valid amount.'); return Math.round(n * 100); }
  function foodBands(value) {
    var bands = value == null ? [{maxAge:6,percent:0},{maxAge:11,percent:40},{maxAge:null,percent:100}] : value;
    if (!Array.isArray(bands) || bands.length < 1 || bands.length > 6) throw new Error('Use between one and six child food age bands.');
    var previous = -1;
    return bands.map(function (band, index) {
      if (!band || band.percent === '' || band.percent == null) throw new Error('Enter a percentage for every food age band.');
      var percent = Number(band.percent), last = index === bands.length - 1;
      if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new Error('Food percentages must be whole numbers from 0 to 100.');
      if (last) {
        if (band.maxAge !== null) throw new Error('The final child food band must cover the remaining ages up to 17.');
        return {maxAge:null,percent:percent};
      }
      if (band.maxAge === '' || band.maxAge == null) throw new Error('Enter an upper age limit for each food band.');
      var age = Number(band.maxAge);
      if (!Number.isInteger(age) || age < 0 || age > 16 || age <= previous) throw new Error('Food age limits must increase without overlaps, using whole ages from 0 to 16.');
      previous = age; return {maxAge:age,percent:percent};
    });
  }
  function foodSummary(value) {
    var start = 0;
    return foodBands(value).map(function (band) {
      var end = band.maxAge === null ? 17 : band.maxAge, text = (start === end ? String(start) : start + '–' + end) + ' years: ' + band.percent + '%';
      start = end + 1; return text;
    }).concat(['Adults: 100%']).join(' · ');
  }
  function rules(value) {
    var r = parse(value) || {}, profiles = {};
    Object.keys(r.profiles || {}).forEach(function (name) {
      var p = r.profiles[name] || {}, age = p.age === '' || p.age == null ? null : Number(p.age);
      if (p.kind === 'child' && age !== null && (!Number.isInteger(age) || age < 0 || age > 17)) throw new Error('Child age must be a whole number from 0 to 17 at trip start.');
      profiles[key(name)] = { kind: p.kind === 'child' ? 'child' : 'adult', age: p.kind === 'child' ? age : null };
    });
    if (r.mode && ['equal-family', 'category'].indexOf(r.mode) < 0) throw new Error('Choose a supported trip sharing option.');
    return { version: 1, mode: r.mode || 'equal-family', profiles: profiles, foodBands:foodBands(r.foodBands) };
  }
  function suggested(category, settings) {
    if (rules(settings).mode === 'equal-family') return 'equal';
    if (/food|meal|breakfast|lunch|dinner/i.test(category || '')) return 'food';
    if (/train|flight|airfare|rail|^travel$/i.test(category || '')) return 'exact';
    return 'equal';
  }
  function distribute(total, weights) {
    var sum = weights.reduce(function (s, w) { return s + w; }, 0);
    if (!(sum > 0)) throw new Error('Everyone selected has a 0% food share. Choose actual amounts or another split.');
    var raw = weights.map(function (w) { return total * w / sum; }), out = raw.map(Math.floor);
    var left = total - out.reduce(function (s, n) { return s + n; }, 0);
    raw.map(function (n, i) { return { i: i, remainder: n - out[i] }; }).sort(function (a, b) { return b.remainder - a.remainder || a.i - b.i; }).slice(0, left).forEach(function (x) { out[x.i]++; });
    return out;
  }
  function build(input) {
    var total = cents(input.amount), groups = input.groups || [], rule = input.rule || 'equal', profiles = rules({ profiles: input.profiles || {} }).profiles, bands = foodBands(input.foodBands);
    if (['equal', 'food', 'exact'].indexOf(rule) < 0) throw new Error('Choose a sharing method.');
    if (!total) throw new Error('Enter an amount greater than zero.');
    var chosen = input.selected == null ? groups.map(function (_, i) { return i; }) : input.selected;
    if (!Array.isArray(chosen) || !chosen.length || new Set(chosen).size !== chosen.length || chosen.some(function (i) { return !Number.isInteger(i) || !groups[i]; })) throw new Error('Choose at least one family or traveller.');
    var excluded = (input.excluded || []).map(key), extras = input.extras || {}, exact = input.exact || {};
    var rows = chosen.map(function (i) {
      var members = groups[i].slice(), lead = members[0], weight = 1;
      if (!lead) throw new Error('Set up families before adding this expense.');
      if (rule === 'food') weight = members.reduce(function (sum, name) {
        if (excluded.indexOf(key(name)) >= 0) return sum;
        var p = profiles[key(name)] || { kind: 'adult' };
        if (p.kind !== 'child') return sum + 10;
        if (p.age == null) throw new Error('Enter the age at trip start for ' + name + '.');
        var band = bands.filter(function (b) { return b.maxAge === null || p.age <= b.maxAge; })[0];
        return sum + band.percent / 10;
      }, 0);
      return { lead: lead, name: members.length > 1 ? lead + ' family' : lead, members: members, weight: weight, extraCents: rule === 'exact' ? 0 : cents(extras[key(lead)] || 0), cents: rule === 'exact' ? cents(exact[key(lead)] || 0) : 0 };
    });
    if (rule === 'exact') {
      if (rows.reduce(function (s, r) { return s + r.cents; }, 0) !== total) throw new Error('Actual family amounts must add up to the bill total.');
    } else {
      var extraTotal = rows.reduce(function (s, r) { return s + r.extraCents; }, 0);
      if (extraTotal > total) throw new Error('Family-specific charges exceed the bill total.');
      var parts = distribute(total - extraTotal, rows.map(function (r) { return r.weight; }));
      rows.forEach(function (r, i) { r.cents = parts[i] + r.extraCents; });
    }
    return { version: 1, rule: rule, amountCents: total, profiles: profiles, foodBands:rule === 'food' ? bands : undefined, excluded: excluded, allocations: rows };
  }
  function validate(value, amount) {
    var s = parse(value);
    if (!s || s.version !== 1 || ['equal', 'food', 'exact'].indexOf(s.rule) < 0 || !Array.isArray(s.allocations) || !s.allocations.length || s.allocations.length > 200) throw new Error('Review the saved expense split.');
    if (s.amountCents !== cents(amount)) throw new Error('The amount changed. Open the expense and review its split before saving.');
    var seen = new Set();
    s.allocations.forEach(function (r) {
      if (!r.lead || seen.has(key(r.lead)) || !Array.isArray(r.members) || !r.members.length || r.members.length > 200 || key(r.members[0]) !== key(r.lead) || r.members.some(function (n) { return typeof n !== 'string' || !n.trim() || n.length > 100; }) || !Number.isSafeInteger(r.cents) || r.cents < 0 || !Number.isFinite(r.weight) || r.weight < 0) throw new Error('The expense contains invalid family amounts.');
      seen.add(key(r.lead));
    });
    if (s.allocations.reduce(function (sum, r) { return sum + r.cents; }, 0) !== s.amountCents) throw new Error('Family amounts must match the bill total.');
    if (s.foodBands !== undefined) foodBands(s.foodBands);
    return s;
  }
  function recalculate(expense, settings, groups) {
    var current = rules(settings), old = expense.sharingSnapshot ? validate(expense.sharingSnapshot, expense.amount) : null;
    if (old && old.rule === 'exact') throw new Error('Actual family amounts are kept. Edit that bill individually to change its sharing method.');
    if ((!old || old.rule !== 'food') && !/food|meal|breakfast|lunch|dinner/i.test(expense.category || '')) throw new Error('Choose only shared food expenses.');
    var selected, extras = {};
    if (old) {
      groups = old.allocations.map(function (row) { extras[key(row.lead)] = (row.extraCents || 0) / 100; return row.members.slice(); });
    } else {
      var names = String(expense.sharedBy || '').split('|').filter(Boolean).map(key);
      selected = groups.map(function (g,i) { return !names.length || g.some(function (name) { return names.indexOf(key(name)) >= 0; }) ? i : -1; }).filter(function (i) { return i >= 0; });
    }
    return build({amount:expense.amount,rule:'food',groups:groups,selected:selected,profiles:Object.assign({},old ? old.profiles : {},current.profiles),foodBands:current.foodBands,excluded:old ? old.excluded : [],extras:extras});
  }
  return { key: key, parse: parse, cents: cents, rules: rules, foodBands:foodBands, foodSummary:foodSummary, suggested: suggested, distribute: distribute, build: build, validate: validate, recalculate:recalculate };
})();
if (typeof module === 'object' && module.exports) module.exports = MyTripFamilySharing;
/* MYTRIP FAMILY SHARING CORE END */

(() => {
  "use strict";

  const config = window.MYTRIP_CONFIG || {};
  const quickExpenseStandalone = config.QUICK_EXPENSE_STANDALONE === true;
  const apiStorageKey = "mytrip_google_backend_url";
  const savedUsernameStorageKey = "mytrip_saved_username_v2";
  const legacySavedLoginStorageKey = "mytrip_saved_account_login_v1";
  const obsoleteTabPasswordStorageKey = "mytrip_tab_password_v1";
  const quickExpenseShortcutStorageKey = quickExpenseStandalone ? "mytrip_separate_quick_expense_v1" : "mytrip_quick_expense_shortcut_v1";
  const frontendVersion = "4.103.0";
  // Android wrappers may retain an older HTML shell even after app.js updates.
  // Install the matching responsive rules with the script itself.
  (function ensureMobileOverviewStyles() {
    const style = document.getElementById("mytrip-mobile-overview-density") || document.createElement("style");
    style.id = "mytrip-mobile-overview-density";
    style.textContent = "\nhtml body .ex-mobile-trip-stage{display:none}\n@media(max-width:760px){\n html body #dashboard:not(.hidden) .workspace>.topbar{grid-template-rows:auto!important;grid-auto-rows:auto!important;min-height:0!important;height:auto!important;padding:7px 12px!important;gap:3px!important}\n html body #dashboard:not(.hidden) .workspace>.topbar>.top-trip-summary{min-height:0!important;gap:8px!important}\n html body #dashboard:not(.hidden) .workspace>.topbar .top-trip-copy{max-width:none!important;min-width:0!important}\n html body #dashboard:not(.hidden) .workspace>.topbar .top-trip-copy>strong{font-size:17px!important;line-height:1.2!important}\n html body #dashboard:not(.hidden) .workspace>.topbar .top-trip-copy>small{font-size:11px!important;line-height:1.3!important}\n html body #dashboard:not(.hidden) .workspace>.content{padding-top:7px!important}\n html body #dashboard #demoTripFeedback:not([hidden]){display:flex!important;flex-direction:row!important;flex-wrap:wrap!important;align-items:center!important;justify-content:space-between!important;gap:4px 8px!important;margin:0 0 6px!important;padding:4px 8px!important;min-height:0!important}\n html body #dashboard #demoTripFeedback>span{flex:1 1 120px!important;min-width:0!important;font-size:11px!important;line-height:1.3!important}\n html body #dashboard #demoTripFeedback>button{flex:0 0 auto!important;width:auto!important;max-width:100%!important;min-height:44px!important;padding:5px 9px!important;font-size:11px!important;line-height:1.2!important}\n html body #dashboard #view>.ex-trip-heading{display:flex!important;align-items:center!important;justify-content:space-between!important;gap:8px!important;min-width:0!important;padding:0 0 4px!important;margin:0 0 4px!important}\n html body #dashboard #view>.ex-trip-heading>.ex-trip-heading-copy{flex:1 1 auto!important;min-width:0!important}\n html body #dashboard #view>.ex-trip-heading h1{position:absolute!important;width:1px!important;height:1px!important;overflow:hidden!important;clip-path:inset(50%)!important;white-space:nowrap!important}\n html body #dashboard #view>.ex-trip-heading p{display:none!important}\n html body #dashboard #view>.ex-trip-heading .ex-mobile-trip-stage{display:block!important;font-size:12px!important;line-height:1.3!important;font-weight:650;overflow-wrap:anywhere}\n html body #dashboard #view>.ex-trip-heading>.gs-share{display:inline-flex!important;align-items:center!important;justify-content:center!important;flex:0 0 auto!important;gap:5px!important;width:auto!important;min-width:0!important;max-width:100%!important;min-height:44px!important;padding:5px 10px!important;font-size:12px!important;line-height:1.2!important;white-space:nowrap!important;box-sizing:border-box!important}\n html body #dashboard #view>.ex-trip-heading>.gs-share>i{width:auto!important;height:auto!important;min-width:0!important;background:none!important;font-size:14px!important}\n html body #dashboard #view>.journey-access{display:flex!important;align-items:center!important;justify-content:space-between!important;flex-wrap:wrap!important;gap:4px 6px!important;padding:0!important;margin:0 0 6px!important}\n html body #dashboard #view>.journey-access>span{display:flex!important;align-items:center!important;flex:1 1 auto!important;flex-wrap:wrap!important;gap:3px 5px!important;min-width:0!important;font-size:11px!important}\n html body #dashboard #view>.journey-access>span>b{font-size:11px!important;overflow-wrap:anywhere}\n html body #dashboard #view>.journey-access>span>small{flex-basis:auto!important;padding:0!important;font-size:10px!important;line-height:1.2!important}\n html body #dashboard #view>.journey-access>div{flex:0 1 auto!important;justify-content:flex-start!important;gap:4px!important;max-width:100%!important}\n html body #dashboard #view>.journey-access>div>.quick-find-trigger,html body #dashboard #view>.journey-access>div>.journey-account-tools>summary{min-height:44px!important;padding:5px 8px!important;font-size:11px!important;line-height:1.2!important}\n html body #dashboard #view .sp-home .ex-money-grid{gap:8px!important}\n html body #dashboard #view .sp-home .sp-budget,html body #dashboard #view .sp-home .settle-status-card{padding:9px 11px!important;min-height:0!important}\n html body #dashboard #view .sp-budget header{margin-bottom:5px!important;gap:5px!important}\n html body #dashboard #view .sp-budget header>button,html body #dashboard #view .sp-home .settle-status-head>button{flex:0 0 auto!important;min-height:44px!important;padding:5px 8px!important;font-size:12px!important;white-space:nowrap!important}\n html body #dashboard #view .sp-budget-values{gap:5px!important}\n html body #dashboard #view .sp-budget-values>div{gap:2px!important}\n html body #dashboard #view .sp-budget-values strong{font-size:clamp(13px,4vw,19px)!important;line-height:1.2!important}\n html body #dashboard #view .sp-budget-values small{font-size:11px!important}\n html body #dashboard #view .sp-progress{margin-top:7px!important}\n html body #dashboard #view .sp-home .settle-status-head{display:flex!important;gap:5px!important;align-items:center!important}\n html body #dashboard #view .sp-home .settle-status-head>div{min-width:0!important;flex:1 1 auto!important}\n html body #dashboard #view .sp-home .settle-status-head h3{font-size:clamp(14px,4vw,18px)!important;line-height:1.25!important;overflow-wrap:anywhere}\n html body #dashboard #view .sp-home .mp-settle-details{margin-top:3px!important}\n html body #dashboard #view .sp-home .mp-settle-details>summary{min-height:44px!important;padding:5px 0!important;font-size:12px!important;line-height:1.3!important}\n}\n\n@media(max-width:760px){\n html body #dashboard #view .sp-home .sp-quick{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:6px!important;align-items:start!important}\n html body #dashboard #view .sp-home .sp-quick>button,html body #dashboard #view .sp-home .sp-more-actions>summary{box-sizing:border-box!important;min-height:48px!important;min-width:0!important;width:100%!important;padding:6px 5px!important;gap:4px!important;font-size:12px!important;line-height:1.2!important}\n html body #dashboard #view .sp-home .sp-quick>button>i{font-size:15px!important}\n html body #dashboard #view .sp-home .sp-more-actions{min-width:0!important;padding:0 6px!important}\n html body #dashboard #view .sp-home .sp-more-actions[open]{grid-column:1/-1}\n}\n";
    document.head.appendChild(style);
  })();
  (function ensureMobileExpenseStyles() {
    const style=document.getElementById("mytrip-mobile-expense-sheet")||document.createElement("style");
    style.id="mytrip-mobile-expense-sheet";
    style.textContent="\n/* Mobile add-expense only: independent scrolling content and fixed form actions. */\n@media(max-width:760px){\n html body:has(#modal:not(.hidden) .mobile-expense-entry) #mtTabbar,\n html body:has(#modal:not(.hidden) .mobile-expense-entry) #mtFab,\n html body:has(#modal:not(.hidden) .mobile-expense-entry) #globalQuickAdd,\n html body:has(#modal:not(.hidden) .mobile-expense-entry) #backToTop{display:none!important}\n html body #modal:has(.mobile-expense-entry):not(.hidden){top:var(--expense-top,0px)!important;bottom:auto!important;height:var(--expense-height,100dvh)!important;grid-template-rows:minmax(0,1fr)!important;padding:0!important;align-items:stretch!important;place-items:stretch!important;z-index:1500!important}\n html body:has(#modal:not(.hidden) .mobile-expense-entry) #toast{z-index:1600!important;bottom:calc(74px + env(safe-area-inset-bottom))!important;max-width:calc(100vw - 24px)!important;overflow-wrap:anywhere}\n\n html body #modal:has(.mobile-expense-entry)>section{box-sizing:border-box!important;width:100%!important;max-width:100%!important;height:100%!important;max-height:100%!important;min-height:0!important;padding:0!important;border:0!important;border-radius:0!important;overflow:hidden!important;display:flex!important;flex-direction:column!important}\n html body #modal:has(.mobile-expense-entry)>section:before{display:none!important}\n html body #modal:has(.mobile-expense-entry)>section>header{display:flex!important;align-items:center!important;justify-content:space-between!important;flex-wrap:nowrap!important;gap:4px!important;min-height:52px!important;padding:6px 12px!important;margin:0!important;flex:0 0 auto!important}\n html body #modal:has(.mobile-expense-entry)>section>header>div{min-width:0!important;flex:1 1 auto!important;order:0!important}\n html body #modal:has(.mobile-expense-entry)>section>header .kicker{display:none!important}\n html body #modal:has(.mobile-expense-entry) #modalTitle{font-size:19px!important;line-height:1.2!important;margin:0!important;overflow-wrap:anywhere}\n html body #modal:has(.mobile-expense-entry) .modal-text-size{display:none!important}\n html body #modal:has(.mobile-expense-entry) #closeModal{order:2!important;flex:0 0 44px!important;width:44px!important;height:44px!important;min-height:44px!important;margin:0!important;padding:0!important}\n html body #modal:has(.mobile-expense-entry) #modalBody{display:flex!important;flex:1 1 auto!important;min-height:0!important;overflow:hidden!important;padding:0!important;margin:0!important}\n html body #modal #modalBody .mobile-expense-entry{display:flex!important;flex-direction:column!important;flex:1 1 auto!important;width:100%!important;min-width:0!important;min-height:0!important;max-width:none!important;margin:0!important;padding:0!important;gap:0!important;border:0!important;box-shadow:none!important;background:transparent!important}\n html body #modal .mobile-expense-entry .expense-entry-scroll{display:flex!important;flex-direction:column!important;flex:1 1 0!important;min-height:0!important;min-width:0!important;overflow:auto!important;overscroll-behavior:contain;padding:7px 12px!important;gap:6px!important;scroll-padding-bottom:12px}\n html body #modal .mobile-expense-entry .expense-entry-scroll>header{display:none!important}\n html body #modal .mobile-expense-entry .expense-entry-scroll>label,html body #modal .mobile-expense-entry .quick-expense-two>label{gap:3px!important;font-size:12px!important;line-height:1.3!important;margin:0!important;min-width:0!important}\n html body #modal .mobile-expense-entry input:not([type=checkbox]):not([type=radio]):not([type=file]),html body #modal .mobile-expense-entry select,html body #modal .mobile-expense-entry textarea{min-height:44px!important;min-width:0!important;width:100%!important;padding:7px 9px!important;font-size:16px!important;border-radius:9px!important;box-sizing:border-box!important}\n html body #modal .mobile-expense-entry .quick-expense-amount{padding:4px 10px!important;gap:6px!important;min-height:54px!important;box-sizing:border-box!important;margin:0!important}\n html body #modal .mobile-expense-entry .quick-expense-amount>span{font-size:26px!important}\n html body #modal .mobile-expense-entry .quick-expense-amount>input{font-size:28px!important;border:0!important;background:transparent!important;padding:2px 0!important}\n html body #modal .mobile-expense-entry .expense-preset-strip{display:grid!important;grid-template-columns:repeat(3,minmax(0,1fr))!important;gap:4px!important;margin:0!important}\n html body #modal .mobile-expense-entry .expense-preset-strip button{width:100%!important;min-width:0!important;min-height:44px!important;padding:4px 3px!important;font-size:11px!important;line-height:1.2!important;border-radius:9px!important;white-space:normal!important;overflow-wrap:anywhere}\n html body #modal .mobile-expense-entry .expense-recent-presets{margin:0!important;padding:0 8px!important;border:1px solid var(--line,#dce5e5);border-radius:9px}\n html body #modal .mobile-expense-entry .expense-recent-presets>summary{min-height:44px!important;display:flex;align-items:center;justify-content:space-between;cursor:pointer;font-size:12px!important;list-style:none}\n html body #modal .mobile-expense-entry .expense-recent-presets>summary:after{content:\"+\"}\n html body #modal .mobile-expense-entry .expense-recent-presets[open]>summary:after{content:\"−\"}\n html body #modal .mobile-expense-entry .expense-recent-presets[open]>.expense-preset-strip{padding-bottom:6px!important}\n html body #modal .mobile-expense-entry .quick-expense-two{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;gap:7px!important;margin:0!important}\n html body #modal .mobile-expense-entry .quick-expense-share-disclosure{margin:0!important;padding:0 9px!important;min-width:0!important;border-radius:9px!important}\n html body #modal .mobile-expense-entry .quick-expense-share-disclosure>summary{min-height:44px!important;padding:6px 0!important;font-size:12px!important;line-height:1.3!important}\n html body #modal .mobile-expense-entry .plan-extra-fields,html body #modal .mobile-expense-entry .entry-paid-view{margin:0!important;border-radius:9px!important;min-width:0!important}\n html body #modal .mobile-expense-entry .plan-extra-fields>summary,html body #modal .mobile-expense-entry .entry-paid-view>summary{min-height:44px!important;padding:6px 0!important;font-size:12px!important;line-height:1.3!important}\n html body #modal .mobile-expense-entry .expense-entry-actions{position:relative!important;bottom:auto!important;display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;flex:0 0 auto!important;gap:6px!important;margin:0!important;padding:8px 12px max(8px,env(safe-area-inset-bottom))!important;border-top:1px solid var(--line,#dce5e5)!important;box-shadow:0 -3px 14px #172f3d12!important;background:var(--panel,#fff)!important}\n html body #modal .mobile-expense-entry .expense-entry-actions>button{min-width:0!important;min-height:48px!important;width:100%!important;font-size:12px!important;padding:6px!important;line-height:1.2!important;border-radius:9px!important;white-space:normal!important}\n html body #modal .mobile-expense-entry .expense-entry-actions>[data-cancel]{display:none!important}\n}\n@media(min-width:761px){.expense-entry-scroll{display:contents}.expense-recent-presets{padding:6px 0}.expense-recent-presets>summary{cursor:pointer;font-weight:700;font-size:13px}}\n@media print{#modal:has(.mobile-expense-entry){display:none!important}}\n";
    document.head.appendChild(style);
  })();
  (function ensureFinanceAndPlanStyles() {
    const style=document.getElementById("mytrip-finance-plan-refinement")||document.createElement("style");
    style.id="mytrip-finance-plan-refinement";
    style.textContent="\n/* Colour conveys the type of money; labels and values still communicate without colour. */\nhtml body #dashboard .sp-budget-values>.sp-budget-planned{--money-ink:#254C82}\nhtml body #dashboard .sp-budget-values>.sp-budget-spent{--money-ink:#A34A14}\nhtml body #dashboard .sp-budget-values>.sp-left{--money-ink:#08795F}\nhtml body #dashboard .sp-budget-values>.sp-over{--money-ink:#B3343B}\nhtml body #dashboard .sp-budget-values>div>small,html body #dashboard .sp-budget-values>div>strong{color:var(--money-ink,inherit)!important;opacity:1!important}\nhtml body #dashboard .sp-budget-values>div>small{font-weight:750!important}\nhtml body #dashboard .sp-budget-values>div>strong{font-weight:850!important;font-variant-numeric:tabular-nums}\nhtml[data-theme=\"dark\"] body #dashboard .sp-budget-values>.sp-budget-planned{--money-ink:#A8CAFF}\nhtml[data-theme=\"dark\"] body #dashboard .sp-budget-values>.sp-budget-spent{--money-ink:#FFBD86}\nhtml[data-theme=\"dark\"] body #dashboard .sp-budget-values>.sp-left{--money-ink:#72DDB6}\nhtml[data-theme=\"dark\"] body #dashboard .sp-budget-values>.sp-over{--money-ink:#FF999F}\n@media(max-width:760px){\n html body #dashboard #view>.plan-record-panel>.table-headline{display:grid!important;grid-template-columns:minmax(0,1fr)!important;align-items:start!important;justify-content:stretch!important;gap:8px!important;width:100%!important;min-width:0!important;min-height:0!important;margin:0!important;padding:11px 12px!important;box-sizing:border-box!important}\n html body #dashboard #view>.plan-record-panel>.table-headline>div{width:100%!important;min-width:0!important;max-width:none!important;flex:none!important}\n html body #dashboard #view>.plan-record-panel>.table-headline .kicker{display:none!important}\n html body #dashboard #view>.plan-record-panel>.table-headline h2{font-size:20px!important;line-height:1.2!important;word-break:normal!important;overflow-wrap:normal!important;white-space:normal!important;margin:0!important}\n html body #dashboard #view>.plan-record-panel>.table-headline p{font-size:11px!important;line-height:1.35!important;margin:3px 0 0!important;overflow-wrap:normal!important}\n html body #dashboard #view>.plan-record-panel .plan-table-tools{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(100px,1fr))!important;align-items:start!important;gap:5px!important;min-width:0!important;width:100%!important;max-width:none!important;flex:none!important}\n html body #dashboard #view>.plan-record-panel .plan-table-tools>.plan-tool,html body #dashboard #view>.plan-record-panel .plan-table-tools>.plan-print-menu>summary{display:flex!important;justify-content:center!important;align-items:center!important;text-align:center!important;min-height:44px!important;min-width:0!important;width:100%!important;max-width:100%!important;box-sizing:border-box!important;padding:5px 6px!important;font-size:11px!important;line-height:1.2!important;white-space:normal!important;overflow-wrap:anywhere!important;border-radius:8px!important}\n html body #dashboard #view>.plan-record-panel .plan-table-tools>.plan-print-menu{width:100%!important;min-width:0!important;max-width:none!important}\n html body #dashboard #view>.plan-record-panel .plan-table-tools>.primary-tool{box-shadow:none!important}\n html body #dashboard #view:has(>.plan-record-panel)>.view-head{padding:9px 12px!important;gap:8px!important;min-height:0!important;margin:0 0 8px!important;align-items:center!important}\n html body #dashboard #view:has(>.plan-record-panel)>.view-head h2{font-size:23px!important;line-height:1.2!important;margin:0!important}\n html body #dashboard #view:has(>.plan-record-panel)>.view-head p:empty{display:none!important}\n html body #dashboard #view:has(>.plan-record-panel)>.view-head>.primary{min-height:44px!important;padding:6px 10px!important;font-size:12px!important}\n html body #dashboard #view>.plan-filter-row{gap:5px!important;margin:0 0 8px!important;padding:0!important;flex-wrap:wrap!important;overflow:visible!important}\n html body #dashboard #view>.plan-filter-row>button{min-height:44px!important;padding:5px 8px!important;font-size:11px!important;line-height:1.2!important;white-space:normal!important;flex:0 1 auto!important}\n html body #dashboard #view>.plan-filter-row>.plan-day-actions{flex:1 1 100%!important;flex-wrap:wrap!important;margin:0!important}\n html body #dashboard #view>.plan-filter-row>.plan-day-actions>button{min-height:44px!important}\n html body #dashboard #view:has(>.plan-record-panel)>.sp-details{margin:0 0 8px!important;padding:0 10px!important}\n html body #dashboard #view:has(>.plan-record-panel)>.sp-details>summary{font-size:13px!important;min-height:44px!important;padding:6px 0!important;box-sizing:border-box!important}\n}\n";
    document.head.appendChild(style);
  })();
  (function ensureExpenseRegisterStyles() {
    const style=document.getElementById("mytrip-expense-register-refinement")||document.createElement("style");
    style.id="mytrip-expense-register-refinement";
    style.textContent="\n/* Distinct action colours on all expense registers; never change permissions or handlers. */\nhtml body :is(.journey-mobile-bill-actions,.expense-row-actions,.expense-card-actions) :is([data-edit],[data-row-edit-expense],[data-quick-edit],.expense-direct-edit){color:#096456!important;background:#e3f4ee!important;border:1px solid #70ad9e!important;font-weight:800!important;box-shadow:none!important}\nhtml body :is(.journey-mobile-bill-actions,.expense-row-actions,.expense-card-actions) :is([data-delete-expense],[data-quick-delete],.delete){color:#a92330!important;background:#fff0f1!important;border:1px solid #db8a91!important;font-weight:800!important;box-shadow:none!important}\nhtml body :is(.journey-mobile-bill-actions,.expense-row-actions,.quick-receipt-tools) :is(.receipt-btn,[data-quick-receipt-scan]){color:#435d68!important;background:#f1f5f6!important;border:1px solid #bacbd1!important;font-weight:700!important;box-shadow:none!important}\nhtml body :is(.journey-mobile-bill-actions,.expense-row-actions,.expense-card-actions) button:focus-visible{outline:2px solid currentColor!important;outline-offset:2px}\nhtml body :is(.journey-mobile-bill-actions,.expense-row-actions,.expense-card-actions) button:disabled{opacity:.55;cursor:not-allowed}\nhtml[data-theme=\"dark\"] body :is(.journey-mobile-bill-actions,.expense-row-actions,.expense-card-actions) :is([data-edit],[data-row-edit-expense],[data-quick-edit],.expense-direct-edit){color:#a6f2da!important;background:#173e37!important;border-color:#519c88!important}\nhtml[data-theme=\"dark\"] body :is(.journey-mobile-bill-actions,.expense-row-actions,.expense-card-actions) :is([data-delete-expense],[data-quick-delete],.delete){color:#ffb5bb!important;background:#49282f!important;border-color:#ab626d!important}\nhtml[data-theme=\"dark\"] body :is(.journey-mobile-bill-actions,.expense-row-actions,.quick-receipt-tools) :is(.receipt-btn,[data-quick-receipt-scan]){color:#c3d6df!important;background:#243945!important;border-color:#607d8a!important}\nhtml body #dashboard .expense-filter-result .expense-sort-note{display:flex;align-items:center;gap:5px;flex-wrap:wrap;font-weight:750}\nhtml body #dashboard .expense-register-top{display:none}\n@media(max-width:760px){\n html body #dashboard #view .journey-expenses .expense-record-panel .table-headline{padding:10px 12px!important;gap:4px!important;min-height:0!important}\n html body #dashboard #view .journey-expenses .expense-record-panel .table-headline .kicker{display:none!important}\n html body #dashboard #view .journey-expenses .expense-record-panel .table-headline h2{margin:0!important;font-size:20px!important;line-height:1.25!important}\n html body #dashboard #view .journey-expenses .journey-filters{padding:8px 10px!important;gap:6px!important}\n html body #dashboard #view .journey-expenses .journey-filters button{min-height:44px!important}\n html body #dashboard #view .journey-expenses .journey-filter-details>summary{min-height:44px!important;box-sizing:border-box}\n html body #dashboard #view .journey-expenses .expense-filter-result{display:grid!important;gap:3px!important;padding:8px 10px!important;font-size:11px!important;line-height:1.35!important}\n html body #dashboard #view .journey-expenses .expense-filter-result>b{font-size:12px!important}\n html body #dashboard #view .journey-expenses .expense-filter-result>span{font-size:11px!important;line-height:1.3!important}\n html body #dashboard #view .journey-mobile-bill{padding:5px 0!important;margin:0 8px!important;border-bottom:1px solid var(--line,#dce5e5)!important}\n html body #dashboard #view .journey-mobile-bill:last-child{border-bottom:0!important}\n html body #dashboard #view .journey-mobile-bill>.mt-xrow{width:100%!important;min-height:0!important;box-sizing:border-box!important;padding:7px 4px!important;grid-template-columns:30px minmax(0,1fr)!important;gap:7px!important}\n html body #dashboard #view .journey-mobile-bill .mt-xcat{width:30px!important;height:30px!important;border-radius:8px!important;margin:2px 0 0!important}\n html body #dashboard #view .journey-mobile-bill .mt-xwhat{gap:4px!important}\n html body #dashboard #view .journey-mobile-bill .mt-xheading{gap:5px!important}\n html body #dashboard #view .journey-mobile-bill .mt-xheading>b{font-size:14px!important;line-height:1.3!important}\n html body #dashboard #view .journey-mobile-bill .mt-xamount{font-size:15px!important;line-height:1.3!important}\n html body #dashboard #view .journey-mobile-bill .mt-xmeta{font-size:11px!important;line-height:1.35!important;gap:4px!important;align-items:center!important;margin:0!important}\n html body #dashboard #view .journey-mobile-bill .mt-xpayer,html body #dashboard #view .journey-mobile-bill .mt-xpayer :is(.avatar-slot,img){width:19px!important;height:19px!important;flex-basis:19px!important}\n html body #dashboard #view .journey-mobile-bill-actions{display:flex!important;align-items:center!important;justify-content:flex-end!important;flex-wrap:wrap!important;gap:5px!important;padding:3px 4px 5px!important}\n html body #dashboard #view .journey-mobile-bill-actions>small{margin-right:auto!important;font-size:10px!important;line-height:1.25!important}\n html body #dashboard #view .journey-mobile-bill-actions>button{min-height:44px!important;min-width:44px!important;font-size:11px!important;padding:5px 8px!important;line-height:1.25!important;box-sizing:border-box!important;border-radius:8px!important}\n html body:has(#dashboard:not(.hidden) #view .journey-expense-view[data-expense-view=\"expenses\"]) #backToTop{display:none!important}\n html body #dashboard #view .expense-register-top{display:flex!important;justify-content:center!important;padding:6px 10px 10px!important}\n html body #dashboard #view .expense-register-top>button{min-height:44px!important;padding:6px 14px!important;border-radius:9px!important;border:1px solid var(--line,#dce5e5)!important;background:var(--panel,#fff)!important;color:inherit!important;font-weight:750!important;font-size:12px!important}\n}\n@media print{.expense-register-top{display:none!important}}\n";
    document.head.appendChild(style);
  })();
  (function ensureMasterFinanceStyles() {
    const style=document.getElementById("mytrip-master-finance-refinement")||document.createElement("style");
    style.id="mytrip-master-finance-refinement";
    style.textContent="\n/* Shared financial semantics: use the same colours in overview, money and settlement. */\nhtml body #dashboard .journey-money-summary>.spent-card{--finance-ink:#A34A14}\nhtml body #dashboard .journey-money-summary>.money-summary-budget{--finance-ink:#254C82}\nhtml body #dashboard .journey-money-summary>.money-summary-left{--finance-ink:#08795F}\nhtml body #dashboard .journey-money-summary>.money-summary-over{--finance-ink:#A92330}\nhtml body #dashboard .journey-money-summary>article>:is(small,strong){color:var(--finance-ink,inherit)!important;font-weight:800!important;opacity:1}\nhtml body #dashboard .settle-person .settle-get{color:#096456!important;background:#E3F4EE!important}\nhtml body #dashboard .settle-person .settle-owe{color:#A92330!important;background:#FFF0F1!important}\nhtml body #dashboard .settle-moves .settle-pending>strong{color:#A34A14!important}\nhtml body #dashboard .settle-moves .settle-settled>strong{color:#08795F!important}\nhtml body #dashboard .settle-mark-done{color:#096456!important;background:#E3F4EE!important;border:1px solid #70AD9E!important}\nhtml body #dashboard .settle-undo{color:#A92330!important;background:#FFF0F1!important;border:1px solid #DB8A91!important}\nhtml body #dashboard .journey-mobile-bill-actions .receipt-btn.has,html body #dashboard .expense-row-actions .receipt-btn.has{color:#096456!important;background:#E3F4EE!important;border-color:#70AD9E!important}\nhtml body #dashboard .expense-filter-active{font-weight:750;color:#A34A14}\nhtml body #dashboard .expense-filter-result .expense-filter-active{color:#A34A14!important}\nhtml[data-theme=\"dark\"] body #dashboard .journey-money-summary>.spent-card{--finance-ink:#FFBD86}\nhtml[data-theme=\"dark\"] body #dashboard .journey-money-summary>.money-summary-budget{--finance-ink:#A8CAFF}\nhtml[data-theme=\"dark\"] body #dashboard .journey-money-summary>.money-summary-left{--finance-ink:#72DDB6}\nhtml[data-theme=\"dark\"] body #dashboard .journey-money-summary>.money-summary-over{--finance-ink:#FF999F}\nhtml[data-theme=\"dark\"] body #dashboard :is(.settle-person .settle-get,.settle-mark-done,.journey-mobile-bill-actions .receipt-btn.has,.expense-row-actions .receipt-btn.has){color:#A6F2DA!important;background:#173E37!important;border-color:#519C88!important}\nhtml[data-theme=\"dark\"] body #dashboard :is(.settle-person .settle-owe,.settle-undo){color:#FFB5BB!important;background:#49282F!important;border-color:#AB626D!important}\nhtml[data-theme=\"dark\"] body #dashboard :is(.settle-moves .settle-pending>strong,.expense-filter-active,.expense-filter-result .expense-filter-active){color:#FFBD86!important}\nhtml[data-theme=\"dark\"] body #dashboard .settle-moves .settle-settled>strong{color:#72DDB6!important}\n@media(max-width:760px){\n html body #dashboard #view .journey-money-summary{margin-bottom:8px!important;border-radius:10px!important}\n html body #dashboard #view .journey-money-summary>article{padding:8px 6px!important;gap:3px!important}\n html body #dashboard #view .journey-money-summary>article>small{font-size:10px!important;letter-spacing:0!important;line-height:1.25!important}\n html body #dashboard #view .journey-money-summary>article>strong{font-size:clamp(14px,4vw,19px)!important;letter-spacing:0!important;line-height:1.2!important}\n html body #dashboard #view .journey-money-summary>article>span{font-size:9px!important;line-height:1.25!important}\n html body #dashboard #view .journey-expenses .expense-view-tabs{margin-bottom:8px!important;gap:3px!important}\n html body #dashboard #view .journey-expenses .expense-view-tabs button{padding:5px 3px!important;min-height:44px!important;line-height:1.25!important}\n html body #dashboard #view .journey-expenses .settle-panel{padding:10px!important}\n html body #dashboard #view .settle-head{display:grid!important;grid-template-columns:minmax(0,1fr)!important;gap:6px!important;align-items:start!important}\n html body #dashboard #view .settle-head>div{min-width:0!important;width:100%!important}\n html body #dashboard #view .settle-head .kicker{display:none!important}\n html body #dashboard #view .settle-head h2{font-size:20px!important;line-height:1.25!important;margin:0!important;overflow-wrap:normal!important}\n html body #dashboard #view .settle-head p,html body #dashboard #view .settle-explainer{font-size:11px!important;line-height:1.4!important;margin:4px 0!important}\n html body #dashboard #view .settle-admin{display:grid!important;grid-template-columns:repeat(auto-fit,minmax(105px,1fr))!important;gap:4px!important}\n html body #dashboard #view .settle-admin>button{width:100%!important;min-width:0!important;min-height:44px!important;padding:5px 6px!important;font-size:11px!important;line-height:1.25!important;white-space:normal!important}\n html body #dashboard #view .settle-grid{gap:8px!important;margin-top:8px!important}\n html body #dashboard #view .settle-person{padding:7px 0!important;grid-template-columns:minmax(0,1fr) auto!important;gap:4px 6px!important}\n html body #dashboard #view .settle-person .settle-name{min-width:0!important;overflow-wrap:anywhere}\n html body #dashboard #view .settle-person small{grid-column:1/-1!important;padding-left:0!important;margin:0!important;font-size:11px!important;line-height:1.35!important}\n html body #dashboard #view .settle-person strong{grid-column:2!important;grid-row:1!important;max-width:100%!important;white-space:normal!important;font-size:11px!important;line-height:1.3!important;padding:5px 7px!important}\n html body #dashboard #view .settle-moves li{gap:4px!important;padding:8px!important;grid-template-columns:minmax(0,1fr) auto minmax(0,1fr) auto!important}\n html body #dashboard #view .settle-moves li>:is(.settle-status,small,.settle-move-actions){grid-column:1/-1!important}\n html body #dashboard #view .settle-moves li>strong{font-size:13px!important;white-space:normal!important;overflow-wrap:anywhere}\n html body #dashboard #view .settle-move-actions{display:flex!important;flex-wrap:wrap!important;gap:5px!important}\n html body #dashboard #view .settle-move-actions>:is(a,button),html body #dashboard #view .settle-undo{min-height:44px!important;display:inline-flex!important;align-items:center!important;justify-content:center!important;padding:5px 9px!important;font-size:11px!important}\n html body #dashboard #view .journey-expenses .sharing-overview{padding:10px!important;gap:7px!important;min-width:0!important}\n html body #dashboard #view .family-division-scroll{max-width:100%;overflow-x:auto;overscroll-behavior-x:contain}\n html body #dashboard #view .family-division-table{font-size:11px!important}\n html body #dashboard #view .family-division-table :is(th,td){padding:7px 6px!important}\n html body #dashboard #view .family-division-table tr>:first-child{position:sticky;left:0;background:var(--panel,#fff);z-index:1}\n html body #dashboard #view .expense-payer-breakdown>summary{padding:8px!important;min-height:48px!important;gap:6px!important}\n html body #dashboard #view .expense-payer-breakdown>summary>strong{font-variant-numeric:tabular-nums;font-size:15px!important}\n}\n";
    document.head.appendChild(style);
  })();
  (function ensureItineraryCardStyles() {
    const style=document.getElementById("mytrip-itinerary-card-refinement")||document.createElement("style");
    style.id="mytrip-itinerary-card-refinement";
    style.textContent = `
/* Shared action colours; retain the full desktop table and all row permissions. */
html body #dashboard .plan-row-actions :is([data-edit],[data-row-edit-plan]){color:#096456!important;background:#e3f4ee!important;border:1px solid #70ad9e!important;font-weight:800!important}
html body #dashboard .plan-row-actions :is([data-row-delete-plan],.delete){color:#a92330!important;background:#fff0f1!important;border:1px solid #db8a91!important;font-weight:800!important}
html body #dashboard .plan-row-deleting .plan-row-actions [data-confirm-plan-delete]{background:#a92330!important;color:white!important;border-color:#a92330!important}
html body #dashboard .plan-row-actions :is([data-toggle-plan-done],[data-plan-pay],[data-duplicate-plan]){color:#435d68!important;background:#f1f5f6!important;border:1px solid #bacbd1!important;font-weight:700!important}
html body #dashboard .plan-row-actions :is(.plan-tick.on,.plan-pay.on){color:#096456!important;background:#e3f4ee!important;border-color:#70ad9e!important}
html body #dashboard .plan-row-actions button:focus-visible,html body #dashboard .plan-move button:focus-visible{outline:2px solid currentColor!important;outline-offset:2px}
html body #dashboard .plan-register-top{display:none}
html[data-theme="dark"] body #dashboard .plan-row-actions :is([data-edit],[data-row-edit-plan],.plan-tick.on,.plan-pay.on){color:#a6f2da!important;background:#173e37!important;border-color:#519c88!important}
html[data-theme="dark"] body #dashboard .plan-row-actions :is([data-row-delete-plan],.delete){color:#ffb5bb!important;background:#49282f!important;border-color:#ab626d!important}
html[data-theme="dark"] body #dashboard .plan-row-actions :is([data-toggle-plan-done]:not(.on),[data-plan-pay]:not(.on),[data-duplicate-plan]){color:#c3d6df!important;background:#243945!important;border-color:#607d8a!important}
/* Only normal plan rows have these controls. Keep editing and confirmation separate. */
html body #dashboard #view .plan-card-actions{
  display:flex!important;flex-flow:row nowrap!important;min-width:0;container:plan-actions / inline-size;
  gap:clamp(2px,.85vw,4px)
}
html body #dashboard #view .plan-card-actions>button{
  flex:1 1 0;display:flex;flex-direction:column;justify-content:center;align-items:center;
  gap:3px;min-width:0;min-height:48px;padding:4px 0;font:inherit;font-weight:700;
  font-size:10px;font-size:clamp(10px,3.65cqi,12px);line-height:1.2;letter-spacing:-.01em;
  white-space:nowrap;box-sizing:border-box;border-radius:9px;touch-action:manipulation
}
html body #dashboard #view .plan-card-actions>button>svg{
  display:block;width:min(19px,90%);height:19px;flex:none;stroke-width:1.9
}
/* Give the two longer labels extra space, even when Payment becomes Paid. */
html body #dashboard #view .plan-card-actions>.plan-pay{flex-grow:1.32}
html body #dashboard #view .plan-card-actions>.row-edit{flex-grow:1.21}
html body #dashboard #view .plan-card-actions>.row-edit{
  color:#255589!important;background:#edf5ff!important;border-color:#b4cfe9!important
}
html body #dashboard #view .plan-card-actions>.plan-pay:not(.on){
  color:#855111!important;background:#fff6e6!important;border-color:#e5c893!important
}
html body #dashboard #view .plan-card-actions>.on{
  color:#fff!important;background:#096b5f!important;border-color:#096b5f!important
}
html[data-theme="dark"] body #dashboard #view .plan-card-actions>.row-edit{
  color:#c0deff!important;background:#203954!important;border-color:#57799b!important
}
html[data-theme="dark"] body #dashboard #view .plan-card-actions>.plan-pay:not(.on){
  color:#ffe2a9!important;background:#49371e!important;border-color:#977743!important
}
html body #dashboard #view .plan-card-actions>button:active{filter:brightness(.91)}
/* At high text zoom keep the full row tappable, with accessible button names. */
@container plan-actions (max-width:250px){
  html body #dashboard #view .plan-card-actions:has(>button:nth-child(6))>button{flex-grow:1}
  html body #dashboard #view .plan-card-actions:has(>button:nth-child(6))>button>span{display:none}
}
@container plan-actions (max-width:212px){
  html body #dashboard #view .plan-card-actions:has(>button:nth-child(5))>button>span{display:none}
}
@media(min-width:1181px){
  #dashboard #view .plan-table>.plan-table-header,
  #dashboard #view .plan-table>.plan-row:not(.plan-row-deleting){
    grid-template-columns:var(--plan-col-0) var(--plan-col-1) var(--plan-col-2) var(--plan-col-3) var(--plan-col-4) minmax(280px,1fr);
    padding-inline:12px
  }
  #dashboard #view .plan-card-actions{max-width:480px}
  #dashboard #view .plan-row-deleting{grid-template-columns:minmax(0,1fr) auto}
}
@media(max-width:1180px){
 html body #dashboard #view .plan-table.plan-table-wide>.plan-table-header,
 html body #dashboard #view .plan-table.plan-table-wide>.plan-row[data-plan-row]{
   grid-template-columns:70px 64px 190px 150px 200px 290px!important;
   gap:10px;padding-inline:12px
 }
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-card-actions{
   grid-area:actions;grid-column:1/-1;margin:3px -4px 0;padding:6px 0 0;border-top:1px solid var(--line,#dce5e5)
 }
 html body #dashboard #view .plan-table>.plan-row.plan-row-deleting{
   display:flex!important;width:auto;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between
 }
 html body #dashboard #view .plan-table .plan-delete-message{min-width:0;overflow-wrap:anywhere}
 html body #dashboard #view .plan-table .plan-row-deleting .plan-row-actions{flex:auto;margin:0;padding:0;border:0}
 html body #dashboard #view .plan-table .plan-row-deleting button{flex:1 0 auto}
}
@media(max-width:760px){
 html body #dashboard #view .plan-table.plan-table-wide>.plan-table-header,
 html body #dashboard #view .plan-table.plan-table-wide>.plan-row[data-plan-row]{
   grid-template-columns:60px 58px 160px 130px 170px clamp(210px,100vw - 112px,290px)!important;
   gap:8px;padding-inline:9px
 }
 html body #dashboard #view .plan-table:not(.plan-table-wide)>.plan-row[data-plan-row]:not(.plan-row-editing):not(.plan-row-deleting){display:grid!important;grid-template-columns:minmax(0,1fr) auto!important;grid-template-areas:"day time" "title title" "place place" "remark remark" "actions actions"!important;gap:4px 8px!important;padding:8px 9px!important;margin:5px 4px!important;min-height:0!important;border-radius:10px!important;align-items:center!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide)>.plan-row[data-plan-row]>.plan-cell-day{grid-area:day!important;display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:4px!important;min-width:0!important;padding:0!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide)>.plan-row[data-plan-row]>.plan-cell-day>span:not(.plan-move){display:flex!important;flex-wrap:wrap!important;align-items:center!important;gap:4px!important;order:-1!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-cell-day small{font-size:10px!important;letter-spacing:0!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-cell-day b{font-size:12px!important;white-space:nowrap!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-same-day{font-size:10px!important;color:var(--muted,#526374)!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-move{display:flex!important;min-width:0;max-width:100%;align-items:center!important;gap:2px!important;padding:0!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-move .plan-drag{display:none!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-move button{width:44px!important;height:44px!important;min-width:0!important;flex:0 1 44px;min-height:44px!important;font-size:14px!important;line-height:1!important;padding:0!important;border-radius:7px!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide)>.plan-row[data-plan-row]>.plan-cell-time{grid-area:time!important;min-height:0!important;padding:0!important;border:0!important;white-space:nowrap!important;font-size:13px!important;line-height:1.25!important;text-align:right!important;align-self:center!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide)>.plan-row[data-plan-row]>.plan-cell-title{grid-area:title!important;min-width:0!important;line-height:1.3!important}
 html body #dashboard #view .plan-table:not(.plan-table-wide) .plan-cell-title>b{font-size:15px!important;overflow-wrap:anywhere}
 html body #dashboard #view .plan-table:not(.plan-table-wide)>.plan-row[data-plan-row]>.plan-cell-place{grid-area:place!important;font-size:12px!important;line-height:1.35!important;min-width:0!important;overflow-wrap:anywhere}
 html body #dashboard #view .plan-table:not(.plan-table-wide)>.plan-row[data-plan-row]>.plan-cell-remark{grid-area:remark!important;font-size:12px!important;line-height:1.35!important;min-width:0!important;overflow-wrap:anywhere}
 html body #dashboard #view .plan-register-top{display:flex!important;justify-content:center!important;padding:6px 10px 10px!important}
 html body #dashboard #view .plan-register-top button{min-height:44px!important;padding:6px 14px!important;border-radius:9px!important;border:1px solid var(--line,#dce5e5)!important;background:var(--panel,#fff)!important;color:inherit!important;font-weight:750!important;font-size:12px!important}
 html body:has(#dashboard:not(.hidden) #view .plan-record-panel) #backToTop{display:none!important}
}
@media print{.plan-register-top{display:none!important}}
`;
    document.head.appendChild(style);
  })();
  (function ensureFinalTestingStyles() {
    const style=document.getElementById("mytrip-final-testing-refinement")||document.createElement("style");
    style.id="mytrip-final-testing-refinement";
    style.textContent="\n/* Final testing pass: shared mobile touch targets, readable headings and safe wrapping. */\n@media(max-width:760px){\n html body #dashboard #view .view-head{min-width:0!important;gap:8px!important;align-items:center!important}\n html body #dashboard #view .view-head>div{min-width:0!important;flex:1 1 auto!important}\n html body #dashboard #view .view-head h2{overflow-wrap:anywhere!important;word-break:normal!important}\n html body #dashboard #view .view-head :is(.kicker,p):empty{display:none!important}\n html body #dashboard #view .view-head>.primary{flex:0 0 auto!important;min-height:48px!important;max-width:48%!important;white-space:normal!important}\n html body #dashboard #view :is(.journey-mobile-bill-actions,.plan-row-actions,.settle-move-actions)>button{min-height:48px!important}\n html body #dashboard #view .journey-access>div :is(button,summary){min-height:48px!important}\n html body #dashboard #view .plan-filter-row>button,html body #dashboard #view .expense-view-tabs>button{min-height:48px!important}\n html body #dashboard #view .plan-table-tools>.plan-tool,html body #dashboard #view .plan-table-tools>.plan-print-menu>summary{min-height:48px!important}\n html body #modal .mobile-expense-entry :is(.expense-entry-actions>button,.expense-preset-strip button){min-height:48px!important}\n html body #modal :is(input,select,textarea){max-width:100%;box-sizing:border-box}\n html body #dashboard .sp-budget-values>div,html body #dashboard .journey-money-summary>article{min-width:0}\n}\n@media(prefers-reduced-motion:reduce){html body .mt-fade,html body .plan-row,html body .expense-row{animation:none!important;transition:none!important}}\n";
    document.head.appendChild(style);
  })();
  const requiredBackendVersion = "4.32.2";
  const minimumCompatibleBackendVersion = "4.32.1";
  let deferredQuickExpenseInstallPrompt = null;
  addEventListener("beforeinstallprompt", (event) => {
    const launch = new URLSearchParams(location.search);
    if (!quickExpenseStandalone && launch.get("quick-expense") !== "1" && launch.get("quick-expense-home") !== "1") return;
    event.preventDefault();
    deferredQuickExpenseInstallPrompt = event;
    dispatchEvent(new CustomEvent("mytrip-install-ready"));
  });
  const validApiUrl = (value) => /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(String(value || "").trim());
  function readStoredApiUrl() { try { return localStorage.getItem(apiStorageKey) || ""; } catch { return ""; } }
  function saveStoredApiUrl(value) { try { localStorage.setItem(apiStorageKey, value); } catch {} }
  /* The URL the Administrator last connected and verified in the app wins over
     config.js; the other one stays as an automatic fallback. Before, config.js
     always won, so after a "New deployment" (new URL) the app kept calling the
     old, deleted URL and got HTTP 404. */
  (function dropStaleStoredUrl() {
    try {
      const configured = String(config.API_URL || "").trim();
      const stored = readStoredApiUrl();
      if (validApiUrl(configured) && stored && stored !== configured) localStorage.removeItem(apiStorageKey);
    } catch {}
  })();
  function backendCandidates() {
    return [...new Set([String(config.API_URL || "").trim(), readStoredApiUrl()].filter(validApiUrl))];
  }
  function readQuickExpenseShortcut() {
    try {
      const saved = JSON.parse(localStorage.getItem(quickExpenseShortcutStorageKey) || (quickExpenseStandalone ? localStorage.getItem("mytrip_quick_expense_shortcut_v1") : "") || "null");
      if (!saved || saved.enabled !== true || !/^[A-Za-z0-9_-]{32,180}$/.test(String(saved.token || ""))) return null;
      return saved;
    } catch { return null; }
  }
  function saveQuickExpenseShortcut() {
    if (!/^[A-Za-z0-9_-]{32,180}$/.test(String(quickExpenseToken || ""))) return false;
    try {
      localStorage.setItem(quickExpenseShortcutStorageKey, JSON.stringify({
        enabled: true,
        token: quickExpenseToken,
        apiUrl: validApiUrl(apiUrl) ? apiUrl : "",
        tripName: String(quickExpenseInfo?.trip?.name || "Quick Expense"),
        savedAt: new Date().toISOString()
      }));
      return true;
    } catch { return false; }
  }
  function clearQuickExpenseShortcut() {
    try {
      if (quickExpenseStandalone) localStorage.setItem(quickExpenseShortcutStorageKey, JSON.stringify({ enabled: false }));
      else localStorage.removeItem(quickExpenseShortcutStorageKey);
    } catch {}
  }
  function standaloneDisplayMode() {
    return Boolean((window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true);
  }
  let apiUrl = backendCandidates()[0] || "";
  let backendState = apiUrl ? "configured" : "missing";
  let backendVersion = "";
  let backendInfo = null;
  let backendVerifiedAt = 0;
  let backendVerifiedUrl = "";
  let backendVerificationPromise = null;
  const backendVerificationTtlMs = 5 * 60 * 1000;
  /* A failed deployment used to leave the interface waiting for 45 seconds.
     Apps Script normally answers well inside this window; writes remain
     protected by record ids and the offline queue. */
  const requestTimeoutMs = 25000;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const money = new Intl.NumberFormat("en-IN", { style: "currency", currency: config.DEFAULT_CURRENCY || "INR", minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const esc = (value) => String(value ?? "").replace(/[&<>'"]/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[character]));
  function contactVerificationBadges(account = {}) {
    const hasEmail = Boolean(String(account.email || "").trim());
    const verified = hasEmail && Boolean(account.emailVerified);
    const className = verified ? "contact-verified-badge" : (hasEmail ? "contact-unverified-badge" : "contact-email-missing-badge");
    const label = verified ? "✓ EMAIL VERIFIED" : (hasEmail ? "○ EMAIL NOT VERIFIED" : "✉ EMAIL NOT ADDED");
    return `<span class="contact-verification-row" role="status" aria-label="${esc(label)}"><b class="${className}">${label}</b></span>`;
  }
  /* Lightweight, safe rich text for experience notes: the stored value is
     still a plain string, always fully HTML-escaped first, so nothing a
     traveller types can ever inject real markup. A small bold / colour /
     highlight marker syntax, written by the toolbar buttons below, is
     then turned into a fixed, hard-coded set of safe tags — no attributes
     or styles ever come from user input. */
  const NOTE_COLOURS = ["red", "blue", "green", "orange"], NOTE_HILITES = ["yellow", "green", "pink"];
  function formatNote(raw) {
    let html = esc(raw);
    html = html.replace(/\*\*([\s\S]+?)\*\*/g, "<b>$1</b>");
    html = html.replace(/\[c:(red|blue|green|orange)\]([\s\S]+?)\[\/c\]/g, '<span class="note-c-$1">$2</span>');
    html = html.replace(/\[h:(yellow|green|pink)\]([\s\S]+?)\[\/h\]/g, '<mark class="note-h-$1">$2</mark>');
    return html;
  }
  function experiencePhotoFieldHtml(currentUrl) {
    const photos = state.data.photos || [];
    const options = photos.map((p) => `<option value="${esc(p.photoUrl)}"${currentUrl && currentUrl === p.photoUrl ? " selected" : ""}>${esc(p.caption || "Untitled trip photo")}</option>`).join("");
    return `<label>Attach a photo <small>(optional)</small><select data-experience-photo-pick>${photos.length ? `<option value="">— pick a trip photo, or paste a link below —</option>${options}` : `<option value="">No trip photos uploaded yet — paste a link below</option>`}</select></label><label>Photo link <small>(a trip photo picked above, a Google Drive share link, or any image link — e.g. a reference sunset photo)</small><input name="photoUrl" type="url" maxlength="1000" value="${esc(currentUrl || "")}" placeholder="https://..."></label>`;
  }
  document.addEventListener("change", (event) => {
    const pick = event.target.closest("[data-experience-photo-pick]");
    if (!pick || !pick.value) return;
    const form = pick.closest("form"), input = form && form.querySelector('input[name="photoUrl"]');
    if (input) input.value = pick.value;
  });
  function noteToolbarHtml() {
    const colourBtns = NOTE_COLOURS.map((c) => `<button type="button" class="note-fmt-c" data-note-fmt="color" data-note-color="${c}" title="${c[0].toUpperCase()}${c.slice(1)} text">●</button>`).join("");
    const hiliteBtns = NOTE_HILITES.map((c) => `<button type="button" class="note-fmt-h" data-note-fmt="highlight" data-note-color="${c}" title="${c[0].toUpperCase()}${c.slice(1)} highlight">A</button>`).join("");
    return `<div class="note-toolbar" role="toolbar" aria-label="Text formatting"><button type="button" data-note-fmt="bold" title="Bold"><b>B</b></button><span class="note-toolbar-sep"></span>${colourBtns}<span class="note-toolbar-sep"></span>${hiliteBtns}</div>`;
  }
  function wrapTextareaSelection(textarea, before, after) {
    const start = textarea.selectionStart, end = textarea.selectionEnd, value = textarea.value;
    const selected = value.slice(start, end);
    textarea.value = value.slice(0, start) + before + selected + after + value.slice(end);
    const cursorStart = start + before.length, cursorEnd = cursorStart + selected.length;
    textarea.focus(); textarea.setSelectionRange(cursorStart, cursorEnd);
  }
  document.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-note-fmt]");
    if (!btn) return;
    event.preventDefault();
    const form = btn.closest("form");
    const textarea = form && form.querySelector('textarea[name="note"]');
    if (!textarea) return;
    const kind = btn.dataset.noteFmt, colour = btn.dataset.noteColor;
    if (kind === "bold") wrapTextareaSelection(textarea, "**", "**");
    else if (kind === "color") wrapTextareaSelection(textarea, `[c:${colour}]`, "[/c]");
    else if (kind === "highlight") wrapTextareaSelection(textarea, `[h:${colour}]`, "[/h]");
  });
  const uid = () => `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

  const accessSessionStorageKey = "mytrip_access_session_v1";
  let fallbackAccessSessionId = "";
  function accessSessionId() {
    try {
      let value = sessionStorage.getItem(accessSessionStorageKey) || "";
      if (!value) { value = `AS-${uid()}-${Math.random().toString(36).slice(2, 9)}`; sessionStorage.setItem(accessSessionStorageKey, value); }
      return value.slice(0, 80);
    } catch {
      if (!fallbackAccessSessionId) fallbackAccessSessionId = `AS-${uid()}`;
      return fallbackAccessSessionId;
    }
  }
  function clientAuditContext() {
    const ua = String(navigator.userAgent || "");
    const deviceType = /iPad|Tablet|PlayBook|Silk/i.test(ua) ? "Tablet" : /Android|iPhone|iPod|Mobile/i.test(ua) ? "Mobile" : "Desktop";
    const browser = /Edg\//.test(ua) ? "Microsoft Edge" : /OPR\//.test(ua) ? "Opera" : /CriOS\//.test(ua) ? "Chrome iOS" : /Chrome\//.test(ua) ? "Chrome" : /FxiOS\//.test(ua) ? "Firefox iOS" : /Firefox\//.test(ua) ? "Firefox" : /Safari\//.test(ua) ? "Safari" : "Other browser";
    const operatingSystem = /Android\s([\d.]+)/i.test(ua) ? `Android ${RegExp.$1}` : /iPhone OS ([\d_]+)/i.test(ua) ? `iOS ${RegExp.$1.replace(/_/g, ".")}` : /iPad.*OS ([\d_]+)/i.test(ua) ? `iPadOS ${RegExp.$1.replace(/_/g, ".")}` : /Windows NT/i.test(ua) ? "Windows" : /Mac OS X/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "Other OS";
    let timezone = ""; try { timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch {}
    return { deviceType, browser, operatingSystem, timezone, language: String(navigator.language || "").slice(0, 20), screen: `${screen.width || 0}×${screen.height || 0}`, sessionId: accessSessionId() };
  }

  function readSavedAccountLogin() {
    try {
      let username = String(localStorage.getItem(savedUsernameStorageKey) || "");
      const legacy = JSON.parse(localStorage.getItem(legacySavedLoginStorageKey) || "null");
      if (!username && legacy && typeof legacy.username === "string") username = legacy.username;
      if (username) localStorage.setItem(savedUsernameStorageKey, username.slice(0, 120));
      localStorage.removeItem(legacySavedLoginStorageKey);
      sessionStorage.removeItem(obsoleteTabPasswordStorageKey);
      if (!username) return null;
      return { username: username.slice(0, 120) };
    } catch { return null; }
  }

  function saveAccountLogin(username) {
    try {
      localStorage.setItem(savedUsernameStorageKey, String(username || "").slice(0, 120));
      localStorage.removeItem(legacySavedLoginStorageKey);
      sessionStorage.removeItem(obsoleteTabPasswordStorageKey);
    }
    catch { toast("This browser could not remember the username", true); }
  }

  function clearSavedAccountLogin() {
    try {
      localStorage.removeItem(savedUsernameStorageKey);
      localStorage.removeItem(legacySavedLoginStorageKey);
      sessionStorage.removeItem(obsoleteTabPasswordStorageKey);
    } catch {}
  }

  function setLoginPasswordVisible(visible) {
    const input = $("#loginPassword"), button = $("#toggleLoginPassword");
    if (!input || !button) return;
    input.type = visible ? "text" : "password";
    button.textContent = visible ? "Hide" : "Show";
    button.setAttribute("aria-pressed", String(visible));
  }

  function restoreSavedAccountLogin() {
    const saved = readSavedAccountLogin();
    if (!saved) return;
    $("#loginUsername").value = saved.username;
    $("#loginPassword").value = "";
    $("#rememberLogin").checked = Boolean(saved.username);
  }

  const demo = {
    trip: { tripId: "GOA26", name: "Goa Escape", destination: "Goa", startDate: "2026-11-19", endDate: "2026-11-23", budget: 85000, currency: "INR", photoUrl: "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=1600&q=80", createdBy: "Sarada" },
    members: [
      { id: "m1", name: "Sarada", role: "Organiser" }, { id: "m2", travellerId: "ANITA-101", name: "Anita", role: "Editor" },
      { id: "m3", travellerId: "ROHAN-202", name: "Rohan", role: "Editor" }, { id: "m4", travellerId: "MEERA-303", name: "Meera", role: "Editor" },
      { id: "m5", name: "Vikram", role: "Viewer" }, { id: "m6", name: "Neha", role: "Editor" }
    ],
    assignments: [
      { id: "a1", tripId: "GOA26", travellerId: "ANITA-101", role: "Editor", canViewExpenses: true, photoLimit: 4 },
      { id: "a2", tripId: "GOA26", travellerId: "ROHAN-202", role: "Editor", canViewExpenses: true, photoLimit: 2 },
      { id: "a3", tripId: "GOA26", travellerId: "MEERA-303", role: "Editor", canViewExpenses: false, photoLimit: 0 }
    ],
    itinerary: [
      { id: "i1", date: "2026-11-19", time: "10:30", title: "Arrive & check in", place: "Casa Sol, Panjim", notes: "Drop bags, freshen up and have a light lunch." },
      { id: "i2", date: "2026-11-19", time: "16:30", title: "Fontainhas heritage walk", place: "Altinho, Panjim", notes: "Start near the Maruti Temple. Carry water." },
      { id: "i3", date: "2026-11-20", time: "09:00", title: "Old Goa churches", place: "Basilica of Bom Jesus", notes: "Visit the Basilica and Sé Cathedral before lunch." },
      { id: "i4", date: "2026-11-20", time: "14:30", title: "Divar Island ferry", place: "Old Goa Ferry Terminal", notes: "Keep one hour for the village lanes and river views." },
      { id: "i5", date: "2026-11-21", time: "08:00", title: "South Goa beach day", place: "Palolem Beach", notes: "Breakfast en route; sunset from the north end." }
    ],
    experiences: [
      { id: "x1", date: "2026-11-19", place: "Fontainhas, Panjim", note: "The colourful lanes were peaceful in the late afternoon. The local guide’s stories made the heritage walk memorable.", writer: "Anita", createdAt: "2026-11-19T18:30:00.000Z" },
      { id: "x2", date: "2026-11-20", place: "Divar Island", note: "The ferry ride and quiet village roads were the highlight of the day.", writer: "Rohan", createdAt: "2026-11-20T17:15:00.000Z" }
    ],
    photos: [
      { id: "ph1", photoUrl: "https://images.unsplash.com/photo-1512343879784-a960bf40e7f2?auto=format&fit=crop&w=900&q=80", caption: "Golden evening beside the Mandovi", uploadedBy: "Anita", uploaderId: "ANITA-101", createdAt: "2026-11-19T18:45:00.000Z" },
      { id: "ph2", photoUrl: "https://images.unsplash.com/photo-1484291470158-b8f8d608850d?auto=format&fit=crop&w=900&q=80", caption: "A colourful corner of our journey", uploadedBy: "Rohan", uploaderId: "ROHAN-202", createdAt: "2026-11-20T16:10:00.000Z" }
    ],
    places: [
      { id: "p1", name: "Fontainhas", area: "Panjim", category: "Culture", plannedDay: "Day 1" },
      { id: "p2", name: "Basilica of Bom Jesus", area: "Old Goa", category: "Heritage", plannedDay: "Day 2" },
      { id: "p3", name: "Divar Island", area: "North Goa", category: "Nature", plannedDay: "Day 2" },
      { id: "p4", name: "Palolem Beach", area: "Canacona", category: "Beach", plannedDay: "Day 3" },
      { id: "p5", name: "Reis Magos Fort", area: "Verem", category: "History", plannedDay: "Unplanned" },
      { id: "p6", name: "Ritz Classic", area: "Panjim", category: "Food", plannedDay: "Day 1" }
    ],
    expenses: [
      { id: "e1", date: "2026-11-18", label: "Casa Sol · 4 nights", category: "Stay", paidBy: "Sarada", amount: 18500 },
      { id: "e2", date: "2026-11-08", label: "Bengaluru–Goa flights", category: "Travel", paidBy: "Anita", amount: 9640 },
      { id: "e3", date: "2026-11-19", label: "Lunch · Ritz Classic", category: "Food", paidBy: "Rohan", amount: 2310 },
      { id: "e4", date: "2026-11-19", label: "Airport taxi", category: "Local travel", paidBy: "Sarada", amount: 1200 },
      { id: "e5", date: "2026-11-20", label: "Heritage walk tickets", category: "Activities", paidBy: "Meera", amount: 800 }
    ]
  };

  const state = { data: null, tab: "overview", pin: "", accountUsername: "", accountProfile: {}, authenticated: false, travellerId: "", loginMode: "trip", demoMode: false, mapQuery: "", mapTripId: "", currentUser: "Traveller", accessRole: "traveller", permissions: {}, expenseRowEditId: "", plan: "free", planSource: "free", proEnforced: false, ratingStatus: {}, sectionLoadedAt: {} };
  const testingTabStorageKey = "mytrip_testing_tab_v1";
  let demoTestingTabEnabled = false;
  function testingTabEnabled() {
    if (state.demoMode) return demoTestingTabEnabled;
    try { return localStorage.getItem(testingTabStorageKey) === "on"; } catch { return false; }
  }
  function syncTestingTabVisibility() {
    window.MyTripTestingTab = { enabled: testingTabEnabled() };
    window.dispatchEvent(new Event("mytrip:testing-tab-change"));
    const label = document.querySelector("#testingTabSetting small");
    if (label) label.textContent = `${testingTabEnabled() ? "Shown" : "Hidden"} · this device`;
  }
  function showTestingTabSetting() {
    if (!state.authenticated || !isAdmin()) return toast("Only the administrator can change the Testing tab.", true);
    showModal("Testing tab", `<form class="modal-form" id="testingTabForm"><label class="switch-field"><span><b>Show Testing tab on this device</b><small>Hidden by default. Applies to this browser or app installation.</small></span><input name="enabled" type="checkbox"${testingTabEnabled() ? " checked" : ""}></label><p class="form-help">This shows the lower-right Testing button. Testers still choose whether to share their usage. A connected tester keeps access to Stop sharing.</p>${state.demoMode ? '<p class="form-help">Demo changes last until sign-out and do not change your saved setting.</p>' : ""}<div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save setting</button></div></form>`);
    $("#testingTabForm").addEventListener("submit", event => {
      event.preventDefault();
      if (!state.authenticated || !isAdmin()) return toast("Administrator access required.", true);
      const enabled = event.currentTarget.elements.enabled.checked;
      if (state.demoMode) demoTestingTabEnabled = enabled;
      else try { localStorage.setItem(testingTabStorageKey, enabled ? "on" : "off"); }
      catch { return toast("This device could not save the setting. Please try again.", true); }
      syncTestingTabVisibility(); closeModal();
      toast(`Testing tab ${enabled ? "shown" : "hidden"} on this device${state.demoMode ? " for this demo" : ""}.`);
    });
    $("#testingTabForm [data-cancel]").addEventListener("click", closeModal);
  }
  window.addEventListener("storage", event => { if (event.key === testingTabStorageKey || event.key === null) syncTestingTabVisibility(); });
  document.addEventListener("click", event => {
    if(event.target.closest("[data-bill-settings]") && isAdmin()) editEntryLayout();
  });
  document.addEventListener("click", event => { if (event.target.closest("[data-testing-tab]")) showTestingTabSetting(); });
  syncTestingTabVisibility();
  let quickExpenseToken = "", quickExpenseInfo = null, quickExpenseEditId = "", quickExpenseInstallHelp = false;
  const quickGeneratedLinks = new Map();
  const stickyStoragePrefix = "mytrip_trip_stickies_v1";
  const stickyColours = ["yellow", "rose", "blue", "green", "violet"];
  const idleChoices = [5, 30, 60, 120];
  const idleMinutesKey = "mytrip_idle_minutes_v1";
  let idleMinutes = (() => { const stored = Number(localStorage.getItem(idleMinutesKey)); return idleChoices.includes(stored) ? stored : 5; })();
  let idleLogoutMs = idleMinutes * 60 * 1000;
  function idleLabel(minutes) { return minutes < 60 ? `${minutes} minutes` : `${minutes / 60} ${minutes === 60 ? "hour" : "hours"}`; }
  /** Adopts the Administrator's shared setting whenever the backend reports it. */
  function applyIdleMinutes(minutes) {
    const value = Number(minutes);
    if (!idleChoices.includes(value) || value === idleMinutes) return;
    idleMinutes = value; idleLogoutMs = value * 60 * 1000;
    try { localStorage.setItem(idleMinutesKey, String(value)); } catch {}
    if (state.authenticated && idleDeadline) { idleDeadline = Date.now() + idleLogoutMs; checkIdleTimeout(); }
  }
  let stickyNotes = [];
  let idleTimer = 0;
  let idleDeadline = 0;
  let lastActivitySignal = 0;
  let stickyMigrationRunning = false;
  let activeRequests = 0;
  let quickFindVisibleResults = [];
  let printAreaDirty = true;
  const labels = { overview: "Today", itinerary: "Plan", experiences: "Experiences", photos: "Trip Photos", places: "Places & Map", expenses: "Money", people: "Travellers", checklist: "Checklist", documents: "Document Vault", print: "Print & Export", help: "Help & Feedback" };
  const demoTrips = [
    { tripId: "GOA26", name: "Goa Escape", destination: "Goa", startDate: "2026-11-19", endDate: "2026-11-23", budget: 85000, spent: 32450, travellerCount: 6, assignedTravellerCount: 3, assignedTravellerIds: ["ANITA-101", "ROHAN-202", "MEERA-303"], enabled: true, createdBy: "Sarada",
      announcementEnabled: true, announcementText: "Meet in the hotel lobby at 8:30 am for our Old Goa visit. Please bring your water bottle." },
    { tripId: "KER27", name: "Kerala Backwaters", destination: "Alappuzha", startDate: "2027-01-14", endDate: "2027-01-18", budget: 72000, spent: 8400, travellerCount: 4, assignedTravellerCount: 1, assignedTravellerIds: ["ANITA-101"], enabled: true, createdBy: "Sarada",
      announcementEnabled: true, announcementText: "Meet at Alappuzha boat jetty at 9 am for the backwater cruise. Please bring your booking confirmation." },
    { tripId: "MYS26", name: "Mysuru Weekend", destination: "Mysuru", startDate: "2026-09-05", endDate: "2026-09-07", budget: 28000, spent: 12650, travellerCount: 3, assignedTravellerCount: 0, assignedTravellerIds: [], enabled: false, createdBy: "Sarada" }
  ];
  const demoTraveller = { travellerId: "ANITA-101", name: "Anita", active: true, canCreateTrips: true, canCreateAnotherTrip: true, tripCreationLimit: 3, createdTripCount: 0, tripCreationRemaining: 3 };
  const demoTravellerAccounts = [
    { travellerId: "ANITA-101", name: "Anita", email: "anita@example.com", phone: "+91 98765 43210", city: "Bengaluru", emergencyContact: "Ravi · +91 90000 10001", notes: "Vegetarian meals", active: true, canCreateTrips: true, canCreateAnotherTrip: true, tripCreationLimit: 3, createdTripCount: 0, tripCreationRemaining: 3, tripCount: 2, tripIds: ["GOA26", "KER27"] },
    { travellerId: "ROHAN-202", name: "Rohan", email: "rohan@example.com", phone: "+91 98765 43211", city: "Mysuru", emergencyContact: "", notes: "", active: true, canCreateTrips: false, canCreateAnotherTrip: false, tripCreationLimit: 0, createdTripCount: 0, tripCreationRemaining: 0, tripCount: 1, tripIds: ["GOA26"] },
    { travellerId: "MEERA-303", name: "Meera", email: "", phone: "+91 98765 43212", city: "Bengaluru", emergencyContact: "", notes: "", active: false, canCreateTrips: false, canCreateAnotherTrip: false, tripCreationLimit: 0, createdTripCount: 0, tripCreationRemaining: 0, tripCount: 1, tripIds: ["GOA26"] }
  ];

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function friendlyError(message) {
    const m = String(message || "");
    if (/Cannot read propert|undefined|null|is not a function|is not defined|Unexpected token|JSON/i.test(m)) return "Something didn't load properly. Please tap Refresh, or pick the trip again.";
    if (/Failed to fetch|NetworkError|Load failed|network/i.test(m)) return "No connection right now. Your changes will be tried again when you're back online.";
    if (/timeout|timed out/i.test(m)) return "The server is taking too long. Please try again in a moment.";
    if (/quota|exceeded/i.test(m)) return "The server is busy. Please wait a minute and try again.";
    return m;
  }
  function toast(message, error = false) { const element = $("#toast"); if (!element) return; if (error) message = friendlyError(message); element.textContent = `${error ? "!" : "✓"} ${message}`; element.style.background = error ? "#B23A2A" : "#1F2A33"; element.classList.remove("hidden"); clearTimeout(toast.timer); toast.timer = setTimeout(() => element.classList.add("hidden"), error ? 9000 : 2800); }
  function displayDate(date, options = { day: "2-digit", month: "short", year: "numeric" }) { if (!date) return "—"; return new Date(`${date}T12:00:00`).toLocaleDateString("en-IN", options); }
  function displayTime(value) { if (!value) return ""; const [hours, minutes] = String(value).split(":"); const date = new Date(2000, 0, 1, Number(hours), Number(minutes)); return date.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" }); }
  /* ---- profile photos ----
     avatarSlot() renders initials; paintAvatars() swaps in the photo wherever
     one exists, so no view has to know whether a person has a photo. */
  let profilePhotos = {};
  function avatarKey(person) {
    if (!person) return "";
    if (person.travellerId) return String(person.travellerId).toUpperCase();
    if (person.role === "administrator" || person.isAdmin) return "ADMIN";
    return "";
  }
  function personIsPro(person) {
    if (!person) return false;
    if (String(person.plan || "").toLowerCase() === "pro" && (!person.planExpires || new Date(person.planExpires + "T23:59:59") >= new Date())) return true;
    const nm = String(person.name || person.lead || "").trim().toLowerCase();
    if (nm && !isAdmin() && isPro() && nm === String(state.currentUser || "").trim().toLowerCase()) return true;
    if (nm && !person.isAdmin && ((state.data && state.data.proNames) || []).includes(nm)) return true;
    if (nm && Array.isArray(state.proAccountsCache) && state.proAccountsCache.includes(nm)) return true;
    const list = (state.data && state.data.proMembers) || []; if (!list.length) return false;
    let id = String(person.travellerId || "").toUpperCase();
    if (!id && person.name && state.data) { const mm = (state.data.members || []).find((x) => String(x.name || "").trim().toLowerCase() === String(person.name).trim().toLowerCase() && x.travellerId); if (mm) id = String(mm.travellerId).toUpperCase(); }
    return Boolean(id) && list.includes(id);
  }
  function avatarSlot(person) {
    const name = (person && person.name) || "";
    const slot = `<b class="avatar-slot" data-avatar-key="${esc(avatarKey(person))}" data-avatar-name="${esc(name)}">${esc(initials(name))}</b>`;
    return personIsPro(person) ? `<span class="pro-ring" title="MyTrip Pro member">${slot}<i aria-hidden="true">✦</i></span>` : slot;
  }
  function proMemberCard(traveller) {
    if (!personIsPro(traveller)) return "";
    return `<div class="pro-member-card"><span class="pro-seal" aria-hidden="true"><span>✦</span></span><span><small>MYTRIP PRO MEMBER</small><b>${esc(traveller.name || traveller.travellerId)}</b><em>${traveller.planExpires ? "Valid till " + esc(displayDate(traveller.planExpires)) : "Gift from Administrator · no end date"}</em></span></div>`;
  }
  function photoForSlot(slot) {
    const key = slot.dataset.avatarKey;
    if (key && profilePhotos[key]) return profilePhotos[key];
    const name = String(slot.dataset.avatarName || "").trim().toLowerCase();
    if (!name || !state.data) return "";
    const member = (state.data.members || []).find((item) => String(item.name || "").trim().toLowerCase() === name && item.travellerId);
    if (member) return profilePhotos[String(member.travellerId).toUpperCase()] || "";
    /* The organiser row is the Administrator: it has no Traveller ID, so match
       it by name to the trip creator or the signed-in Administrator. */
    if (profilePhotos.ADMIN) {
      const creator = String((state.data.trip && state.data.trip.createdBy) || "").trim().toLowerCase();
      const adminName = isAdmin() ? String(state.currentUser || "").trim().toLowerCase() : "";
      const organiser = (state.data.members || []).find((item) => String(item.name || "").trim().toLowerCase() === name && !item.travellerId && /organi[sz]er|admin/i.test(String(item.role || "")));
      if (name === creator || name === adminName || organiser) return profilePhotos.ADMIN;
      /* v4.27.3: the organiser row is often named differently from the admin
         login (e.g. "Pradeep" vs "admin"). If this is the only member without
         a Traveller ID, it can only be the Administrator. */
      const nonTravellers = (state.data.members || []).filter((item) => !item.travellerId);
      if (nonTravellers.length === 1 && String(nonTravellers[0].name || "").trim().toLowerCase() === name) return profilePhotos.ADMIN;
      const adminLabel = String((state.data.trip && state.data.trip.adminName) || "").trim().toLowerCase();
      if (adminLabel && name === adminLabel) return profilePhotos.ADMIN;
    }
    return "";
  }
  function paintAvatars(root = document) {
    root.querySelectorAll(".avatar-slot").forEach((slot) => {
      const url = photoForSlot(slot);
      const current = slot.querySelector("img");
      if (url && (!current || current.getAttribute("src") !== url)) {
        slot.innerHTML = `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
        slot.querySelector("img").addEventListener("error", () => { slot.textContent = initials(slot.dataset.avatarName); slot.classList.remove("has-photo"); }, { once: true });
        slot.classList.add("has-photo");
        if (slot.parentElement) slot.parentElement.classList.add("avatar-photo-host");
      } else if (!url && current) {
        slot.textContent = initials(slot.dataset.avatarName); slot.classList.remove("has-photo");
      }
    });
  }
  function setProfilePhotos(map) { if (map && typeof map === "object") { profilePhotos = { ...map }; paintAvatars(); } }
  async function loadProfilePhotos() {
    if (state.demoMode || !state.authenticated || !apiUrlReady()) return;
    const owner = `${state.accessRole}:${state.accountUsername}`;
    if (loadProfilePhotos.pending === owner || (loadProfilePhotos.owner === owner && Date.now() - loadProfilePhotos.loadedAt < 300000)) return;
    loadProfilePhotos.pending = owner;
    try {
      const photos = await api("getProfilePhotos", {});
      if (!state.authenticated || owner !== `${state.accessRole}:${state.accountUsername}`) return;
      setProfilePhotos(photos); loadProfilePhotos.owner = owner; loadProfilePhotos.loadedAt = Date.now();
    } catch {} finally { if (loadProfilePhotos.pending === owner) loadProfilePhotos.pending = ""; }
  }
  let avatarFrame = 0;
  new MutationObserver(() => { if (avatarFrame) return; avatarFrame = requestAnimationFrame(() => { avatarFrame = 0; paintAvatars(); }); })
    .observe(document.documentElement, { childList: true, subtree: true });

  /** Crops to a centred square, resizes to 256px and uploads as JPEG. */
  async function squareJpeg(file) {
    file = await snapshotFile(file);
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("The photo could not be read."));
      reader.onload = () => {
        const image = new Image();
        image.onerror = () => reject(new Error("That file is not a supported image."));
        image.onload = () => {
          const side = Math.min(image.naturalWidth, image.naturalHeight);
          const canvas = document.createElement("canvas");
          canvas.width = canvas.height = 256;
          canvas.getContext("2d").drawImage(image, (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, 256, 256);
          resolve(canvas.toDataURL("image/jpeg", 0.86));
        };
        image.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /** target "admin" or a Traveller ID. The Administrator can set anyone; a traveller only themself. */
  function pickProfilePhoto(target) {
    const picker = document.createElement("input");
    picker.type = "file"; picker.accept = "image/jpeg,image/png,image/webp";
    picker.addEventListener("change", async () => {
      const file = picker.files && picker.files[0];
      if (!file) return;
      try {
        const data = await squareJpeg(file);
        const key = target === "admin" ? "ADMIN" : String(target).toUpperCase();
        if (state.demoMode) { setProfilePhotos({ ...profilePhotos, [key]: data }); return toast("Photo updated (demo only)"); }
        toast("Uploading photo…");
        const auth = isAdmin() || state.administratorSecret ? adminAuth(state.administratorSecret || state.pin) : { username: state.accountUsername || state.travellerId, password: state.pin };
        const saved = await api("uploadProfilePhoto", { ...auth, target: target === "admin" ? "admin" : "traveller", travellerId: target === "admin" ? "" : key, file: { type: "image/jpeg", name: `${key}.jpg`, data } });
        setProfilePhotos({ ...profilePhotos, [key]: saved.photoUrl });
        toast("Photo saved for everyone");
      } catch (error) { toast(error.message, true); }
    });
    picker.click();
  }
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-photo-upload]");
    if (!button) return;
    event.preventDefault(); event.stopPropagation();
    pickProfilePhoto(button.dataset.photoUpload);
  }, true);

  function initials(name) { return String(name || "T").split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase(); }
  function nights() { return Math.max(0, Math.round((new Date(state.data.trip.endDate) - new Date(state.data.trip.startDate)) / 86400000)); }
  function spent() { return state.data.expenses.reduce((sum, expense) => sum + Number(expense.amount || 0), 0); }
  function remaining() { return Number(state.data.trip.budget || 0) - spent(); }
  function apiUrlReady() { return validApiUrl(apiUrl); }

  function setRequestProgress(delta) {
    activeRequests = Math.max(0, activeRequests + delta);
    const progress = $("#appProgress"), busy = activeRequests > 0;
    if (progress) { progress.classList.toggle("hidden", !busy); progress.setAttribute("aria-hidden", String(!busy)); }
    ["#accessScreen", "#accountHub", "#dashboard", "#quickExpenseScreen"].forEach((selector) => { const element = $(selector); if (element) element.setAttribute("aria-busy", String(busy)); });
  }

  async function requestAt(url, action, payload = {}) {
    for (let attempt = 0; ; attempt++) {
      try { return await requestOnce(url, action, payload); }
      catch (error) {
        const msg = String(error && error.message || "");
        const transient = /HTTP (408|429|500|502|503|504)|Failed to fetch|NetworkError|Load failed/i.test(msg);
        if (!transient || attempt >= 1 || navigator.onLine === false) throw error;
        await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
      }
    }
  }
  async function requestOnce(url, action, payload = {}) {
    if (navigator.onLine === false) throw new Error("No internet connection. Reconnect and try again.");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), requestTimeoutMs);
    setRequestProgress(1);
    try {
      const response = await fetch(url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" }, body: JSON.stringify({ action, ...payload }), signal: controller.signal });
      if (!response.ok) throw new Error(`Google backend returned HTTP ${response.status}.${response.status === 404 ? ` Google was busy — please try again in a moment. If it keeps happening, sign out of extra Google accounts in Chrome or reopen the dashboard.` : ""}`);
      const result = await response.json();
      if (!result.ok) throw new Error(result.error || "The request could not be completed.");
      const reportedVersion = String(result.data && (result.data.backendVersion || (action === "ping" ? result.data.version : "")) || "");
      if (reportedVersion) {
        backendVersion = reportedVersion;
        backendState = backendVersionAtLeast(reportedVersion, requiredBackendVersion) ? "ready" : "outdated";
        updateBackendStatus();
      }
      if (result.idleMinutes) applyIdleMinutes(result.idleMinutes);
      return result.data;
    } catch (error) {
      if (error.name === "AbortError") throw new Error("The backend took too long to respond. Check the connection and try again.");
      if (error.name === "TypeError" || /failed to fetch|load failed|networkerror/i.test(error.message || "")) {
        throw new Error("Google could not be reached at the saved /exec link. In Apps Script open Deploy > Manage deployments, confirm the Web app is deployed with Execute as “Me” and Who has access “Anyone”, copy the current /exec URL, then reconnect it here.");
      }
      throw error;
    } finally {
      clearTimeout(timeout);
      setRequestProgress(-1);
    }
  }

  function backendVersionAtLeast(version, required) {
    const currentParts = String(version || "0").split(".").map((part) => Number.parseInt(part, 10) || 0);
    const requiredParts = String(required || "0").split(".").map((part) => Number.parseInt(part, 10) || 0);
    for (let index = 0; index < Math.max(currentParts.length, requiredParts.length); index++) {
      if ((currentParts[index] || 0) > (requiredParts[index] || 0)) return true;
      if ((currentParts[index] || 0) < (requiredParts[index] || 0)) return false;
    }
    return true;
  }

  function backendUpgradeError(version) {
    const shownVersion = version ? `version ${version}` : "an old version";
    const error = new Error(`Your Google backend is ${shownVersion}, but a required login, email OTP, Access & Audit, Drive photo-gallery, Sticky Note Diary or traveller-management capability is missing. Replace Code.gs with the supplied MyTrip ${requiredBackendVersion} build, run setupMyTrip(), then deploy a New version in Apps Script.`);
    error.code = "BACKEND_UPGRADE_REQUIRED";
    return error;
  }

  async function verifyBackendVersion(url = apiUrl) {
    const info = await requestAt(url, "ping");
    backendVersion = String(info && info.version || "");
    if (!backendVersionAtLeast(backendVersion, minimumCompatibleBackendVersion) || info.stickyNoteDiary !== true || info.sharedStickyNotes !== true || info.itineraryPlanner !== true || info.sharedTripList !== true || info.accountLogin !== true || info.identifierLogin !== true || info.otpLogin !== true || info.otpEmail !== true || info.emailOnlyOtp !== true || info.contactVerification !== true || info.passwordResetOtp !== true || info.batchedSheetIO !== true || info.singleDriveRoot !== true || info.originalPhotos20MB !== true || info.quickExpenseNoExpiry !== true || info.accessAudit !== true || info.travellerCredentialEdit !== true || info.administratorLoginEdit !== true || info.travellerTripCreation !== true || info.tripPhotoGallery !== true || info.tripAnnouncements !== true || info.ratingProGrace !== true || info.quickExpenseLinks !== true || info.quickExpenseAnyPayer !== true || info.quickExpenseTripWide !== true || info.quickExpenseHistoryControls !== true || info.granularPermissions !== true || info.systemHealth !== true || info.sectionLoading !== true || info.offlineExpenseQueue !== true || info.receiptReadForScan !== true) throw backendUpgradeError(backendVersion);
    return info;
  }

  async function ensureCurrentBackend() {
    if (!apiUrlReady()) throw new Error("Connect the Google backend first.");
    if (backendInfo && backendVerifiedUrl === apiUrl && Date.now() - backendVerifiedAt < backendVerificationTtlMs) return backendInfo;
    if (backendVerificationPromise) return backendVerificationPromise;
    backendState = "checking"; updateBackendStatus();
    backendVerificationPromise = (async () => {
      try {
        let info = null, lastError = null;
        for (const candidate of [apiUrl, ...backendCandidates().filter((url) => url !== apiUrl)]) {
          try { info = await verifyBackendVersion(candidate); apiUrl = candidate; break; }
          catch (error) { lastError = error; if (error.code === "BACKEND_UPGRADE_REQUIRED") break; }
        }
        if (!info) throw lastError || new Error("The Google backend could not be reached.");
        if (apiUrl !== readStoredApiUrl()) saveStoredApiUrl(apiUrl);
        backendInfo = info; backendVerifiedAt = Date.now(); backendVerifiedUrl = apiUrl;
        backendState = "ready"; updateBackendStatus();
        return info;
      } catch (error) {
        backendInfo = null; backendVerifiedAt = 0; backendVerifiedUrl = "";
        backendState = error.code === "BACKEND_UPGRADE_REQUIRED" ? "outdated" : "error";
        updateBackendStatus();
        throw error;
      } finally {
        backendVerificationPromise = null;
      }
    })();
    return backendVerificationPromise;
  }

  async function api(action, payload = {}) {
    const cashChange = /^addCash(?:Loan|Return)$/.test(action) || ["CashLoans", "CashReturns"].includes(payload.sheet);
    if (cashChange && navigator.onLine === false) throw new Error("Cash borrowing and returns need an internet connection so the saved balance can be verified.");
    if (!apiUrlReady()) throw new Error("Connect the Google backend first.");
    if (["login", "loginWithOtp", "getTrip", "recordAccessEvent", "quickAddExpense", "createQuickExpensePass", "setQuickExpensePassEnabled", "updateQuickExpensePassSettings"].includes(action) && !payload.client) payload = { ...payload, client: clientAuditContext() };
    if (/^add/.test(action) && payload && payload.record && typeof payload.record === "object" && !payload.record.id) payload.record.id = uid();
    const flightKey = /^add/.test(action) && payload && payload.record && payload.record.id ? action + ":" + payload.record.id : "";
    if (flightKey && inFlightAdds.has(flightKey)) return inFlightAdds.get(flightKey);
    if (!cashChange && QUEUEABLE.has(action) && navigator.onLine === false) return queueOffline(action, payload);
    if (flightKey) { const p = requestAt(apiUrl, action, payload).finally(() => setTimeout(() => inFlightAdds.delete(flightKey), 4000)); inFlightAdds.set(flightKey, p); try { return await p; } catch (error) { if (!cashChange && /No internet|Failed to fetch|NetworkError|Load failed|aborted/i.test(String(error && error.message || ""))) return queueOffline(action, payload); throw error; } }
    try { return await requestAt(apiUrl, action, payload); }
    catch (error) {
      if (!cashChange && QUEUEABLE.has(action) && /No internet|Failed to fetch|NetworkError|Load failed|aborted/i.test(String(error && error.message || ""))) return queueOffline(action, payload);
      throw error;
    }
  }
  /* Offline queue (v4.47.0): plans/expenses added with no signal wait on this phone and sync automatically. */
  const inFlightAdds = new Map();
  const QUEUEABLE = new Set(["addChecklistItem", "updateChecklistItem", "deleteChecklistItem", "addExpense", "addPlan", "addExperience", "addPlace", "updateRecord", "deleteRecord", "quickAddExpense"]);
  const offlineQueueKey = "mytrip_offline_queue_v1";
  function readOfflineQueue() {
    try {
      const parsed = JSON.parse(localStorage.getItem(offlineQueueKey) || "[]"); if (!Array.isArray(parsed)) return [];
      const safe = parsed.filter(item => item?.action && item?.payload).map((item, index) => ({ ...item, id: item.id || `legacy-${item.at || 0}-${index}`, owner: item.owner || String(item.payload.username || item.payload.travellerId || "").toLowerCase(), payload: safeQueuedPayload(item.payload) }));
      if (JSON.stringify(parsed) !== JSON.stringify(safe)) localStorage.setItem(offlineQueueKey, JSON.stringify(safe));
      return safe;
    } catch { return []; }
  }
  function writeOfflineQueue(q) { try { localStorage.setItem(offlineQueueKey, JSON.stringify(q)); } catch { throw new Error("This device could not store the offline entry. Free some storage and try again; the entry was NOT saved."); } renderOfflineBanner(); }
  function safeQueuedPayload(payload) {
    const copy = JSON.parse(JSON.stringify(payload || {}));
    ["password", "pin", "adminPin", "administratorSecret"].forEach((key) => delete copy[key]);
    return copy;
  }
  function queueOffline(action, payload) {
    const q = readOfflineQueue();
    if (payload.record?.id && q.some(item => item.action === action && item.payload.record?.id === payload.record.id)) return { queued: true };
    q.push({ id: uid(), action, owner: String(state.accountUsername || payload.username || payload.travellerId || "").toLowerCase(), payload: safeQueuedPayload(payload), at: Date.now(), status: "waiting", retries: 0, lastError: "" }); writeOfflineQueue(q);
    toast(`Saved on this phone · will sync when online (${q.length} waiting)`);
    return { queued: true };
  }
  let flushingQueue = false;
  function queueEntryForCurrentAccess(item) {
    if (item.action === "quickAddExpense") return Boolean(quickExpenseToken && quickExpenseInfo && item.payload.quickToken === quickExpenseToken);
    return Boolean(state.authenticated && state.data && item.owner && item.owner === String(state.accountUsername || "").toLowerCase() && String(item.payload.tripId) === String(state.data.trip.tripId));
  }
  async function flushOfflineQueue() {
    if (flushingQueue || navigator.onLine === false || !apiUrlReady()) return;
    let q = readOfflineQueue(); if (!q.length) return;
    flushingQueue = true; let done = 0;
    try {
      while (q.length) {
        const item = q.find(entry => queueEntryForCurrentAccess(entry) && entry.status !== "failed"); if (!item) break;
        try {
          const payload = item.action === "quickAddExpense" ? item.payload : { ...item.payload, username: state.accountUsername, password: state.pin, pin: state.pin };
          await requestAt(apiUrl, item.action, payload);
          q = readOfflineQueue().filter(entry => entry.id !== item.id); done++; writeOfflineQueue(q);
        } catch (error) {
          q = readOfflineQueue(); const failed = q.find(entry => entry.id === item.id);
          const networkError = /No internet|Failed to fetch|NetworkError|Load failed|aborted|timeout/i.test(String(error?.message || ""));
          if (failed) { failed.retries = Number(failed.retries || 0) + 1; failed.lastError = String(error?.message || "Sync failed"); failed.status = networkError ? "waiting" : "failed"; } writeOfflineQueue(q);
          if (networkError) break;
        }
      }
    } finally { flushingQueue = false; }
    if (done) { toast(`Back online · ${done} change${done > 1 ? "s" : ""} synced`); if (quickExpenseInfo) refreshQuickExpensePublic(false); else if (state.data && state.authenticated && !state.demoMode) await refreshTrip(); }
  }
  function renderOfflineBanner() {
    let el = document.getElementById("offlineBanner");
    const entries = readOfflineQueue().filter(queueEntryForCurrentAccess);
    const n = entries.length; const off = navigator.onLine === false;
    if (!n && !off) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "offlineBanner"; el.className = "offline-banner"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    const failed = entries.filter((item) => item.status === "failed").length;
    el.innerHTML = `<span>☁</span><div><b>${off ? "You're offline" : failed ? "Sync needs attention" : "Syncing…"}</b><small>${n ? `${n} change${n > 1 ? "s" : ""} saved on this phone${failed ? ` · ${failed} failed` : " · will sync automatically"}` : "New entries will be saved on this phone"}</small></div>${n ? '<button type="button" data-review-offline>Review</button>' : ""}`;
  }
  function openOfflineQueue() {
    const q = readOfflineQueue().filter(queueEntryForCurrentAccess);
    showModal("Offline changes", `<section class="offline-queue"><div class="security-note"><i>☁</i><p>These changes are stored only on this device until Google is reachable. Passwords are never stored in this queue.</p></div><div class="offline-queue-list">${q.map((item) => `<article><i>${item.status === "failed" ? "!" : "↻"}</i><span><b>${esc(String(item.action || "").replace(/([A-Z])/g, " $1").trim())}</b><small>${new Date(item.at || Date.now()).toLocaleString()}${item.lastError ? ` · ${esc(item.lastError)}` : ""}</small></span><button type="button" data-remove-queued="${esc(item.id || "")}">Discard</button></article>`).join("") || "<p>Nothing is waiting to sync.</p>"}</div><div class="form-actions"><button type="button" data-cancel>Close</button>${q.length ? '<button type="button" id="retryOfflineQueue">Retry all</button>' : ""}</div></section>`);
    $$("[data-remove-queued]", $("#modalBody")).forEach((button) => button.addEventListener("click", () => { if (!confirm("Discard this unsynced change from this device? It has not been saved to Google.")) return; const next = readOfflineQueue().filter((item) => !queueEntryForCurrentAccess(item) || String(item.id || "") !== button.dataset.removeQueued); writeOfflineQueue(next); openOfflineQueue(); }));
    if ($("#retryOfflineQueue")) $("#retryOfflineQueue").addEventListener("click", async () => { const next = readOfflineQueue(); next.forEach((item) => { if (queueEntryForCurrentAccess(item)) { item.status = "waiting"; item.lastError = ""; } }); writeOfflineQueue(next); await flushOfflineQueue(); openOfflineQueue(); });
    $("[data-cancel]", $("#modalBody"))?.addEventListener("click", closeModal);
  }
  document.addEventListener("click", (event) => { if (event.target.closest("[data-review-offline]")) openOfflineQueue(); });
  window.addEventListener("online", () => { renderOfflineBanner(); flushOfflineQueue(); });
  window.addEventListener("offline", renderOfflineBanner);
  setTimeout(() => { renderOfflineBanner(); flushOfflineQueue(); }, 2500);
  setInterval(flushOfflineQueue, 30000);

  function stopIdleTimer() {
    clearTimeout(idleTimer);
    idleTimer = 0;
    idleDeadline = 0;
  }

  /* Stay signed in on this browser until the Administrator's auto sign-out time passes (v4.34.0). */
  const sessionKey = "mytrip_session_v2";
  let sessionSavedAt = 0;
  function persistSession(force = false) {
    try {
      if (!state.authenticated || state.demoMode || !state.pin || !idleDeadline) return;
      const now = Date.now();
      if (!force && now - sessionSavedAt < 10000) return;
      sessionSavedAt = now;
      const record = { v: 2, role: state.accessRole, username: state.accountUsername, secret: btoa(unescape(encodeURIComponent(state.pin))), travellerId: state.travellerId || "", name: state.currentUser || "", loginMode: state.loginMode || "", tripId: state.data && state.data.trip ? String(state.data.trip.tripId) : "", tab: state.tab || "overview", deadline: idleDeadline };
      sessionStorage.setItem(sessionKey, JSON.stringify(record));
    } catch {}
  }
  function offlineTripCacheKey(tripId) { return "mytrip_cache_v2_" + String(tripId || ""); }
  function cacheOwner() { return String(state.accountUsername || "").trim().toLowerCase(); }
  function saveOfflineTripCache(record) {
    try { if (cacheOwner() && record?.data?.trip) sessionStorage.setItem(offlineTripCacheKey(record.data.trip.tripId), JSON.stringify({ ...record, owner: cacheOwner(), savedAt: Date.now() })); } catch {}
  }
  function readOfflineTripCache(tripId) { try { const r = JSON.parse(sessionStorage.getItem(offlineTripCacheKey(tripId)) || "null"); return cacheOwner() && r?.owner === cacheOwner() && String(r.data?.trip?.tripId) === String(tripId) ? r : null; } catch { return null; } }
  function clearOfflineTripCaches() {
    for (const store of [localStorage, sessionStorage]) {
      try { Object.keys(store).filter(k => /^mytrip_cache_v[12]_/.test(k) || /^mytrip_last_trip_v[12]$/.test(k)).forEach(k => store.removeItem(k)); } catch {}
    }
  }
  // Old persistent snapshots have no trustworthy account ownership metadata.
  function removeLegacyTripCaches() {
    try { Object.keys(localStorage).filter(k => /^mytrip_cache_v[12]_/.test(k) || /^mytrip_last_trip_v[12]$/.test(k)).forEach(k => localStorage.removeItem(k)); } catch {}
  }
  removeLegacyTripCaches();
  function clearSession() { try { localStorage.removeItem(sessionKey); sessionStorage.removeItem(sessionKey); } catch {} sessionSavedAt = 0; }
  function readSession() {
    try {
      // Remove pre-4.67 persistent password sessions; only the tab holds login state.
      localStorage.removeItem(sessionKey);
      const record = JSON.parse(sessionStorage.getItem(sessionKey) || "null");
      if (!record || record.v !== 2 || !record.secret || !(Number(record.deadline) > Date.now())) { clearSession(); return null; }
      record.pin = decodeURIComponent(escape(atob(record.secret)));
      return record;
    } catch { clearSession(); return null; }
  }
  async function resumeSession() {
    const s = readSession();
    if (!s || !apiUrlReady()) return false;
    state.accountUsername = s.username || ""; state.pin = s.pin; state.accessRole = s.role || "traveller"; state.travellerId = s.travellerId || ""; state.currentUser = s.name || "Traveller"; state.demoMode = false; state.authenticated = true;
    const traveller = s.travellerId ? { travellerId: s.travellerId, name: s.name || "Traveller" } : null;
    const cached = s.tripId ? readOfflineTripCache(s.tripId) : null;
    let shownFromCache = false;
    if (cached && cached.data) {
      try { await openTrip(cached.data, s.pin, false, cached.name, cached.roleOverride, cached.travellerId || "", cached.loginMode || s.loginMode); shownFromCache = true; if (s.tab && s.tab !== "overview" && labels[s.tab]) setTab(s.tab); } catch {}
    }
    if (shownFromCache && navigator.onLine === false) { setOfflineState(true); return true; }
    try {
      if (s.tripId && s.loginMode === "shared") {
        state.accountUsername = "";
        const trip = await api("getTrip", { tripId: s.tripId, pin: s.pin });
        await openTrip(trip, s.pin, false, "Shared traveller", "traveller", "", "shared");
      } else if (s.tripId) {
        await openListedTrip(s.tripId, s.pin, false, state.accessRole, state.accessRole === "administrator" ? null : traveller);
      } else if (state.accessRole === "administrator") {
        await loadAllTrips(s.pin, false, state.accountUsername);
      } else {
        await loadMyTrips(s.pin, traveller || { travellerId: state.accountUsername, name: "Traveller" }, false);
      }
      if (state.data && s.tab && s.tab !== "overview" && labels[s.tab]) { try { setTab(s.tab); } catch {} }
      if (!$("#accessScreen").classList.contains("hidden")) { state.authenticated = false; state.pin = ""; return false; }
      if (!shownFromCache) toast("Welcome back — still signed in");
      return true;
    } catch (error) {
      if (shownFromCache) { setOfflineState(true); return true; }
      try {
        if (s.tripId && s.loginMode !== "shared") {
          if (state.accessRole === "administrator") await loadAllTrips(s.pin, false, state.accountUsername);
          else await loadMyTrips(s.pin, traveller || { travellerId: state.accountUsername, name: "Traveller" }, false);
          return true;
        }
      } catch {}
      clearSession(); state.authenticated = false; state.pin = ""; return false;
    }
  }

  function hideSkeletonSafe() { try { const s = document.querySelector(".mt-skeleton, #skeleton"); if (s) s.remove(); } catch {} }

  function performLogout(message = "Signed out.") {
    window.MyTripReceiptScanner?.cancel();
    if (state.authenticated && !state.demoMode && apiUrlReady() && state.accountUsername && state.pin && state.loginMode !== "shared") {
      const event = /inactiv/i.test(message) ? "IDLE_TIMEOUT" : "SIGN_OUT";
      const payload = { username: state.accountUsername, password: state.pin, pin: state.pin, travellerId: state.travellerId || "", tripId: state.data?.trip?.tripId || "", event, details: event === "IDLE_TIMEOUT" ? `Automatically signed out after ${idleLabel(idleMinutes)} of inactivity` : "Signed out by user" };
      api("recordAccessEvent", payload).catch(() => {});
    }
    try { hideTabbar(); } catch (error) {}
    clearSession(); clearOfflineTripCaches();
    profilePhotos = {}; thumbMem = null; loadProfilePhotos.owner = ""; refreshTripThumbs.owner = "";
    try { localStorage.removeItem(thumbKey); } catch {}
    stopIdleTimer();
    state.data = null; state.pin = ""; state.accountUsername = ""; state.accountProfile = {}; state.authenticated = false; state.travellerId = ""; state.loginMode = "trip"; state.expenseRowEditId = "";
    state.demoMode = false; demoTestingTabEnabled = false; state.currentUser = "Traveller"; state.accessRole = "traveller"; state.permissions = {};
    updateDemoFeedbackBars();
    stickyNotes = [];
    closeStickyPanel(); closeQuickFind(); setStickyControlsVisible(false); closeModal();
    $("#floatingStickyLayer").innerHTML = ""; $("#floatingStickyLayer").classList.add("hidden");
    $("#dashboard").classList.add("hidden"); $("#accountHub").classList.add("hidden"); $("#accessScreen").classList.remove("hidden");
    cancelSharedTripOpen();
    $("#joinForm").reset(); $("#accountLoginForm").reset();
    resetOtpLogin();
    setLoginPasswordVisible(false); restoreSavedAccountLogin();
    try { history.replaceState({}, "", location.pathname); } catch {}
    toast(message);
  }

  let idleWarningDeadline = 0;
  function checkIdleTimeout() {
    if (!state.authenticated || !idleDeadline) return;
    const remaining = idleDeadline - Date.now();
    if (remaining <= 0) return performLogout(`Signed out after ${idleLabel(idleMinutes)} of inactivity. Please log in again.`);
    if (remaining <= 60000 && idleWarningDeadline !== idleDeadline) { idleWarningDeadline = idleDeadline; toast("Session expires in one minute. Continue working to stay signed in."); }
    clearTimeout(idleTimer);
    idleTimer = setTimeout(checkIdleTimeout, Math.min(remaining, remaining > 60000 ? remaining-60000 : 30000, 30000));
  }

  function recordActivity() {
    if (!state.authenticated) return;
    const now = Date.now();
    if (now - lastActivitySignal < 900) return;
    lastActivitySignal = now;
    idleDeadline = now + idleLogoutMs;
    checkIdleTimeout();
    persistSession();
  }

  function startIdleTimer() {
    stopIdleTimer();
    lastActivitySignal = Date.now();
    idleDeadline = lastActivitySignal + idleLogoutMs;
    checkIdleTimeout();
    setTimeout(() => persistSession(true), 0);
  }

  async function clearAppCacheAndReload() {
    const button = null;
    if (button) { button.disabled = true; button.textContent = "Clearing…"; }
    if (pendingDeletes.size || activeRequests || flushingQueue) return toast("Finish pending operations before updating the app.", true);
    toast("Clearing cache and loading the latest version… Unsynced changes are kept.");
    try {
      if ("caches" in window) { const keys = await caches.keys(); await Promise.all(keys.map((key) => caches.delete(key))); }
      if ("serviceWorker" in navigator) { const regs = await navigator.serviceWorker.getRegistrations(); await Promise.all(regs.map((r) => r.unregister())); }
      try {
        const keep = new Set([savedUsernameStorageKey, textSizeKey, themeKey, planColumnKey, planViewKey, printWidthKey, printWrapKey, printLayoutKey, printAlignKey, "mytrip.welcomed.v1", "mytrip_photo_original"]);
        Object.keys(localStorage).forEach((key) => { if (/^mytrip/i.test(key) && key !== offlineQueueKey && !keep.has(key)) localStorage.removeItem(key); });
      } catch {}
      try { sessionStorage.clear(); } catch {}
      const url = new URL(location.href);
      url.searchParams.delete("refresh"); url.searchParams.set("refresh", String(Date.now()));
      location.replace(url.href);
    } catch (error) {
      if (button) { button.disabled = false; button.textContent = "↻ Clear cache & update"; }
      toast("Cache could not be cleared automatically. Use a browser hard refresh.", true);
    }
  }

  function updateConnectionStatus(announce = false) {
    const online = navigator.onLine !== false;
    $$(".connection-status").forEach((element) => {
      element.classList.toggle("offline", !online);
      const label = element.querySelector("b");
      if (label) label.textContent = online ? "Online" : "Offline";
      element.title = online ? "Internet connection available" : "No internet connection";
    });
    if (announce) toast(online ? "Internet connection restored" : "You are offline. Supported entries can wait to sync; some actions require internet.", !online);
  }

  function updateBackToTop() {
    const button = $("#backToTop");
    if (!button) return;
    button.classList.toggle("hidden", scrollY < 520 || $("#dashboard").classList.contains("hidden"));
  }

  function uniqById(list) { const seen = new Set(); return list.filter((x) => { const k = x && x.id != null && x.id !== "" ? String(x.id) : ""; if (!k) return true; if (seen.has(k)) return false; seen.add(k); return true; }); }
  function normalize(data) {
    if (data && typeof data.cashBorrowing === "boolean") state.cashLedgerAvailable = data.cashBorrowing;
    state.tripHeaderCollageAvailable = data?.tripHeaderCollage === true;
    state.printPhotoThumbnailsAvailable = data?.printPhotoThumbnails === true;
    if (data && data.profilePhotos) setProfilePhotos(data.profilePhotos);
    return { trip: data.trip || {}, members: data.members || [], assignments: data.assignments || [], places: data.places || [], itinerary: uniqById(data.itinerary || []), experiences: uniqById(data.experiences || []), photos: data.photos || [], stickyDiary: data.stickyDiary || [], stickyNotes: data.stickyNotes || [], checklist: uniqById(data.checklist || []), expenses: uniqById(data.expenses || []).map((item) => ({ ...item, amount: Number(item.amount || 0) })), settlements: uniqById(data.settlements || []).map((item) => ({ ...item, amount: Number(item.amount || 0) })), cashLoans: uniqById(data.cashLoans || []).map((item) => ({ ...item, amount: Number(item.amount || 0) })), cashReturns: uniqById(data.cashReturns || []).map((item) => ({ ...item, amount: Number(item.amount || 0) })) };
  }

  function mergeTripSection(section) {
    if (!section || !state.data) return;
    if (section.trip && String(section.trip.tripId) === String(state.data.trip.tripId)) state.data.trip = section.trip;
    ["members", "assignments", "places", "itinerary", "experiences", "photos", "stickyDiary", "stickyNotes", "checklist", "expenses", "settlements", "cashLoans", "cashReturns"].forEach((key) => {
      if (!(key in section)) return;
      let value = Array.isArray(section[key]) ? uniqById(section[key]) : section[key];
      if (["expenses", "settlements", "cashLoans", "cashReturns"].includes(key)) value = value.map((item) => ({ ...item, amount: Number(item.amount || 0) }));
      state.data[key] = value;
    });
    if (typeof section.cashBorrowing === "boolean") state.cashLedgerAvailable = section.cashBorrowing;
    if (typeof section.tripHeaderCollage === "boolean") state.tripHeaderCollageAvailable = section.tripHeaderCollage;
    if (typeof section.printPhotoThumbnails === "boolean") state.printPhotoThumbnailsAvailable = section.printPhotoThumbnails;
    if (Array.isArray(section.settlements)) state.settlementDataFresh = true;
    if (section.profilePhotos) setProfilePhotos(section.profilePhotos);
    if (section.permissions) state.permissions = section.permissions;
    state.sectionLoadedAt[section.section || state.tab] = Date.now();
  }

  let financialMutationRevision = 0;
  let sectionRequest = "";
  async function loadTripSection(tab, force = false) {
    if (!state.data || state.demoMode || !apiUrlReady() || navigator.onLine === false || tab === "help") return;
    const age = Date.now() - Number(state.sectionLoadedAt[tab] || 0);
    if (!force && age < 45000) return;
    const requestKey = `${state.data.trip.tripId}:${tab}`;
    const principal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`;
    const revision = financialMutationRevision;
    // Keep each in-flight section distinct even during rapid A → B → A navigation.
    const pending = loadTripSection.pending || (loadTripSection.pending = new Set());
    const scopedKey = `${principal}:${requestKey}`;
    if (pending.has(scopedKey)) return;
    pending.add(scopedKey); sectionRequest = requestKey;
    document.body.classList.add("section-refreshing");
    try {
      const section = await api("getTripSection", authPayload({ section: tab }));
      if (!state.data || revision !== financialMutationRevision || requestKey !== `${state.data.trip.tripId}:${tab}` || principal !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}` || state.tab !== tab) return;
      // Do not replace an inline editor while the section response was in flight.
      if (state.expenseRowEditId || state.planRowEditId || state.planRowDeleteId) return;
      mergeTripSection(section);
      const y = window.scrollY; render(); hydrateShell(); updatePrintArea(); try { window.scrollTo(0, y); } catch {}
    } catch (error) {
      if (force) toast(error.message, true);
    } finally {
      pending.delete(scopedKey);
      if (sectionRequest === requestKey) sectionRequest = "";
      if (!pending.size) document.body.classList.remove("section-refreshing");
    }
  }

  function isAdmin() { return state.accessRole === "administrator"; }
  function canViewItinerary() { return isAdmin() || state.permissions.viewItinerary !== false; }
  function canViewExperiences() { return isAdmin() || state.permissions.viewExperiences !== false; }
  function canViewPlaces() { return isAdmin() || state.permissions.viewPlaces !== false; }
  function canViewExpenses() { return isAdmin() || state.permissions.viewExpenses !== false; }
  function canViewTravellers() { return isAdmin() || state.permissions.viewTravellers !== false; }
  const PRO_FEATURES = [["personPrint", "Person-wise expense print", "Print each traveller's expenses separately"], ["originalPhotos", "Original-quality photos", "Upload full-size photos up to 20 MB"], ["unlimitedTrips", "Unlimited trips & travellers", "No trip or group-size cap"], ["familyGroups", "Family groups", "Split expenses by family"], ["exportPlus", "PDF & Excel export", "Share clean reports with everyone"], ["themes", "Extra themes", "More colours and looks"]];
  function isPro() { return isAdmin() || state.plan === "pro"; }
  function proLocked(feature) { return Boolean(state.proEnforced) && !isPro(); }
  function requirePro(feature) { if (!proLocked(feature)) return true; showUpgradeSheet(feature); return false; }
  function renderPlanPill() {
    const pro = isPro();
    [[".sidebar .user > div", "plan-pill"], [".topbar .mobile-brand", "plan-pill plan-pill-mobile"]].forEach(([sel, cls]) => {
      const host = document.querySelector(sel); if (!host) return;
      let pill = host.querySelector(".plan-pill"); if (!pill) { pill = document.createElement("button"); pill.type = "button"; pill.className = cls; pill.addEventListener("click", (e) => { e.preventDefault(); e.stopPropagation(); showUpgradeSheet(); }); host.appendChild(pill); }
      const mobile = cls.includes("mobile");
      if (pro) pill.innerHTML = '<span class="pro-coin" aria-hidden="true">✦</span>PRO'; else if (state.planSource === "rating-downgraded") pill.textContent = mobile ? "FREE · RATE" : "FREE · Rate to restore Pro"; else pill.textContent = mobile ? (state.proEnforced ? "FREE ↑" : "FREE") : state.proEnforced ? "FREE · Upgrade" : "FREE · all features open";
      pill.setAttribute("aria-label", pro ? "MyTrip Pro plan" : "Free plan, see MyTrip Pro"); pill.classList.toggle("is-pro", pro);
    });
    if (pro) { proShineOnce(); maybeProWelcome(); }
  }
  /* v4.55.0 Pro badge set 3: one-time welcome + once-per-open shine */
  function maybeProWelcome() {
    try {
      if (!state.plan || state.plan !== "pro" || isAdmin()) return;
      const id = String((state.traveller && state.traveller.travellerId) || state.currentUser || ""); if (!id) return;
      const key = "mytrip_pro_welcomed_" + id.toUpperCase(); if (localStorage.getItem(key)) return;
      localStorage.setItem(key, String(Date.now()));
      const el = document.createElement("div"); el.className = "pro-welcome"; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Welcome to MyTrip Pro");
      el.innerHTML = `<div class="pro-welcome-card"><div class="pro-medal" aria-hidden="true"><i></i><b></b><span>✦</span><em></em></div><small>WELCOME</small><h2>You're a MyTrip Pro member</h2><p>A gift from your Administrator. Every Pro feature is now open for you.</p><button type="button">Start exploring</button></div>`;
      document.body.appendChild(el); requestAnimationFrame(() => el.classList.add("show"));
      const close = () => { el.classList.remove("show"); setTimeout(() => el.remove(), 260); };
      el.querySelector("button").addEventListener("click", close); el.addEventListener("click", (e) => { if (e.target === el) close(); });
      setTimeout(() => { try { el.querySelector("button").focus(); } catch {} }, 300);
    } catch {}
  }
  let proShineDone = false;
  function proShineOnce() { if (proShineDone) return; proShineDone = true; setTimeout(() => document.querySelectorAll(".plan-pill.is-pro").forEach((p) => { p.classList.remove("shine"); void p.offsetWidth; p.classList.add("shine"); }), 600); }
  function showUpgradeSheet(feature) {
    const pro = isPro(); const hit = PRO_FEATURES.find((f) => f[0] === feature);
    const lead = pro ? "You have MyTrip Pro. Every feature is unlocked." : state.planSource === "rating-downgraded" ? "Your complimentary Pro access is paused because a required completed-trip rating is overdue. Open Help & Feedback, submit the Overall rating, and Pro will be restored after all overdue trip ratings are complete." : !state.proEnforced ? "During launch, every Pro feature is free for everyone. Enjoy!" : hit ? `<b>${esc(hit[1])}</b> is a Pro feature.` : "Unlock everything MyTrip can do.";
    showModal(pro ? "MyTrip Pro" : "Upgrade to MyTrip Pro", `<div class="pro-sheet"><div class="pro-sheet-hero"><span class="pro-seal" aria-hidden="true"><span>✦</span></span><div><small>MYTRIP PRO</small><b>${pro ? "You're a Pro member" : "Travel together, beautifully"}</b></div></div><p class="pro-lead">${lead}</p><ul class="pro-list">${PRO_FEATURES.map((f) => `<li class="${f[0] === feature ? "hit" : ""}"><i>${pro || !state.proEnforced ? "✓" : "✦"}</i><span><b>${esc(f[1])}</b><small>${esc(f[2])}</small></span></li>`).join("")}</ul>${pro || !state.proEnforced ? "" : `<div class="pro-plans"><span><small>MONTHLY</small><b>₹99</b></span><span class="best"><small>YEARLY · BEST VALUE</small><b>₹499</b></span><span><small>TRIP PASS</small><b>₹149</b></span></div><p class="pro-note">Online payment is coming soon. For now, ask your trip administrator to switch your account to Pro.</p>`}<div class="form-actions"><button type="button" data-cancel>Close</button></div></div>`);
  }
  function canPrintReports() { return isAdmin() || state.permissions.printReports !== false; }
  function stickyAccessLevel() {
    if (isAdmin()) return "edit";
    const level = String(state.permissions.stickyAccess || "").toLowerCase();
    if (level === "edit") return "edit";
    if (level === "view") return "view";
    if (state.permissions.writeStickyNotes === false) return "view";
    return "edit";
  }
  function canWriteStickyNotes() { return stickyAccessLevel() === "edit"; }
  function stickyAccessLabel(level) { return level === "edit" ? "Can edit this note" : "View only"; }
  function canAdd(type) {
    const allowed = { plan: canViewItinerary(), experience: canViewExperiences(), place: canViewPlaces(), expense: canViewExpenses(), travellers: isAdmin(), member: isAdmin(), settlement: isAdmin() };
    return allowed[type] !== false && (isAdmin() || state.permissions[`add${type[0].toUpperCase()}${type.slice(1)}`] !== false);
  }
  function featurePermissionKeys(sheet) {
    return { Itinerary: ["editPlanOwn", "editPlanAll"], ExperienceNotes: ["editExperienceOwn", "editExperienceAll"], Places: ["editPlaceOwn", "editPlaceAll"], Expenses: ["editExpenseOwn", "editExpenseAll"], CashLoans: ["editExpenseOwn", "editExpenseAll"], CashReturns: ["editExpenseOwn", "editExpenseAll"] }[sheet] || [];
  }
  function canEditRecords(sheet = "", record = null) {
    if (isAdmin()) return true;
    const visible = { Itinerary: canViewItinerary(), ExperienceNotes: canViewExperiences(), Places: canViewPlaces(), Expenses: canViewExpenses(), CashLoans: canViewExpenses(), CashReturns: canViewExpenses() };
    if (sheet && visible[sheet] === false) return false;
    const keys = featurePermissionKeys(sheet);
    if (keys.length) {
      if (state.permissions[keys[1]] === true) return true;
      if (state.permissions[keys[0]] !== true) return false;
      if (!record) return true;
      if (record.createdByAccount) return String(record.createdByAccount).toLowerCase() === `traveller:${state.travellerId}`.toLowerCase();
      const identities = [state.currentUser, state.travellerId].map(value => String(value || "").trim().toLowerCase()).filter(Boolean);
      return [record.createdBy, record.writer, record.uploaderId].some(value => value && identities.includes(String(value).trim().toLowerCase()));
    }
    return state.permissions.editRecords !== false;
  }
  function authPayload(payload = {}) { return { tripId: state.data.trip.tripId, username: state.accountUsername, password: state.pin, pin: state.pin, ...(state.travellerId ? { travellerId: state.travellerId } : {}), ...payload }; }
  function adminAuth(password = state.pin) { return { username: state.accountUsername, password, pin: password }; }
  function visibleTripMembers() { return state.data ? state.data.members : []; }
  function assignmentAllows(assignment, field) {
    if (field === "canWriteStickyNotes") return Boolean(assignment) && String(assignment[field]).toUpperCase() === "TRUE";
    return !assignment || String(assignment[field]).toUpperCase() !== "FALSE";
  }
  function assignmentAccessLevel(assignment, modernField, legacyField) {
    const value = String((assignment || {})[modernField] || "").toLowerCase().replace(/_/g, "-");
    if (["hidden", "view", "add", "edit-own", "full"].includes(value)) return value;
    return assignmentAllows(assignment, legacyField) ? "full" : "hidden";
  }
  function assignmentForTraveller(travellerId) { return (state.data.assignments || []).find((item) => String(item.travellerId || "").toUpperCase() === String(travellerId || "").toUpperCase()); }
  const thumbKey = "mytrip_thumbs_v1";
  let thumbMem = null;
  function tripThumbs() { if (!thumbMem) { try { thumbMem = JSON.parse(localStorage.getItem(thumbKey) || "{}") || {}; } catch { thumbMem = {}; } } return thumbMem; }
  function setTripThumb(tripId, data) { const m = tripThumbs(); m[String(tripId).toUpperCase()] = data; try { localStorage.setItem(thumbKey, JSON.stringify(m)); } catch {} }
  function makeCardThumb(file) {
    return new Promise((resolve, reject) => {
      const img = new Image(), src = URL.createObjectURL(file);
      img.onload = () => { const w = 480, h = Math.round(480 * Math.min(1, img.naturalHeight / img.naturalWidth)); const c = document.createElement("canvas"); c.width = w; c.height = h; const sw = img.naturalWidth, sh = Math.round(sw * h / w); c.getContext("2d").drawImage(img, 0, Math.max(0, (img.naturalHeight - sh) / 2), sw, sh, 0, 0, w, h); URL.revokeObjectURL(src); let q = 0.72, out = c.toDataURL("image/jpeg", q); while (out.length > 46000 && q > 0.35) { q -= 0.1; out = c.toDataURL("image/jpeg", q); } resolve(out); };
      img.onerror = () => { URL.revokeObjectURL(src); reject(new Error("thumb")); };
      img.src = src;
    });
  }
  async function refreshTripThumbs() {
    if (state.demoMode || !state.authenticated || !apiUrlReady()) return;
    const owner = `${state.accessRole}:${state.accountUsername}`;
    if (refreshTripThumbs.pending === owner || (refreshTripThumbs.owner === owner && Date.now() - refreshTripThumbs.loadedAt < 300000)) return;
    refreshTripThumbs.pending = owner;
    try { const map = await api("getTripThumbs", {});
      if (!state.authenticated || owner !== `${state.accessRole}:${state.accountUsername}`) return;
      refreshTripThumbs.owner = owner; refreshTripThumbs.loadedAt = Date.now(); if (!map || typeof map !== "object") return; thumbMem = map; try { localStorage.setItem(thumbKey, JSON.stringify(map)); } catch {}
      document.querySelectorAll("[data-cover-trip]").forEach((box) => { const t = map[box.dataset.coverTrip]; const img = box.querySelector("img"); if (t && img && img.getAttribute("src") !== t) { img.dataset.mtTry = "0"; img.src = t; } }); } catch {}
    finally { if (refreshTripThumbs.pending === owner) refreshTripThumbs.pending = ""; }
  }
  // Trip thumbnails are requested only after an authenticated trip library is shown.
  function tripPhotoUrl(value, size = 1600) {
    const url = String(value || "").trim();
    const drivePath = url.match(/drive\.google\.com\/file\/d\/([A-Za-z0-9_-]+)/i);
    const driveQuery = url.match(/[?&]id=([A-Za-z0-9_-]+)/i);
    const id = drivePath ? drivePath[1] : (driveQuery ? driveQuery[1] : "");
    return id ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w${size}` : url;
  }
  function expenseTotalsByTraveller() {
    const totals = new Map();
    state.data.expenses.forEach((expense) => {
      const name = String(expense.paidBy || "Not specified").trim() || "Not specified";
      const key = name.toLowerCase();
      if (!totals.has(key)) totals.set(key, { name, total: 0, count: 0 });
      const row = totals.get(key);
      row.total += Number(expense.amount || 0);
      row.count += 1;
    });
    return [...totals.values()].filter((row) => row.total > 0).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));
  }

  function showAccountHub(role, accountLabel) {
    state.authenticated = true; state.accessRole = role; state.demoMode = Boolean(state.demoMode);
    $("#accessScreen").classList.add("hidden"); $("#dashboard").classList.add("hidden"); $("#accountHub").classList.remove("hidden");
    $("#hubAccountLabel").textContent = accountLabel;
    updateDemoFeedbackBars();
    closeModal(); updateVersionLabels(); startIdleTimer();
  }

  const tripCacheKey = "mytrip_last_trip_v2";
  function cacheTripBundle(data, meta) {
    try { const bundle = { ...data, permissions: data.permissions || state.permissions, accessRole: data.accessRole || state.accessRole }; if (cacheOwner()) sessionStorage.setItem(tripCacheKey, JSON.stringify({ savedAt: Date.now(), owner: cacheOwner(), meta, data: bundle })); } catch {}
  }
  function readCachedTrip(tripId) {
    try {
      const cached = JSON.parse(sessionStorage.getItem(tripCacheKey) || "null");
      if (!cacheOwner() || cached?.owner !== cacheOwner() || !cached.data?.trip) return null;
      if (tripId && String(cached.data.trip.tripId) !== String(tripId)) return null;
      return cached;
    } catch { return null; }
  }

  async function openTrip(data, pin, demoMode, name, roleOverride, travellerId = "", loginMode = "trip", stillCurrent = null) {
    await window.ensureMyTripStyles?.();
    if (stillCurrent && !stillCurrent()) return false;
    if (!data || !data.trip) throw new Error("This trip could not be opened. Please pick it again from the list.");
    if (loginMode === "shared") state.accountUsername = "";
    state.cashLedgerAvailable = data.cashBorrowing === true;
    state.settlementDataFresh = data._settlementSnapshotCached !== true;
    state.data = normalize(clone(data)); state.pin = pin; state.demoMode = demoMode;
    state.expenseView = "expenses"; state.expenseSort = "newest"; state.expenseRenderLimit = 25; state.expenseFilters = {}; state.expenseTravellerFilter = ""; state.expenseSharingFilter = "any";
    state.accessRole = roleOverride || data.accessRole || "traveller";
    state.currentUser = name || (state.accessRole === "administrator" ? ((data.trip && data.trip.createdBy) || "Administrator") : "Traveller");
    state.travellerId = travellerId; state.loginMode = loginMode;
    if (!state.accountUsername) state.accountUsername = travellerId || (state.accessRole === "administrator" ? "administrator" : "shared");
    state.authenticated = true;
    state.permissions = data.permissions || {};
    state.plan = data.plan === "pro" ? "pro" : "free";
    state.planSource = data.planSource || "free";
    state.ratingStatus = data.ratingStatus || {};
    state.proEnforced = data.proEnforced === true; renderPlanPill();
    if (!demoMode) saveOfflineTripCache({ data, name, roleOverride, travellerId, loginMode });
    const openedAt = Date.now(); state.sectionLoadedAt = { overview: openedAt, itinerary: openedAt, experiences: openedAt, photos: openedAt, places: openedAt, expenses: openedAt, people: openedAt, checklist: openedAt, print: openedAt };
    $("#accessScreen").classList.add("hidden"); $("#accountHub").classList.add("hidden"); $("#dashboard").classList.remove("hidden");
    updateDemoFeedbackBars();
    loadStickyNotes(); setStickyControlsVisible(true); applyPrintPlanSettings(); applyTextScale(); startIdleTimer();
    setTab("overview"); hydrateShell(); updatePrintArea();
    migrateCompletedStickyNotes();
  }

  function hydrateShell() {
    const { trip } = state.data, members = visibleTripMembers();
    $("#tripTitle").textContent = trip.name || trip.destination || "Current trip";
    $("#tripMeta").textContent = `${displayDate(trip.startDate, { day: "numeric", month: "short" })}–${displayDate(trip.endDate, { day: "numeric", month: "short", year: "numeric" })} · ${nights()} nights${canViewTravellers() ? ` · ${members.length} travellers` : ""}`;
    $("#tripIdChip").innerHTML = `<small>TRIP ID</small><strong>${esc(trip.tripId)}</strong>`;
    const enabled = trip.enabled !== false && String(trip.enabled).toUpperCase() !== "FALSE";
    $("#tripStatus").textContent = enabled ? ({ preparation: "Upcoming", active: "During trip", completed: "Completed" }[tripOverviewStage(localDateKey())]) : "Access disabled";
    $("#tripStatus").title = enabled ? "Trip access is enabled" : "Trip access is disabled";
    $("#tripStatus").classList.toggle("disabled", !enabled);
    $("#tripStatusButton").textContent = enabled ? "Disable trip" : "Enable trip";
    $("#sideTripName").textContent = trip.name; $("#sideTripDates").textContent = `${displayDate(trip.startDate, { day: "numeric", month: "short" })}–${displayDate(trip.endDate, { day: "numeric", month: "short", year: "numeric" })}`; $("#sideTripCode").textContent = `TRIP ID · ${trip.tripId}`;
    $("#currentUser").textContent = state.currentUser;
    const sideAvatar = $(".sidebar .user > span");
    if (sideAvatar) sideAvatar.innerHTML = avatarSlot({ name: state.currentUser, travellerId: state.travellerId, isAdmin: isAdmin() });
    $("#currentRoleLabel").textContent = isAdmin() ? "Global Administrator" : (state.travellerId ? `Traveller ID: ${state.travellerId}` : "Shared trip access");
    $("#accessBadge").textContent = isAdmin() ? "ADMINISTRATOR" : (state.travellerId ? `TRAVELLER · ${state.travellerId}` : "TRAVELLER");
    $("#accessBadge").classList.toggle("traveller", !isAdmin());
    $("#inviteButton").classList.toggle("hidden", !isAdmin());
    $("#allTripsButton").classList.toggle("hidden", !isAdmin() && !state.travellerId);
    $("#allTripsButton").textContent = isAdmin() ? "◆ All trips" : "♙ My trips";
    $("#editTripButton").classList.toggle("hidden", !isAdmin());
    $("#tripPhotoButton").classList.toggle("hidden", !isAdmin());
    $("#tripStatusButton").classList.toggle("hidden", !isAdmin());
    $("#deleteTripButton").classList.toggle("hidden", !isAdmin());
    const tabAccess = {
      itinerary: canViewItinerary(),
      experiences: canViewExperiences(),
      photos: true,
      places: canViewPlaces(),
      expenses: canViewExpenses(),
      people: canViewTravellers(),
      print: canPrintReports()
    };
    Object.entries(tabAccess).forEach(([tab, allowed]) => {
      const button = $(`[data-tab="${tab}"]`);
      if (button) button.classList.toggle("hidden", !allowed);
    });
    if (tabAccess[state.tab] === false) state.tab = "overview";
    updateVersionLabels();
    $("#topAvatars").innerHTML = canViewTravellers() ? members.slice(0, 3).map((member) => `<span title="${esc(member.name)}">${avatarSlot(member)}</span>`).join("") + (members.length > 3 ? `<span>+${members.length - 3}</span>` : "") : "";
  }

  function setTab(tab) {
    const allowed = { itinerary: canViewItinerary(), documents: canViewItinerary(), experiences: canViewExperiences(), photos: true, places: canViewPlaces(), expenses: canViewExpenses(), people: canViewTravellers(), print: canPrintReports() };
    if (allowed[tab] === false) return toast("This feature is hidden for your Traveller ID by the Administrator", true);
    state.tab = tab; persistSession(true); try { (document.scrollingElement || document.documentElement).scrollTo({ top: 0, behavior: "instant" in document.documentElement.style ? "instant" : "auto" }); } catch { try { window.scrollTo(0, 0); } catch {} } $("#crumbLabel").textContent = labels[tab];
    $$('[data-tab]').forEach((button) => {
      const active = button.dataset.tab === tab;
      button.classList.toggle("active", active);
      if (active) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
    });
    render(); window.scrollTo({ top: 0, behavior: "auto" }); if (tab === "documents") loadTripDocuments(); else loadTripSection(tab);
  }

  function heading(kicker, title, action = "", add = "") { return `<div class="view-head"><div><span class="kicker">${kicker}</span><h2>${title}</h2><p>${action}</p></div>${add && canAdd(add) ? `<button class="primary" data-add="${add}">＋ Add ${add}</button>` : ""}</div>`; }
  function panelHead(kicker, title, tab) { return `<div class="panel-head"><div><span class="kicker">${kicker}</span><h2>${title}</h2></div>${tab ? `<button data-go="${tab}">View all →</button>` : ""}</div>`; }
  function accessNotice() {
    const personal = Boolean(state.travellerId);
    const travellerMessage = personal ? "Only the trip features enabled for this Traveller ID appear in the menu. Hidden data is not downloaded." : "Shared trip access uses the common feature set for this trip.";
    const accountActions = isAdmin() ? `<button data-all-trips>All trips</button><button data-announcement>Announcement</button><button data-security>Security</button>` : personal ? `<button data-my-trips>My trips</button>` : "";
    return `<section class="journey-access" aria-label="Account access"><span><i aria-hidden="true">${isAdmin() ? "◆" : "♙"}</i><b>${isAdmin() ? "Administrator" : personal ? esc(state.currentUser) : "Shared access"}</b><small>${isAdmin() ? "Full access" : personal ? esc(state.travellerId) : "Trip permissions apply"}</small></span><div><button class="quick-find-trigger" data-open-quick-find type="button" aria-haspopup="dialog" aria-controls="quickFindLayer">⌕ Quick Find <kbd>⌘K</kbd></button><details class="journey-account-tools"><summary>Account tools</summary><div><p>${isAdmin() ? "Manage access, announcements and security across your trips." : travellerMessage}</p>${accountActions}${isAdmin() ? '<button type="button" data-bill-settings>Expense layout</button><button type="button" data-testing-tab>Testing tab</button>' : ""}<small>FE v${frontendVersion} · BE ${backendVersion ? `v${esc(backendVersion)}` : "—"}</small></div></details></div></section>`;
  }

  function tripSettingOn(value) { return value === true || String(value || "").toUpperCase() === "TRUE"; }
  function activeTripAnnouncement(trip) {
    if (!tripSettingOn(trip.announcementEnabled) || !String(trip.announcementText || "").trim()) return "";
    const today = localDateKey();
    if (trip.announcementStart && today < String(trip.announcementStart).slice(0, 10)) return "";
    if (trip.announcementEnd && today > String(trip.announcementEnd).slice(0, 10)) return "";
    return String(trip.announcementText).trim();
  }
  function ratingTickerText() {
    const status = state.ratingStatus || {};
    if (!state.travellerId || !status.required || !status.completed || status.rated) return "";
    if (status.downgraded) return "Action required: your complimentary Pro access was downgraded. Rate this trip now; it will be restored when all overdue trip ratings are complete.";
    const deadline = status.deadline ? displayDate(status.deadline, { day: "numeric", month: "short", year: "numeric" }) : "the deadline";
    const due = Number(status.daysRemaining) === 0 ? "due today" : `${Number(status.daysRemaining)} day${Number(status.daysRemaining) === 1 ? "" : "s"} left`;
    if (status.overdue) return status.complimentaryPlan ? "Rating overdue: rate this completed trip now to keep or restore complimentary Pro access." : "Rating overdue: please rate this completed trip now.";
    return status.complimentaryPlan ? `Please rate MyTrip by ${deadline} (${due}) to keep complimentary Pro access.` : `Please rate MyTrip by ${deadline} (${due}). Your feedback helps improve the dashboard.`;
  }
  function tripAnnouncementTicker() {
    if (!state.data || !state.data.trip) return "";
    const trip = state.data.trip;
    const custom = activeTripAnnouncement(trip);
    const rating = ratingTickerText();
    if (!custom && !rating) return "";
    const style = rating ? "warning" : (["warning", "info", "success"].includes(String(trip.announcementStyle || "").toLowerCase()) ? String(trip.announcementStyle).toLowerCase() : "warning");
    const speed = ["slow", "normal", "fast"].includes(String(trip.announcementSpeed || "").toLowerCase()) ? String(trip.announcementSpeed).toLowerCase() : "normal";
    const content = [esc(custom), rating && `<b>Rating reminder</b> · ${esc(rating)}`].filter(Boolean).join(" ◆ ");
    const seconds = Math.max(12, (custom.length + rating.length + 12) / ({slow:4, normal:6, fast:9}[speed]));
    return `<section class="ex-notice ${style}" aria-label="Trip announcement">
      <strong class="notice-label"><svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round" stroke-linecap="round"><path d="M3 9h5l11-5v15L8 14H3zM8 9v5m-3 0 2 6h3l-2-6m14-4v3"/></svg><span>${state.demoMode ? "Demo notice" : "Trip notice"}</span></strong>
      <div class="notice-window" id="tripNoticeText" role="status"><div class="notice-strip" style="--travel-time:${seconds}s"><span>${content}</span><span aria-hidden="true">${content}</span></div></div>
      <div class="ex-notice-actions">${rating ? '<button type="button" data-go="help">Rate now</button>' : ""}${isAdmin() && custom ? '<button type="button" data-announcement aria-label="Edit notice">Edit<span>&nbsp;notice</span></button>' : ""}
        <button type="button" data-notice-toggle aria-controls="tripNoticeText" aria-label="Pause and read full notice" title="Pause and read full notice"></button>
      </div>
    </section>`;
  }

  // Keep the moving strip outside the changing view. Switching tabs, refreshing
  // a list or updating the clock must not restart the message or lose a pause.
  let lastNotice = "", lastNoticeTrip = "";
  function updateTripNotice() {
    const host = $("#tripNoticeBoard");
    if (!host || $("#dashboard").classList.contains("hidden")) return;
    const markup = tripAnnouncementTicker(), tripId = state.data?.trip?.tripId || "";
    if (lastNoticeTrip === tripId && lastNotice === markup) return;
    host.innerHTML = markup;
    host.hidden = !markup;
    lastNoticeTrip = tripId;
    lastNotice = markup;
  }

  function handleNoticeClick(event) {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-announcement")) return showTripAnnouncementSettings();
    if (button.dataset.go === "help") return setTab("help");
    if (!button.hasAttribute("data-notice-toggle")) return;
    const paused = button.closest(".ex-notice").classList.toggle("reading");
    button.title = paused ? "Resume scrolling" : "Pause and read full notice";
    button.setAttribute("aria-label", button.title);
  }

  function quickFindEntries() {
    if (!state.data) return [];
    const entries = [];
    const add = (target, icon, category, title, detail = "", keywords = "", recordId = "") => entries.push({ target, icon, category, title: String(title || category), detail: String(detail || ""), keywords: String(keywords || ""), recordId: String(recordId ?? "") });
    const pages = [
      ["overview", "⌂", "PAGE", "Today", "Today’s Journey and trip summary", true],
      ["itinerary", "▦", "PAGE", "Plan", `${state.data.itinerary.length} plans`, canViewItinerary()],
      ["experiences", "✍", "PAGE", "Experiences", `${state.data.experiences.length} diary entries`, canViewExperiences()],
      ["photos", "▣", "PAGE", "Trip Photos", `${state.data.photos.length} memories`, true],
      ["places", "⌖", "PAGE", "Places & Map", `${state.data.places.length} saved places`, canViewPlaces()],
      ["expenses", "₹", "PAGE", "Money", `${state.data.expenses.length} payments`, canViewExpenses()],
      ["people", "♙", "PAGE", "Travellers", `${state.data.members.length} trip members`, canViewTravellers()],
      ["checklist", "☑", "PAGE", "Checklist", "Packing, tasks and reminders", true],
      ["documents", "▤", "PAGE", "Document vault", "Tickets and trip files", canViewItinerary()],
      ["print", "▤", "PAGE", "Print & Export", "Trip reports and PDF", canPrintReports()],
      ["sticky", "✦", "UTILITY", "Sticky notes", `${stickyNotes.filter((note) => !note.completed).length} active`, true]
    ];
    const aliases = {overview:"overview dashboard",itinerary:"itinerary schedule",expenses:"expenses bills spending settlement",documents:"tickets booking files",checklist:"packing tasks"};
    pages.filter((item) => item[5]).forEach((item) => add(item[0], item[1], item[2], item[3], item[4], item[3] + " " + (aliases[item[0]] || "")));
    if (canViewItinerary()) state.data.itinerary.forEach((item) => add("itinerary", "▦", "ITINERARY", item.title || "Trip plan", `${displayDate(item.date, { day: "numeric", month: "short" })}${item.time ? ` · ${displayTime(item.time)}` : ""}${item.place ? ` · ${item.place}` : ""}`, `${item.place || ""} ${item.notes || ""} ${item.date || ""}`, item.id));
    if (canViewPlaces()) state.data.places.forEach((item) => add("places", "⌖", "PLACE", item.name || "Saved place", [item.area, item.category, item.plannedDay].filter(Boolean).join(" · "), `${item.area || ""} ${item.category || ""} ${item.plannedDay || ""}`, item.id));
    if (canViewExperiences()) state.data.experiences.forEach((item) => add("experiences", "✍", "EXPERIENCE", item.place || "Trip memory", `${displayDate(item.date, { day: "numeric", month: "short" })} · ${item.writer || "Trip member"}`, `${item.note || ""} ${item.writer || ""} ${item.date || ""}`, item.id));
    state.data.photos.forEach((item) => add("photos", "▣", "PHOTO", item.caption || "Trip photo", `${item.uploadedBy || "Trip member"}${item.createdAt ? ` · ${displayDate(String(item.createdAt).slice(0, 10), { day: "numeric", month: "short" })}` : ""}`, `${item.uploadedBy || ""} ${item.createdAt || ""}`, item.id));
    if (canViewExpenses()) state.data.expenses.forEach((item) => add("expenses", "₹", "EXPENSE", item.label || "Trip payment", `${money.format(item.amount || 0)} · ${item.paidBy || "Not specified"} · ${displayDate(item.date, { day: "numeric", month: "short" })}`, `${item.category || ""} ${item.paidBy || ""} ${item.notes || ""} ${item.date || ""} ${item.amount ?? ""}`, item.id));
    if (canViewTravellers()) state.data.members.forEach((item) => add("people", "♙", "TRAVELLER", item.name || "Trip member", `${item.role || "Traveller"}${item.travellerId ? ` · ${item.travellerId}` : ""}`, `${item.travellerId || ""} ${item.role || ""}`, item.id));
    (state.data.checklist || []).forEach(item => add("checklist", "☑", "CHECKLIST", item.text || "Trip task", item.assignee || "Everyone", `${item.day || ""} ${item.text || ""}`, item.id));
    if (canViewItinerary()) (state.data.documents || []).forEach(item => add("documents", "▤", "DOCUMENT", item.name || "Trip document", item.category || "Other", item.description || "", item.id));
    stickyNotes.filter((note) => !note.completed).forEach((item) => add("sticky", "✦", item.type.toUpperCase(), item.title, stickyDueText(item), item.body));
    return entries;
  }

  function renderQuickFindResults() {
    const input = $("#quickFindInput"), results = $("#quickFindResults"), counter = $("#quickFindCount");
    if (!input || !results || !counter) return;
    const query = input.value.trim().toLowerCase();
    const terms = query.split(/\s+/).filter(Boolean);
    quickFindVisibleResults = quickFindEntries()
      .filter((item) => !terms.length || terms.every((term) => `${item.title} ${item.detail} ${item.category} ${item.keywords}`.toLowerCase().includes(term)))
      .sort((a, b) => {
        if (!query) return (a.category === "PAGE" ? 0 : 1) - (b.category === "PAGE" ? 0 : 1);
        const score = (item) => item.title.toLowerCase().startsWith(query) ? 0 : (item.title.toLowerCase().includes(query) ? 1 : (item.category.toLowerCase().includes(query) ? 2 : 3));
        return score(a) - score(b) || a.title.localeCompare(b.title);
      }).slice(0, 14);
    counter.textContent = query ? `${quickFindVisibleResults.length} ${quickFindVisibleResults.length === 1 ? "result" : "results"}` : "Suggested destinations";
    results.innerHTML = quickFindVisibleResults.map((item, index) => `<button data-quick-find-index="${index}" type="button"><i class="target-${esc(item.target)}">${esc(item.icon)}</i><span><small>${esc(item.category)}</small><b>${esc(item.title)}</b><em>${esc(item.detail)}</em></span><strong>Open →</strong></button>`).join("") || `<div class="quick-find-empty"><i>⌕</i><b>No permitted result found</b><p>Try a traveller name, place, expense, date or itinerary title.</p></div>`;
  }

  function openQuickFind() {
    if (!state.data || $("#dashboard").classList.contains("hidden")) return;
    $("#quickFindInput").value = "";
    renderQuickFindResults();
    $("#quickFindLayer").classList.remove("hidden");
    document.body.classList.add("overlay-open");
    requestAnimationFrame(() => $("#quickFindInput").focus());
  }

  function closeQuickFind() {
    $("#quickFindLayer").classList.add("hidden");
    if ($("#modal").classList.contains("hidden")) document.body.classList.remove("overlay-open");
  }

  function openQuickFindResult(index) {
    const item = quickFindVisibleResults[Number(index)];
    if (!item) return;
    closeQuickFind();
    if (item.target === "sticky") return openStickyPanel();
    if (item.target === "expenses" && item.category === "EXPENSE" && item.recordId) {
      if (!canViewExpenses()) return toast("Expense access is not available", true);
      if (!state.data?.expenses?.some(expense => String(expense.id) === item.recordId)) return toast("Expense not found", true);
      return showExpenseDetails(item.recordId);
    }
    if (item.recordId) {
      if (item.target === "itinerary") {
        const plan = state.data.itinerary.find(row => String(row.id) === item.recordId);
        if (plan) state.planDayFilter = plan.date || "";
      }
      if (item.target === "experiences") state.experienceTypeFilter = "all";
      if (item.target === "checklist") state.ckFilter = "all";
    }
    setTab(item.target);
    if (item.recordId) {
      const trip = state.data?.trip?.tripId;
      requestAnimationFrame(() => {
        if (state.tab !== item.target || state.data?.trip?.tripId !== trip) return;
        const record = [...document.querySelectorAll("#view [data-find-record]")].find(el => el.dataset.findRecord === item.recordId);
        if (!record) return;
        document.querySelectorAll(".quick-find-hit").forEach(el => el.classList.remove("quick-find-hit"));
        record.classList.add("quick-find-hit");
        record.tabIndex = -1;
        record.focus({ preventScroll: true });
        record.scrollIntoView?.({ block: "center", behavior: "auto" });
      });
    }
  }

  function localDateKey(date = new Date()) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  function dateAtNoon(value) {
    return /^\d{4}-\d{2}-\d{2}$/.test(String(value || "")) ? new Date(`${value}T12:00:00`) : null;
  }

  function daysBetween(from, to) {
    const start = dateAtNoon(from), end = dateAtNoon(to);
    return start && end ? Math.round((end - start) / 86400000) : 0;
  }

  function tripOverviewStage(today) {
    const start = String(state.data.trip.startDate || "");
    const end = String(state.data.trip.endDate || "");
    if (!dateAtNoon(start) || !dateAtNoon(end)) return "active";
    if (today < start) return "preparation";
    if (today > end) return "completed";
    return "active";
  }

  function itineraryTimeMinutes(value) {
    const match = String(value || "").match(/^(\d{1,2}):(\d{2})/);
    return match ? Number(match[1]) * 60 + Number(match[2]) : 0;
  }

  function importantStickyForToday(today) {
    return stickyNotes
      .filter((note) => !note.completed)
      .sort((a, b) => {
        const aRank = a.dueDate ? (a.dueDate <= today ? 0 : 1) : 2;
        const bRank = b.dueDate ? (b.dueDate <= today ? 0 : 1) : 2;
        return aRank - bRank || String(a.dueDate || "9999-12-31").localeCompare(String(b.dueDate || "9999-12-31")) || Number(b.pinned) - Number(a.pinned);
      })[0] || null;
  }

  function journeyCountdown(mins) {
    if (!(mins > 0)) return "NOW";
    const h = Math.floor(mins / 60), m = mins % 60;
    return `IN ${h ? `${h}H ` : ""}${m}M`;
  }

  /* v4.50.0 polish: greeting strip — one glance answer to "where are we, what's next, what did we spend" */
  function greetingStrip() {
    try {
      const t = state.data.trip || {}; const today = localDateKey(); const hr = new Date().getHours();
      const hi = hr < 12 ? "Good morning" : hr < 17 ? "Good afternoon" : "Good evening";
      const who = String(state.currentUser || "").split(/\s+/)[0];
      const s = String(t.startDate || "").slice(0, 10), e = String(t.endDate || "").slice(0, 10);
      let when = "";
      if (s && e) { const d0 = new Date(s + "T00:00"), d1 = new Date(e + "T00:00"), dt = new Date(today + "T00:00"); const total = Math.round((d1 - d0) / 864e5) + 1, n = Math.round((dt - d0) / 864e5) + 1;
        when = n < 1 ? `${Math.round((d0 - dt) / 864e5)} day${Math.round((d0 - dt) / 864e5) === 1 ? "" : "s"} to go` : n > total ? "Trip completed" : `Day ${n} of ${total}`; }
      const nowT = new Date().toTimeString().slice(0, 5);
      const next = canViewItinerary() ? [...state.data.itinerary].filter((x) => `${x.date}${x.time || "99"}` >= `${today}${nowT}` && String(x.status || "").toLowerCase() !== "done").sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`))[0] : null;
      const spentToday = canViewExpenses() ? state.data.expenses.filter((x) => String(x.date || "").slice(0, 10) === today).reduce((a, x) => a + Number(x.amount || 0), 0) : 0;
      const nextTxt = next ? `<button type="button" class="gs-chip" data-go="itinerary"><i>›</i><b>Next</b> ${esc(next.time || "")} ${esc(next.title || "")}${next.date !== today ? ` · ${esc(displayDate(next.date, { day: "numeric", month: "short" }))}` : ""}</button>` : "";
      const spentTxt = canViewExpenses() ? `<button type="button" class="gs-chip" data-go="expenses"><i>₹</i><b>Today</b> ${money.format(Math.round(spentToday))}</button>` : "";
      return `<section class="ex-trip-heading"><div class="ex-trip-heading-copy"><h1>${esc(t.name || "Trip overview")}</h1><p>${esc(t.destination || "")} · ${displayDate(t.startDate,{day:"numeric",month:"short"})}–${displayDate(t.endDate,{day:"numeric",month:"short",year:"numeric"})} · ${esc(when)}</p><span class="ex-mobile-trip-stage" style="display:none">${esc(when || t.destination || "Trip overview")}</span></div><button type="button" class="gs-chip gs-share" data-share-day aria-label="Share day"><i aria-hidden="true">↗</i><span>Share day</span></button></section>`;
    } catch (error) { return ""; }
  }
  document.addEventListener("click", (e) => { const g = e.target.closest(".gs-chip[data-go]"); if (!g) return; e.preventDefault(); setTab(g.dataset.go); }, true);
  function renderJourneyStage(today) {
    const trip = state.data.trip;
    const stage = tripOverviewStage(today);
    const itinerary = [...state.data.itinerary].sort((a, b) => `${a.date || ""}${a.time || ""}`.localeCompare(`${b.date || ""}${b.time || ""}`));
    const activeSticky = stickyHiddenForMe() ? [] : stickyNotes.filter((note) => !note.completed);
    const reminder = stickyHiddenForMe() ? null : importantStickyForToday(today);
    const destination = esc(trip.destination || trip.name || "your destination");
    if (stage === "preparation") {
      const daysToGo = Math.max(0, daysBetween(today, trip.startDate));
      const plannedDays = new Set(itinerary.map((item) => item.date).filter(Boolean)).size;
      const placesPlanned = state.data.places.filter((place) => String(place.plannedDay || "").toLowerCase() !== "unplanned").length;
      return `<section class="journey-stage preparation"><div class="journey-stage-hero${heroCover().cls}"${heroCover().style}>${heroCover().img}<div><span class="journey-stage-kicker">◇ TRIP PREPARATION</span><h2>${daysToGo === 1 ? "Tomorrow is the journey" : `${daysToGo} days to go`}</h2><p><b>${displayDate(trip.startDate, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</b> · ${destination}</p></div><span class="journey-stage-badge">GET READY</span></div><div class="journey-prep-grid">${canViewItinerary() ? `<article><i>▦</i><small>PLANNED DAYS</small><strong>${plannedDays}</strong><span>${itinerary.length} itinerary entries</span></article>` : ""}${canViewPlaces() ? `<article><i>⌖</i><small>PLACES READY</small><strong>${placesPlanned}</strong><span>${state.data.places.length} places saved</span></article>` : ""}<article><i>📌</i><small>ACTIVE REMINDERS</small><strong>${activeSticky.length}</strong><span>${reminder ? esc(reminder.title) : "Nothing needs attention"}</span></article><article><i>▧</i><small>TRIP PHOTOS</small><strong>${state.data.photos.length}</strong><span>Gallery ready for memories</span></article></div></section>`;
    }

    if (stage === "completed") {
      const daysSince = Math.max(0, daysBetween(trip.endDate, today));
      const completedCopy = daysSince === 0 ? "Completed today" : (daysSince === 1 ? "Completed yesterday" : `Completed ${daysSince} days ago`);
      return `<section class="journey-stage completed"><div class="journey-stage-hero${heroCover().cls}"${heroCover().style}>${heroCover().img}<div><h2>Trip completed</h2><p><b>${completedCopy}</b> · ${destination}</p></div></div><div class="journey-prep-grid">${canViewExpenses() ? `<article><i>₹</i><small>TOTAL SPENDING</small><strong>${money.format(spent())}</strong><span>${state.data.expenses.length} expense entries</span></article>` : ""}${canViewExperiences() ? `<article><i>✍</i><small>EXPERIENCES</small><strong>${state.data.experiences.length}</strong><span>Diary memories recorded</span></article>` : ""}<article><i>▧</i><small>TRIP PHOTOS</small><strong>${state.data.photos.length}</strong><span>Photos in the gallery</span></article>${canViewPlaces() ? `<article><i>⌖</i><small>PLACES SAVED</small><strong>${state.data.places.length}</strong><span>Saved trip places</span></article>` : ""}</div></section>`;
    }

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const todayItems = itinerary.filter((item) => item.date === today);
    const remainingItems = todayItems.filter((item) => !item.time || itineraryTimeMinutes(item.time) >= nowMinutes);
    const visibleItems = (remainingItems.length ? remainingItems : todayItems.slice(-1)).slice(0, 4);
    const next = remainingItems[0] || null;
    const tripDay = Math.max(1, daysBetween(trip.startDate, today) + 1);
    const totalDays = Math.max(1, daysBetween(trip.startDate, trip.endDate) + 1);
    const todayExpenses = canViewExpenses() ? state.data.expenses.filter((item) => item.date === today) : [];
    const todaySpent = todayExpenses.reduce((sum, item) => sum + Number(item.amount || 0), 0);
    const journeyList = visibleItems.map((item) => `<article class="journey-plan-item ${next && item.id === next.id ? "next" : ""}"><time>${item.time ? esc(displayTime(item.time)) : "Any time"}</time><div><b>${stopTitleButton(item,item.title || "Trip plan")}</b><span>${item.place ? `⌖ ${esc(item.place)}` : "Place not added"}</span></div>${item.place ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.place)}" target="_blank" rel="noreferrer">Navigate ↗</a>` : ""}</article>`).join("");
    const reminderCard = reminder ? `<article class="journey-reminder"><small>${esc(reminder.type)} · ${esc(stickyDueText(reminder))}</small><b>${esc(reminder.title)}</b><p>${esc(reminder.body || "No additional details")}</p><button data-open-sticky>Open sticky notes →</button></article>` : `<article class="journey-reminder clear"><small>REMINDERS</small><b>Nothing urgent</b><p>No active sticky note needs attention right now.</p>${canWriteStickyNotes() ? `<button data-open-sticky>Add a reminder →</button>` : ""}</article>`;
    return `<section class="journey-stage active"><div class="journey-stage-hero${heroCover().cls}"${heroCover().style}>${heroCover().img}<div><span class="journey-stage-kicker">◆ DAY ${tripDay} OF ${totalDays}</span><h2>Today’s Journey</h2><p><b>${displayDate(today, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</b> · ${destination}</p></div><span class="journey-stage-badge">LIVE TODAY</span></div><div class="journey-live-grid"><div class="journey-main"><header><div><small>${next ? `UP NEXT${next.time ? ` · ${journeyCountdown(itineraryTimeMinutes(next.time) - nowMinutes)}` : ""}` : (todayItems.length ? "TODAY’S PLAN" : "OPEN DAY")}</small><h3>${next ? stopTitleButton(next,next.title || "Next plan") : (todayItems.length ? "Today’s scheduled plans are complete" : "No itinerary planned for today")}</h3><p>${next ? `${next.time ? `${esc(displayTime(next.time))} · ` : ""}${next.place ? `⌖ ${esc(next.place)}` : "Location not added"}` : "Use this free time for a spontaneous discovery or add a plan."}</p></div>${next && next.place ? `<a class="journey-navigate" href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(next.place)}" target="_blank" rel="noreferrer">⌖ Navigate</a>` : ""}</header><div class="journey-plan-list">${journeyList || `<div class="journey-empty"><i>☀</i><b>Make today memorable</b><span>Add a plan, visit a saved place, or record an experience.</span></div>`}</div></div><aside class="journey-side">${canViewExpenses() ? `<article class="journey-metric"><small>TODAY’S SPENDING</small><strong>${money.format(todaySpent)}</strong><span>${todayExpenses.length} ${todayExpenses.length === 1 ? "payment" : "payments"} recorded</span></article>` : ""}${reminderCard}</aside></div></section>`;
  }

  function mtIsPhone() { return window.matchMedia("(max-width: 760px)").matches; }
  function mtTodayBlock(today, sorted) {
    const nowHM = new Date().toTimeString().slice(0, 5);
    const todays = sorted.filter((item) => String(item.date || "") === today);
    const open = todays.filter((item) => String(item.status || "") !== "Done");
    const nextIdx = open.findIndex((item) => !item.time || String(item.time) >= nowHM);
    const list = (nextIdx > 0 ? open.slice(nextIdx - 1) : open).slice(0, 3);
    const doneCount = todays.length - open.length;
    const canEdit = canViewItinerary() && (isAdmin() || canAdd("plan"));
    const rows = list.map((item, k) => {
      const tag = nextIdx >= 0 && item === open[nextIdx] ? "NEXT" : (nextIdx > 0 && k === 0 ? "NOW" : "");
      return `<div class="mt-today-row${tag === "NEXT" ? " is-next" : ""}">${canEdit ? `<button type="button" class="mt-today-tick" data-mt-done="${esc(item.id)}" aria-label="Mark done">✓</button>` : ""}<span class="mt-today-time">${item.time ? esc(displayTime(item.time)) : "Any time"}</span><span class="mt-today-what"><b>${stopTitleButton(item,item.title)}</b>${item.place ? `<small>${esc(item.place)}</small>` : ""}</span>${tag ? `<em>${tag}</em>` : ""}</div>`;
    }).join("");
    const plan = canViewItinerary() ? `<div class="mt-today-plan"><div class="mt-today-head"><span>TODAY'S PLAN</span><button type="button" data-go="itinerary">All →</button></div>${rows || `<p class="mt-today-empty">${todays.length ? "All done for today ✓" : "Nothing planned today"}</p>`}${doneCount ? `<p class="mt-today-meta">${doneCount} of ${todays.length} done</p>` : ""}</div>` : "";
    const spendToday = state.data.expenses.filter((e) => String(e.date || "") === today).reduce((s, e) => s + Number(e.amount || 0), 0);
    const spend = canViewExpenses() ? `<button type="button" class="mt-today-spend" data-go="expenses"><span>SPENT TODAY</span><b>${money.format(spendToday)}</b><small>Trip total ${money.format(spent())}</small></button>` : "";
    const notes = (typeof stickyNotes !== "undefined" ? stickyNotes : []).filter((n) => !n.completed).length;
    const chip = notes ? `<button type="button" class="mt-today-chip" data-mt-sticky>📌 ${notes} note${notes > 1 ? "s" : ""}</button>` : "";
    const adds = `${canViewExpenses() && canAdd("expense") ? `<button type="button" class="mt-today-add primary" data-mt-add="expense">＋ Expense</button>` : ""}${canViewItinerary() && canAdd("plan") ? `<button type="button" class="mt-today-add" data-mt-add="plan">＋ Plan</button>` : ""}`;
    return `<section class="mt-today" aria-label="Today"><div class="mt-today-top"><div><span class="mt-today-kicker">${esc(displayDate(today, { weekday: "long", day: "numeric", month: "short" }))}</span><h2>Today</h2></div></div>${adds ? `<div class="mt-today-adds">${adds}</div>` : ""}${spend}${plan}</section>`;
  }
  document.addEventListener("click", (event) => {
    const add = event.target.closest("[data-mt-add]"); if (add) { showAddModal(add.dataset.mtAdd); return; }
    const done = event.target.closest("[data-mt-done]"); if (done) { done.disabled = true; done.closest(".mt-today-row")?.classList.add("leaving"); setTimeout(() => togglePlanDone(done.dataset.mtDone), 180); return; }
    if (event.target.closest("[data-mt-sticky]") && typeof openStickyPanel === "function") openStickyPanel();
  });
  let mtPhoneWas = mtIsPhone();
  let mtTabletWas = window.matchMedia("(min-width: 761px) and (max-width: 1100px)").matches;
  let responsiveRenderPending = false;
  function refreshResponsiveView() {
    if (!responsiveRenderPending || !state.data) return;
    if (!$("#modal").classList.contains("hidden") || state.expenseRowEditId || state.planRowEditId || state.planRowDeleteId || state.planAddDate || activeRequests > 0) return;
    responsiveRenderPending = false;
    if (["overview","expenses","itinerary"].includes(state.tab)) render();
  }
  addEventListener("resize", () => {
    const phone = mtIsPhone();
    const tablet = window.matchMedia("(min-width: 761px) and (max-width: 1100px)").matches;
    if (tablet !== mtTabletWas) { mtTabletWas = tablet; if (compactNavigationState === null) applyCompactNavigation(); }
    if (phone === mtPhoneWas) return;
    mtPhoneWas = phone;
    responsiveRenderPending = true;
    refreshResponsiveView();
  });
  /* Overview card: how much is still to settle and what has been paid back.
     Administrator always sees it (with a show/hide switch for travellers);
     travellers see it only when Settle up is shown to them. */
  function renderSettleStatusCard() {
    if (!canViewExpenses()) return "";
    const plan = settleUpPlan();
    if (state.settlementDataFresh === false) return `<section class="settle-status-card"><h3>Checking saved repayments…</h3><p>Current balances will appear after the saved payment history is refreshed.</p></section>`;
    if (!plan.total && !(state.data.settlements || []).length) return "";
    const shown = settleShown();
    if (!shown && !isAdmin()) return "";
    const forced = String((state.data.trip || {}).settleVisible).toUpperCase() === "TRUE";
    const pending = plan.transfers.reduce((sum, t) => sum + Number(t.amount || 0), 0);
    const done = (state.data.settlements || []).slice().sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const paidBack = done.reduce((sum, x) => sum + Number(x.amount || 0), 0);
    const settlementMoney = new Intl.NumberFormat("en-IN", { style: "currency", currency: config.DEFAULT_CURRENCY || "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const pendingList = plan.transfers.slice(0, 3).map((t) => `<li><b>${esc(t.from)}</b> pays <b>${esc(t.to)}</b><strong>${settlementMoney.format(t.amount)}</strong></li>`).join("");
    const doneList = done.slice(0, 2).map((x) => `<li class="done"><em>✓ SETTLED</em><b>${esc(x.fromPerson)}</b> → <b>${esc(x.toPerson)}</b><strong>${settlementMoney.format(x.amount)}</strong></li>`).join("");
    const visibility = !isAdmin() ? "" : forced
      ? `<div class="settle-status-vis"><span>👁 Shown to travellers</span><button type="button" data-settle-toggle="hide">Hide from travellers</button></div>`
      : shown
        ? `<div class="settle-status-vis"><span>👁 Shown to travellers (trip has ended)</span></div>`
        : `<div class="settle-status-vis off"><span>🙈 Hidden from travellers until the trip ends</span><button type="button" data-settle-toggle="show">Show to travellers</button></div>`;
    return `<section class="settle-status-card ${pending ? "pending" : "clear"}"><div class="settle-status-head"><div><h3>${pending ? `${settlementMoney.format(pending)} still to settle` : "All settled ✓"}</h3></div><button type="button" class="ghost-button" data-money-view="settle">Settle up</button></div><details class="mp-disclosure mp-settle-details"><summary>Payment details${isAdmin() ? " & visibility" : ""}</summary><div class="settle-status-nums"><div><small>STILL TO PAY</small><b>${settlementMoney.format(pending)}</b></div><div><small>PAID BACK</small><b>${settlementMoney.format(paidBack)}</b></div><div><small>SETTLEMENTS SAVED</small><b>${done.length}</b></div></div>${pendingList || doneList ? `<ul class="settle-status-list">${pendingList}${doneList}</ul>` : ""}${visibility}</details></section>`;
  }
  function simpleBudgetSummary(budget, total) {
    if (!canViewExpenses()) return "";
    const left = budget - total;
    const ratio = budget > 0 ? Math.max(0, Math.round(total / budget * 100)) : 0;
    return `<section class="sp-budget" aria-label="Trip budget summary"><header><h2>Trip money</h2><button type="button" data-go="expenses">Expenses →</button></header><div class="sp-budget-values"><div class="sp-budget-planned"><small>Budget</small><strong>${budget > 0 ? money.format(budget) : "Not set"}</strong></div><div class="sp-budget-spent"><small>Spent</small><strong>${money.format(total)}</strong></div><div class="${budget > 0 && left < 0 ? "sp-over" : "sp-left"}"><small>${budget > 0 && left < 0 ? "Over budget" : "Remaining"}</small><strong>${budget > 0 ? money.format(Math.abs(left)) : "—"}</strong></div></div>${budget > 0 ? `<div class="sp-progress${left < 0 ? " ex-over-progress" : ""}" role="progressbar" aria-label="Budget used" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,ratio)}" aria-valuetext="${ratio}% used"><i style="width:${Math.min(100,ratio)}%"></i></div><small class="sp-budget-caption">${ratio}% of budget used</small>` : ""}</section>`;
  }
  function renderOverview() {
    const budget = Number(state.data.trip.budget || 0), total = spent(), percent = budget ? Math.min(100, Math.round(total / budget * 100)) : 0;
    const today = localDateKey();
    const stage = tripOverviewStage(today);
    const sortedItinerary = [...state.data.itinerary].sort((a, b) =>
      String(a.date || "").localeCompare(String(b.date || "")) || itineraryTimeMinutes(a.time) - itineraryTimeMinutes(b.time));
    const upcoming = (stage === "completed" ? sortedItinerary.slice(-3) : sortedItinerary.filter((item) => String(item.date || "") >= today).slice(0, 3));
    const recentExpenses = newestExpenseEntries(state.data.expenses).slice(0, 4);
    const categoryTotals = canViewExpenses() ? Object.entries(state.data.expenses.reduce((totals, expense) => {
      const category = String(expense.category || "Other").trim() || "Other";
      totals[category] = (totals[category] || 0) + Number(expense.amount || 0);
      return totals;
    }, {})).map(([category, amount]) => ({ category, amount })).sort((a, b) => b.amount - a.amount) : [];
    const categoryMax = categoryTotals.length ? categoryTotals[0].amount : 0;
    const categoryRows = categoryTotals.slice(0, 5).map((item) => `<div class="overview-category-row"><span><b>${esc(item.category)}</b><small>${money.format(item.amount)}</small></span><i><em style="width:${categoryMax > 0 ? Math.max(2, item.amount / categoryMax * 100) : 0}%"></em></i></div>`).join("");
    const categoryPanel = canViewExpenses() ? `<article class="panel overview-category-panel">${panelHead("WHERE IT GOES", "Spending by category", "expenses")}<div class="overview-category-list">${categoryRows || `<p class="empty-overview">Category totals will appear when expenses are added.</p>`}</div></article>` : "";
    const settlementPlan = canViewExpenses() && state.settlementDataFresh !== false ? settleUpPlan() : null;
    const contributionRows = settlementPlan ? settlementPlan.people.slice(0, 6).map((person) => {
      const net = Number(person.net || 0);
      const status = Math.abs(net) < 0.005 ? "Settled" : net > 0 ? "Receives" : "Owes";
      return `<div class="overview-contribution-row"><span><b>${esc(person.name)}</b><small>Paid ${money.format(person.paid)} · Share ${money.format(person.owed)}</small></span><strong class="${net > 0.005 ? "receives" : net < -0.005 ? "owes" : "settled"}">${Math.abs(net) < 0.005 ? "Settled" : `${status} ${money.format(Math.abs(net))}`}</strong></div>`;
    }).join("") : "";
    const contributionPanel = settlementPlan && settlementPlan.people.length ? `<article class="panel overview-contribution-panel">${panelHead("TRAVELLER BALANCES", "Contributions & settlement", "expenses")}<div class="overview-contribution-list">${contributionRows}</div>${settlementPlan.people.length > 6 ? `<small class="overview-contribution-more">Showing 6 of ${settlementPlan.people.length} travellers / families</small>` : ""}<button type="button" class="ghost-button" data-money-view="settle">View full settlement</button></article>` : "";
    const balance = budget - total;
    const members = visibleTripMembers();
    const photo = tripPhotoUrl(state.data.trip.photoUrl);
    const cover = tripHeaderCollagePhotos().length ? "" : photo ? `<section class="trip-cover"><img loading="eager" fetchpriority="high" decoding="async" src="${esc(photo)}" alt="Cover photo for ${esc(state.data.trip.name)}" width="1600" height="900" referrerpolicy="no-referrer"><div><span>TRIP PHOTO</span><h2>${esc(state.data.trip.name)}</h2><p>${esc(state.data.trip.destination)}</p>${isAdmin() ? `<button data-trip-photo>Change photo</button>` : ""}</div></section>` : (isAdmin() ? `<section class="trip-cover trip-cover-empty"><div><span>TRIP PHOTO</span><h2>Add a memorable cover photo</h2><p>Use a public HTTPS image or Google Drive sharing link.</p><button data-trip-photo>Add photo</button></div></section>` : "");
    const planQuickAction = canViewItinerary() && canAdd("plan") ? `<button data-add="plan"><i>＋</i><span><b>Add plan</b></span></button>` : "";
    const expenseQuickAction = canViewExpenses() && canAdd("expense") ? `<button data-add="expense"><i>₹</i><span><b>Add expense</b></span></button>` : "";
    const placeQuickAction = canViewPlaces() && canAdd("place") ? `<button data-add="place"><i>⌖</i><span><b>Add place</b></span></button>` : "";
    const peopleQuickAction = state.travellerId && !isAdmin() ? `<button data-my-trips><i>♙</i><span><b>My trips</b></span></button>` : (canViewTravellers() ? `<button data-go="people"><i>♙</i><span><b>Travellers</b></span></button>` : "");
    const experienceQuickAction = canViewExperiences() && canAdd("experience") ? `<button data-add="experience"><i>✍</i><span><b>Add experience</b></span></button>` : "";
    const printQuickAction = canPrintReports() ? `<button data-go="print"><i>▤</i><span><b>Print</b></span></button>` : "";
    const expenseStat = canViewExpenses() ? `<article class="stat"><i>₹</i><div><small>TOTAL BUDGET</small><strong>${money.format(budget)}</strong><span>${money.format(remaining())} remaining</span></div></article>` : "";
    const placeStat = canViewPlaces() ? `<article class="stat"><i>◎</i><div><small>PLACES SAVED</small><strong>${state.data.places.length}</strong><span>${state.data.places.filter((place) => place.plannedDay !== "Unplanned").length} planned</span></div></article>` : "";
    const peopleStat = canViewTravellers() ? `<article class="stat"><i>♙</i><div><small>TRIP MEMBERS</small><strong>${members.length}</strong><span>Full trip list</span></div></article>` : "";
    const notesStat = canViewExperiences() ? `<article class="stat privacy-stat"><i>✍</i><div><small>EXPERIENCE NOTES</small><strong>${state.data.experiences.length}</strong><span>Trip memories recorded</span></div></article>` : "";
    const itineraryPanelTitle = stage === "completed" ? ["", "Itinerary"] : (stage === "active" ? ["", "Coming up next"] : ["", "Upcoming itinerary"]);
    const itineraryPanel = canViewItinerary() ? `<article class="panel itinerary-overview">${panelHead(itineraryPanelTitle[0], itineraryPanelTitle[1], "itinerary")}<div class="timeline">${upcoming.map((item) => `<div class="timeline-row"><span class="date"><small>${displayDate(item.date, { weekday: "short" }).toUpperCase()}</small><b>${displayDate(item.date, { day: "2-digit" })}</b></span><time>${displayTime(item.time)}</time><span><h3>${esc(item.title)}</h3>${item.place ? `<p>${mtIcon("places")}${esc(item.place)}</p>` : ""}</span><a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.place)}" target="_blank" rel="noreferrer">Map ↗</a></div>`).join("") || `<p class="empty-overview">${stage === "completed" ? "No itinerary was recorded for this trip." : "No future plans added yet."}</p>`}</div></article>` : `<article class="panel feature-access-summary"><span class="kicker">YOUR ACCESS</span><h2>Trip overview</h2><p>The Administrator has selected which trip sections are available to this Traveller ID. Use the visible menu items to continue.</p></article>`;
    const expensePanels = canViewExpenses() ? `<div class="overview-side"><article class="panel recent-expenses-panel">${panelHead("", "Recent spending", "expenses")}<div>${recentExpenses.map((expense) => `<div class="expense-mini overview-expense"><i>₹</i><span><b>${esc(expense.label)}</b><small>${esc(expense.category || "Expense")} · ${displayDate(expense.date, { day: "numeric", month: "short" })} · Paid by ${esc(expense.paidBy)}</small></span><strong>${money.format(expense.amount)}</strong></div>`).join("") || `<p class="empty-overview">No expenses recorded yet.</p>`}</div></article>${categoryPanel}${contributionPanel}</div>` : "";
    const statsHtml = `<section class="stats"><article class="stat"><i>◫</i><div><small>TRIP LENGTH</small><strong>${nights()} nights</strong><span>${displayDate(state.data.trip.startDate, { day: "numeric", month: "short" })}–${displayDate(state.data.trip.endDate, { day: "numeric", month: "short" })}</span></div></article>${expenseStat}${placeStat}${peopleStat}${notesStat}</section>`;
    const gridHtml = `<section class="sp-itinerary">${itineraryPanel}</section>${expensePanels ? `<details class="mp-disclosure sp-details trip-spending" aria-label="Spending details & traveller balances"><summary>${mtIcon("expenses")}<span><b>Spending &amp; balances</b><small>${state.data.expenses.length} ${state.data.expenses.length === 1 ? "expense" : "expenses"} · ${money.format(total)} spent</small></span></summary>${expensePanels}</details>` : ""}`;
    const extraAdd = (canViewExpenses() || ["expense","plan","place","experience"].some(canAdd) || (photoUploadsEnabled() && (isAdmin() || state.permissions.addPhotos))) ? `<button type="button" data-ex-add-menu>＋ All add options</button>` : ""; const secondary = placeQuickAction + peopleQuickAction + experienceQuickAction + printQuickAction + extraAdd; const quick = `<section class="sp-quick" aria-label="Quick actions">${expenseQuickAction}${planQuickAction}${secondary ? `<details class="mp-disclosure sp-more-actions"><summary>More actions</summary><div>${secondary}</div></details>` : ""}</section>`;
    const stageContent = renderJourneyStage(today); return `<div class="journey-home sp-home">${stage === "active" ? stageContent : ""}<div class="ex-money-grid">${simpleBudgetSummary(budget,total)}${renderSettleStatusCard()}</div>${quick}${gridHtml}<details class="mp-disclosure sp-details trip-memories"><summary>${mtIcon("photos")}<span><b>Trip details & memories</b><small>${nights()} ${nights() === 1 ? "night" : "nights"} · ${members.length} ${members.length === 1 ? "traveller" : "travellers"}</small></span></summary>${stage === "active" ? "" : stageContent}${cover}${statsHtml}</details></div>`;
  }

  /* ---- drag-resizable itinerary columns ---- */
  const planColumnKey = "mytrip_plan_columns_v2";
  const planColumnLabels = ["DAY", "TIME", "ITINERARY", "PLACE", "REMARK", "ACTIONS"];
  const planColumnDefaults = [76, 74, 230, 180, 250];
  const planColumnMinimums = [56, 58, 120, 100, 120];

  function planColumnWidths() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(planColumnKey) || "null"); } catch { saved = null; }
    if (!Array.isArray(saved) || saved.length !== planColumnDefaults.length) return [...planColumnDefaults];
    return saved.map((value, index) => Math.max(planColumnMinimums[index], Number(value) || planColumnDefaults[index]));
  }
  function planColumnStyle() {
    // The three default text columns can yield space to the action strip.
    // An explicit column resize still sets its exact width.
    return planColumnWidths().map((width, index) => {
      const size = Math.round(width) + "px";
      const flexible = index >= 2 && width === planColumnDefaults[index];
      return `--plan-col-${index}:${flexible ? "minmax(" + planColumnMinimums[index] + "px," + size + ")" : size}`;
    }).join(";");
  }
  function savePlanColumns(widths) { try { localStorage.setItem(planColumnKey, JSON.stringify(widths.map(Math.round))); } catch {} }

  function bindPlanColumnResizers() {
    const table = $(".plan-table");
    if (!table) return;
    $$(".plan-col-grip", table).forEach((grip) => {
      grip.addEventListener("pointerdown", (event) => {
        event.preventDefault(); event.stopPropagation();
        const index = Number(grip.dataset.planCol);
        const widths = planColumnWidths();
        const startX = event.clientX, startWidth = grip.parentElement.offsetWidth || widths[index];
        grip.setPointerCapture(event.pointerId);
        table.classList.add("resizing");
        const move = (moveEvent) => {
          widths[index] = Math.max(planColumnMinimums[index], startWidth + (moveEvent.clientX - startX));
          table.style.setProperty(`--plan-col-${index}`, `${Math.round(widths[index])}px`);
        };
        const finish = () => {
          grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", finish); grip.removeEventListener("pointercancel", finish);
          table.classList.remove("resizing"); savePlanColumns(widths);
        };
        grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", finish); grip.addEventListener("pointercancel", finish);
      });
      grip.addEventListener("dblclick", (event) => { event.stopPropagation(); savePlanColumns([...planColumnDefaults]); render(); });
    });
  }

  /* ---- drag-resizable expense columns ---- */
  const expenseColumnKey = "mytrip_expense_columns_v2";
  const expenseColumnDefinitions = [
    {key:"date",label:"Date"}, {key:"amount",label:"Amount"}, {key:"reason",label:"Reason"}, {key:"payer",label:"Paid by"},
    {key:"category",label:"Category",optional:true}, {key:"sharing",label:"Shared by",optional:true}, {key:"receipt",label:"Receipt",optional:true},
    {key:"actions",label:"Actions"}
  ];
  const expenseColumnLabels = expenseColumnDefinitions.map(column => column.label);
  const expenseColumnDefaults = [88, 108, 240, 120, 110, 120, 100];
  const expenseColumnMinimums = [74, 88, 160, 90, 90, 100, 85];
  const expenseVisibleColumnsKey = "mytrip_expense_visible_columns_v1";
  function expenseVisibleColumns() {
    let selected = [];
    try { const stored=JSON.parse(localStorage.getItem(expenseVisibleColumnsKey)||"[]"); if(Array.isArray(stored)) selected=stored; } catch {}
    return expenseColumnDefinitions.filter(column => !column.optional || selected.includes(column.key));
  }
  function expenseColumnsMenu() {
    const columns=expenseVisibleColumns();
    return `<details class="expense-columns-menu"><summary>▦ Show columns</summary><fieldset><legend>Always shown: Date, Amount, Reason, Paid by</legend>${expenseColumnDefinitions.filter(column=>column.optional).map(column=>`<label><input type="checkbox" data-expense-column-choice="${column.key}"${columns.some(item=>item.key===column.key)?" checked":""}${state.expenseRowEditId?" disabled":""}><span>${column.label}</span></label>`).join("")}<small>Display only · saved on this device. All bill details stay available under Reason or More.</small></fieldset></details>`;
  }
  document.addEventListener("change", event => {
    const input=event.target.closest("[data-expense-column-choice]"); if(!input) return;
    if(state.expenseRowEditId){input.checked=!input.checked;return toast("Finish your row edit before changing columns.");}
    const selected=[...document.querySelectorAll("[data-expense-column-choice]:checked")].map(item=>item.dataset.expenseColumnChoice).filter(key=>expenseColumnDefinitions.some(column=>column.optional&&column.key===key));
    try {localStorage.setItem(expenseVisibleColumnsKey,JSON.stringify(selected));} catch {return toast("This browser could not save the column choice.",true);}
    refreshExpenseRegisterResults();
  });
  function expenseColumnWidths() {
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(expenseColumnKey) || "null"); } catch { saved = null; }
    if (!Array.isArray(saved) || saved.length !== expenseColumnDefaults.length) return [...expenseColumnDefaults];
    return saved.map((value, index) => Math.max(expenseColumnMinimums[index], Number(value) || expenseColumnDefaults[index]));
  }
  function expenseColumnStyle() {
    const widths=expenseColumnWidths(), columns=expenseVisibleColumns();
    const grid=columns.map(column=>column.key==="actions"?"132px":column.key==="reason"?"minmax(var(--exp-col-2),1fr)":`var(--exp-col-${expenseColumnDefinitions.indexOf(column)})`).join(" ");
    const minimum=columns.reduce((sum,column)=>sum+(column.key==="actions"?132:widths[expenseColumnDefinitions.indexOf(column)]),0)+28;
    return widths.map((width,index)=>`--exp-col-${index}:${Math.round(width)}px`).join(";")+`;--expense-visible-grid:${grid};--expense-table-min:${minimum}px`;
  }
  function saveExpenseColumns(widths) { try { localStorage.setItem(expenseColumnKey, JSON.stringify(widths.map(Math.round))); } catch {} }
  function bindExpenseColumnResizers() {
    const table = $(".expense-action-table");
    if (!table) return;
    $$(".expense-col-grip", table).forEach((grip) => {
      grip.addEventListener("pointerdown", (event) => {
        event.preventDefault(); event.stopPropagation();
        const index = Number(grip.dataset.expCol);
        const widths = expenseColumnWidths();
        const startX = event.clientX, startWidth = widths[index];
        grip.setPointerCapture(event.pointerId);
        table.classList.add("resizing");
        const move = (moveEvent) => {
          widths[index] = Math.max(expenseColumnMinimums[index], startWidth + (moveEvent.clientX - startX));
          table.style.setProperty(`--exp-col-${index}`, `${Math.round(widths[index])}px`);
          table.style.setProperty("--expense-table-min", `${expenseVisibleColumns().reduce((sum,column)=>sum+(column.key==="actions"?132:widths[expenseColumnDefinitions.indexOf(column)]),28)}px`);
        };
        const finish = () => {
          grip.removeEventListener("pointermove", move); grip.removeEventListener("pointerup", finish); grip.removeEventListener("pointercancel", finish);
          table.classList.remove("resizing"); saveExpenseColumns(widths);
        };
        grip.addEventListener("pointermove", move); grip.addEventListener("pointerup", finish); grip.addEventListener("pointercancel", finish);
      });
      grip.addEventListener("dblclick", (event) => { event.stopPropagation(); saveExpenseColumns([...expenseColumnDefaults]); render(); });
    });
  }

  /* ---- print options for the itinerary sheet ---- */
  const printWidthKey = "mytrip_print_plan_scale_v1";
  const printWrapKey = "mytrip_print_plan_wrap_v1";
  const printLayoutKey = "mytrip_print_plan_layout_v1";
  const printAlignKey = "mytrip_print_plan_align_v1";
  function printPlanScale() {
    const stored = Number(localStorage.getItem(printWidthKey));
    return Number.isFinite(stored) && stored >= 7 && stored <= 13 ? stored : 9;
  }
  function printPlanWrap() { return localStorage.getItem(printWrapKey) !== "off"; }
  function printPlanLayout() { return localStorage.getItem(printLayoutKey) === "landscape" ? "landscape" : "portrait"; }
  function printPlanAlign() {
    const value = localStorage.getItem(printAlignKey);
    return ["left", "center", "right"].includes(value) ? value : "left";
  }
  /* ---- readable text size, remembered per browser ----
     Applies to the whole content area, so the itinerary table, expenses,
     places and every other view scale together. */
  const textSizeKey = "mytrip_text_scale_v1";
  const textSizeSteps = [100, 110, 125, 140, 160];

  function textScale() {
    const stored = Number(localStorage.getItem(textSizeKey));
    return textSizeSteps.includes(stored) ? stored : 100;
  }

  function applyTextScale() {
    const scale = textScale();
    const zoom = scale === 100 ? "" : String(scale / 100);
    [".content", "#modal > section", "#stickyPanel", "#floatingStickyLayer"].forEach((selector) => {
      const element = $(selector);
      if (element) element.style.zoom = zoom;
    });
    if ($("#textSizeValue")) $("#textSizeValue").textContent = `${scale}%`;
    $$(".modal-text-size b").forEach((label) => { label.textContent = `${scale}%`; });
    $$(".modal-text-size [data-modal-text=\"-1\"]").forEach((button) => { button.disabled = scale === textSizeSteps[0]; });
    $$(".modal-text-size [data-modal-text=\"1\"]").forEach((button) => { button.disabled = scale === textSizeSteps[textSizeSteps.length - 1]; });
    if ($("#textSizeDown")) $("#textSizeDown").disabled = scale === textSizeSteps[0];
    if ($("#textSizeUp")) $("#textSizeUp").disabled = scale === textSizeSteps[textSizeSteps.length - 1];
  }

  function addModalTextSizeControl() {
    const header = $("#modal > section > header");
    if ($("#testerLinkForm") || $("#modalBody .mt-more, #modalBody .trip-summary-preview, #modalBody .plan-entry-form, #modalBody .mobile-expense-entry, #splitForm, #passwordRecoveryForm, #editRecordForm.expense-entry-form")) { header?.querySelector(".modal-text-size")?.remove(); return; }
    if (!header || header.querySelector(".modal-text-size")) { applyTextScale(); return; }
    const control = document.createElement("span");
    control.className = "text-size-control modal-text-size";
    control.innerHTML = '<button type="button" data-modal-text="-1" aria-label="Smaller text">A−</button><b></b><button type="button" data-modal-text="1" aria-label="Larger text">A+</button>';
    header.insertBefore(control, $("#closeModal"));
    control.querySelectorAll("button").forEach((button) => button.addEventListener("click", () => stepTextScale(Number(button.dataset.modalText))));
    applyTextScale();
  }

  function stepTextScale(direction) {
    const index = textSizeSteps.indexOf(textScale());
    const next = textSizeSteps[Math.min(textSizeSteps.length - 1, Math.max(0, index + direction))];
    try { localStorage.setItem(textSizeKey, String(next)); } catch {}
    applyTextScale();
    toast(`Text size ${next}%`);
  }

  function applyPrintPlanSettings() {
    document.body.style.setProperty("--print-plan-font", `${printPlanScale()}px`);
    document.body.style.setProperty("--print-plan-align", printPlanAlign());
    document.body.classList.toggle("print-plan-nowrap", !printPlanWrap());
    document.body.dataset.printLayout = printPlanLayout();
    let rule = document.getElementById("printLayoutRule");
    if (!rule) { rule = document.createElement("style"); rule.id = "printLayoutRule"; document.head.appendChild(rule); }
    rule.textContent = `@page { size: A4 ${printPlanLayout()}; margin: 12mm; }`;
  }
  document.addEventListener("click", async (e) => {
    if (e.target.closest("#modal .pro-sheet [data-cancel], #proRulesForm [data-cancel], #travellerPlanForm [data-cancel]")) { e.preventDefault(); e.stopPropagation(); return closeModal(); }
    const pf = e.target.closest("[data-pro-feature]"); if (pf) { e.preventDefault(); return showUpgradeSheet(pf.dataset.proFeature); }
    const ctx = state.planCtx; const ap = e.target.closest("[data-account-plan]"); const rt = e.target.closest("#proRulesToggle");
    if (!ctx || (!ap && !rt)) return; e.preventDefault(); e.stopPropagation();
    const auth = () => adminAuth(ctx.administratorSecret);
    if (rt) {
      let on = false; try { if (!ctx.demoMode) on = (await api("getPlanSettings", auth())).proEnforced === true; } catch (error) { return toast(error.message, true); }
      showModal("Free & Pro rules", `<form class="modal-form" id="proRulesForm"><div class="security-note traveller-note"><i>◆</i><p><b>Launch mode (Off):</b> every traveller gets every feature free.<br><b>On:</b> Pro features are locked for Free travellers and show an Upgrade screen. Administrators always have everything.</p></div><label class="pro-switch-row"><span>Lock Pro features for Free travellers</span><select name="enabled"><option value="false" ${on ? "" : "selected"}>Off · everything free</option><option value="true" ${on ? "selected" : ""}>On · lock Pro features</option></select></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save</button></div></form>`);
      $("#proRulesForm").addEventListener("submit", async (ev) => { ev.preventDefault(); const enabled = new FormData(ev.target).get("enabled") === "true";
        try { if (!ctx.demoMode) await api("setProEnforced", { ...auth(), enabled }); toast(enabled ? "Pro features are now locked for Free travellers" : "Launch mode: everything free"); loadTravellerAccounts(ctx.administratorSecret, ctx.trips, ctx.demoMode); } catch (error) { toast(error.message, true); } });
      return;
    }
    const t = (ctx.travellers || []).find((x) => x.travellerId === ap.dataset.accountPlan); if (!t) return;
    const cur = t.planSaved || t.plan || "free";
    const source = t.planSource === "complimentary" || t.planSource === "rating-downgraded" ? "complimentary" : "protected";
    showModal("Traveller plan", `<form class="modal-form" id="travellerPlanForm"><div class="profile-id-banner"><span>TRAVELLER USERNAME</span><b>${esc(t.travellerId)}</b><small>${esc(t.name)}</small></div><label>Plan<select name="plan"><option value="free" ${cur === "pro" ? "" : "selected"}>Free</option><option value="pro" ${cur === "pro" ? "selected" : ""}>✦ Pro</option></select></label><label>Pro type<select name="planSource"><option value="protected"${source === "protected" ? " selected" : ""}>Protected / paid Pro · never rating-downgraded</option><option value="complimentary"${source === "complimentary" ? " selected" : ""}>Complimentary Pro · rating rule may apply</option></select></label><label>Pro valid till <small>(optional — leave empty for no expiry)</small><input type="date" name="planExpires" value="${esc(t.planExpires || "")}"></label><p class="form-help">Only Complimentary Pro can be downgraded after a missed required rating. Protected/Paid Pro is never affected. Trips and data are never deleted.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save plan</button></div></form>`);
    $("#travellerPlanForm").addEventListener("submit", async (ev) => { ev.preventDefault(); const fd = new FormData(ev.target); const plan = fd.get("plan"); const planExpires = fd.get("planExpires") || ""; const planSource = plan === "pro" ? fd.get("planSource") : "free";
      try { if (ctx.demoMode) { t.plan = t.planSaved = plan; t.planExpires = plan === "pro" ? planExpires : ""; t.planSource = planSource; renderTravellerAccounts(ctx.travellers, ctx.trips, ctx.administratorSecret, true); } else { await api("setTravellerPlan", { ...auth(), travellerId: t.travellerId, plan, planExpires, planSource }); loadTravellerAccounts(ctx.administratorSecret, ctx.trips, ctx.demoMode); } toast(plan === "pro" ? `${t.name} is now ${planSource === "complimentary" ? "Complimentary " : "Protected "}Pro` : `${t.name} is now Free`); } catch (error) { toast(error.message, true); } });
  }, true);
  const pwField = (name, label) => `<label>${label}<span class="pw-wrap"><input name="${name}" type="password" minlength="6" required autocomplete="new-password"><button type="button" class="pw-eye" data-pw-eye aria-label="Show password">👁</button></span></label>`;
  document.addEventListener("click", async (e) => {
    const eye = e.target.closest("[data-pw-eye]"); if (eye) { e.preventDefault(); const inp = eye.parentElement.querySelector("input"); inp.type = inp.type === "password" ? "text" : "password"; return; }
    if (e.target.closest("#myPwForm [data-cancel], #ownerPwForm [data-cancel]")) { e.preventDefault(); e.stopPropagation(); return closeModal(); }
    const ctx = state.pwCtx; const mine = e.target.closest("[data-change-my-pw]"); const own = e.target.closest("[data-owner-reset-pw]");
    if (!ctx || (!mine && !own)) return; e.preventDefault(); e.stopPropagation();
    const me = ctx.traveller.travellerId;
    const check = (fd, a, b2) => { const p = String(fd.get(a) || ""); if (p.length < 6) throw new Error("Password must be at least 6 characters."); if (p !== String(fd.get(b2) || "")) throw new Error("The two new passwords do not match."); return p; };
    if (mine) {
      showModal("Change my password", `<form class="modal-form" id="myPwForm"><div class="profile-id-banner"><span>USERNAME</span><b>${esc(me)}</b></div><label>Current password<span class="pw-wrap"><input name="current" type="password" required autocomplete="current-password"><button type="button" class="pw-eye" data-pw-eye aria-label="Show password">👁</button></span></label>${pwField("p1", "New password")}${pwField("p2", "Repeat new password")}<p class="form-help">At least 6 characters. You will use it next time you sign in on any device.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save password</button></div></form>`);
      $("#myPwForm").addEventListener("submit", async (ev) => { ev.preventDefault(); const fd = new FormData(ev.target);
        try { const p = check(fd, "p1", "p2"); if (!ctx.demoMode) await api("changeMyPassword", { username: me, travellerId: me, currentPassword: fd.get("current"), newPassword: p }); ctx.pin = p; state.pin = p; closeModal(); toast("Password changed. Use the new one next time."); } catch (error) { toast(error.message, true); } });
      return;
    }
    let list; try { list = ctx.demoMode ? { ownedTrips: 1, travellers: [{ travellerId: "DEMO2", name: "Demo traveller", trips: ["Demo trip"] }] } : await api("listTripOwnerTravellers", { username: me, travellerId: me, password: ctx.pin, pin: ctx.pin }); } catch (error) { return toast(error.message, true); }
    if (!list.ownedTrips) return toast("Only the creator of a trip can reset its travellers' passwords. You have not created any trip yet.", true);
    if (!list.travellers.length) return toast("No other travellers are assigned to the trips you created.", true);
    showModal("Reset a traveller's password", `<form class="modal-form" id="ownerPwForm"><div class="security-note traveller-note"><i>◆</i><p>As the <b>trip creator</b>, you can set a new password for travellers in your own trips. Tell them the new password personally.</p></div><label>Traveller<select name="target">${list.travellers.map((t) => `<option value="${esc(t.travellerId)}">${esc(t.name)} · ${esc(t.travellerId)} — ${esc(t.trips.join(", "))}</option>`).join("")}</select></label>${pwField("p1", "New password")}${pwField("p2", "Repeat new password")}<div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Reset password</button></div></form>`);
    $("#ownerPwForm").addEventListener("submit", async (ev) => { ev.preventDefault(); const fd = new FormData(ev.target);
      try { const p = check(fd, "p1", "p2"); if (!ctx.demoMode) await api("tripOwnerResetPin", { username: me, travellerId: me, password: ctx.pin, pin: ctx.pin, targetTravellerId: fd.get("target"), newPassword: p }); closeModal(); toast(`Password reset for ${fd.get("target")}`); } catch (error) { toast(error.message, true); } });
  }, true);
  /* ---- v4.48.0: checklist · receipts · CSV ---- */
  const ckDone = (i) => String(i.done).toUpperCase() === "TRUE";
  const checklistStarterPacks = {
    packing: { title: "Packing essentials", items: ["Pack weather-appropriate clothes", "Pack comfortable walking shoes", "Pack toiletries and personal-care items", "Pack chargers, cables and power bank", "Carry reusable water bottles", "Pack a small day bag", "Pack essential medicines and prescriptions"] },
    documents: { title: "Travel documents", items: ["Check tickets and travel dates", "Confirm hotel or accommodation bookings", "Carry valid photo ID for every traveller", "Save booking confirmations offline", "Share emergency contacts with the group", "Check travel insurance details (if applicable)", "Check passport and visa validity (if applicable)", "Keep digital and paper copies of key documents"] },
    roadtrip: { title: "Road-trip readiness", items: ["Check vehicle documents and insurance", "Check driving licence validity", "Check tyre pressure, spare tyre and jack", "Check FASTag or toll payment balance", "Plan fuel and rest stops", "Keep first-aid kit and emergency tools", "Download offline maps for the route", "Carry drinking water and travel snacks"] },
    bookings: { title: "Accommodation & bookings", items: ["Confirm hotel check-in and check-out dates", "Verify room count and guest names", "Save hotel address and contact number", "Confirm train, flight or bus tickets", "Check baggage allowance and seat details", "Save booking IDs and payment receipts", "Confirm airport or station transfers", "Check cancellation and refund deadlines"] },
    health: { title: "Health & safety", items: ["Pack regular medicines and prescriptions", "Carry a basic first-aid kit", "Save local emergency numbers", "Share emergency contacts with all travellers", "Check travel insurance and coverage details", "Carry drinking water and required personal supplies", "Note nearby hospitals or pharmacies at the destination"] },
    departure: { title: "Before departure", items: ["Check weather forecast for the destination", "Check in online where available", "Charge phones, cameras and power banks", "Download tickets, maps and confirmations for offline access", "Arrange home security and essential services", "Confirm pickup time and meeting point", "Check ID documents and ticket names match", "Recheck departure time and terminal or platform"] },
    family: { title: "Family & children", items: ["Pack child-specific clothes and essentials", "Carry required child medicines and health details", "Pack snacks, water and entertainment", "Keep a recent photo and parent contact details accessible", "Confirm child seats or suitable transport arrangements", "Pack any mobility or accessibility aids needed"] },
    international: { title: "International travel", items: ["Check passport validity for the destination", "Verify visa and entry requirements", "Check foreign currency and payment options", "Check international roaming or eSIM arrangements", "Save embassy or consulate contact details", "Check baggage and restricted-item rules", "Keep copies of passport, visa and insurance separately"] }
  };
  function openChecklistTemplatePicker() {
    const packs = Object.entries(checklistStarterPacks);
    showModal("Checklist starter packs", `<div class="ck-template-picker"><p>Choose a ready-made list. Existing matching tasks are skipped, so you can safely use a pack more than once.</p>${packs.map(([key, pack]) => `<button type="button" class="ck-template-option" data-ck-template-pick="${key}"><span><b>${esc(pack.title)}</b><small>${pack.items.length} suggested tasks</small></span><em>＋</em></button>`).join("")}</div>`);
    $("#modalBody").querySelectorAll("[data-ck-template-pick]").forEach((button) => button.addEventListener("click", () => addChecklistStarterPack(button.dataset.ckTemplatePick, button)));
  }
  async function addChecklistStarterPack(key, button) {
    const pack = checklistStarterPacks[key];
    if (!pack || !state.data) return;
    const list = state.data.checklist || (state.data.checklist = []);
    const existing = new Set(list.map((item) => String(item.text || "").trim().toLocaleLowerCase()));
    const pending = pack.items.filter((item) => !existing.has(item.toLocaleLowerCase()));
    if (!pending.length) { closeModal(); toast("All tasks in this starter pack are already on your checklist."); return; }
    if (button) { button.disabled = true; button.textContent = "Adding…"; }
    let saved = 0;
    for (const text of pending) {
      const rec = { id: "CHK-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, assignee: "", day: "", done: "FALSE", doneBy: "", createdBy: String(state.currentUser || ""), createdAt: new Date().toISOString() };
      list.push(rec);
      try { if (!state.demoMode) await api("addChecklistItem", authPayload({ record: rec })); saved++; }
      catch (error) { const index = list.findIndex((item) => String(item.id) === String(rec.id)); if (index >= 0) list.splice(index, 1); closeModal(); render(); toast(`${saved} tasks added. The next task could not be saved: ${error.message}`, true); return; }
    }
    closeModal(); render(); toast(`${saved} ${saved === 1 ? "task" : "tasks"} added from ${pack.title}.`);
  }

  async function loadTripDocuments(force = false) {
    if (!state.data || state.demoMode || !apiUrlReady() || navigator.onLine === false) return;
    const age = Date.now() - Number(state.sectionLoadedAt.documents || 0);
    if (!force && age < 45000 && Array.isArray(state.data.documents)) return;
    const tripId = String(state.data.trip.tripId), principal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`;
    try {
      const docs = await api("listTripDocuments", authPayload());
      if (!state.data || String(state.data.trip.tripId) !== tripId || principal !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}`) return;
      state.data.documents = Array.isArray(docs) ? docs : [];
      state.sectionLoadedAt.documents = Date.now();
      if (state.tab === "documents") render();
    } catch (error) { if (force) toast(error.message, true); }
  }
  function renderDocuments() {
    const docs = Array.isArray(state.data.documents) ? state.data.documents : [];
    const totalBytes = docs.reduce((n, d) => n + Number(d.sizeBytes || 0), 0);
    const fmt = (n) => n >= 1048576 ? (n / 1048576).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1024)) + " KB";
    const rows = docs.length ? docs.map(d => `<article class="doc-row" data-find-record="${esc(d.id)}"><div class="doc-file-icon">${String(d.mimeType || "").includes("pdf") ? "PDF" : String(d.mimeType || "").includes("image") ? "IMG" : "FILE"}</div><div class="doc-main"><b>${esc(d.name)}</b><span>${esc(d.category || "Other")} · ${fmt(d.sizeBytes)} · ${esc(d.uploadedBy || "Administrator")}</span>${d.description ? `<small>${esc(d.description)}</small>` : ""}<small>Added ${esc(d.createdAt ? displayDate(String(d.createdAt).slice(0,10), {day:"numeric",month:"short",year:"numeric"}) : "—")}</small></div><div class="doc-actions"><button type="button" data-doc-download="${esc(d.id)}">Download</button>${isAdmin() ? `<button type="button" class="doc-delete" data-doc-delete="${esc(d.id)}">Delete</button>` : ""}</div></article>`).join("") : `<div class="doc-empty"><span>▤</span><b>No trip documents yet</b><p>Keep tickets, hotel confirmations, permits and other trip files together.</p>${isAdmin() ? `<button type="button" class="primary" data-doc-upload>＋ Upload first document</button>` : ""}</div>`;
    return `<section class="doc-vault"><div class="view-head"><div><span class="kicker">PRIVATE TRIP FILES</span><h2>Document Vault</h2><p>Trip documents in one place. Files are stored privately in the trip’s Google Drive folder.</p></div>${isAdmin() ? `<button type="button" class="primary" data-doc-upload>＋ Upload document</button>` : ""}</div><div class="doc-summary"><div><b>${docs.length}</b><span>${docs.length === 1 ? "document" : "documents"}</span></div><div><b>${fmt(totalBytes)}</b><span>stored</span></div><div><b>5 MB</b><span>maximum per file</span></div></div><div class="doc-security-note"><span>🔒</span><p><b>Private storage</b><br>Documents are not published as public links. Access follows this trip’s itinerary-view permission; only the Global Administrator can upload or delete.</p></div><div class="doc-list">${rows}</div><p class="doc-footnote">Supported: PDF, JPG, PNG, WebP, DOCX, XLSX, PPTX and TXT. Maximum 5 MB per file.</p></section>`;
  }
  function showDocumentUpload() {
    if (!isAdmin()) return toast("Global Administrator access is required to upload documents", true);
    showModal("Upload trip document", `<form id="tripDocumentForm" class="modal-form"><label>Choose file<input type="file" name="file" required accept=".pdf,.jpg,.jpeg,.png,.webp,.docx,.xlsx,.pptx,.txt,application/pdf,image/jpeg,image/png,image/webp"></label><label>Category<select name="category"><option>Booking</option><option>Travel tickets</option><option>Accommodation</option><option>Identity &amp; permits</option><option>Insurance</option><option>Itinerary</option><option>Other</option></select></label><label>Description (optional)<input name="description" maxlength="300" placeholder="e.g. Return flight confirmation"></label><p class="doc-footnote">Maximum 5 MB. Upload only files appropriate for sharing with authorised trip viewers.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit" class="primary">Upload securely</button></div></form>`);
    $("#modalBody").querySelector('[data-cancel]').addEventListener("click", closeModal);
  }
  async function submitDocumentUpload(event) {
    event.preventDefault();
    if (!isAdmin()) return toast("Global Administrator access is required", true);
    const form = event.target, file = form.elements.file.files && form.elements.file.files[0];
    if (!file) return toast("Choose a file first", true);
    if (file.size > 5 * 1024 * 1024) return toast("File exceeds the 5 MB limit", true);
    const allowed = ["application/pdf","image/jpeg","image/png","image/webp","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/vnd.openxmlformats-officedocument.presentationml.presentation","text/plain"];
    const mime = file.type || ({pdf:"application/pdf",jpg:"image/jpeg",jpeg:"image/jpeg",png:"image/png",webp:"image/webp",txt:"text/plain"}[file.name.split(".").pop().toLowerCase()] || "");
    if (!allowed.includes(mime)) return toast("This file type is not supported", true);
    const reader = new FileReader();
    reader.onerror = () => toast("Could not read the selected file", true);
    reader.onload = async () => {
      try {
        const data = String(reader.result).split(",")[1] || "";
        await api("uploadTripDocument", authPayload({file:{name:file.name,type:mime,data},record:{category:form.elements.category.value,description:form.elements.description.value,uploadedBy:state.currentUser || "Administrator"}}));
        closeModal(); state.sectionLoadedAt.documents = 0; await loadTripDocuments(true); render(); toast("Document uploaded securely");
      } catch (error) { toast(error.message, true); }
    };
    reader.readAsDataURL(file);
  }
  async function downloadTripDocument(id) {
    try {
      const result = await api("downloadTripDocument", authPayload({id}));
      const raw = atob(result.data), bytes = new Uint8Array(raw.length);
      for (let i=0;i<raw.length;i++) bytes[i] = raw.charCodeAt(i);
      const blob = new Blob([bytes], {type:result.type || "application/octet-stream"});
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = result.name || "trip-document"; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (error) { toast(error.message, true); }
  }
  async function deleteTripDocument(id) {
    if (!isAdmin()) return toast("Global Administrator access is required to delete documents", true);
    const item = (state.data.documents || []).find(d => String(d.id) === String(id));
    if (!item || !confirm(`Move “${item.name}” to Google Drive trash and remove it from this trip?`)) return;
    try { await api("deleteTripDocument", authPayload({id})); state.data.documents = (state.data.documents || []).filter(d => String(d.id) !== String(id)); render(); toast("Document deleted"); }
    catch (error) { toast(error.message, true); }
  }

  function renderChecklist() {
    const items = state.data.checklist || (state.data.checklist = []);
    const me = String(state.currentUser || ""); const f = state.ckFilter || "all";
    const done = items.filter(ckDone).length; const pct = items.length ? Math.round(done / items.length * 100) : 0;
    const shown = items.filter((i) => f === "open" ? !ckDone(i) : f === "mine" ? String(i.assignee || "") === me || !i.assignee : true)
      .sort((a, b) => (ckDone(a) - ckDone(b)) || String(a.day || "9").localeCompare(String(b.day || "9")) || String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
    const people = [...new Set(visibleTripMembers().map((m) => String(m.name || "").trim()).filter(Boolean))];
    const chip = (k, l) => `<button type="button" class="ck-chip${f === k ? " is-on" : ""}" data-ck-filter="${k}">${l}</button>`;
    const rows = shown.map((i) => `<li class="ck-row${ckDone(i) ? " is-done" : ""}" data-find-record="${esc(i.id)}"><button type="button" class="ck-box" data-ck-toggle="${esc(i.id)}" aria-label="${ckDone(i) ? "Mark not done" : "Mark done"}">${ckDone(i) ? "✓" : ""}</button><span class="ck-text"><b>${esc(i.text)}</b><small>${esc(i.assignee || "Everyone")}${ckDone(i) && i.doneBy ? ` · done by ${esc(i.doneBy)}` : ""}</small></span>${i.day ? `<em class="ck-day">${esc(displayDate(i.day, { day: "numeric", month: "short" }))}</em>` : ""}${isAdmin() || String(i.createdBy || "") === me ? `<button type="button" class="ck-del" data-ck-del="${esc(i.id)}" aria-label="Delete">✕</button>` : ""}</li>`).join("");
    return `${heading("TRAVEL TOGETHER", "Checklist", "Packing and to-dos for everyone in this trip.")}
      <section class="ck-wrap"><div class="ck-progress"><b>${done} of ${items.length} done</b><span><i style="width:${pct}%"></i></span></div>
      <form id="ckAddForm" class="ck-add"><input name="text" placeholder="Add an item — e.g. Power bank" maxlength="200" required><select name="assignee"><option value="">Everyone</option>${people.map((p) => `<option>${esc(p)}</option>`).join("")}</select><input name="day" type="date" aria-label="Day (optional)"><button type="submit">＋ Add</button></form>
      <div class="ck-starter-bar"><div><b>Start faster</b><small>Ready-made travel task lists</small></div><button type="button" data-ck-template="open">＋ Add starter pack</button></div>
      <div class="ck-chips">${chip("all", "All")}${chip("open", "To do")}${chip("mine", "Mine")}</div>
      ${rows ? `<ul class="ck-list">${rows}</ul>` : `<p class="ck-empty">Nothing here yet. Add the first item above.</p>`}</section>`;
  }
  function receiptBlock(id) {
    const e = (state.data.expenses || []).find((x) => String(x.id) === String(id)); if (!e) return "";
    const can = canEditRecords("Expenses", e);
    return `<div class="receipt-block" data-receipt-block="${esc(id)}"><span class="kicker">RECEIPT</span>${e.receiptUrl ? `<a href="${esc(e.receiptUrl)}" target="_blank" rel="noopener"><img src="${esc(e.receiptUrl)}" alt="Receipt photo" referrerpolicy="no-referrer" loading="lazy"></a>` : `<p class="receipt-empty">🧾 No receipt photo yet</p>`}${can ? `<div class="receipt-actions"><button type="button" data-existing-receipt-camera="${esc(id)}">📷 Take photo</button><label>🖼 Choose photo / file<input type="file" accept="image/jpeg,image/png,image/webp" data-receipt-file="${esc(id)}" hidden></label>${e.receiptUrl ? `<button type="button" data-receipt-remove="${esc(id)}">Remove</button>` : ""}</div><small class="receipt-device-help">Uses a phone camera or an allowed computer webcam when available.</small>` : ""}</div>`;
  }
  function injectReceiptBlock(id) {
    setTimeout(() => { const host = document.querySelector("#modal form, #modal .expense-view-card, #modalBody"); if (!host || host.querySelector("[data-receipt-block]")) return; const html = receiptBlock(id); if (!html) return; const receiptSlot = host.querySelector(".expense-view-receipt"); if (receiptSlot) { if (String(host.dataset.expenseViewId) !== String(id)) return; receiptSlot.insertAdjacentHTML("beforeend", html); } else { const act = host.querySelector(".form-actions"); if (act) act.insertAdjacentHTML("beforebegin", html); else host.insertAdjacentHTML("beforeend", html); } const row = state.data.expenses.find(item => String(item.id) === String(id)); if (row?.receiptUrl) { const block = host.querySelector("[data-receipt-block]"); const scan = document.createElement("button"); scan.type = "button"; scan.className = "bill-scan-trigger"; scan.dataset.savedReceiptScan = id; scan.textContent = "✦ Scan saved bill text"; block.appendChild(scan); } }, 0);
  }
  function refreshReceiptBlock(id) { const el = document.querySelector(`[data-receipt-block="${CSS.escape(String(id))}"]`); if (el) el.outerHTML = receiptBlock(id); render(); }
  function csvDownload(kind) {
    const q = (v) => { const s = String(v == null ? "" : v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    let head, rows;
    if (kind === "expenses") { head = ["Date", "Description", "Category", "Paid by", "Amount", "Notes", "Receipt"]; rows = [...state.data.expenses].sort((a, b) => String(a.date).localeCompare(String(b.date))).map((e) => [e.date, e.label, e.category, e.paidBy, Number(e.amount || 0), e.notes, e.receiptUrl]); }
    else if (kind === "itinerary") { head = ["Date", "Time", "Title", "Place", "Notes", "Status"]; rows = [...state.data.itinerary].sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`)).map((i) => [i.date, i.time, i.title, i.place, i.notes, i.status]); }
    else { head = ["Item", "For", "Day", "Done", "Done by"]; rows = (state.data.checklist || []).map((i) => [i.text, i.assignee || "Everyone", i.day, ckDone(i) ? "Yes" : "No", i.doneBy]); }
    const csv = "\ufeff" + [head, ...rows].map((r) => r.map(q).join(",")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${String((state.data.trip || {}).name || "MyTrip").replace(/[^A-Za-z0-9]+/g, "-")}-${kind}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    toast(`${rows.length} rows downloaded`);
  }
  async function uploadSavedExpenseReceipt(id, file, block) {
    if (block) block.classList.add("is-busy");
    try {
      file = await prepareReceiptPhoto(file);
      const x = state.data.expenses.find((r) => String(r.id) === String(id));
      if (state.demoMode) { if (x) x.receiptUrl = URL.createObjectURL(file); }
      else { const res = await api("uploadExpenseReceipt", authPayload({ id, file: { name: file.name || "receipt.jpg", type: file.type || "image/jpeg", data: await fileToBase64(file) } })); if (x) x.receiptUrl = (res && res.receiptUrl) || x.receiptUrl; }
      refreshReceiptBlock(id); toast("Receipt saved to this expense");
    } catch (error) { if (block) block.classList.remove("is-busy"); toast(error.message, true); }
  }
  document.addEventListener("click", async (e) => {
    const receiptCamera = e.target.closest("[data-existing-receipt-camera]");
    if (receiptCamera) {
      e.preventDefault(); e.stopPropagation();
      const id = receiptCamera.dataset.existingReceiptCamera, block = receiptCamera.closest("[data-receipt-block]");
      try { await openDeviceCamera((file) => uploadSavedExpenseReceipt(id, file, block)); } catch (error) { toast(error.message, true); }
      return;
    }
    const t = e.target.closest("[data-ck-template],[data-ck-filter],[data-ck-toggle],[data-ck-del],[data-receipt-open],[data-receipt-remove],[data-csv]"); if (!t || !state.data) return;
    e.preventDefault(); e.stopPropagation();
    const list = state.data.checklist || (state.data.checklist = []);
    try {
      if (t.dataset.ckTemplate) return openChecklistTemplatePicker();
      if (t.dataset.ckFilter) { state.ckFilter = t.dataset.ckFilter; return render(); }
      if (t.dataset.ckToggle) { const i = list.find((x) => String(x.id) === t.dataset.ckToggle); if (!i) return; const nd = !ckDone(i); i.done = nd ? "TRUE" : "FALSE"; i.doneBy = nd ? String(state.currentUser || "") : ""; render(); try { navigator.vibrate && navigator.vibrate(8); } catch {} if (!state.demoMode) await api("updateChecklistItem", authPayload({ id: i.id, record: { done: i.done, doneBy: i.doneBy } })); return; }
      if (t.dataset.ckDel) { const k = list.findIndex((x) => String(x.id) === t.dataset.ckDel); if (k < 0) return; const [gone] = list.splice(k, 1); render(); if (!state.demoMode) await api("deleteChecklistItem", authPayload({ id: gone.id })); return toast("Item deleted"); }
      if (t.dataset.receiptOpen) { showModal("Receipt", `<div class="modal-form">${receiptBlock(t.dataset.receiptOpen)}<div class="form-actions"><button type="button" data-cancel onclick="this.closest('.modal')&&0">Close</button></div></div>`); const c = document.querySelector("#modal [data-cancel]"); if (c) c.addEventListener("click", closeModal); return; }
      if (t.dataset.receiptRemove) { const id = t.dataset.receiptRemove; if (!state.demoMode) await api("removeExpenseReceipt", authPayload({ id })); const x = state.data.expenses.find((r) => String(r.id) === id); if (x) x.receiptUrl = ""; refreshReceiptBlock(id); return toast("Receipt removed"); }
      if (t.dataset.csv) return csvDownload(t.dataset.csv);
    } catch (error) { toast(error.message, true); }
  }, true);
  document.addEventListener("submit", async (e) => {
    if (!e.target || e.target.id !== "ckAddForm") return; e.preventDefault(); e.stopPropagation();
    const fd = new FormData(e.target); const text = String(fd.get("text") || "").trim(); if (!text) return;
    const rec = { id: "CHK-" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), text, assignee: String(fd.get("assignee") || ""), day: String(fd.get("day") || ""), done: "FALSE", doneBy: "", createdBy: String(state.currentUser || ""), createdAt: new Date().toISOString() };
    (state.data.checklist || (state.data.checklist = [])).push(rec); render(); setTimeout(() => { const i = document.querySelector("#ckAddForm input[name=text]"); if (i) i.focus(); }, 30);
    try { if (!state.demoMode) await api("addChecklistItem", authPayload({ record: rec })); } catch (error) { toast(error.message, true); }
  }, true);
  document.addEventListener("change", async (e) => {
    const inp = e.target.closest && e.target.closest("[data-receipt-file]"); if (!inp || !inp.files || !inp.files[0]) return;
    const id = inp.dataset.receiptFile; const block = inp.closest("[data-receipt-block]");
    await uploadSavedExpenseReceipt(id, inp.files[0], block);
  });
  /* ---- v4.49.0: re-split · currency · join link ---- */
  function shareUnits() { const g = splitGroups(); return g.length ? g : visibleTripMembers().map((m) => [String(m.name || "").trim()]).filter((x) => x[0]); }
  function unitLabel(g) { return g.length > 1 ? g.join(" + ") : g[0]; }
  function openResplit() {
    if (!isAdmin()) return toast("Administrator access required", true);
    if (state.data.expenses.some(row => row.sharingSnapshot)) return toast("Saved family splits are edited bill by bill. Open Family division and choose Edit beside the bill.", true);
    const units = shareUnits(); const exps = [...state.data.expenses].sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (!exps.length) return toast("No expenses yet", true);
    const days = [...new Set(exps.map((e) => String(e.date || "").slice(0, 10)).filter(Boolean))];
    showModal("Re-split past expenses", `<form class="modal-form" id="resplitForm"><span class="kicker">APPLY TO</span><div class="rs-scope"><label><input type="radio" name="scope" value="all" checked><span>Whole trip</span></label><label><input type="radio" name="scope" value="day"><span>One day</span></label><label><input type="radio" name="scope" value="pick"><span>Pick expenses</span></label></div><label class="rs-day hidden">Day<select name="day">${days.map((d) => `<option value="${esc(d)}">${esc(displayDate(d, { weekday: "short", day: "numeric", month: "short" }))}</option>`).join("")}</select></label><div class="rs-pick hidden">${exps.map((e) => `<label><input type="checkbox" name="pick" value="${esc(e.id)}"><span>${esc(displayDate(e.date, { day: "numeric", month: "short" }))} · ${esc(e.label || e.category)} · <b>${money.format(Number(e.amount || 0))}</b></span></label>`).join("")}</div><span class="kicker">SHARED BY</span><div class="rs-units">${units.map((g, k) => `<label><span>${esc(unitLabel(g))}</span><input type="checkbox" name="unit" value="${k}" checked></label>`).join("")}</div><p class="rs-preview form-help"></p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Update expenses</button></div></form>`);
    const form = $("#resplitForm");
    const pickIds = () => { const fd = new FormData(form); const sc = fd.get("scope"); return sc === "day" ? exps.filter((e) => String(e.date).slice(0, 10) === fd.get("day")).map((e) => String(e.id)) : sc === "pick" ? fd.getAll("pick").map(String) : exps.map((e) => String(e.id)); };
    const value = () => { const on = new FormData(form).getAll("unit").map(Number); return on.length === units.length ? "" : on.flatMap((k) => units[k]).join("|"); };
    const upd = () => { const fd = new FormData(form); form.querySelector(".rs-day").classList.toggle("hidden", fd.get("scope") !== "day"); form.querySelector(".rs-pick").classList.toggle("hidden", fd.get("scope") !== "pick"); const ids = pickIds(); const n = fd.getAll("unit").length; const sum = exps.filter((e) => ids.includes(String(e.id))).reduce((s, e) => s + Number(e.amount || 0), 0); form.querySelector(".rs-preview").innerHTML = n ? `<b>${ids.length} expense${ids.length === 1 ? "" : "s"}</b> (${money.format(sum)}) will be shared by <b>${n}</b> of ${units.length} · about ${money.format(Math.round(sum / n))} each. Settle up recalculates automatically.` : "Choose at least one share."; };
    form.addEventListener("change", upd); upd();
    const cx = form.querySelector("[data-cancel]"); if (cx) cx.addEventListener("click", closeModal);
    form.addEventListener("submit", async (ev) => { ev.preventDefault(); const ids = pickIds(); if (!ids.length) return toast("Choose at least one expense", true); if (!new FormData(form).getAll("unit").length) return toast("Choose at least one share", true); const v = value();
      try { if (!state.demoMode) await api("resplitExpenses", authPayload({ ids, sharedBy: v })); state.data.expenses.forEach((e) => { if (ids.includes(String(e.id))) e.sharedBy = v; }); closeModal(); render(); toast(`${ids.length} expense${ids.length === 1 ? "" : "s"} re-split`); } catch (error) { toast(error.message, true); } });
  }
  function openCurrencySetup() {
    if (!isAdmin()) return toast("Administrator access required", true);
    const t = state.data.trip;
    showModal("Second currency", `<form class="modal-form" id="currencyForm"><p class="form-help">For foreign trips. Travellers can then enter amounts in this currency; MyTrip saves the ₹ value with the rate locked to each expense.</p><label>Currency code<select name="altCurrency"><option value="">None — ₹ only</option>${["USD", "EUR", "GBP", "THB", "AED", "SGD", "MYR", "LKR", "NPR", "BTN", "IDR", "VND", "JPY", "AUD"].map((c) => `<option ${String(t.altCurrency || "") === c ? "selected" : ""}>${c}</option>`).join("")}</select></label><label>1 unit = how many ₹?<input name="altRate" type="number" step="0.0001" min="0" value="${esc(t.altRate || "")}" placeholder="e.g. 2.43"></label><p class="form-help">Use your card or exchange rate. Each expense can still change it.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save</button></div></form>`);
    const cx = document.querySelector("#currencyForm [data-cancel]"); if (cx) cx.addEventListener("click", closeModal);
    $("#currencyForm").addEventListener("submit", async (ev) => { ev.preventDefault(); const fd = new FormData(ev.target); const trip = { altCurrency: String(fd.get("altCurrency") || ""), altRate: String(fd.get("altRate") || "") };
      if (trip.altCurrency && !(Number(trip.altRate) > 0)) return toast("Enter the ₹ rate for 1 " + trip.altCurrency, true);
      try { if (!state.demoMode) await api("updateTrip", authPayload({ trip })); Object.assign(state.data.trip, trip); closeModal(); render(); toast(trip.altCurrency ? `${trip.altCurrency} turned on for this trip` : "Back to ₹ only"); } catch (error) { toast(error.message, true); } });
  }
  function injectCurrencyBlock(form) {
    const t = (state.data && state.data.trip) || {}; const cur = String(t.altCurrency || ""); if (!cur || !form || form.querySelector(".fx-block")) return;
    const amt = form.querySelector('input[name="amount"]'); if (!amt) return;
    const ex = (state.data.expenses || []).find((e) => form.dataset.recordId && String(e.id) === form.dataset.recordId) || {};
    const on = String(ex.currency || "") === cur && Number(ex.foreignAmount) > 0;
    const wrap = document.createElement("div"); wrap.className = "fx-block";
    wrap.innerHTML = `<div class="fx-toggle"><label><input type="radio" name="fxMode" value="inr" ${on ? "" : "checked"}><span>₹ INR</span></label><label><input type="radio" name="fxMode" value="alt" ${on ? "checked" : ""}><span>${esc(cur)}</span></label></div><div class="fx-fields ${on ? "" : "hidden"}"><label>${esc(cur)} amount<input name="foreignAmount" type="number" inputmode="decimal" step="0.01" min="0" value="${on ? esc(ex.foreignAmount) : ""}"></label><label>Rate ₹<input name="fxRate" type="number" step="0.0001" min="0" value="${esc(on ? ex.fxRate : t.altRate || "")}"></label><input type="hidden" name="currency" value="${on ? esc(cur) : ""}"><p class="fx-result"></p></div>`;
    const host = amt.closest("label") || amt; host.insertAdjacentElement("afterend", wrap);
    const calc = () => { const alt = wrap.querySelector('input[name="fxMode"]:checked').value === "alt"; wrap.querySelector(".fx-fields").classList.toggle("hidden", !alt); amt.readOnly = alt; wrap.querySelector('input[name="currency"]').value = alt ? cur : "";
      if (!alt) { wrap.querySelector('input[name="foreignAmount"]').value = ""; wrap.querySelector(".fx-result").textContent = ""; return; }
      const f = Number(wrap.querySelector('input[name="foreignAmount"]').value || 0), r = Number(wrap.querySelector('input[name="fxRate"]').value || 0);
      if (f > 0 && r > 0) { amt.value = (Math.round(f * r * 100) / 100).toString(); wrap.querySelector(".fx-result").innerHTML = `≈ <b>${money.format(f * r)}</b> · rate locked to this expense`; } else wrap.querySelector(".fx-result").textContent = "Enter amount and rate";
    };
    wrap.addEventListener("input", calc); wrap.addEventListener("change", calc); calc();
  }
  new MutationObserver(() => { document.querySelectorAll('#modal form[data-form="expense"], #modal form#planPaymentForm').forEach(injectCurrencyBlock); }).observe(document.getElementById("modal") || document.body, { childList: true, subtree: true });
  // Production invitations use the permanent domain; previews stay local.
  function mytripPublicLink(params) {
    const current = new URL(location.href);
    const production = current.origin === "https://mytrip.sutartech.com" ||
      (current.origin === "https://sutartech.github.io" && /^\/MyTrip(?:\/|$)/i.test(current.pathname));
    const url = production ? new URL("https://mytrip.sutartech.com/") : new URL(current.pathname, current.origin);
    url.search = params.toString();
    return url.href;
  }
  async function loadJoinAdmin() {
    const box = document.getElementById("joinAdmin"); if (!box) return;
    let d; try { d = state.demoMode ? { invite: {}, requests: [] } : await api("listJoinRequests", authPayload({})); } catch (error) { box.innerHTML = `<span class="kicker">JOIN BY LINK</span><p class="form-help">Update the backend to v4.22.0 to use join links.</p>`; return; }
    const inv = d.invite || {}; const p = new URLSearchParams({ join: inv.inviteCode || "" }); if (!validApiUrl(config.API_URL) && apiUrlReady()) p.set("api", apiUrl);
    const link = mytripPublicLink(p);
    const req = (d.requests || []).map((r) => `<li><span><b>${esc(r.name)}</b><small>${esc(r.travellerId)}${r.phone ? " · " + esc(r.phone) : ""}</small></span><button type="button" data-join-ok="${esc(r.id)}">Allow</button><button type="button" class="ghost" data-join-no="${esc(r.id)}" aria-label="Reject">✕</button></li>`).join("");
    box.innerHTML = `<span class="kicker">JOIN BY LINK · NO PASSWORD TO SHARE</span>${inv.inviteCode ? `<div class="copy-field"><input value="${esc(link)}" readonly><button type="button" data-join-copy="${esc(link)}">Copy</button></div><div class="join-row"><a class="join-wa" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`Join our trip "${state.data.trip.name}" on MyTrip: ${link}`)}">✆ Send on WhatsApp</a><button type="button" data-join-off>Switch off</button></div><small>New people can ${inv.inviteRole === "Viewer" ? "view" : "view and add"} · expires ${esc(String(inv.inviteExpires || "").slice(0, 10) || "—")} · you approve each one</small>` : `<p class="form-help">Create a link anyone can open to request to join. They set their own password; you approve them.</p><div class="join-row"><select id="joinRole"><option value="Editor">Can view + add</option><option value="Viewer">View only</option></select><button type="button" data-join-create>Create link</button></div>`}${req ? `<span class="kicker">WAITING FOR YOU</span><ul class="join-list">${req}</ul>` : ""}`;
  }
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-resplit],[data-currency-setup],[data-join-create],[data-join-off],[data-join-copy],[data-join-ok],[data-join-no]"); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    if (t.matches("[data-resplit]")) return openResplit();
    if (t.matches("[data-currency-setup]")) return openCurrencySetup();
    if (t.dataset.joinCopy) { try { await navigator.clipboard.writeText(t.dataset.joinCopy); } catch {} return toast("Join link copied"); }
    try {
      if (t.matches("[data-join-create]")) await api("createTripInvite", authPayload({ role: ($("#joinRole") || {}).value || "Editor" }));
      else if (t.matches("[data-join-off]")) await api("disableTripInvite", authPayload({}));
      else if (t.dataset.joinOk) { const r = await api("approveJoinRequest", authPayload({ id: t.dataset.joinOk })); toast(`${(r && r.travellerId) || "Traveller"} added to this trip`); }
      else if (t.dataset.joinNo) { await api("rejectJoinRequest", authPayload({ id: t.dataset.joinNo })); toast("Request rejected"); }
      loadJoinAdmin();
    } catch (error) { toast(error.message, true); }
  }, true);
  function inviteCodeFromLink(value) {
    try {
      const u = new URL(String(value || "").trim());
      const canonical = u.origin === "https://mytrip.sutartech.com" && /^\/(?:index\.html)?$/.test(u.pathname);
      const legacy = u.origin === "https://sutartech.github.io" && /^\/MyTrip\/(?:index\.html)?$/i.test(u.pathname);
      if ((!canonical && !legacy) || u.username || u.password) return "";
      return String(u.searchParams.get("join") || "").trim();
    } catch { return ""; }
  }
  function updateDemoFeedbackBars() {
    syncTestingTabVisibility();
    for (const id of ["demoHubFeedback", "demoTripFeedback"]) {
      const bar = document.getElementById(id);
      if (bar) bar.hidden = !state.demoMode;
    }
  }

  function openTesterFeedback() {
    window.location.assign("https://play.google.com/store/apps/details?id=com.sutartech.mytrip");
  }

  function openTesterInvitation() {
    if (state.authenticated) return toast("Sign out before joining with a new tester account.", true);
    showModal("Join a private trip", `<form class="modal-form" id="testerLinkForm" novalidate>
      <style>
        #modal .modal-text-size{display:none!important}
        #testerLinkForm .join-demo{background:#e7f6f3;color:#114b45;padding:12px;border-radius:14px;display:grid;gap:8px}
        #testerLinkForm .join-demo button{min-height:44px;background:#08695f;color:white;width:100%;border-radius:10px}
        #testerLinkForm #joinHint{font-size:15px;line-height:1.45;color:#164b49}
        #testerLinkForm input{min-width:0;width:100%;box-sizing:border-box}
      </style>
      <label>Private invitation link<input name="link" type="url" required autocomplete="off" aria-describedby="joinHint" placeholder="Paste the organiser’s link"></label>
      <div class="join-demo"><span id="joinHint" role="status">Testing MyTrip on Google Play? Try the demo without a link or login.</span>
      <button type="button" id="joinStartDemo">Start Demo</button></div>
      <details><summary>Where do I get a private link?</summary><p>Ask the trip administrator to open the trip and choose + Invite → Join by link → Create link → Copy. If a link already exists, they can copy it directly.</p></details>
      <div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Continue</button></div></form>`);
    const form = $("#testerLinkForm"), input = form.elements.link, hint = $("#joinHint");
    const initial = hint.textContent;
    form.querySelector("[data-cancel]").addEventListener("click", closeModal);
    $("#joinStartDemo").addEventListener("click", () => {
      closeModal();
      $("#previewDemoButton").click();
    });
    function guide(submitted) {
      let play = false;
      try { play = new URL(input.value.trim()).hostname === "play.google.com"; } catch {}
      input.setAttribute("aria-invalid", String(play || submitted));
      hint.textContent = play ? "This Google Play link is for joining the testing programme. Tap Start Demo to explore MyTrip."
        : submitted ? "Paste the complete private link from your trip administrator, or start the demo without one." : initial;
    }
    input.addEventListener("input", () => guide(false));
    form.addEventListener("submit", event => {
      event.preventDefault();
      const code = inviteCodeFromLink(input.value);
      if (!code) { guide(true); input.blur(); $("#joinStartDemo").focus(); return; }
      showJoinByInvite(code);
    });
  }
  let inviteLookupRunning = false;
  async function showJoinByInvite(code) {
    if (state.authenticated) return toast("Sign out before requesting a new traveller account.", true);
    if (!String(code || "").trim() || inviteLookupRunning) return;
    inviteLookupRunning = true;
    let info;
    try { info = await api("getInviteInfo", { code }); }
    catch (error) { toast(error.message, true); return; }
    finally { inviteLookupRunning = false; }
    if (state.authenticated) return;
    showModal(`Join ${info.tripName || "this trip"}`, `<form class="modal-form" id="inviteRegistrationForm"><p class="form-help">${esc(info.destination || "")}${info.startDate ? " · " + esc(displayDate(info.startDate)) : ""}. Create your own account. The trip administrator must approve your request before you sign in.</p><label>Your name<input name="name" required maxlength="80" autocomplete="name"></label><label>Username <small>(optional — we'll make one)</small><input name="username" maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,39}" autocomplete="username"></label><label>Phone <small>(optional)</small><input name="phone" type="tel" maxlength="30" autocomplete="tel"></label><label>Choose a password<input name="p1" type="password" minlength="8" maxlength="64" required autocomplete="new-password"></label><label>Repeat password<input name="p2" type="password" minlength="8" maxlength="64" required autocomplete="new-password"></label><label><span><input name="acceptGuidelines" type="checkbox" required> I agree to the <a href="./community-guidelines.html" target="_blank" rel="noopener">community guidelines</a> and acknowledge the <a href="./privacy.html" target="_blank" rel="noopener">privacy policy</a>.</span></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Request to join</button></div></form>`);
    const form = $("#inviteRegistrationForm");
    form.querySelector("[data-cancel]").addEventListener("click", closeModal);
    form.addEventListener("submit", async ev => {
      ev.preventDefault();
      if (state.authenticated || form.dataset.submitting === "true") return;
      const fd = new FormData(form), p = String(fd.get("p1") || "");
      if (p.length < 8 || p.length > 64) return toast("Choose a password of 8–64 characters.", true);
      if (p !== String(fd.get("p2") || "")) return toast("The two passwords do not match.", true);
      if (!fd.has("acceptGuidelines")) return toast("Please accept the community guidelines first.", true);
      const btn = form.querySelector("button[type=submit]"); form.dataset.submitting = "true"; btn.disabled = true; btn.textContent = "Sending…";
      try {
        const r = await api("joinTripByInvite", { code, name: fd.get("name"), username: fd.get("username"), phone: fd.get("phone"), password: p });
        const username = String(r.travellerId || "");
        form.reset();
        if (!form.isConnected || state.authenticated) return;
        showModal("Request sent", `<div class="modal-form"><p>Your username: <b>${esc(username)}</b>. Keep it safely.</p><p class="form-help">Your request is awaiting administrator approval for <b>${esc(r.tripName || "the trip")}</b>. Once approved, open MyTrip and sign in with your new username and password. Please do not submit another request.</p><div class="form-actions"><button type="button" data-cancel>Back to sign in</button></div></div>`);
        $("#modalBody [data-cancel]").addEventListener("click", () => { closeModal(); $("#loginUsername").value = username; $("#loginPassword").focus(); });
        const url = new URL(location.href); url.searchParams.delete("join"); history.replaceState(null, "", url.pathname + url.search + url.hash);
      } catch (error) { form.dataset.submitting = "false"; btn.disabled = false; btn.textContent = "Request to join"; toast(error.message, true); }
    });
  }
  /* ---- v4.51.0: change history + backups (admin) ---- */
  function agoText(iso) { const s = (Date.now() - new Date(iso).getTime()) / 1000; if (!(s >= 0)) return ""; if (s < 60) return "just now"; if (s < 3600) return Math.floor(s / 60) + " min ago"; if (s < 86400) return Math.floor(s / 3600) + " h ago"; return displayDate(String(iso).slice(0, 10), { day: "numeric", month: "short" }) + " " + new Date(iso).toTimeString().slice(0, 5); }
  async function openHistory() {
    showModal("Change history", `<div class="modal-form"><p class="form-help">Loading…</p></div>`);
    let rows; try { rows = state.demoMode ? [{ details: "Added Expenses — Dinner · ₹4280", createdBy: "Sarada", createdAt: new Date().toISOString(), action: "addExpense" }] : await api("listActivity", authPayload({ limit: 200 })); } catch (error) { return showModal("Change history", `<div class="modal-form"><p class="form-help">${esc(/Unknown action/i.test(error.message) ? "Update the backend to v4.23.0 to see history." : error.message)}</p><div class="form-actions"><button type="button" data-hx-close>Close</button></div></div>`); }
    const icon = (a) => /^delete|^remove|^reject|^archive/.test(a) ? ["✕", "hx-del"] : /^add|^upload|^create|^approve/.test(a) ? ["＋", "hx-add"] : ["✎", "hx-edit"];
    const list = (rows || []).map((r) => { const [g, c] = icon(String(r.action || "")); return `<li><i class="${c}">${g}</i><span><b>${esc(r.details || r.action)}</b><small>${esc(r.createdBy || "—")} · ${esc(agoText(r.createdAt))}</small></span></li>`; }).join("");
    showModal("Change history", `<div class="modal-form"><p class="form-help">Latest ${(rows || []).length} changes in this trip. Only the Administrator sees this.</p>${list ? `<ul class="hx-list">${list}</ul>` : `<p class="form-help">No changes recorded yet.</p>`}<div class="form-actions"><button type="button" data-hx-close>Close</button></div></div>`);
  }

  let accessAuditData = null;
  const accessAuditView = { group: "all", tripId: "", days: 7, query: "" };
  function accessAuditGroup(row) {
    const event = String(row.event || "");
    if (event === "SIGN_IN_FAILED") return "failed";
    if (/QUICK_EXPENSE|SHARED_LINK/.test(event) || String(row.role) === "shared-link") return "links";
    if (event === "DATA_CHANGE") return "changes";
    if (/SIGN_IN|TRIP_OPENED|SIGN_OUT|IDLE_TIMEOUT|SESSION/.test(event)) return "signins";
    return "other";
  }
  function accessAuditEvent(row) {
    const labels = {
      SIGN_IN_SUCCESS: "Signed in", SIGN_IN_FAILED: "Sign-in failed", TRIP_OPENED: "Opened trip",
      SIGN_OUT: "Signed out", IDLE_TIMEOUT: "Idle auto sign-out", QUICK_EXPENSE_ADDED: "Quick expense submitted",
      SHARED_LINK_CREATED: "Quick link generated", SHARED_LINK_PAUSED: "Quick link paused",
      SHARED_LINK_RESUMED: "Quick link resumed", SHARED_LINK_PERIOD_CHANGED: "Quick-link period changed",
      DATA_CHANGE: "Dashboard data changed", SESSION_ACTIVITY: "Session activity"
    };
    return labels[String(row.event || "")] || String(row.event || "Activity").replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());
  }
  function accessAuditBadge(row) {
    if (String(row.event) === "SIGN_IN_FAILED" || row.success === false) return ["FAILED", "failed"];
    if (String(row.role) === "shared-link") return ["UNVERIFIED LINK", "unverified"];
    if (String(row.role) === "shared") return ["SHARED ACCESS", "shared"];
    if (String(row.event) === "DATA_CHANGE") return ["SIGNED-IN CHANGE", "change"];
    return ["VERIFIED ACCOUNT", "verified"];
  }
  function accessAuditRows() {
    if (!accessAuditData) return [];
    const cutoff = accessAuditView.days ? Date.now() - accessAuditView.days * 86400000 : 0;
    const q = accessAuditView.query.trim().toLowerCase();
    return (accessAuditData.rows || []).filter((row) => {
      if (cutoff && new Date(row.createdAt).getTime() < cutoff) return false;
      if (accessAuditView.tripId && String(row.tripId) !== accessAuditView.tripId) return false;
      if (accessAuditView.group !== "all" && accessAuditGroup(row) !== accessAuditView.group) return false;
      if (q && ![row.accountName, row.accountId, row.details, row.tripId, row.deviceType, row.browser, row.operatingSystem, row.method, accessAuditEvent(row)].join(" ").toLowerCase().includes(q)) return false;
      return true;
    });
  }
  function accessAuditTripName(tripId) {
    const trip = (accessAuditData?.trips || []).find((item) => String(item.tripId) === String(tripId));
    return trip ? `${trip.name} · ${trip.tripId}` : (tripId || "Account level");
  }
  function accessAuditTime(value) {
    const date = new Date(value);
    if (isNaN(date.getTime())) return "—";
    return date.toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }
  function renderAccessAudit() {
    const body = $("#modalBody"); if (!body || !accessAuditData) return;
    const rows = accessAuditRows();
    const signIns = rows.filter((r) => String(r.event) === "SIGN_IN_SUCCESS").length;
    const quickEntries = rows.filter((r) => String(r.event) === "QUICK_EXPENSE_ADDED").length;
    const failed = rows.filter((r) => String(r.event) === "SIGN_IN_FAILED" || r.success === false).length;
    const devices = new Set(rows.filter((r) => r.deviceType || r.browser).map((r) => [r.deviceType, r.browser, r.operatingSystem].join("|"))).size;
    const period = accessAuditView.days === 1 ? "LAST 24 HOURS" : accessAuditView.days ? `LAST ${accessAuditView.days} DAYS` : "ALL AVAILABLE RECORDS";
    const tripOptions = (accessAuditData.trips || []).map((trip) => `<option value="${esc(trip.tripId)}"${accessAuditView.tripId === trip.tripId ? " selected" : ""}>${esc(trip.name)} · ${esc(trip.tripId)}</option>`).join("");
    const cards = rows.slice(0, 250).map((row) => {
      const [badge, badgeClass] = accessAuditBadge(row), group = accessAuditGroup(row);
      const device = [row.deviceType, row.browser, row.operatingSystem].filter(Boolean).join(" · ");
      const where = [row.timezone, row.language].filter(Boolean).join(" · ");
      const account = row.accountName || row.accountId || (group === "links" ? "Shared link" : "Unknown account");
      return `<article class="access-audit-row ${esc(group)}"><i>${group === "failed" ? "!" : group === "links" ? "⚡" : group === "changes" ? "✎" : "✓"}</i><div class="access-audit-main"><span class="access-audit-badge ${badgeClass}">${badge}</span><h3>${esc(account)}</h3><b>${esc(accessAuditEvent(row))}</b><p>${esc(row.details || "No additional detail")}</p><small>${esc(accessAuditTripName(row.tripId))}${row.accountId ? ` · ${esc(row.accountId)}` : ""}</small></div><div class="access-audit-meta"><time>${esc(accessAuditTime(row.createdAt))}</time>${row.method ? `<span>${esc(row.method)}</span>` : ""}${device ? `<span>${esc(device)}</span>` : ""}${where ? `<span>${esc(where)}</span>` : ""}${row.linkPassId ? `<code>Link …${esc(String(row.linkPassId).slice(-6))}</code>` : ""}</div></article>`;
    }).join("");
    body.innerHTML = `<section class="access-audit-shell"><div class="access-audit-intro"><div><span>ADMINISTRATOR ONLY · ${period}</span><h2>Who used MyTrip—and how</h2><p>Account identities are verified at sign-in. No-login link names are self-declared and clearly marked unverified.</p></div><button type="button" data-access-refresh>↻ Refresh</button></div><div class="access-audit-stats"><article><i>✓</i><b>${signIns}</b><span>Successful sign-ins</span></article><article><i>⚡</i><b>${quickEntries}</b><span>Quick-link entries</span></article><article class="danger"><i>!</i><b>${failed}</b><span>Failed attempts</span></article><article><i>▣</i><b>${devices}</b><span>Devices seen</span></article></div><div class="access-audit-controls"><div class="access-audit-tabs">${[["all","All activity"],["signins","Sign-ins"],["links","Quick links"],["changes","Changes"],["failed","Failed"]].map(([value,label]) => `<button type="button" data-audit-group="${value}" class="${accessAuditView.group === value ? "active" : ""}">${label}</button>`).join("")}</div><label>Trip<select data-audit-trip><option value="">All trips</option>${tripOptions}</select></label><label>Period<select data-audit-days><option value="1"${accessAuditView.days === 1 ? " selected" : ""}>Last 24 hours</option><option value="7"${accessAuditView.days === 7 ? " selected" : ""}>Last 7 days</option><option value="30"${accessAuditView.days === 30 ? " selected" : ""}>Last 30 days</option><option value="0"${accessAuditView.days === 0 ? " selected" : ""}>All records</option></select></label><label class="access-audit-search">Search<input data-audit-search type="search" value="${esc(accessAuditView.query)}" placeholder="Name, username, device or action"></label></div><div class="access-audit-heading"><div><b>${rows.length} matching ${rows.length === 1 ? "record" : "records"}</b><small>Passwords, OTPs, full link tokens, IP addresses and GPS are never stored.</small></div><button type="button" data-access-export ${rows.length ? "" : "disabled"}>⇩ Export CSV</button></div><div class="access-audit-list">${cards || `<div class="access-audit-empty"><b>No matching activity</b><p>Try another period, trip or activity type.</p></div>`}</div><div class="form-actions"><button type="button" data-hx-close>Close</button></div></section>`;
    body.querySelectorAll("[data-audit-group]").forEach((button) => button.addEventListener("click", () => { accessAuditView.group = button.dataset.auditGroup; renderAccessAudit(); }));
    body.querySelector("[data-audit-trip]").addEventListener("change", (event) => { accessAuditView.tripId = event.target.value; renderAccessAudit(); });
    body.querySelector("[data-audit-days]").addEventListener("change", (event) => { accessAuditView.days = Number(event.target.value); renderAccessAudit(); });
    body.querySelector("[data-audit-search]").addEventListener("input", (event) => { accessAuditView.query = event.target.value; const position = event.target.selectionStart; clearTimeout(renderAccessAudit.searchTimer); renderAccessAudit.searchTimer = setTimeout(() => { renderAccessAudit(); const input = $("[data-audit-search]"); if (input) { input.focus(); try { input.setSelectionRange(position, position); } catch {} } }, 180); });
    body.querySelector("[data-access-refresh]").addEventListener("click", openAccessAudit);
    body.querySelector("[data-access-export]")?.addEventListener("click", downloadAccessAuditCsv);
    body.querySelector("[data-hx-close]").addEventListener("click", closeModal);
  }
  function downloadAccessAuditCsv() {
    const rows = accessAuditRows(), q = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const head = ["Date and time", "Event", "Account name", "Username", "Role", "Trip", "Method", "Status", "Details", "Device", "Browser", "Operating system", "Timezone", "Link ID"];
    const values = rows.map((row) => [accessAuditTime(row.createdAt), accessAuditEvent(row), row.accountName, row.accountId, row.role, accessAuditTripName(row.tripId), row.method, accessAuditBadge(row)[0], row.details, row.deviceType, row.browser, row.operatingSystem, row.timezone, row.linkPassId]);
    const csv = "\ufeff" + [head, ...values].map((line) => line.map(q).join(",")).join("\r\n");
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" })); a.download = `MyTrip-Access-Audit-${localDateKey()}.csv`; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1200);
  }
  async function openAccessAudit() {
    if (!isAdmin()) return toast("Administrator access required", true);
    showModal("Access & audit", `<div class="access-audit-loading"><i>◆</i><b>Loading verified access records…</b><p>Combining sign-ins, shared-link submissions and dashboard changes.</p></div>`);
    try {
      accessAuditData = state.demoMode ? { trips: demoTrips, rows: [
        { id:"A1", accountId:"admin", accountName:"Administrator", role:"administrator", event:"SIGN_IN_SUCCESS", method:"password", success:true, deviceType:"Mobile", browser:"Chrome", operatingSystem:"Android 14", timezone:"Asia/Kolkata", createdAt:new Date().toISOString() },
        { id:"A2", tripId:"GOA26", accountId:"SHARED-LINK", accountName:"Shared expense link", role:"shared-link", event:"QUICK_EXPENSE_ADDED", method:"no-login link", success:true, details:"Lunch · Paid by Rohan · Entered by Anita", deviceType:"Mobile", browser:"Chrome", operatingSystem:"Android", timezone:"Asia/Kolkata", linkPassId:"QXP-DEMO42", createdAt:new Date(Date.now()-1800000).toISOString() }
      ] } : await api("listAccessAudit", { ...adminAuth(state.pin), limit: 500 });
      renderAccessAudit();
    } catch (error) { $("#modalBody").innerHTML = `<div class="danger-note"><b>Access history could not be loaded</b><p>${esc(error.message)}</p></div><div class="form-actions"><button type="button" data-hx-close>Close</button></div>`; $("[data-hx-close]").addEventListener("click", closeModal); }
  }
  async function openBackups() {
    showModal("Backups", `<div class="modal-form"><p class="form-help">Loading…</p></div>`);
    let d; try { d = state.demoMode ? { nightly: true, folderUrl: "#", backups: [] } : await api("listBackups", authPayload({})); } catch (error) { return showModal("Backups", `<div class="modal-form"><p class="form-help">${esc(/Unknown action/i.test(error.message) ? "Update the backend to v4.23.0 and press Run All to turn on backups." : error.message)}</p><div class="form-actions"><button type="button" data-hx-close>Close</button></div></div>`); }
    const items = (d.backups || []).map((f) => `<li><i class="hx-add">▤</i><span><b>${esc(f.name)}</b><small>${esc(agoText(f.createdAt))}</small></span><a href="${esc(f.url)}" target="_blank" rel="noopener">Open</a></li>`).join("");
    showModal("Backups", `<div class="modal-form"><div class="bk-status ${d.nightly ? "on" : "off"}"><b>${d.nightly ? "● Nightly backup is ON" : "○ Nightly backup is OFF"}</b><small>${d.nightly ? "A full copy of the Sheet is saved every night around 2 AM. The latest 14 are kept." : "Press Run All in Apps Script once to switch it on."}</small></div>${items ? `<ul class="hx-list">${items}</ul>` : `<p class="form-help">No backups yet.</p>`}<p class="form-help"><b>To restore:</b> open a backup, check it, then in Apps Script set it as the MyTrip spreadsheet (or copy the rows you need back). Your live data is never overwritten automatically.</p><div class="form-actions"><a class="ghost-link" href="${esc(d.folderUrl || "#")}" target="_blank" rel="noopener">Open folder</a><button type="button" data-backup-now>Back up now</button><button type="button" data-hx-close>Close</button></div></div>`);
  }
  document.addEventListener("click", async (e) => {
    const t = e.target.closest("[data-history],[data-access-audit],[data-backups],[data-backup-now],[data-hx-close]"); if (!t) return;
    e.preventDefault(); e.stopPropagation();
    if (t.matches("[data-hx-close]")) return closeModal();
    if (!isAdmin()) return toast("Administrator access required", true);
    if (t.matches("[data-access-audit]")) return openAccessAudit();
    if (t.matches("[data-history]")) return openHistory();
    if (t.matches("[data-backups]")) return openBackups();
    t.disabled = true; t.textContent = "Backing up…";
    try { const r = state.demoMode ? { name: "Demo" } : await api("backupNow", authPayload({})); toast(`Backup saved · ${r.name}`); openBackups(); } catch (error) { t.disabled = false; t.textContent = "Back up now"; toast(error.message, true); }
  }, true);
  /* ---- v4.52.0 part 4: undo · cover · sync pill · share day ---- */
  function heroCover() { return { cls: "", style: "", img: "" }; }
  let syncPillTimer = 0;

  function syncPill(mode) {
    let el = document.getElementById("syncPill");
    if (!mode) { if (el) el.remove(); return; }
    if (!el) { el = document.createElement("div"); el.id = "syncPill"; el.className = "sync-pill"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.dataset.mode = mode;
    el.innerHTML = mode === "refreshing" ? "<i></i>Updating…" : mode === "done" ? "✓ Up to date" : "☁ Offline · saved copy";
    clearTimeout(syncPillTimer); if (mode === "done") syncPillTimer = setTimeout(() => syncPill(""), 1600);
  }
  const pendingDeletes = new Map();
  function undoableDelete(sheet, collection, id, label) {
    const list = state.data[collection] || []; const index = list.findIndex((x) => String(x.id) === String(id));
    if (index < 0) return;
    if (sheet === "Expenses") { financialMutationRevision++; state.mtSettleOpen = true; }
    const [item] = list.splice(index, 1);
    hydrateShell(); render(); updatePrintArea();
    try { navigator.vibrate && navigator.vibrate(10); } catch {}
    const key = sheet + ":" + id;
    const commit = async () => { if (sheet === "Expenses") financialMutationRevision++; pendingDeletes.delete(key); hideUndoBar(key); if (state.demoMode) return; try { const result = await api("deleteRecord", authPayload({ sheet, id })); if (sheet === "Expenses" && result?.queued) { (state.data[collection] || []).splice(Math.min(index, (state.data[collection] || []).length), 0, item); hydrateShell(); render(); updatePrintArea(); toast("Deletion waiting to sync · confirmed totals restored"); } } catch (error) { (state.data[collection] || []).splice(Math.min(index, (state.data[collection] || []).length), 0, item); hydrateShell(); render(); toast(error.message, true); } };
    const timer = setTimeout(commit, 5000);
    pendingDeletes.set(key, { timer, commit, payload: authPayload({ sheet, id }) });
    showUndoBar(key, label, () => { clearTimeout(timer); pendingDeletes.delete(key); if (sheet === "Expenses") financialMutationRevision++; const arr = state.data[collection] || (state.data[collection] = []); arr.splice(Math.min(index, arr.length), 0, item); hydrateShell(); render(); updatePrintArea(); toast("Restored"); });
  }
  function showUndoBar(key, label, onUndo) {
    let el = document.getElementById("undoBar");
    if (!el) { el = document.createElement("div"); el.id = "undoBar"; el.className = "undo-bar"; el.setAttribute("role", "status"); document.body.appendChild(el); }
    el.dataset.key = key; el.innerHTML = `<span>${esc(label)}</span><button type="button">Undo</button><i></i>`;
    el.classList.remove("show"); void el.offsetWidth; el.classList.add("show");
    el.querySelector("button").onclick = () => { onUndo(); el.classList.remove("show"); };
  }
  function hideUndoBar(key) { const el = document.getElementById("undoBar"); if (el && el.dataset.key === key) el.classList.remove("show"); }
  window.addEventListener("pagehide", () => {
    if (!pendingDeletes.size) return;
    const q = readOfflineQueue(); pendingDeletes.forEach((p) => { clearTimeout(p.timer); q.push({ action: "deleteRecord", payload: p.payload, at: Date.now() }); }); pendingDeletes.clear(); writeOfflineQueue(q);
  });
  async function shareDayImage() {
    try {
      const t = state.data.trip || {}; const today = localDateKey();
      const plans = canViewItinerary() ? state.data.itinerary.filter((x) => String(x.date).slice(0, 10) === today).sort((a, b) => String(a.time).localeCompare(String(b.time))).slice(0, 6) : [];
      const spentToday = canViewExpenses() ? state.data.expenses.filter((x) => String(x.date || "").slice(0, 10) === today).reduce((a, x) => a + Number(x.amount || 0), 0) : 0;
      const W = 1080, H = 1350, c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d");
      const grad = g.createLinearGradient(0, 0, 0, H); grad.addColorStop(0, "#0F6E6A"); grad.addColorStop(1, "#0A3F3D"); g.fillStyle = grad; g.fillRect(0, 0, W, H);
      const F = (w, s) => `${w} ${s}px system-ui, -apple-system, "Segoe UI", sans-serif`;
      g.fillStyle = "rgba(255,255,255,.75)"; g.font = F(800, 30); g.fillText(("MYTRIP · " + displayDate(today, { weekday: "long", day: "numeric", month: "long" })).toUpperCase(), 80, 130);
      g.fillStyle = "#fff"; g.font = F(800, 84); const title = String(t.name || t.destination || "Our trip"); g.fillText(title.length > 20 ? title.slice(0, 19) + "…" : title, 80, 240);
      g.font = F(600, 38); g.fillStyle = "rgba(255,255,255,.85)"; g.fillText(String(t.destination || ""), 80, 300);
      let y = 420; g.fillStyle = "rgba(255,255,255,.12)"; g.beginPath(); g.roundRect ? g.roundRect(60, y - 60, W - 120, Math.max(160, plans.length * 110 + 60), 36) : g.rect(60, y - 60, W - 120, Math.max(160, plans.length * 110 + 60)); g.fill();
      if (!plans.length) { g.fillStyle = "#fff"; g.font = F(600, 40); g.fillText("A free day — enjoy!", 110, y + 20); y += 120; }
      plans.forEach((p) => { g.fillStyle = "#9FE3D6"; g.font = F(800, 34); g.fillText(String(p.time || "—").slice(0, 5), 110, y); g.fillStyle = "#fff"; g.font = F(700, 40); const s = String(p.title || ""); g.fillText(s.length > 30 ? s.slice(0, 29) + "…" : s, 260, y); if (p.place) { g.fillStyle = "rgba(255,255,255,.7)"; g.font = F(500, 30); const pl = String(p.place); g.fillText(pl.length > 38 ? pl.slice(0, 37) + "…" : pl, 260, y + 42); } y += 110; });
      if (canViewExpenses()) { g.fillStyle = "rgba(255,255,255,.75)"; g.font = F(800, 30); g.fillText("SPENT TODAY", 80, H - 200); g.fillStyle = "#fff"; g.font = F(800, 72); g.fillText(money.format(Math.round(spentToday)), 80, H - 120); }
      g.fillStyle = "rgba(255,255,255,.55)"; g.font = F(700, 28); g.textAlign = "right"; g.fillText("made with MyTrip", W - 80, H - 70);
      const blob = await new Promise((r) => c.toBlob(r, "image/png")); const file = new File([blob], `MyTrip-${today}.png`, { type: "image/png" });
      if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: title }); return; }
      const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500); toast("Day card downloaded");
    } catch (error) { if (error && error.name === "AbortError") return; toast("Could not create the image on this device", true); }
  }
  document.addEventListener("click", (e) => { if (e.target.closest("[data-share-day]")) { e.preventDefault(); e.stopPropagation(); shareDayImage(); } }, true);
  function tripCollagePhotoChoices() {
    if (!state.data) return [];
    const input = [{ id: "trip-cover", photoUrl: state.data.trip.photoUrl, caption: "Trip cover" }, ...(state.data.photos || []).map((photo, index) => ({ ...photo, id: `gallery:${photo.id || index}`, caption: photo.caption || `Trip photo ${index + 1}` }))];
    const seen = new Set();
    return input.flatMap((photo) => {
      const raw = String(photo.photoUrl || "").trim();
      if (!/^(https:\/\/|blob:|data:image\/(?:jpeg|png|webp);base64,)/i.test(raw)) return [];
      let key = raw, thumbnail = raw, driveId = "";
      try {
        const url = new URL(raw);
        if (/^(?:drive\.google\.com|drive\.usercontent\.google\.com|lh3\.googleusercontent\.com)$/i.test(url.hostname)) {
          const match = url.pathname.match(/\/(?:file\/)?d\/([A-Za-z0-9_-]+)/), id = match ? match[1] : url.searchParams.get("id");
          if (id) { driveId = id; key = `drive:${id}`; thumbnail = `https://drive.google.com/thumbnail?id=${encodeURIComponent(id)}&sz=w360`; }
        } else if (url.protocol === "https:") {
          const canonical = new URL(raw); ["w", "h", "width", "height", "sz", "q", "auto", "fit", "crop"].forEach((name) => canonical.searchParams.delete(name)); canonical.hash = ""; key = canonical.href;
          if (url.hostname === "images.unsplash.com") { url.searchParams.set("w", "360"); url.searchParams.set("q", "75"); thumbnail = url.href; }
        }
      } catch {}
      if (seen.has(key)) return []; seen.add(key);
      return [{ id: String(photo.id), caption: String(photo.caption || "Trip memory"), url: thumbnail, driveId, backendPhotoId: String(photo.id).replace(/^gallery:/, "") }];
    });
  }
  function expensePrintPhotoChoices() { return canViewExpenses() ? tripCollagePhotoChoices() : []; }
  function tripHeaderPhotoSettings() {
    const trip = state.data.trip; let ids = trip.headerPhotoIds;
    if (typeof ids === "string") { try { ids = JSON.parse(ids); } catch { ids = []; } }
    return { enabled: trip.headerCollageEnabled === true || String(trip.headerCollageEnabled).toUpperCase() === "TRUE", ids: Array.isArray(ids) ? [...new Set(ids.map(String))].slice(0, 5) : [] };
  }
  function tripHeaderCollagePhotos() {
    if (!state.data) return [];
    const settings = tripHeaderPhotoSettings(); if (!settings.enabled) return [];
    const choices = tripCollagePhotoChoices();
    return settings.ids.map((id) => choices.find((photo) => photo.id === id)).filter(Boolean);
  }
  function renderTripHeaderCollage() {
    const photos = tripHeaderCollagePhotos(); if (!photos.length) return "";
    return `<section class="trip-header-moments" aria-label="Trip header photo collage"><div class="trip-header-moments-bar"><span>TRIP MOMENTS</span>${isAdmin() ? `<button type="button" data-trip-header-settings>Choose header photos</button>` : ""}</div><div class="trip-header-photo-grid" style="--trip-header-columns:${photos.length}">${photos.map((photo) => `<figure><img data-trip-header-thumbnail data-print-photo-id="${esc(photo.backendPhotoId)}" data-print-drive-id="${esc(photo.driveId)}" src="${esc(photo.url)}" alt="${esc(photo.caption)}" loading="eager" decoding="async" width="360" height="240"></figure>`).join("")}</div><div class="trip-header-photo-notice"><span id="tripHeaderPhotoStatus" role="status"></span><button type="button" data-trip-header-retry hidden>Retry photos</button></div></section>`;
  }
  function updateTripHeaderCollage(force = false) {
    const host = $("#tripHeaderCollage"); if (!host) return;
    const photos = tripHeaderCollagePhotos(), signature = JSON.stringify([state.data?.trip.tripId, isAdmin(), photos]);
    if (!force && host.dataset.signature === signature) return;
    host.dataset.signature = signature; host.innerHTML = renderTripHeaderCollage(); host.hidden = !photos.length;
    const images = [...host.querySelectorAll("[data-trip-header-thumbnail]")];
    if (images.length) prepareExpensePrintPhotos(images, { header: true }).catch(() => {});
  }
  function tripPhotoFeatureReady(feature, version) {
    if (state.demoMode) return true;
    return backendInfo?.[feature] === true || state[`${feature}Available`] === true || backendVersionAtLeast(backendVersion, version);
  }
  function showTripHeaderPhotoSettings() {
    if (!isAdmin()) return toast("Administrator access required to choose trip header photos", true);
    if (!tripPhotoFeatureReady("tripHeaderCollage", "4.32.5")) return toast("Update the Google script to BE 4.32.5 to save shared trip header photos", true);
    const choices = tripCollagePhotoChoices(), current = tripHeaderPhotoSettings();
    const selected = current.ids.length ? current.ids : choices.slice(0, 5).map((photo) => photo.id);
    showModal("Trip header collage", `<form class="modal-form" id="tripHeaderPhotoForm"><p>Choose four or five trip photos for the header. Everyone who opens this trip sees the same selection. You can change it during the trip.</p><label class="trip-header-enable"><input type="checkbox" name="enabled"${current.enabled ? " checked" : ""}><span>Show collage in this trip’s header</span></label><label class="trip-header-enable"><input type="checkbox" name="printDefault"${tripSettingOn(state.data.trip.headerCollagePrintDefault) ? " checked" : ""}><span>Include trip header collage in expense and Trip Book prints by default</span></label>${choices.length ? `<p class="form-help"><b id="tripHeaderSelectedCount">${selected.filter((id) => choices.some((photo) => photo.id === id)).length} selected</b> · maximum five. Fewer photos can be used while your gallery grows.</p><div class="xp-photo-choices trip-header-photo-choices">${choices.map((photo) => `<label class="xp-photo-choice"><input type="checkbox" data-trip-header-choice value="${esc(photo.id)}"${selected.includes(photo.id) ? " checked" : ""}><img src="${esc(photo.url)}" loading="lazy" decoding="async" alt=""><span>${esc(photo.caption)}</span></label>`).join("")}</div>` : `<p class="form-help">Add photos in Trip Photos first, then choose them here.</p>`}<p class="form-help">Originals stay in Drive; the header uses thumbnails. Expense-print photo selection is separate.</p><div class="form-actions"><button type="button" data-trip-header-add>Add trip photo</button><button type="button" data-cancel>Cancel</button><button type="submit">Save header</button></div></form>`);
    const form = $("#tripHeaderPhotoForm");
    form.addEventListener("change", (event) => {
      if (!event.target.matches("[data-trip-header-choice]")) return;
      const checked = [...form.querySelectorAll("[data-trip-header-choice]:checked")];
      if (checked.length > 5) { event.target.checked = false; return toast("Choose up to five header photos", true); }
      $("#tripHeaderSelectedCount").textContent = `${checked.length} selected`;
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault(); const button = form.querySelector('[type="submit"]');
      const ids = [...form.querySelectorAll("[data-trip-header-choice]:checked")].map((input) => input.value), enabled = form.elements.enabled.checked;
      if (enabled && !ids.length) return toast("Choose at least one photo for the header", true);
      const tripId = state.data.trip.tripId, update = { headerCollageEnabled: enabled ? "TRUE" : "FALSE", headerPhotoIds: JSON.stringify(ids), headerCollagePrintDefault: form.elements.printDefault.checked ? "TRUE" : "FALSE" };
      try {
        button.disabled = true; button.textContent = "Saving…";
        const saved = state.demoMode ? update : await api("updateTrip", authPayload({ trip: update }));
        if (state.data?.trip.tripId !== tripId) return;
        state.data.trip = { ...state.data.trip, ...saved, ...update }; closeModal(); render(); toast(enabled ? "Trip header collage saved for everyone" : "Trip header collage turned off");
      } catch (error) { button.disabled = false; button.textContent = "Save header"; toast(error.message, true); }
    });
    form.querySelector("[data-cancel]").addEventListener("click", closeModal);
    form.querySelector("[data-trip-header-add]").addEventListener("click", () => { closeModal(); setTab("photos"); showTripGalleryPhotoEditor(); });
  }
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-trip-header-settings]")) { event.preventDefault(); showTripHeaderPhotoSettings(); }
    if (event.target.closest("[data-trip-header-retry]")) { event.preventDefault(); updateTripHeaderCollage(true); }
  });
  function expensePrintPhotoSettings() {
    const key = `mytrip_expense_print_photos_v1:${state.data.trip.tripId}`;
    let saved = state.expensePrintPhotoSettings && state.expensePrintPhotoSettings[key];
    if (!saved) { try { saved = JSON.parse(localStorage.getItem(key) || "null"); } catch {} }
    const choices = expensePrintPhotoChoices();
    const defaultSource = tripSettingOn(state.data.trip.headerCollagePrintDefault) && tripHeaderCollagePhotos().length ? "header" : "custom";
    const source = saved && ["header", "custom"].includes(saved.source) ? saved.source : defaultSource;
    return { enabled: !saved || saved.enabled !== false, source, ids: saved && Array.isArray(saved.ids) ? [...new Set(saved.ids.map(String))].filter((id) => choices.some((photo) => photo.id === id)).slice(0, 5) : choices.slice(0, 5).map((photo) => photo.id) };
  }
  function saveExpensePrintPhotoSettings(settings) {
    const key = `mytrip_expense_print_photos_v1:${state.data.trip.tripId}`;
    state.expensePrintPhotoSettings = state.expensePrintPhotoSettings || {}; state.expensePrintPhotoSettings[key] = settings;
    try { localStorage.setItem(key, JSON.stringify(settings)); } catch {}
    printAreaDirty = true;
  }
  function expensePrintPhotoOptions() {
    const choices = expensePrintPhotoChoices(), settings = expensePrintPhotoSettings();
    if (!choices.length) return `<p class="xp-photo-empty">Photo header: add photos in Trip Photos to include a collage on the first expense page.</p>`;
    const headerPhotos = tripHeaderCollagePhotos(), count = settings.source === "header" ? headerPhotos.length : settings.ids.length;
    return `<details class="xp-photo-options" id="expensePrintPhotoPicker"${state.printPhotoPickerOpen ? " open" : ""}><summary><span>First-page photo collage</span><b id="xpPhotoSelectedCount">${settings.enabled ? `${count} selected` : "Off"}</b></summary><div class="xp-photo-toolbar"><span>Shown once, above the trip heading.</span><button type="button" class="xp-switch${settings.enabled ? " on" : ""}" data-xp-photo-toggle aria-pressed="${settings.enabled}">${settings.enabled ? "On" : "Off"}</button></div>${headerPhotos.length ? `<div class="xp-seg xp-photo-source" role="group" aria-label="Print photo source"><button type="button" data-xp-photo-source="header"${settings.source === "header" ? ' class="on"' : ""}>Use trip header</button><button type="button" data-xp-photo-source="custom"${settings.source === "custom" ? ' class="on"' : ""}>Choose other photos</button></div>` : ""}${settings.source === "header" ? `<p class="form-help">Uses the ${headerPhotos.length} photos selected for this trip’s header, in the same order.${headerPhotos.length ? "" : " The header is currently turned off or its photos are unavailable."}</p>` : `<p class="form-help">Choose up to five photos.</p><div class="xp-photo-choices">${choices.map((photo) => `<label class="xp-photo-choice"><input type="checkbox" data-xp-photo="${esc(photo.id)}"${settings.ids.includes(photo.id) ? " checked" : ""}${settings.enabled ? "" : " disabled"}><img src="${esc(photo.url)}" loading="lazy" decoding="async" alt=""><span>${esc(photo.caption)}</span></label>`).join("")}</div>`}</details>`;
  }
  function renderExpensePrintCollage() {
    const settings = expensePrintPhotoSettings(); if (!settings.enabled) return "";
    const photos = settings.source === "header" ? tripHeaderCollagePhotos() : expensePrintPhotoChoices().filter((photo) => settings.ids.includes(photo.id)).slice(0, 5);
    return renderTripPhotoPrintCollage(photos);
  }
  function renderTripPhotoPrintCollage(photos) {
    if (!photos.length) return "";
    return `<div class="print-photo-collage" aria-label="Trip photo collage" style="--print-photo-columns:${Math.max(4, photos.length)}">${photos.map((photo) => `<figure><img data-print-thumbnail data-print-photo-id="${esc(photo.backendPhotoId)}" data-print-drive-id="${esc(photo.driveId)}" src="${esc(photo.url)}" alt="${esc(photo.caption)}" loading="eager" decoding="async" width="360" height="240"></figure>`).join("")}</div>`;
  }
  const expensePrintThumbnailCache = new Map();
  async function prepareExpensePrintPhotos(images, options = {}) {
    const isHeader = options.header === true, isHeaderUI = isHeader && !options.printing, tripId = state.data?.trip.tripId;
    const headerHost = isHeaderUI ? images[0]?.closest(".trip-header-moments") : null;
    const load = (img, retryDrive = true) => new Promise((resolve) => {
      let finished = false, timer, retried = false;
      const finish = (ok) => { if (finished) return; finished = true; clearTimeout(timer); img.removeEventListener("load", loaded); img.removeEventListener("error", failed); resolve(ok); };
      const loaded = () => finish(true);
      const failed = () => {
        if (retryDrive && img.dataset && img.dataset.printDriveId && !retried) {
          retried = true; img.src = `https://lh3.googleusercontent.com/d/${encodeURIComponent(img.dataset.printDriveId)}=w360`; return;
        }
        finish(false);
      };
      if (img.complete && img.naturalWidth > 0) { finish(true); return; }
      img.addEventListener("load", loaded, { once: true }); img.addEventListener("error", failed);
      timer = setTimeout(() => finish(false), 5000);
      if (img.complete && !img.naturalWidth) failed();
    });
    const results = await Promise.all(images.map((img) => load(img)));
    const failedDrive = images.filter((img, index) => !results[index] && img.dataset && img.dataset.printDriveId);
    if (failedDrive.length && !state.demoMode && state.data?.trip.tripId === tripId && (isHeader ? tripPhotoFeatureReady("tripHeaderCollage", "4.32.5") : tripPhotoFeatureReady("printPhotoThumbnails", "4.32.4"))) {
      try {
        const cacheKey = (img) => `${tripId}:${img.dataset.printPhotoId}:${img.dataset.printDriveId}`;
        const missing = failedDrive.filter((img) => !expensePrintThumbnailCache.has(cacheKey(img)));
        if (missing.length) {
          let deadline;
          const response = await Promise.race([api(isHeader ? "getTripHeaderThumbnails" : "getPrintPhotoThumbnails", authPayload({ photoIds: missing.map((img) => img.dataset.printPhotoId) })), new Promise((_, reject) => { deadline = setTimeout(() => reject(new Error("Thumbnail retrieval timed out")), 8000); })]).finally(() => clearTimeout(deadline));
          for (const photo of response.photos || []) {
            if (!/^image\/(jpeg|png|webp)$/.test(photo.type || "") || !/^[A-Za-z0-9+/=\s]+$/.test(photo.data || "") || photo.data.length > 1500000) continue;
            const img = missing.find((item) => item.dataset.printPhotoId === String(photo.photoId));
            if (img) expensePrintThumbnailCache.set(cacheKey(img), `data:${photo.type};base64,${photo.data}`);
          }
        }
        await Promise.all(failedDrive.map(async (img) => {
          const cached = expensePrintThumbnailCache.get(cacheKey(img)); if (!cached) return;
          img.src = cached; const ok = await load(img, false); if (ok) results[images.indexOf(img)] = true;
        }));
      } catch {}
    }
    images.forEach((img, index) => { if (!results[index]) img.closest("figure")?.remove(); });
    const collage = $(isHeaderUI ? "#tripHeaderCollage .trip-header-photo-grid" : "#printArea .print-photo-collage");
    if (collage && !collage.querySelector("img")) collage.remove();
    const failed = results.filter((ok) => !ok).length;
    if (isHeaderUI) {
      if (collage && collage.style) collage.style.setProperty("--trip-header-columns", String(Math.max(1, results.filter(Boolean).length)));
      if (failed && state.data?.trip.tripId === tripId && headerHost?.isConnected) {
        const status = headerHost.querySelector("#tripHeaderPhotoStatus"), retry = headerHost.querySelector("[data-trip-header-retry]");
        if (status) status.textContent = `${failed} photo${failed === 1 ? " is" : "s are"} unavailable right now.`;
        if (retry) retry.hidden = false;
      }
    } else if (failed) toast(`${failed} photo${failed === 1 ? "" : "s"} could not be loaded; unavailable thumbnails were left out of this printout.`, true);
  }

  document.addEventListener("change", (event) => {
    const checkbox = event.target.closest("[data-xp-photo]"); if (!checkbox) return;
    const picker = checkbox.closest(".xp-photo-options"), ids = [...picker.querySelectorAll("[data-xp-photo]:checked")].map((item) => item.dataset.xpPhoto);
    if (ids.length > 5) { checkbox.checked = false; return toast("Choose up to five photos for the print header", true); }
    const settings = expensePrintPhotoSettings(); saveExpensePrintPhotoSettings({ ...settings, ids });
    $("#xpPhotoSelectedCount").textContent = `${ids.length} selected`;
  });

  function showExpensePrintSheet() {
    const people = [...new Set([...visibleTripMembers().map((m) => m.name), ...state.data.expenses.map((e) => e.paidBy).filter(Boolean)])];
    const who = state.printPerson || "";
    const xpLock = proLocked("personPrint");
    const chip = (v, l) => `<button type="button" data-xp-person="${esc(v)}" class="${who === v ? "on" : ""}${v && xpLock ? " locked" : ""}">${v && xpLock ? "🔒 " : ""}${l}</button>`;
    const seg = (attr, list, cur) => list.map(([v, l]) => `<button type="button" ${attr}="${v}" class="${cur === v ? "on" : ""}">${l}</button>`).join("");
    showModal("Print expenses", `<div class="xp-sheet"><div class="xp-group"><span class="xp-label">Whose expenses</span><div class="xp-chips">${chip("", "Everyone")}${chip("__each", "Person-wise (each separately)")}${people.map((n) => chip(n, esc(n))).join("")}</div></div><div class="xp-line"><span>Text size</span><span class="xp-step"><button type="button" data-xp-size="-1" aria-label="Smaller">−</button><b>${printPlanScale()}pt</b><button type="button" data-xp-size="1" aria-label="Larger">＋</button></span></div><div class="xp-line"><span>Wrap long text</span><button type="button" class="xp-switch${printPlanWrap() ? " on" : ""}" data-xp-wrap>${printPlanWrap() ? "On" : "Off"}</button></div><div class="xp-line"><span>Page layout</span><span class="xp-seg">${seg("data-xp-layout", [["portrait", "▯ Portrait"], ["landscape", "▭ Landscape"]], printPlanLayout())}</span></div><div class="xp-line"><span>Alignment</span><span class="xp-seg">${seg("data-xp-align", [["left", "Left"], ["center", "Centre"], ["right", "Right"]], printPlanAlign())}</span></div>${expensePrintPhotoOptions()}<div class="xp-actions"><button type="button" class="primary" data-print="expenses" data-xp-go>▤ Print</button><button type="button" data-cancel>Cancel</button></div></div>`);
    const photoPicker = $("#expensePrintPhotoPicker"); if (photoPicker) photoPicker.addEventListener("toggle", () => { state.printPhotoPickerOpen = photoPicker.open; });
  }
  document.addEventListener("click", (e) => {
    const go = e.target.closest("[data-xp-go]"); if (go) { e.preventDefault(); e.stopPropagation(); closeModal(); setTimeout(() => printReport("expenses"), 80); return; }
    if (e.target.closest(".xp-sheet [data-cancel]")) { e.preventDefault(); e.stopPropagation(); closeModal(); return; }
    const t = e.target.closest("[data-xp-person],[data-xp-size],[data-xp-wrap],[data-xp-layout],[data-xp-align],[data-xp-photo-toggle],[data-xp-photo-source]"); if (!t) return;
    e.preventDefault(); e.stopPropagation(); const set = (k, v) => { try { localStorage.setItem(k, v); } catch {} };
    if (t.hasAttribute("data-xp-photo-toggle")) { const settings = expensePrintPhotoSettings(); saveExpensePrintPhotoSettings({ ...settings, enabled: !settings.enabled }); }
    else if (t.hasAttribute("data-xp-photo-source")) { const settings = expensePrintPhotoSettings(); saveExpensePrintPhotoSettings({ ...settings, source: t.dataset.xpPhotoSource }); }
    else if (t.hasAttribute("data-xp-person")) { if (t.dataset.xpPerson && !requirePro("personPrint")) return; state.printPerson = t.dataset.xpPerson; }
    else if (t.dataset.xpSize) set(printWidthKey, String(Math.min(13, Math.max(7, printPlanScale() + Number(t.dataset.xpSize)))));
    else if (t.hasAttribute("data-xp-wrap")) set(printWrapKey, printPlanWrap() ? "off" : "on");
    else if (t.dataset.xpLayout) set(printLayoutKey, t.dataset.xpLayout);
    else if (t.dataset.xpAlign) set(printAlignKey, t.dataset.xpAlign);
    applyPrintPlanSettings(); printAreaDirty = true; showExpensePrintSheet();
  }, true);
  function stepPrintWidth(direction) {
    const next = Math.min(13, Math.max(7, printPlanScale() + direction));
    try { localStorage.setItem(printWidthKey, String(next)); } catch {}
    applyPrintPlanSettings(); render();
  }
  function togglePrintWrap() {
    try { localStorage.setItem(printWrapKey, printPlanWrap() ? "off" : "on"); } catch {}
    applyPrintPlanSettings(); render();
    toast(printPlanWrap() ? "Printed rows will wrap onto several lines" : "Printed rows kept to one line each");
  }
  function setPrintLayout(value) { try { localStorage.setItem(printLayoutKey, value); } catch {} applyPrintPlanSettings(); render(); }
  function setPrintAlign(value) { try { localStorage.setItem(printAlignKey, value); } catch {} applyPrintPlanSettings(); render(); }

  async function deletePlanRow(id) {
    if (!isAdmin()) return toast("Administrator access is required to delete an itinerary row", true);
    state.planRowDeleteId = "";
    return undoableDelete("Itinerary", "itinerary", id, "Itinerary row deleted");
    try {
      if (!state.demoMode) await api("deleteRecord", authPayload({ sheet: "Itinerary", id }));
      state.data.itinerary = state.data.itinerary.filter((row) => String(row.id) !== String(id));
      state.planRowDeleteId = ""; render(); hydrateShell(); updatePrintArea(); toast("Itinerary row deleted for everyone");
    } catch (error) { toast(error.message, true); }
  }

  const planCategories = ["Travel", "Stay", "Food", "Sightseeing", "Activity", "Other"];
  const planStatuses = ["To book", "Booked", "Paid", "Done"];
  const planCategoryTint = { Travel: "#3b8ccc", Stay: "#7a61e0", Food: "#e2647c", Sightseeing: "#1da483", Activity: "#e3a029", Other: "#7a8997" };

  function planSortValue(item) {
    return [String(item.date || ""), String(Number(item.sortOrder || 0)).padStart(6, "0"), String(item.time || "~")].join("|");
  }

  /** Renumbers a day (or the whole trip) into clock order and saves it. */
  async function sortPlansByTime(date = "") {
    if (!canEditRecords("Itinerary")) return toast("Itinerary editing is not allowed for this account", true);
    const days = date ? [date] : [...new Set(state.data.itinerary.map((row) => row.date).filter(Boolean))];
    const changed = [];
    days.forEach((day) => {
      state.data.itinerary
        .filter((row) => row.date === day)
        .sort((a, b) => String(a.time || "~").localeCompare(String(b.time || "~")))
        .forEach((row, index) => {
          const order = (index + 1) * 10;
          if (Number(row.sortOrder || 0) !== order) { row.sortOrder = order; changed.push(row); }
        });
    });
    if (!changed.length) return toast("Already in time order");
    render();
    if (await persistPlanOrder(changed)) { updatePrintArea(); toast(date ? "Day sorted by time" : "Every day sorted by time"); }
  }
  function sortedPlans() {
    return [...state.data.itinerary].sort((a, b) => planSortValue(a).localeCompare(planSortValue(b)));
  }
  /* An expense created from an itinerary row carries the row id in its own id,
     so the two stay linked without any extra sheet column. */
  const planExpensePrefix = "PLANPAY-";
  function expenseForPlan(item) {
    return (state.data.expenses || []).find((expense) => String(expense.id) === planExpensePrefix + String(item.id));
  }
  function planPaymentTag(item) {
    const expense = expenseForPlan(item);
    if (!expense) return "";
    return `<span class="plan-paid-tag" title="Recorded in the Expenses tab"><b>${money.format(Number(expense.amount || 0))}</b><small>${esc(expense.paidBy || "Not specified")}</small></span>`;
  }

  /** Records who paid for a plan row — the payment itself lives in Expenses. */
  function showPlanPayment(id) {
    const item = state.data.itinerary.find((row) => String(row.id) === String(id));
    if (!item) return toast("Itinerary row not found", true);
    if (!canViewExpenses() || !canAdd("expense")) return toast("Expense access is not enabled for this account", true);
    const existing = expenseForPlan(item);
    const payers = [...new Set([...visibleTripMembers().map((member) => member.name), state.currentUser].filter(Boolean))];
    const categoryMap = { Travel: "Travel", Stay: "Stay", Food: "Food", Sightseeing: "Activities", Activity: "Activities", Other: "Other" };
    const category = categoryMap[item.category] || "Other";
    const categories = ["Food", "Stay", "Cab / fuel / toll", "Train", "Flight", "Train / flight", "Travel", "Local travel", "Activities", "Shopping", "Other"];
    showModal(existing ? "Update payment" : "Record payment", `<form class="modal-form" id="planPaymentForm"><div class="security-note traveller-note"><i>₹</i><p>This payment is saved in the <b>Expenses</b> tab, so the budget and the traveller-wise totals stay correct. The itinerary row only shows who paid.</p></div><label>Expense description<input name="label" maxlength="180" value="${esc((existing && existing.label) || item.title)}" required></label><div class="form-row"><label>Amount (₹)<input name="amount" type="number" min="1" step="0.01" value="${esc((existing && existing.amount) || item.cost || "")}" required></label><label>Date<input name="date" type="date" value="${esc((existing && existing.date) || item.date)}" required></label></div><div class="form-row"><label>Paid by<select name="paidBy" required>${payers.map((payer) => `<option${((existing && existing.paidBy) || state.currentUser) === payer ? " selected" : ""}>${esc(payer)}</option>`).join("")}</select></label><label>Category<select name="category">${categories.map((value) => `<option${((existing && existing.category) || category) === value ? " selected" : ""}>${value}</option>`).join("")}</select></label></div><div class="form-actions">${existing && isAdmin() ? `<button type="button" id="removePlanPayment" class="danger-action">Remove payment</button>` : ""}<button type="button" data-cancel>Cancel</button><button type="submit">${existing ? "Save payment" : "Record payment"}</button></div></form>`);
    const form = $("#planPaymentForm");
    prepareExpenseSharing(form, existing || {});
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      const record = { id: planExpensePrefix + item.id, ...values, amount: Number(values.amount), createdBy: state.currentUser, ...(existing ? {} : {createdAt:new Date().toISOString()}) };
      try { const sharedBy = expenseSharedByFromForm(form); if (sharedBy !== null) record.sharedBy = sharedBy; applyFamilyExpense(form, record); Object.assign(values, record); } catch (error) { return toast(error.message, true); }
      const submit = form.querySelector("button[type=submit]");
      submit.disabled = true; submit.textContent = "Saving…";
      try {
        if (!state.demoMode) {
          const result = existing ? await api("updateRecord", authPayload({ sheet: "Expenses", id: record.id, record: values })) : await api("addExpense", authPayload({ record }));
          if (journeyExpenseWaiting(result, form)) return;
          if (String(item.status || "") !== "Paid") await api("updateRecord", authPayload({ sheet: "Itinerary", id: item.id, record: { status: "Paid" } }));
        }
        if (existing) Object.assign(existing, record); else state.data.expenses.push(record);
        item.status = "Paid";
        closeModal(); render(); hydrateShell(); updatePrintArea(); toast(`Payment saved · ${record.paidBy}`);
      } catch (error) { submit.disabled = false; submit.textContent = existing ? "Save payment" : "Record payment"; toast(error.message, true); }
    });
    if ($("#removePlanPayment")) $("#removePlanPayment").addEventListener("click", async () => {
      try {
        if (!state.demoMode) {
          if (journeyExpenseWaiting(await api("deleteRecord", authPayload({ sheet: "Expenses", id: existing.id })))) return;
          await api("updateRecord", authPayload({ sheet: "Itinerary", id: item.id, record: { status: "Booked" } }));
        }
        state.data.expenses = state.data.expenses.filter((expense) => String(expense.id) !== String(existing.id));
        item.status = "Booked";
        closeModal(); render(); hydrateShell(); updatePrintArea(); toast("Payment removed from Expenses");
      } catch (error) { toast(error.message, true); }
    });
    $("[data-cancel]").addEventListener("click", closeModal);
  }

  function planCost(item) { return Number(item.cost) > 0 ? Number(item.cost) : 0; }


  function planCardActions(item, canEdit, paid) {
    const id = esc(item.id);
    const done = item.status === "Done";
    const buttons = [];
    if (canEdit) {
      buttons.push(`<button type="button" class="plan-tick${done ? " on" : ""}" data-toggle-plan-done="${id}" aria-label="Done" aria-pressed="${done}" title="${done ? "Mark as not done" : "Mark as done"}">${mtIcon(done ? "planChecked" : "planOpen")}<span class="plan-action-label">Done</span></button>`);
    }
    if (canViewExpenses() && canAdd("expense")) {
      buttons.push(`<button type="button" class="plan-pay${paid ? " on" : ""}" data-plan-pay="${id}" title="${paid ? "Update who paid" : "Record who paid (saved in Expenses)"}" aria-label="${paid ? "Paid, update payment" : "Payment, record who paid"}">${mtIcon("planRupee")}<span class="plan-action-label">${paid ? "Paid" : "Payment"}</span></button>`);
    }
    if (canEdit) buttons.push(`<button type="button" class="row-edit" data-row-edit-plan="${id}" aria-label="Row edit" title="Edit this row in place">${mtIcon("planInline")}<span>Row edit</span></button>`);
    if (canAdd("plan")) buttons.push(`<button type="button" data-duplicate-plan="${id}" aria-label="Copy plan" title="Duplicate this plan">${mtIcon("planCopy")}<span class="plan-action-label">Copy</span></button>`);
    if (canEdit) buttons.push(`<button type="button" data-edit data-sheet="Itinerary" data-id="${id}" aria-label="Edit plan" title="Edit all plan details">${mtIcon("planEdit")}<span>Edit</span></button>`);
    if (isAdmin()) buttons.push(`<button type="button" class="delete" data-row-delete-plan="${id}" aria-label="Delete plan" title="Delete this plan">${mtIcon("planDelete")}<span>Delete</span></button>`);
    return buttons.length ? `<span class="plan-row-actions plan-card-actions" role="group" aria-label="Actions for ${esc(item.title)}">${buttons.join("")}</span>` : "";
  }

  /** One itinerary row, reusable so a single row can be patched in place. */
  function planRowMarkup(item, previous, all) {
    const canEdit = canEditRecords("Itinerary", item);
    const firstOfDay = !previous || previous.date !== item.date;
    const dayBreak = "";
      if (String(state.planRowEditId) === String(item.id)) return dayBreak + renderPlanRowEditor(item);
      if (String(state.planRowDeleteId) === String(item.id)) return dayBreak + `<div class="plan-row plan-row-deleting"><span class="plan-delete-message"><b>Delete “${esc(item.title)}”?</b><small>${displayDate(item.date, { weekday: "short", day: "numeric", month: "short" })}${item.time ? " · " + esc(displayTime(item.time)) : ""} · removed for everyone</small></span><span class="plan-row-actions"><button class="delete" data-confirm-plan-delete="${esc(item.id)}">Yes, delete row</button><button type="button" data-cancel-plan-delete>Keep row</button></span></div>`;

      const paid = expenseForPlan(item);
      const actions = planCardActions(item, canEdit, paid);
      const mapLink = item.place ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.place)}" target="_blank" rel="noreferrer">⌖ ${esc(item.place)}</a>` : `<span class="plan-muted">Not set</span>`;
      const category = item.category && planCategories.includes(item.category) ? item.category : "";
      const chips = `${category ? `<em class="plan-chip" style="--chip:${planCategoryTint[category]}">${esc(category)}</em>` : ""}${item.status ? `<em class="plan-status status-${esc(String(item.status).toLowerCase().replace(/\s+/g, "-"))}">${esc(item.status)}</em>` : ""}`;
      const meta = `${item.bookingRef ? `<small class="plan-ref">REF ${esc(item.bookingRef)}</small>` : ""}${planCost(item) && !paid ? `<small class="plan-cost">Est ${money.format(planCost(item))}</small>` : ""}${planPaymentTag(item)}`;
      const dayRowIds = all.filter((row) => row.date === item.date).map((row) => String(row.id));
      const positionInDay = dayRowIds.indexOf(String(item.id));
      const handle = canEdit ? `<span class="plan-move"><i class="plan-drag" data-plan-drag="${esc(item.id)}" title="Drag to reorder inside this day">⠿</i><button type="button" data-move-plan="${esc(item.id)}" data-direction="-1"${positionInDay === 0 ? " disabled" : ""} title="Move up in this day">↑</button><button type="button" data-move-plan="${esc(item.id)}" data-direction="1"${positionInDay === dayRowIds.length - 1 ? " disabled" : ""} title="Move down in this day">↓</button></span>` : "";
      const photoThumb = item.photoUrl ? `<button type="button" class="plan-photo-thumb" data-plan-photo="${esc(item.id)}" title="Preview photo"><img src="${esc(item.photoUrl)}" alt="" loading="lazy" decoding="async"></button>` : "";
      return `<div class="plan-row${firstOfDay ? " day-start" : ""}" draggable="false" data-plan-row="${esc(item.id)}" data-find-record="${esc(item.id)}" data-plan-date="${esc(item.date)}"><span class="plan-cell-day">${handle}<span>${firstOfDay ? `<small>${displayDate(item.date, { weekday: "short" }).toUpperCase()}</small><b>${displayDate(item.date, { day: "2-digit", month: "short" })}</b>` : `<em class="plan-same-day">same day</em>`}</span></span><span class="plan-cell-time">${item.time ? esc(displayTime(item.time)) : "Any time"}</span><span class="plan-cell-title">${photoThumb}<b>${stopTitleButton(item,item.title)}</b>${chips ? `<span class="plan-chips">${chips}</span>` : ""}</span><span class="plan-cell-place">${mapLink}${meta ? `<span class="plan-meta">${meta}</span>` : ""}</span><span class="plan-cell-remark">${esc(item.notes || "—")}</span>${actions}</div>`;
    }


  function renderItinerary() {
    const all = sortedPlans();
    const days = [...new Set(all.map((item) => item.date).filter(Boolean))];
    if (state.planDayFilter && !days.includes(state.planDayFilter)) state.planDayFilter = "";
    const items = state.planDayFilter ? all.filter((item) => item.date === state.planDayFilter) : all;
    const canEdit = canEditRecords("Itinerary");
    const plannedTotal = all.reduce((sum, item) => sum + planCost(item), 0);

    const filterRow = `<div class="filter-row plan-filter-row"><button class="${state.planDayFilter ? "" : "active"}" data-plan-day="">All days</button>${days.map((date, index) => `<button class="${state.planDayFilter === date ? "active" : ""}" data-plan-day="${esc(date)}">Day ${index + 1} · ${displayDate(date, { day: "numeric", month: "short" })}</button>`).join("")}${state.planDayFilter ? `<span class="plan-day-actions">${canPrintReports() ? `<button type="button" data-print-day="${esc(state.planDayFilter)}">▤ Print this day</button>` : ""}${canAdd("plan") ? `<button type="button" data-add-plan-row="${esc(state.planDayFilter)}">＋ Add row to this day</button>` : ""}</span>` : ""}</div>`;

    const rows = items.map((item, index) => planRowMarkup(item, items[index - 1], all)).join("");

    const newRow = canAdd("plan")
      ? (state.planAddDate
        ? renderPlanRowEditor({ id: "", date: state.planAddDate, time: "", title: "", place: "", notes: "", category: "", status: "To book", bookingRef: "", cost: "" }, true)
        : `<div class="plan-add-row"><button type="button" data-add-plan-row="${esc(state.planDayFilter || state.data.trip.startDate || "")}">＋ Add itinerary row</button><span>Type straight into the row — no dialog needed.</span></div>`)
      : "";

    return `${heading("", "Itinerary", "", "plan")}${filterRow}${canAdd("plan") ? `<details class="mp-disclosure sp-details"><summary>Quick entry & import</summary>${quickAddBar()}${textImportStrip("auto")}</details>` : ""}${planMapOpen() ? planMapSlot(items) : ""}<section class="table-panel plan-record-panel"><div class="table-headline"><div><span class="kicker">DAY PLANNER</span><h2>Itinerary table</h2><p>${all.length} ${all.length === 1 ? "plan" : "plans"} across ${days.length} ${days.length === 1 ? "day" : "days"}${plannedTotal ? " · " + money.format(plannedTotal) + " planned cost" : ""}.</p></div><span class="plan-table-tools plan-toolbar-compact"><button type="button" class="plan-tool${planMapOpen() ? " active" : ""}" data-plan-map aria-pressed="${planMapOpen()}" title="${planMapOpen() ? "Hide the day map" : "Show the day on a map"}">⌖ Map</button><button type="button" class="plan-tool plan-view-toggle" data-plan-view aria-label="Switch to ${planWideView() ? "card" : "table"} view" title="Switch to ${planWideView() ? "card" : "table"} view">▦ View</button><button type="button" class="plan-tool" data-sort-plan-time="${esc(state.planDayFilter || "")}" aria-label="Sort plans by time" title="Put rows in clock order">⏱ Sort</button>${printOptionsMenu(`<label class="plan-print-line"><span>Column widths</span><button type="button" class="plan-tool" data-reset-plan-columns>⇔ Reset</button></label>`, "▤ Print ▾", canPrintReports() ? `<button type="button" class="plan-tool primary-tool" data-print="itinerary">▤ Print itinerary</button>` : "")}${planDirectionsAction(items)}</span></div><div class="plan-table${planWideView() ? " plan-table-wide" : ""}" style="${planColumnStyle()}"><div class="plan-table-header">${planColumnLabels.map((label, index) => `<span>${label}${index < planColumnLabels.length - 1 ? `<i class="plan-col-grip" data-plan-col="${index}" title="Drag to resize this column"></i>` : ""}</span>`).join("")}</div>${rows || `<div class="plan-empty-row"><b>No itinerary added yet</b><p>Add the first plan for this trip.</p></div>`}${newRow}</div>${items.length ? `<div class="plan-register-top"><button type="button" data-plan-register-top>↑ Back to itinerary</button></div>` : ""}</section>`;
  }

  function safetyReportMailto(kind, id, tripId, reason, details) {
    const subject = "MyTrip safety report";
    const body = ["Report type: " + kind, "Trip ID: " + tripId, "Record ID: " + id, "Reason: " + reason, "", details].join("\n");
    return "mailto:mytrip@sutartech.com?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  }
  function openSafetyReport(kind = "Other", id = "") {
    if (!state.authenticated || !state.data) return;
    const tripId = String(state.data.trip.tripId || "");
    const principal = state.pin;
    const allowed = ["Photo", "Experience", "Traveller", "Other"];
    if (!allowed.includes(kind)) return;
    showModal("Report a safety concern", `<form class="modal-form" id="safetyReportForm"><div class="security-note"><i>!</i><p>Report inappropriate content or behaviour to SutarTech. This prepares an email; you must send it from your email app. No report is submitted automatically.</p></div><p>Type: <b>${esc(kind)}</b> · Trip: <b>${esc(tripId)}</b>${id ? " · Record: " + esc(id) : ""}</p><label>Reason<select name="reason" required><option value="">Choose a reason</option><option>Harassment or bullying</option><option>Sexual or violent content</option><option>Privacy violation</option><option>Spam or fraud</option><option>Other safety concern</option></select></label><label>Details<textarea name="details" maxlength="600" rows="4" placeholder="Describe the concern. Do not include passwords, OTPs or sensitive attachments." required></textarea></label><p class="form-help"><a href="./community-guidelines.html" target="_blank" rel="noopener">Community guidelines</a> · You may also contact mytrip@sutartech.com directly.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Prepare email report</button></div></form>`);
    $("#safetyReportForm [data-cancel]").addEventListener("click", closeModal);
    $("#safetyReportForm").addEventListener("submit", event => {
      event.preventDefault();
      if (!state.authenticated || state.pin !== principal || String(state.data?.trip?.tripId) !== tripId) return closeModal();
      const fields = new FormData(event.currentTarget);
      const reason = String(fields.get("reason") || "").trim(), details = String(fields.get("details") || "").trim();
      if (!reason || !details) return toast("Choose a reason and describe the concern.", true);
      if (state.demoMode) return toast("Demo mode: no real report is sent.");
      const href = safetyReportMailto(kind, id, tripId, reason, details);
      showModal("Send your report", `<div class="security-note"><i>!</i><p>Your report is ready. Open your email app, review it and send it. It has not been submitted yet.</p></div><p><a class="primary" href="${esc(href)}">Open email draft</a></p><p>Or send an email to <a href="mailto:mytrip@sutartech.com">mytrip@sutartech.com</a> with the trip and record reference.</p><div class="form-actions"><button type="button" data-cancel>Close</button></div>`);
      $("#modalBody [data-cancel]").addEventListener("click", closeModal);
    });
  }

  function renderExperiences() {
    if (!canViewExperiences()) return `<section class="feature-locked"><i>✍</i><h2>Experiences hidden</h2><p>The Administrator has not enabled this feature for your Traveller ID.</p></section>`;
    const all = [...state.data.experiences].sort((a, b) => `${a.date}${a.createdAt || ""}`.localeCompare(`${b.date}${b.createdAt || ""}`));
    const filter = state.experienceTypeFilter || "all";
    const experiences = filter === "all" ? all : all.filter((item) => (filter === "learning" ? item.noteType === "Learning" : item.noteType !== "Learning"));
    const learningCount = all.filter((item) => item.noteType === "Learning").length;
    const filterChips = `<div class="xp-group experience-type-filter"><div class="xp-chips">${[["all", `All (${all.length})`], ["memory", `✍ Memories (${all.length - learningCount})`], ["learning", `💡 Learnings (${learningCount})`]].map(([v, l]) => `<button type="button" data-experience-type-filter="${v}" class="${filter === v ? "on" : ""}">${l}</button>`).join("")}</div></div>`;
    const experienceCards = experiences.map((item, index) => {
      const learning = item.noteType === "Learning";
      return `<article class="experience-card${learning ? " learning-note" : ` colour-${index % 5}`}" data-find-record="${esc(item.id)}"><div class="experience-date"><small>${displayDate(item.date, { weekday: "short" }).toUpperCase()}</small><b>${displayDate(item.date, { day: "2-digit" })}</b><span>${displayDate(item.date, { month: "short" })}</span></div>${item.photoUrl ? `<button type="button" class="experience-photo-thumb" data-experience-photo="${esc(item.id)}" title="View photo"><img src="${esc(item.photoUrl)}" alt="" loading="lazy" decoding="async"></button>` : ""}<div class="experience-copy">${learning ? `<em class="experience-learning-badge">💡 Learning for next time</em>` : ""}<span class="experience-place">${item.place ? `⌖ ${esc(item.place)}` : "TRIP MEMORY"}${item.visibility === "Only me" ? `<em class="experience-private-badge">🔒 Only me</em>` : ""}</span><p>${formatNote(item.note)}</p><strong>✍ Written by ${esc(item.writer || "Trip member")}</strong></div><span class="record-actions"><button type="button" data-safety-kind="Experience" data-safety-id="${esc(item.id)}">Report</button>${canEditRecords("ExperienceNotes", item) ? `<button class="edit-control" data-edit data-sheet="ExperienceNotes" data-id="${esc(item.id)}">Edit</button>` : ""}${isAdmin() ? `<button class="delete-control" data-delete data-sheet="ExperienceNotes" data-id="${esc(item.id)}">Delete</button>` : ""}</span></article>`;
    }).join("");
    return `<section class="experience-section experience-page"><div class="experience-hero"><div><span class="kicker">COLOURFUL TRAVEL JOURNAL</span><h2>Experiences worth remembering</h2><p>Keep every place, feeling and story together in a separate journal.</p></div>${canAdd("experience") ? `<button class="primary" data-add="experience">＋ Add experience</button>` : ""}</div><div class="experience-summary"><article><i>✍</i><div><small>MEMORIES</small><b>${all.length}</b></div></article><article><i>⌖</i><div><small>PLACES</small><b>${new Set(all.map((item) => item.place).filter(Boolean)).size}</b></div></article><article><i>☀</i><div><small>WRITERS</small><b>${new Set(all.map((item) => item.writer).filter(Boolean)).size}</b></div></article><article><i>💡</i><div><small>LEARNINGS</small><b>${learningCount}</b></div></article></div>${filterChips}<div class="experience-list">${experienceCards || `<div class="empty-experiences"><b>${filter === "all" ? "No experience notes yet" : `No ${filter === "learning" ? "learnings" : "memories"} yet`}</b><p>${filter === "all" ? "Add the first colourful memory from this trip." : "Try the other filter, or add one with the button above."}</p></div>`}</div></section>`;
  }
  document.addEventListener("click", (event) => { const b = event.target.closest("[data-experience-type-filter]"); if (b) { state.experienceTypeFilter = b.dataset.experienceTypeFilter; render(); } });

  function photoUploadsEnabled() {
    return state.permissions.photoUploadsEnabled !== false && String(state.data.trip.photoUploadsEnabled || "TRUE").toUpperCase() !== "FALSE";
  }

  function mayManagePhoto(photo) {
    return isAdmin() || Boolean(state.travellerId && String(photo.uploaderId || "").toUpperCase() === String(state.travellerId).toUpperCase());
  }

  function mayReplacePhoto(photo) {
    return isAdmin() || (mayManagePhoto(photo) && photoUploadsEnabled() && Number(state.permissions.photoUploadLimit || 0) > 0);
  }

  function renderPhotos() {
    const photos = [...state.data.photos].sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")));
    const enabled = photoUploadsEnabled();
    const limit = Number(state.permissions.photoUploadLimit || 0);
    const count = Number(state.permissions.photoUploadCount || 0);
    const remainingPhotos = Math.max(0, Number(state.permissions.photoUploadRemaining || 0));
    const mayAdd = isAdmin() || state.permissions.addPhotos === true;
    const accessText = isAdmin()
      ? `${enabled ? "Traveller uploads are enabled" : "Traveller uploads are disabled"}. Administrator uploads remain available.`
      : (!state.travellerId ? "Shared trip access can view photos but cannot add them." : (enabled && limit > 0 ? `${count} of ${limit} photo slots used · ${remainingPhotos} remaining` : "Photo addition is disabled for your account in this trip."));
    const cards = photos.map((photo, index) => `<article class="trip-photo-card colour-${index % 6}" data-find-record="${esc(photo.id)}"><button class="trip-photo-open" data-open-photo="${esc(photo.id)}" aria-label="View photo"><img src="${esc(tripPhotoUrl(photo.photoUrl, 800))}" loading="lazy" decoding="async" alt="${esc(photo.caption || `Trip photo by ${photo.uploadedBy || "Trip member"}`)}" width="900" height="600" loading="lazy" decoding="async" fetchpriority="low"></button><div><span class="photo-number">PHOTO ${String(index + 1).padStart(2, "0")}</span><h3>${esc(photo.caption || "A trip memory")}</h3><p>📷 ${esc(photo.uploadedBy || "Trip member")} · ${displayDate(String(photo.createdAt || "").slice(0, 10), { day: "numeric", month: "short", year: "numeric" })}</p><span class="trip-photo-actions"><button type="button" data-safety-kind="Photo" data-safety-id="${esc(photo.id)}">Report</button></span>${mayManagePhoto(photo) ? `<span class="trip-photo-actions"><button data-edit-caption="${esc(photo.id)}">Edit caption</button>${mayReplacePhoto(photo) ? `<button data-replace-photo="${esc(photo.id)}">Replace</button>` : ""}<button class="delete" data-delete-photo="${esc(photo.id)}">Delete</button></span>` : ""}</div></article>`).join("");
    const albumUrl = String((state.data.trip || {}).photoAlbumUrl || "").trim();
    const albumPanel = `<section class="photo-album-panel"><div class="photo-album-head"><div><span class="kicker">SHARED ALBUM</span><h3>Google Photos album</h3><p>Everyone with the link can view, and add their own photos &amp; videos if Collaborate is turned on.</p></div>${isAdmin() ? `<button type="button" class="ghost-button" data-manage-photo-album>${albumUrl ? "Replace link" : "Add album link"}</button>` : ""}</div>${albumUrl ? `<a class="photo-album-open" target="_blank" rel="noopener" href="${esc(albumUrl)}">📷 Open the shared album ↗</a>` : `<p class="photo-album-empty">${isAdmin() ? "No shared album linked yet — create one in the Google Photos app (name it, turn on Collaborate), then paste the link here." : "The Administrator hasn’t linked a shared album for this trip yet."}</p>`}</section>`;
    return `<section class="trip-photos-page"><div class="trip-photos-hero"><div><span class="kicker">COLOURFUL TRIP GALLERY</span><h2>Photos from the journey</h2><p>Keep selected trip photographs together. Images are stored in Google Drive and photo details are stored in Google Sheets.</p></div><div class="trip-photos-hero-actions">${isAdmin() ? `<button type="button" data-trip-header-settings>▦ Header collage</button><button class="photo-access-toggle ${enabled ? "enabled" : "disabled"}" data-toggle-photo-uploads>${enabled ? "Disable traveller uploads" : "Enable traveller uploads"}</button>` : ""}${mayAdd ? `<button class="primary" data-add-trip-photo>＋ Add photo</button>` : ""}</div></div>${albumPanel}<div class="photo-access-strip ${enabled ? "enabled" : "disabled"}"><i>${enabled ? "●" : "○"}</i><div><b>${isAdmin() ? "Administrator photo control" : "Your photo allowance"}</b><p>${esc(accessText)}</p></div>${!isAdmin() && state.travellerId ? `<strong>${count}/${limit}</strong>` : `<strong>${photos.length} photos</strong>`}</div><div class="trip-photo-grid">${cards || `<div class="empty-photo-gallery"><i>▣</i><b>No trip photos yet</b><p>${mayAdd ? "Add the first colourful memory from this journey." : "An authorised traveller or the Administrator can add the first photo."}</p></div>`}</div></section>`;
  }
  function manageTripPhotoAlbum() {
    if (!isAdmin()) return toast("Global Administrator access required", true);
    const trip = state.data.trip || {};
    const suggestedName = `${trip.name || "Trip"} (${displayDate(trip.startDate, { day: "numeric", month: "short" })}–${displayDate(trip.endDate, { day: "numeric", month: "short", year: "numeric" })})`;
    showModal("Shared Google Photos album", `<form class="modal-form" id="photoAlbumForm"><div class="security-note"><i>📷</i><p>In the Google Photos app: create a new album named something like "<b>${esc(suggestedName)}</b>", turn on <b>Collaborate</b> so travellers can add their own photos, then copy its share link here.</p></div><label>Album share link<input name="photoAlbumUrl" type="url" maxlength="1000" value="${esc(trip.photoAlbumUrl || "")}" placeholder="https://photos.app.goo.gl/…" required></label><div class="form-actions">${trip.photoAlbumUrl ? `<button type="button" id="removePhotoAlbum" class="danger-link">Remove link</button>` : ""}<button type="button" data-cancel>Cancel</button><button type="submit">Save</button></div></form>`);
    $('[data-cancel]').addEventListener("click", closeModal);
    if ($("#removePhotoAlbum")) $("#removePhotoAlbum").addEventListener("click", async () => {
      try { if (!state.demoMode) await api("updateTrip", authPayload({ trip: { photoAlbumUrl: "" } })); state.data.trip.photoAlbumUrl = ""; closeModal(); render(); toast("Album link removed"); } catch (error) { toast(error.message, true); }
    });
    $("#photoAlbumForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const photoAlbumUrl = String(event.currentTarget.elements.photoAlbumUrl.value || "").trim();
      const button = event.submitter; if (button) { button.disabled = true; button.textContent = "Saving…"; }
      try {
        if (!state.demoMode) await api("updateTrip", authPayload({ trip: { photoAlbumUrl } }));
        state.data.trip.photoAlbumUrl = photoAlbumUrl; closeModal(); render(); toast("Album link saved");
      } catch (error) { if (button) { button.disabled = false; button.textContent = "Save"; } toast(error.message, true); }
    });
  }
  document.addEventListener("click", (event) => { if (event.target.closest("[data-manage-photo-album]")) manageTripPhotoAlbum(); });

  function renderPlaces() {
    const tripKey = String(state.data.trip.tripId || "");
    if (state.mapTripId !== tripKey || !state.mapQuery) { state.mapTripId = tripKey; state.mapQuery = String(state.data.trip.destination || state.data.trip.name || "India").trim(); }
    if (!canViewPlaces()) return `<section class="feature-locked"><i>⌖</i><h2>Places & Map hidden</h2><p>The Administrator has not enabled this feature for your Traveller ID.</p></section>`;
    return `${heading("DISCOVER & SAVE", "Places and map", "Explore saved places and itinerary stops together. Select a marker for details and directions.", "place")}<div class="map-search"><input id="mapQuery" value="${esc(state.mapQuery)}" aria-label="Search Google Maps"><button id="mapSearchButton">⌖ Search Google Maps</button></div><section class="places-map-panel"><div class="places-map-head"><div><b>Trip destination map</b><small>Saved places and itinerary stops</small></div><span id="placesMapStatus">Preparing map…</span></div><div id="placesMap" class="places-map"></div><div class="places-map-legend"><span><i class="saved"></i> Saved places</span><span><i class="plan"></i> Itinerary stops</span><a href="https://www.openstreetmap.org/" target="_blank" rel="noopener noreferrer">OpenStreetMap ↗</a></div></section><div class="places-layout"><div class="places-list">${state.data.places.map((place) => `<article class="place" data-find-record="${esc(place.id)}"><i class="place-icon">⌖</i><div><h3>${esc(place.name)}</h3><p>${esc(place.area)} · ${esc(place.category)}</p><small>${esc(place.plannedDay || "Unplanned")}</small></div><span class="row-actions"><button data-map="${esc(`${place.name}, ${place.area}`)}">Map ↗</button>${canEditRecords("Places", place) ? `<button class="edit-control mini" data-edit data-sheet="Places" data-id="${esc(place.id)}">Edit</button>` : ""}${isAdmin() ? `<button class="delete-control mini" data-delete data-sheet="Places" data-id="${esc(place.id)}">×</button>` : ""}</span></article>`).join("")}</div></div>`;
  }

  function readFoodBandEditor(form) {
    return Array.from(form.querySelectorAll('[data-food-band-row]'), row => ({maxAge:row.querySelector('[data-food-max]')?.value ?? null,percent:row.querySelector('[data-food-percent]').value}));
  }
  function setFoodBandEditor(form, value) {
    const bands = value || MyTripFamilySharing.foodBands(), container = form.querySelector('[data-food-band-rows]');
    let start = 0;
    container.innerHTML = bands.map((band,index) => {
      const from = start; start = Number(band.maxAge) + 1;
      return `<div class="food-band-row" data-food-band-row><div class="food-band-age"><span class="food-band-label">Age range (years)</span><div class="food-band-range"><b data-food-from>${from}</b><span>to</span>${band.maxAge === null ? '<b class="food-band-last-age">17</b>' : `<input data-food-max name="foodUpper_${index}" type="number" inputmode="numeric" min="0" max="16" step="1" value="${esc(band.maxAge)}" aria-label="Upper age for band ${index+1}">`}</div></div><label class="food-band-share"><span class="food-band-label">Food share</span><span class="food-band-percent"><input data-food-percent name="foodPercent_${index}" type="number" inputmode="numeric" min="0" max="100" step="1" value="${esc(band.percent)}" aria-label="Food percentage for band ${index+1}"><b>%</b></span></label>${band.maxAge === null ? '<small class="food-band-end">Remaining child ages</small>' : `<button type="button" data-food-remove="${index}" aria-label="Remove food band ${index+1}">Remove</button>`}</div>`;
    }).join('');
  }
  function bindFoodBandEditor(form, value) {
    setFoodBandEditor(form,value);
    form.querySelector('[data-food-band-editor]').addEventListener('click',event => {
      const remove = event.target.closest('[data-food-remove]');
      if (remove) { const bands=readFoodBandEditor(form);bands.splice(Number(remove.dataset.foodRemove),1);setFoodBandEditor(form,bands); }
      else if (event.target.closest('[data-food-reset]')) setFoodBandEditor(form,MyTripFamilySharing.foodBands());
      else if (event.target.closest('[data-food-add]')) {
        const bands=readFoodBandEditor(form),previous=bands.length>1?Number(bands[bands.length-2].maxAge):-1;
        if(bands.length>=6 || previous>=16)return toast('Use at most six bands. Leave at least one remaining child age for the final band.',true);
        const last=bands.pop();bands.push({maxAge:Math.min(16,previous+Math.max(1,Math.floor((17-previous)/2))),percent:last.percent},last);setFoodBandEditor(form,bands);
      } else return;
      form.dispatchEvent(new Event('change',{bubbles:true}));
    });
    form.addEventListener('input',event => {
      if (!event.target.matches('[data-food-max]')) return;
      let from=0;form.querySelectorAll('[data-food-band-row]').forEach(row=>{row.querySelector('[data-food-from]').textContent=Number.isFinite(from)?from:'?';const field=row.querySelector('[data-food-max]');if(field)from=field.value===''?NaN:Number(field.value)+1;});
    },true);
  }
  function foodRecalculateButton() {
    if (!isAdmin() || !state.data.trip.sharingRules) return '';
    const eligible=state.data.expenses.some(expense => {
      const old=familySnapshot(expense);
      return old?.rule !== 'exact' && (old?.rule === 'food' || /food|meal|breakfast|lunch|dinner/i.test(expense.category||''));
    });
    return eligible ? '<button type="button" class="ghost-button" data-food-recalculate>Update selected food bills</button>' : '';
  }
  function openFoodRecalculate() {
    if(!isAdmin())return toast('Only the trip administrator can recalculate food bills.',true);
    const tripId=state.data.trip.tripId,rulesText=String(state.data.trip.sharingRules||''),settings=familyRules(),groups=shareUnits();
    if(!rulesText)return toast('Save the trip’s family and food rules first.',true);
    const expenses=newestExpenseEntries(state.data.expenses).filter(expense=>{const s=familySnapshot(expense);return s?.rule!=='exact'&&(s?.rule==='food'||/food|meal|breakfast|lunch|dinner/i.test(expense.category||''));});
    if(!expenses.length)return toast('There are no shared food bills to update. Actual family amounts are kept.',true);
    const originals=new Map(expenses.map(e=>[String(e.id),JSON.stringify([e.amount,e.sharingSnapshot||'',e.sharedBy||''])]));
    showModal('Review updated food shares',`<form id="foodRecalculateForm" class="modal-form"><p><b>Current rules:</b> ${esc(MyTripFamilySharing.foodSummary(settings.foodBands))}</p><p>Select only the earlier food bills you want to update. Their participants, meal exclusions and family-specific charges are kept. Actual ticket/meal amounts and recorded repayments are kept.</p><div class="food-recalculate-list">${expenses.map(e=>`<article><label><input type="checkbox" name="foodBillId" value="${esc(e.id)}"><span><b>${esc(e.label||e.category)}</b><small>${esc(displayDate(e.date))} · ${money.format(e.amount)}</small></span></label><div data-food-bill-preview="${esc(e.id)}"></div></article>`).join('')}</div><p data-food-recalculate-status role="status" aria-live="polite">Select food bills to preview their updated family amounts.</p><label class="food-review-check"><input type="checkbox" name="foodReview"> I have reviewed the updated family amounts.</label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit" disabled>Apply reviewed changes</button></div></form>`);
    const form=$('#foodRecalculateForm'),save=form.querySelector('[type=submit]'),status=form.querySelector('[data-food-recalculate-status]');
    const refresh=event=>{
      if(event && event.target.name!=='foodReview')form.elements.foodReview.checked=false;
      let plan=[];
      try {
        const ids=new Set(new FormData(form).getAll('foodBillId'));
        if(ids.size>200)throw new Error('Update at most 200 food bills at a time.');
        form.querySelectorAll('[data-food-bill-preview]').forEach(node=>node.replaceChildren());
        plan=expenses.filter(e=>ids.has(String(e.id))).map(expense=>{
          const snapshot=MyTripFamilySharing.recalculate(expense,settings,groups),old=expenseShareAllocations(expense,expenseSharingUnits());
          const node=Array.from(form.querySelectorAll('[data-food-bill-preview]')).find(n=>n.dataset.foodBillPreview===String(expense.id));
          node.innerHTML=`<small>Before: ${old.map(r=>esc(r.unit.name)+' '+money.format(r.amount)).join(' · ')}</small><b>After: ${snapshot.allocations.map(r=>esc(r.name)+' '+money.format(r.cents/100)).join(' · ')}</b>`;
          return {expense,snapshot};
        });
        status.textContent=plan.length?`${plan.length} food bill(s) selected. Trip spending stays the same; family balances will be recalculated.`:'Select food bills to preview their updated family amounts.';
        save.disabled=!plan.length||!form.elements.foodReview.checked;return plan;
      } catch(error) {status.textContent=error.message;save.disabled=true;return null;}
    };
    form.addEventListener('change',refresh);form.querySelector('[data-cancel]').addEventListener('click',closeModal);
    form.addEventListener('submit',async event=>{
      event.preventDefault();if(form.dataset.saving)return;
      const plan=refresh();if(!plan?.length||!form.elements.foodReview.checked)return;
      if(!isAdmin()||state.data.trip.tripId!==tripId||String(state.data.trip.sharingRules||'')!==rulesText)return toast('Trip settings changed. Reopen the review.',true);
      if(plan.some(({expense})=>{const latest=state.data.expenses.find(e=>String(e.id)===String(expense.id));return !latest||JSON.stringify([latest.amount,latest.sharingSnapshot||'',latest.sharedBy||''])!==originals.get(String(expense.id));}))return toast('A selected bill changed. Reopen the review.',true);
      form.dataset.saving='1';save.disabled=true;save.textContent='Applying…';
      try {
        if(!state.demoMode){
          if(!backendInfo?.customFoodRules)throw new Error('Install MyTrip Code.gs v4.36.0 and deploy a new version before updating earlier bills.');
          await api('recalculateFoodExpenses',authPayload({expectedSharingRules:rulesText,items:plan.map(({expense})=>({id:expense.id,snapshot:expense.sharingSnapshot||'',amount:expense.amount,sharedBy:expense.sharedBy||''}))}));
          const check=await api('getTrip',authPayload());
          if(plan.some(({expense,snapshot})=>String(check.expenses?.find(e=>String(e.id)===String(expense.id))?.sharingSnapshot||'')!==JSON.stringify(snapshot)))throw new Error('The updated shares could not be verified. Refresh the trip before trying again.');
          if(state.data.trip.tripId!==tripId)return;
          mergeTripSection(check);
        } else plan.forEach(({expense,snapshot})=>{expense.sharingSnapshot=JSON.stringify(snapshot);});
        financialMutationRevision++;if(!state.demoMode)cacheTripBundle(state.data,{name:state.currentUser,role:state.accessRole,travellerId:state.travellerId,loginMode:state.loginMode});
        closeModal();render();updatePrintArea();toast(`${plan.length} food bill(s) updated. Recorded repayments kept.`);
      } catch(error){toast(error.message,true);}finally{delete form.dataset.saving;if(form.isConnected){save.disabled=false;save.textContent='Apply reviewed changes';}}
    });
  }
  document.addEventListener('click',event=>{if(event.target.closest('[data-food-recalculate]')){event.preventDefault();openFoodRecalculate();}});

  function familyRules(trip = state.data?.trip) { return MyTripFamilySharing.rules(trip?.sharingRules); }
  function familyRuleLabel(rule) { return ({ equal: 'Equal per family', food: 'Food by age', exact: 'Actual family amounts' })[rule] || 'Saved split'; }
  function familySnapshot(expense) { return expense.sharingSnapshot ? MyTripFamilySharing.validate(expense.sharingSnapshot, expense.amount) : null; }
  function familyFormContext(form) {
    const quick = form.id === 'quickExpenseForm';
    const trip = quick ? quickExpenseInfo?.trip : state.data?.trip;
    const groups = quick ? quickExpenseShareGroups() : shareUnits();
    return { trip, groups, settings: familyRules(trip) };
  }
  function prepareFamilyExpense(form, record = {}, context) {
    if (!form || form.dataset.familyPrepared) return;
    const { trip, groups, settings } = context || familyFormContext(form);
    if (!trip?.sharingRules && !record.sharingSnapshot) return;
    const disclosure = form.querySelector('.quick-expense-share-disclosure');
    if (!disclosure) return;
    const saved = familySnapshot(record), rule = saved?.rule || MyTripFamilySharing.suggested(form.elements.category?.value, settings);
    form.dataset.familyPrepared = '1';
    form.dataset.familyTripRules = String(trip.sharingRules || '');
    form.dataset.familyProfiles = JSON.stringify((saved?.rule === 'food' ? saved.profiles : null) || settings.profiles);
    form.dataset.familyFoodBands = JSON.stringify(MyTripFamilySharing.foodBands(saved?.rule === 'food' ? saved.foodBands : settings.foodBands));
    form.dataset.shareGroups = JSON.stringify(groups);
    const picked = new Set(saved ? saved.allocations.map(row => MyTripFamilySharing.key(row.lead)) : []);
    if (saved) form.querySelectorAll('[name=sharedUnit]').forEach(input => { input.checked = groups[Number(input.value)].some(name => picked.has(MyTripFamilySharing.key(name))); });
    const excluded = saved?.excluded || [];
    const controls = `<label class="family-method">How should this bill be divided?<select name="familySplitRule">${['equal','food','exact'].map(value => `<option value="${value}"${value === rule ? ' selected' : ''}>${familyRuleLabel(value)}</option>`).join('')}</select></label>
      <p class="family-food-rule">${esc(MyTripFamilySharing.foodSummary(JSON.parse(form.dataset.familyFoodBands)))}. Percentages are relative to one adult share. Actual charges can be entered instead.</p>${saved && isAdmin() && (saved.rule === 'food' || /food|meal|breakfast|lunch|dinner/i.test(record.category || '')) ? '<button type="button" data-current-food-rules>Use current food rules for this bill</button>' : ''}
      <div class="family-actual-fields">${groups.map((g,i) => {
        const old = saved?.allocations.find(row => MyTripFamilySharing.key(row.lead) === MyTripFamilySharing.key(g[0]));
        return `<label data-family-exact-row="${i}">${esc(unitLabel(g))} · actual amount<input type="number" inputmode="decimal" min="0" step="0.01" name="familyExact_${i}" value="${old && saved.rule === 'exact' ? old.cents / 100 : ''}" placeholder="0.00"></label>`;
      }).join('')}</div>
      <details class="family-food-people"><summary>Someone skipped this meal?</summary><p>Tick only people who ate. A child with 0% can remain ticked.</p>${groups.flat().map((name,i) => `<label><input type="checkbox" name="familyIncludedPerson" value="${esc(name)}"${excluded.includes(MyTripFamilySharing.key(name)) ? '' : ' checked'}> ${esc(name)}</label>`).join('')}</details>
      <details class="family-extra-fields"><summary>Add family-specific charges</summary><p>These amounts are included in the bill total. The remaining amount is shared using the selected rule.</p>${groups.map((g,i) => { const old = saved?.allocations.find(row => MyTripFamilySharing.key(row.lead) === MyTripFamilySharing.key(g[0])); return `<label data-family-extra-row="${i}">${esc(unitLabel(g))} · extra charge<input type="number" inputmode="decimal" min="0" step="0.01" name="familyExtra_${i}" value="${old?.extraCents ? old.extraCents / 100 : ''}" placeholder="0.00"></label>`; }).join('')}</details>`;
    disclosure.querySelector('fieldset').insertAdjacentHTML('beforeend', controls);
    disclosure.querySelector('.quick-expense-share-help').textContent = 'Choose the families sharing this cost. Who paid is recorded separately.';
    disclosure.insertAdjacentHTML('afterend', '<section class="family-split-live" aria-label="Expense split preview" aria-live="polite"></section>');
    form.dataset.familyManualRule = saved ? '1' : '';
    form.querySelector('[data-current-food-rules]')?.addEventListener('click', () => {
      if(!isAdmin())return;
      form.dataset.familyProfiles=JSON.stringify({...saved.profiles,...settings.profiles});
      form.dataset.familyFoodBands=JSON.stringify(settings.foodBands);
      delete form.dataset.familyOriginalSnapshot;
      form.dataset.familyManualRule='1';form.elements.familySplitRule.value='food';
      form.querySelector('.family-food-rule').textContent=MyTripFamilySharing.foodSummary(settings.foodBands)+'. Current rules will apply when this bill is saved.';
      updateFamilyExpensePreview(form,groups);
    });
    form.addEventListener('change', event => { if (event.target.name === 'familySplitRule') form.dataset.familyManualRule = '1'; }, true);
    if (saved) {
      form.dataset.familyOriginalSnapshot = JSON.stringify(saved);
      form.dataset.familyOriginalFields = familyFinancialFingerprint(form);
    }
    form.addEventListener('change', event => {
      if (event.target.name === 'familySplitRule') form.dataset.familyManualRule = '1';
      if (event.target.name === 'category' && !form.dataset.familyManualRule) form.elements.familySplitRule.value = MyTripFamilySharing.suggested(event.target.value, settings);
      updateFamilyExpensePreview(form, groups);
    });
    form.addEventListener('input', () => updateFamilyExpensePreview(form, groups));
    updateFamilyExpensePreview(form, groups);
  }
  function familyFinancialFingerprint(form) {
    return JSON.stringify(Array.from(new FormData(form).entries()).filter(([name]) => name === 'amount' || name === 'sharedUnit' || name.startsWith('family')));
  }
  function familyExpenseFromForm(form, groups) {
    if (!form.dataset.familyPrepared) return null;
    const context = familyFormContext(form);
    groups = groups || context.groups;
    if (form.dataset.shareGroups !== JSON.stringify(groups) || form.dataset.familyTripRules !== String(context.trip?.sharingRules || '')) throw new Error('Sharing settings changed. Reopen this expense before saving.');
    if (form.dataset.familyOriginalSnapshot && form.dataset.familyOriginalFields === familyFinancialFingerprint(form)) return MyTripFamilySharing.validate(form.dataset.familyOriginalSnapshot, form.elements.amount.value);
    const selected = Array.from(form.querySelectorAll('[name=sharedUnit]:checked'), field => Number(field.value));
    const profiles = JSON.parse(form.dataset.familyProfiles || '{}'), exact = {}, extras = {};
    groups.forEach((g,i) => { exact[MyTripFamilySharing.key(g[0])] = form.elements['familyExact_' + i]?.value || 0; extras[MyTripFamilySharing.key(g[0])] = form.elements['familyExtra_' + i]?.value || 0; });
    const included = new Set(Array.from(form.querySelectorAll('[name=familyIncludedPerson]:checked'), field => MyTripFamilySharing.key(field.value)));
    return MyTripFamilySharing.build({ amount: form.elements.amount.value, rule: form.elements.familySplitRule.value, groups, selected, profiles, foodBands:JSON.parse(form.dataset.familyFoodBands), exact, extras, excluded: groups.flat().filter(name => !included.has(MyTripFamilySharing.key(name))) });
  }
  function updateFamilyExpensePreview(form, groups) {
    if (!form.dataset.familyPrepared) return;
    if (!form.dataset.familyManualRule) form.elements.familySplitRule.value = MyTripFamilySharing.suggested(form.elements.category?.value, familyFormContext(form).settings);
    const rule = form.elements.familySplitRule.value, selected = new Set(Array.from(form.querySelectorAll('[name=sharedUnit]:checked'), field => Number(field.value)));
    form.querySelector('.family-actual-fields').hidden = rule !== 'exact';
    form.querySelector('.family-food-people').hidden = rule !== 'food';
    form.querySelector('.family-food-rule').hidden = rule !== 'food';
    form.querySelector('.family-extra-fields').hidden = rule === 'exact';
    groups.forEach((_, i) => {
      for (const kind of ['exact','extra']) { const row = form.querySelector(`[data-family-${kind}-row="${i}"]`); row.hidden = !selected.has(i); row.querySelector('input').disabled = !selected.has(i) || (kind === 'exact' ? rule !== 'exact' : rule === 'exact'); }
    });
    const live = form.querySelector('.family-split-live'), summary = form.querySelector('.quick-expense-share-disclosure>summary small');
    if (summary) summary.textContent = familyRuleLabel(rule) + ' · Change split';
    try {
      const snapshot = familyExpenseFromForm(form, groups);
      live.innerHTML = `<b>${familyRuleLabel(rule)}</b><div class="family-preview-amounts">${snapshot.allocations.map(row => `<span>${esc(row.name)}<strong>${money.format(row.cents / 100)}</strong></span>`).join('')}</div><details><summary>See calculation</summary><p>${rule === 'food' ? esc(MyTripFamilySharing.foodSummary(snapshot.foodBands)) + '. Percentages are adult-equivalent food shares, not portions of the total bill. ' : ''}${rule === 'exact' ? 'Each family bears its entered actual charges.' : 'The shared amount is divided in proportion to the shares below.'}</p>${snapshot.allocations.map(row => `<p>${esc(row.name)}: ${rule === 'exact' ? 'actual charges' : `${rule === 'food' ? row.weight / 10 : row.weight} ${rule === 'food' ? 'food' : 'family'} share(s)`}${row.extraCents ? ' + ' + money.format(row.extraCents / 100) + ' family-specific charge' : ''} = <b>${money.format(row.cents / 100)}</b></p>`).join('')}<p>Paid by ${esc(form.elements.paidBy?.value || 'the selected payer')}. This credits their family’s payment total.</p></details>`;
      live.classList.remove('family-split-error');
      return snapshot;
    } catch (error) {
      let message = error.message;
      if (rule === 'exact' && /add up/.test(message)) {
        const entered = groups.reduce((sum, _, i) => sum + (selected.has(i) ? Math.round(Number(form.elements['familyExact_' + i]?.value || 0) * 100) : 0),0);
        const remaining = Math.round(Number(form.elements.amount.value || 0) * 100) - entered;
        message = remaining >= 0 ? `${money.format(remaining / 100)} remaining to allocate.` : `${money.format(-remaining / 100)} over the bill total.`;
      }
      live.textContent = message; live.classList.add('family-split-error');
    }
  }
  function applyFamilyExpense(form, record, groups) {
    if (!form.dataset.familyPrepared) return;
    if (!state.demoMode && !backendInfo?.familySharing) throw new Error('Family sharing needs the supplied MyTrip Code.gs v4.36.0. Update the Google backend before saving this bill.');
    if (!state.demoMode && !backendInfo?.customFoodRules && JSON.stringify(MyTripFamilySharing.foodBands(JSON.parse(form.dataset.familyFoodBands))) !== JSON.stringify(MyTripFamilySharing.foodBands())) throw new Error('Custom food rules need MyTrip Code.gs v4.36.0. Update and redeploy the Google backend first.');
    const snapshot = familyExpenseFromForm(form, groups);
    record.sharingSnapshot = JSON.stringify(snapshot);
    record.sharedBy = snapshot.allocations.flatMap(row => row.members).join('|');
    Object.keys(record).forEach(key => { if (/^family(?:SplitRule|Exact_|Extra_|IncludedPerson)/.test(key)) delete record[key]; });
  }
  function prepareImportedFamilyExpense(record) {
    if (!state.data.trip.sharingRules) return;
    const settings = familyRules(), rule = MyTripFamilySharing.suggested(record.category, settings), groups = shareUnits();
    if (rule === 'exact') throw new Error('Add train/flight tickets using Add expense so you can enter the actual amount for each family.');
    const names = sharingNames(record), selected = groups.map((g,i) => !names.length || g.some(n => names.includes(n.toLowerCase())) ? i : -1).filter(i => i >= 0);
    record.sharingSnapshot = JSON.stringify(MyTripFamilySharing.build({amount:record.amount,rule,groups,selected,profiles:settings.profiles,foodBands:settings.foodBands}));
  }
  function freezeLegacyFamilyExpenses(data = state.data) {
    const groups = String(data.trip.splitMembers || '').split('|').map(g => g.split('+').map(n => n.trim()).filter(Boolean)).filter(g => g.length);
    const original = groups.length ? groups : visibleTripMembers().map(m => [m.name]);
    return data.expenses.map(expense => {
      if (expense.sharingSnapshot) return expense;
      const selected = sharingNames(expense), chosen = original.map((g,i) => !selected.length || g.some(n => selected.includes(n.toLowerCase())) ? i : -1).filter(i => i >= 0);
      const snapshot = MyTripFamilySharing.build({ amount: expense.amount, groups: original, selected: chosen.length ? chosen : undefined, rule: 'equal' });
      return { ...expense, sharingSnapshot: JSON.stringify(snapshot) };
    });
  }

  function splitMemberNames() {
    return splitGroups().flat();
  }

  function splitGroups() {
    const raw = state.data && state.data.trip ? String(state.data.trip.splitMembers || "") : "";
    return raw.split("|").map((g) => g.split("+").map((n) => n.trim()).filter(Boolean)).filter((g) => g.length);
  }

  function expenseShareUnits(expense, sharing) {
    if (expense.sharingSnapshot) {
      const snapshot = MyTripFamilySharing.validate(expense.sharingSnapshot, expense.amount);
      return sharing.filter(unit => snapshot.allocations.some(row => unit.members.some(name => name.toLowerCase() === row.lead.toLowerCase())));
    }
    const selected = sharingNames(expense);
    const matches = selected.length ? sharing.filter((unit) => unit.members.some((name) => selected.includes(name.toLowerCase()))) : sharing;
    return matches.length ? matches : sharing;
  }

  function expenseShareAllocations(expense, sharing) {
    if (expense.sharingSnapshot) {
      const snapshot = MyTripFamilySharing.validate(expense.sharingSnapshot, expense.amount), totals = new Map();
      snapshot.allocations.forEach(row => {
        const unit = sharing.find(u => u.members.some(name => name.toLowerCase() === row.lead.toLowerCase()));
        if (!unit) throw new Error('A saved expense family is missing. Restore ' + row.lead + ' in family setup.');
        totals.set(unit, (totals.get(unit) || 0) + row.cents);
      });
      return Array.from(totals, ([unit, cents]) => ({ unit, amount: cents / 100 }));
    }
    const chosen = expenseShareUnits(expense, sharing);
    if (!chosen.length) return [];
    const cents = Math.round(Number(expense.amount || 0) * 100);
    const base = Math.floor(cents / chosen.length), remainder = cents - base * chosen.length;
    return chosen.map((unit, index) => ({ unit, amount: (base + (index < remainder ? 1 : 0)) / 100 }));
  }

  function expenseShareSummary(expense) {
    const allUnits = shareUnits().map((members) => ({ name: members.length > 1 ? `${members[0]} family` : members[0], short: members[0], members }));
    const chosen = expenseShareUnits(expense, allUnits), familyMode = allUnits.some((unit) => unit.members.length > 1);
    if (!allUnits.length) return { kind: "all", label: "ALL SHARES", detail: "Everyone" };
    if (chosen.length === allUnits.length) return { kind: "all", label: `ALL ${allUnits.length} ${familyMode ? "FAMILIES" : "TRAVELLERS"}`, detail: chosen.map((unit) => unit.short).join(" + ") };
    if (chosen.length === 1) return { kind: "one", label: familyMode ? "ONE FAMILY" : "ONE TRAVELLER", detail: `${chosen[0].short} only` };
    return { kind: "some", label: `${chosen.length} OF ${allUnits.length} ${familyMode ? "FAMILIES" : "TRAVELLERS"}`, detail: chosen.map((unit) => unit.short).join(" + ") };
  }

  function expenseSharingUnits(groups = shareUnits()) {
    return groups.map((members, index) => ({ members, short: String(members[0] || "").trim(), code: index < 26 ? String.fromCharCode(65 + index) : String(index + 1), name: members.length > 1 ? `${members[0]} family` : members[0] }));
  }
  function expenseShareCategory(expense, units = expenseSharingUnits()) {
    const chosen = expenseShareUnits(expense, units);
    if (!units.length || chosen.length === units.length) return { key: "all", kind: "all", label: "Shared by all", chosen, detail: chosen.map(unit => unit.name).join(" + ") };
    const codes = chosen.map(unit => unit.code), key = "set:" + codes.join("_");
    const names = chosen.map(unit => unit.short || unit.members[0]);
    if (units.length === 3 && codes.join("_") === "A_C") names.reverse();
    const kind = chosen.length === 1 ? "one" : "some";
    return { key, kind, chosen, label: names.join(" + ") + (kind === "one" ? " only" : ""), detail: chosen.map(unit => unit.name).join(" + ") };
  }
  function expenseShareBadge(expense, units = expenseSharingUnits()) {
    const category = expenseShareCategory(expense, units);
    if (category.kind === "all") return `<em class="expense-share-badge all" data-sharing-key="all" title="Shared by all configured families or travellers" aria-label="Shared by all"><b>All shared</b></em>`;
    return `<em class="expense-share-badge ${category.kind}" data-sharing-key="${esc(category.key)}" title="Shared by ${esc(category.detail)}" aria-label="${esc(category.label)}: ${esc(category.detail)}"><b>${esc(category.label)}</b></em>`;
  }

  function expenseSharingTotals(expenses = state.data.expenses) {
    const totals = { all: { cents: 0, count: 0 }, some: { cents: 0, count: 0 }, one: { cents: 0, count: 0 } };
    const units = expenseSharingUnits();
    expenses.forEach(expense => { const bucket = totals[expenseShareCategory(expense, units).kind]; bucket.cents += Math.round(Number(expense.amount || 0) * 100); bucket.count++; });
    return totals;
  }
  function expenseSharingModel(expenses = state.data.expenses, units = expenseSharingUnits()) {
    const categories = new Map();
    const ensure = category => {
      if (!categories.has(category.key)) categories.set(category.key, { ...category, cents: 0, count: 0 });
      return categories.get(category.key);
    };
    ensure({ key: "all", kind: "all", label: "Shared by all", detail: "Everyone", chosen: units });
    const addCombination = selected => ensure(expenseShareCategory({ sharedBy: selected.flatMap(unit => unit.members).join("|") }, units));
    // Show all six exception rows for three families, including zero amounts.
    if (units.length === 3) [[0, 1], [1, 2], [2, 0]].forEach(pair => addCombination(pair.map(index => units[index])));
    else if (units.length <= 4) units.forEach((left, i) => units.slice(i + 1).forEach(right => addCombination([left, right])));
    if (units.length > 1) units.forEach(unit => addCombination([unit]));
    const families = units.map(unit => ({ ...unit, commonCents: 0, pairCents: 0, ownCents: 0, totalCents: 0 }));
    let totalCents = 0;
    expenses.forEach(expense => {
      const category = expenseShareCategory(expense, units), bucket = ensure(category), cents = Math.round(Number(expense.amount || 0) * 100);
      bucket.cents += cents; bucket.count++; totalCents += cents;
      expenseShareAllocations(expense, units).forEach(({ unit, amount }) => {
        const family = families[units.indexOf(unit)], shareCents = Math.round(amount * 100);
        if (!family) return;
        family[category.kind === "all" ? "commonCents" : category.kind === "one" ? "ownCents" : "pairCents"] += shareCents;
        family.totalCents += shareCents;
      });
    });
    const common = categories.get("all"), others = [...categories.values()].filter(category => category.key !== "all");
    return { units, categories: [...categories.values()], common, others, families, totalCents, otherCents: totalCents - common.cents, otherCount: others.reduce((sum, row) => sum + row.count, 0) };
  }
  function filterExpensesBySharing(expenses, key = state.expenseSharingFilter || "any") {
    if (key === "any") return expenses;
    const units = expenseSharingUnits();
    if (!["all", "some", "one"].includes(key) && !expenseSharingModel().categories.some(category => category.key === key)) return expenses;
    return expenses.filter(expense => { const category = expenseShareCategory(expense, units); return ["some", "one"].includes(key) ? category.kind === key : category.key === key; });
  }
  function expenseViewShortcuts(quick = false) {
    if (!quick && typeof mtIsPhone === "function" && mtIsPhone()) {
      const view = state.expenseView || "expenses";
      const count = settleShown() && state.settlementDataFresh !== false ? settleUpPlan().transfers.length : null;
      const button = (key,label) => `<button type="button" data-expense-jump="${key}" aria-pressed="${view===key}" class="${view===key?"on":""}">${label}</button>`;
      return `<nav class="expense-view-tabs compact-money-tabs" aria-label="Expense views">${button("expenses", "Expenses ("+state.data.expenses.length+")")}${button("settle", "Settle Up"+(count===null?"":" ("+count+")"))}${button("tools","Insights")}</nav><details class="money-secondary-views"${["paid","division","cash"].includes(view)?" open":""}><summary>Who paid, families &amp; borrowing</summary><div>${button("paid","Who paid")}${button("division","Family division")}${button("cash","Borrowed &amp; returned")}</div></details>`;
    }
    const items = quick ? [["quick-entry", "Add expense"], ["quick-paid", "Who paid"], ["quick-history", "History"]] : [["expenses", "Expenses"], ["paid", "Who paid"], ["division", "Family division"], ["settle", "Settle Up"], ["cash", "Borrowed & returned"], ["tools", "Money tools"]];
    const symbols = {
      expenses: "M5 3l2 1 2-1 3 1 3-1 2 1 2-1v18l-3-2-4 2-4-2-3 2zM9 8h6M9 12h6M9 16h3",
      paid: "M3 20v-2a5 5 0 0 1 5-5h3a5 5 0 0 1 5 5v2M13 7a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0M16 9l2 2 4-5",
      division: "M10 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M20 7a3 3 0 1 1-6 0 3 3 0 1 1 6 0M2 19v-1a5 5 0 0 1 10 0v1-1a5 5 0 0 1 10 0v1",
      settle: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 12l3 3 5-6",
      cash: "M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4",
      tools: "M4 20V10m8 10V4m8 16v-7M2 20h20"
    };
    return `<nav class="expense-view-tabs" aria-label="Expense views">${items.map(([key, label], index) => {
      const selected = quick ? index === 0 : key === (state.expenseView || "expenses");
      const icon = quick ? "" : `<svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${symbols[key]}"/></svg>`;
      return `<button type="button" data-expense-jump="${key}" aria-pressed="${selected}" class="${selected ? "on" : ""}">${icon}${label}</button>`;
    }).join("")}</nav>`;
  }

  function expensePaidTotals(rows = [], includeQueued = false) {
    const byName = new Map(), seen = new Set();
    rows.forEach(row => {
      if (row.queued && !includeQueued || row.id && seen.has(String(row.id))) return;
      const amount = Number(row.amount || 0); if (!Number.isFinite(amount)) return;
      if (row.id) seen.add(String(row.id));
      const name = String(row.paidBy || "Not specified").trim() || "Not specified", key = name.toLowerCase();
      if (!byName.has(key)) byName.set(key, { name, cents: 0, count: 0 });
      const entry = byName.get(key); entry.cents += Math.round(amount * 100); entry.count++;
    });
    return [...byName.values()].sort((a, b) => b.cents - a.cents);
  }

  function renderExpensePaidBreakdown(visibleRows = [], quick = false) {
    const seen = new Set();
    const expenses = visibleRows.filter(row => {
      if (quick && row.queued || !Number.isFinite(Number(row.amount || 0)) || row.id && seen.has(String(row.id))) return false;
      if (row.id) seen.add(String(row.id));
      return true;
    });
    const rows = expensePaidTotals(expenses, !quick), total = rows.reduce((sum, row) => sum + row.cents, 0);
    const provisional = expenses.filter(row => row.queued);
    const pending = provisional.reduce((sum, row) => sum + Math.round(Number(row.amount || 0) * 100), 0);
    return `<div class="expense-payer-breakdowns">${rows.map(payer => {
      const bills = expenses.filter(row => (String(row.paidBy || "Not specified").trim() || "Not specified").toLowerCase() === payer.name.toLowerCase()).sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
      return `<details class="expense-payer-breakdown"><summary><span><b>${esc(payer.name)}</b><small>${payer.count} ${payer.count === 1 ? "expense" : "expenses"} · tap for details</small></span><strong>${money.format(payer.cents / 100)}</strong></summary><ul>${bills.map(bill => `<li><span><b>${esc(bill.label || "Expense")}</b><small>${esc(bill.date || "Date not set")} · ${esc(bill.category || "Other")}</small><small>Sharing: ${esc(quick ? quickExpenseShareLabel(bill) : expenseShareCategory(bill).label)}${bill.queued ? " · Waiting to sync" : ""}</small></span><strong>${money.format(Number(bill.amount || 0))}</strong></li>`).join("")}</ul></details>`;
    }).join("") || '<p>No saved expenses to show yet.</p>'}<p class="expense-paid-total"><b>Total shown</b><strong>${money.format(total / 100)}</strong></p>${provisional.length ? `<p class="expense-sync-note" role="status">Includes ${money.format(pending / 100)} from ${provisional.length} ${provisional.length === 1 ? "entry" : "entries"} waiting to sync. These totals are provisional.</p>` : ""}</div>`;
  }

  function renderExpensePaidView(visibleRows, quick = false) {
    const total = expensePaidTotals(visibleRows || [], !quick).reduce((sum, row) => sum + row.cents, 0);
    const scope = quick ? "Saved expenses currently shown through this link. The administrator's history limit applies. Entries waiting to sync are excluded." : "Recorded whole-trip expenses grouped by who paid. Offline entries remain provisional until syncing completes.";
    return `<details class="quick-link-paid-view${quick ? "" : " entry-paid-view"}" data-expense-paid-panel><summary><b>Who paid</b><strong>${money.format(total / 100)}</strong><small>${quick ? "Visible saved entries" : "Whole trip"}</small></summary><p>${scope}</p>${renderExpensePaidBreakdown(visibleRows || [], quick)}<p>Paid is money advanced for bills; expense share is the cost allocated to a family or traveller. ${quick ? "Open the full dashboard for whole-trip totals and Settle Up." : "Repayments are shown separately in Settle Up."}</p></details>`;
  }

  function renderSharingGuide(groups = shareUnits()) {
    if (!groups.length) return "";
    const family = groups.some(group => group.length > 1);
    return `<details class="expense-sharing-guide"><summary>How sharing works</summary><p>The bill’s sharing method sets each selected ${family ? "family’s" : "traveller’s"} cost. Equal family sharing gives each family one equal share regardless of family size; food sharing uses the agreed age shares; actual amounts follow the charges entered. The person who pays can be different from those sharing it.</p><ul>${groups.map(group => `<li><b>${esc(group[0])}${group.length > 1 ? " family" : ""}</b>${group.length > 1 ? `: ${group.map(esc).join(" + ")}` : ""}</li>`).join("")}</ul><p>All shares is the default. Choose two for a shared bill between them, or one for that family's own expense. A one-paise remainder goes to the first selected share in the configured order. Repayments reduce the balance due and are kept separate from trip spending.</p></details>`;
  }

  function renderQuickExpensePaidView(info) {
    return renderExpensePaidView(info.recent || [], true);
  }

  function renderFamilyDivision(model, interactive = true) {
    if (!model.families.length) return "";
    const cols = ["commonCents", "pairCents", "ownCents", "totalCents"];
    const table = `<div class="family-division-scroll" tabindex="0" aria-label="Family division table, scroll horizontally if needed"><table class="family-division-table"><caption>Whole-trip allocation · each expense counted once</caption><thead><tr><th>Family / share</th><th>Common</th><th>Pair / selected</th><th>Own</th><th>Total share</th></tr></thead><tbody>${model.families.map(row => `<tr><th><b>${esc(row.name)}</b></th>${cols.map(key => `<td${key === "totalCents" ? ' class="family-share-total"' : ""}>${money.format(row[key] / 100)}</td>`).join("")}</tr>`).join("")}</tbody><tfoot><tr><th>Total</th>${cols.map(key => `<td>${money.format(model.families.reduce((sum, row) => sum + row[key], 0) / 100)}</td>`).join("")}</tr></tfoot></table></div><p class="family-division-note">Common + pair/selected + own = total expense share. Settle Up compares this with who paid and repayments already recorded.</p>`;
    return interactive ? `<details class="family-division"><summary><b>Share breakdown</b><small>Common, selected and own bills</small></summary>${table}</details>` : `<section class="family-division-print"><h3>Family division</h3>${table}</section>`;
  }
  function renderExpenseSharingSummary(interactive = true) {
    if (interactive && !settleShown()) {
      const groups = shareUnits(), family = groups.some(group => group.length > 1);
      return `<section class="family-overview"><div class="family-title"><h2>Families &amp; sharing</h2><span>${groups.length} ${family ? "family shares" : "travellers"}</span></div><p>Record who shares each bill during travel. Final shares and who pays whom will appear in Settle Up after the trip.</p>${isAdmin() ? '<button type="button" class="family-setup" data-split-members>Set up or edit families</button>' : ""}${foodRecalculateButton()}<ul>${groups.map(group => `<li><b>${esc(group[0])}${group.length > 1 ? " family" : ""}</b>${group.length > 1 ? " · " + group.map(esc).join(" · ") : ""}</li>`).join("")}</ul></section>`;
    }
    const model = expenseSharingModel();
    const selected = model.categories.some(category => category.key === state.expenseSharingFilter) ? state.expenseSharingFilter : "any";
    const rows = model.others.map(category => `<div class="sharing-breakdown-row ${category.kind}" data-sharing-key="${esc(category.key)}" title="${esc(category.detail)}"><span><b>${esc(category.label)}</b><small>${category.count} ${category.count === 1 ? "expense" : "expenses"}</small></span><strong>${money.format(category.cents / 100)}</strong></div>`).join("") || `<p>No expenses with a different sharing arrangement.</p>`;
    return `${interactive ? familyOverview(model) : ""}<section class="sharing-overview" aria-label="Whole-trip expense sharing"><article class="sharing-common-card"><div><small>SHARED BY ALL</small><strong>${money.format(model.common.cents / 100)}</strong></div><span>${model.common.count} ${model.common.count === 1 ? "expense" : "expenses"}</span></article>${model.units.length ? `<p class="sharing-family-key">${model.units.length} ${model.units.some(unit => unit.members.length > 1) ? "family shares" : "traveller shares"}</p>` : ""}${interactive ? `<details class="sharing-other" data-sharing-panel${state.expenseSharingPanelOpen ? " open" : ""}><summary><b>Other sharing</b><strong>${money.format(model.otherCents / 100)}</strong><small>${model.otherCount} ${model.otherCount === 1 ? "expense" : "expenses"}</small></summary><div class="sharing-breakdown">${rows}</div></details>` : `<section class="sharing-other-print"><h3>Other sharing · ${money.format(model.otherCents / 100)}</h3>${rows}</section>`}${renderFamilyDivision(model, interactive)}${interactive ? renderSharingGuide() : ""}${interactive ? `<label class="sharing-select-label">Filter bills by sharing<select data-expense-sharing-select aria-label="Filter bills by sharing"><option value="any"${selected === "any" ? " selected" : ""}>All expenses</option>${model.categories.map(category => `<option value="${esc(category.key)}"${selected === category.key ? " selected" : ""}>${esc(category.label)}</option>`).join("")}</select></label>` : ""}<p class="sharing-scope-note">Total expenses ${money.format(model.totalCents / 100)}. Borrowing and repayments are separate.</p></section>`;
  }

  // Use the same groups and per-bill paise allocation for the report and the unsaved preview.
  function familyPayments(model, names, expenses) {
    const payers = new Map(expensePaidTotals(expenses, true).map(p => [p.name.toLowerCase(), p]));
    const ungrouped = new Map(names.map(name => [name.toLowerCase(), name]));
    payers.forEach((p, key) => { if (!ungrouped.has(key)) ungrouped.set(key, p.name); });
    const rows = model.families.map(group => {
      const members = group.members.map(name => {
        const key = name.toLowerCase();
        ungrouped.delete(key);
        return { name, paid: payers.get(key)?.cents || 0 };
      });
      return { name: group.name, members, paid: members.reduce((sum, m) => sum + m.paid, 0), share: group.totalCents };
    });
    ungrouped.forEach((name, key) => rows.push({ name, members: [], paid: payers.get(key)?.cents || 0, share: 0 }));
    return rows;
  }

  function familyTable(model, names, expenses) {
    const rows = familyPayments(model, names, expenses);
    const rupees = cents => money.format(cents / 100);
    const contents = rows.map(row => {
      const members = row.members.length > 1 ? row.members.map(m => `${esc(m.name)} paid ${rupees(m.paid)}`).join(" · ") : "";
      return `<tr><th scope="row">${esc(row.name)}${row.members.length ? "" : "<small>Not sharing</small>"}</th><td>${rupees(row.paid)}</td><td>${rupees(row.share)}</td></tr>${members ? `<tr class="family-contributions"><td colspan="3">${members}</td></tr>` : ""}`;
    }).join("");
    return `<table class="family-totals" aria-label="Payments and expense shares before repayments">
      <thead><tr><th scope="col">Family / person</th><th scope="col">Paid</th><th scope="col">Share</th></tr></thead>
      <tbody>${contents}</tbody>
      <tfoot><tr><th scope="row">Total</th><td>${rupees(rows.reduce((s, r) => s + r.paid, 0))}</td><td>${rupees(rows.reduce((s, r) => s + r.share, 0))}</td></tr></tfoot>
    </table>`;
  }

  function sharingNames(expense) {
    return String(expense.sharedBy || "").split("|").map(n => n.trim().toLowerCase()).filter(Boolean);
  }

  function billHasNoShares(expense, groups) {
    const selected = sharingNames(expense);
    return selected.length > 0 && !groups.some(group => group.some(name => selected.includes(name.toLowerCase())));
  }

  function familyOverview(model) {
    const expenses = state.data.expenses, names = visibleTripMembers().map(m => String(m.name || "").trim()).filter(Boolean);
    const groups = model.units.map(unit => unit.members), configured = !!splitGroups().length;
    const canEdit = expenses.some(bill => canEditRecords("Expenses", bill));
    const unmatched = expenses.some(bill => billHasNoShares(bill, groups));
    const bills = newestExpenseEntries(expenses).map(bill => {
      const label = bill.label || bill.category || "Expense", editable = canEditRecords("Expenses", bill);
      const allocations = expenseShareAllocations(bill, model.units);
      const shares = allocations.map(a => `${esc(a.unit.name)} ${money.format(a.amount)}`).join(" · ");
      return `<li><div><b>${esc(label)} · ${money.format(bill.amount)}</b>
        <small>${esc(displayDate(bill.date))} · Paid by ${esc(bill.paidBy || "Not specified")}</small>
        <small>${billHasNoShares(bill, groups) ? "Check selection · " : ""}${shares || "No shares configured"}</small></div>
        <button type="button" ${editable ? `data-edit data-sheet="Expenses" data-id="${esc(bill.id)}" data-edit-shares` : `data-view-expense="${esc(bill.id)}"`} aria-label="${editable ? "Edit" : "View"} sharing for ${esc(label)}">${editable ? "Edit" : "View"}</button></li>`;
    }).join("");
    return `<section class="family-overview" aria-label="Trip families and bill sharing">
      <div class="family-title"><h2>Family division</h2><span>${names.length} ${names.length === 1 ? "traveller" : "travellers"} · ${groups.length} ${groups.length === 1 ? "share" : "shares"}</span></div>
      <p>${configured ? (familyRules().mode === "category" ? "New food bills use age shares; ticket bills use actual amounts. Each saved bill keeps its own calculation." : "Each family counts as one share, regardless of adults or children. Saved bills keep their own calculation.") : "Each traveller currently has a separate share."} ${isAdmin() ? "" : "The trip administrator sets up families."}</p>
      ${isAdmin() ? `<button type="button" class="family-setup" data-split-members>${configured ? "Edit families" : "Set up families"}</button>` : ""}${foodRecalculateButton()}
      ${unmatched ? `<p class="family-warning" role="alert">A bill has no matching shares. It is currently split across all shares. Review the marked bill before settling.</p>` : ""}
      ${bills ? `<details class="family-bills"${unmatched ? " open" : ""}><summary>${canEdit ? "Choose who shares each bill" : "Who shares each bill?"} (${expenses.length})</summary><ul>${bills}</ul></details>` : ""}
      ${familyTable(model, names, expenses)}
      <p><b>Paid</b> is money spent on bills. <b>Share</b> is the cost allocated to you or your family. See Settle Up for balances after repayments.</p>
    </section>`;
  }

  function resolveTripShares(choices, expenses, previous, repayments) {
    const names = choices.map(c => c.name);
    if (new Set(names.map(n => n.toLowerCase())).size !== names.length) return { error: "Two travellers have the same name. Give each a distinct name before grouping them." };
    if (names.some(n => /[+|]/.test(n))) return { error: "Remove + and | from traveller names before setting up families." };
    const pick = new Map(choices.map(c => [c.name, c.value]));
    const map = new Map();
    for (const { name, value } of choices) {
      if (value === "none") continue;
      let lead = name;
      const seen = new Set();
      while (pick.get(lead) !== "own") {
        if (seen.has(lead)) return { error: `Choose Own share for one person in the family of ${lead}. Family links cannot form a circle.` };
        seen.add(lead);
        const link = pick.get(lead);
        if (!link || link === "none") return { error: `${lead} is not sharing. Choose a different family for ${name} or give ${lead} a separate share.` };
        lead = link.slice(5);
      }
      if (!map.has(lead)) map.set(lead, [lead]);
      if (name !== lead) map.get(lead).push(name);
    }
    if (!map.size) return { error: "At least one traveller must share the trip." };
    // Preserve the order of existing shares, including who gets any extra paise.
    const order = previous.map(g => g[0].toLowerCase());
    const priority = group => order.includes(group[0].toLowerCase()) ? order.indexOf(group[0].toLowerCase()) : order.length;
    const groups = map.size === names.length ? names.map(n => [n]) : [...map.values()].sort((a, b) => priority(a) - priority(b));
    const orphan = expenses.find(bill => billHasNoShares(bill, groups));
    if (orphan) return { error: `“${orphan.label || orphan.category || "Expense"}” would have no one sharing it. Edit that bill first or keep one of its shares.` };
    const hasPayment = label => repayments.some(p => [p.fromPerson, p.toPerson].some(n => String(n || "").trim().toLowerCase() === label.toLowerCase()));
    const lost = previous.find(g => g.length > 1 && hasPayment(g[0] + " family") && !groups.some(next => next.length > 1 && next[0].toLowerCase() === g[0].toLowerCase()));
    if (lost) return { error: `A saved repayment uses “${lost[0]} family”. Keep ${lost[0]} as the family lead or review that repayment in Settle Up first.` };
    return { groups, value: map.size === names.length ? "" : groups.map(g => g.join("+")).join("|") };
  }

  function openSplitMembers() {
    if (!isAdmin()) return toast("Only the trip administrator can change families.", true);
    const { tripId, splitMembers } = state.data.trip;
    const currentRules = familyRules(), oldRules = String(state.data.trip.sharingRules || "");
    const names = visibleTripMembers().map(m => String(m.name || "").trim()).filter(Boolean);
    if (!names.length) return toast("Add travellers before setting up families.", true);
    const groups = splitGroups();
    const rows = names.map((name, index) => {
      const group = groups.find(g => g.some(n => n.toLowerCase() === name.toLowerCase()));
      const lead = group?.[0].toLowerCase();
      const others = names.filter(other => other !== name).map(other => `<option value="with:${esc(other)}"${lead === other.toLowerCase() ? " selected" : ""}>Same family as ${esc(other)}</option>`).join("");
      return `<div class="split-row"><label class="split-who" for="familyMember${index}">${avatarSlot({ name })}<b>${esc(name)}</b></label>
        <select name="split" id="familyMember${index}" data-name="${esc(name)}" aria-label="Share for ${esc(name)}" aria-describedby="splitError">
          <option value="own">Own share</option>${others}<option value="none"${groups.length && !group ? " selected" : ""}>Not sharing</option>
        </select><div class="family-age-fields"><label>Traveller type<select data-family-kind="${index}"><option value="adult">Adult</option><option value="child"${currentRules.profiles[name.toLowerCase()]?.kind === 'child' ? ' selected' : ''}>Child</option></select></label><label>Age at trip start<input type="number" inputmode="numeric" min="0" max="17" step="1" data-family-age="${index}" value="${currentRules.profiles[name.toLowerCase()]?.age ?? ''}" placeholder="Years"></label></div></div>`;
    }).join("");
    showModal(groups.length ? "Edit families" : "Set up families", `<form id="splitForm" class="modal-form split-form">
      <label>Default sharing for new expenses<select name="familyMode"><option value="equal-family">Equal per family — ignore family size</option><option value="category"${currentRules.mode === 'category' ? ' selected' : ''}>By expense type — food by age, tickets at actual cost</option></select></label>
      <p class="family-mode-help" role="status"></p>
      <details class="food-band-editor" data-food-band-editor><summary><b>Food sharing rules</b> · Edit age limits and percentages</summary><p>Age is measured at trip start. Adults always count as 100%; these bands apply to children aged 0–17. Age limits are inclusive and each next band starts automatically.</p><div data-food-band-rows></div><p data-food-band-error role="alert" hidden></p><div class="food-band-actions"><button type="button" data-food-add>Add age band</button><button type="button" data-food-reset>Restore 0% / 40% / 100% defaults</button></div><p>Save families to apply these rules to new bills. Existing bills keep their saved calculation.</p></details>
      <p class="split-hint">Keep one person on <b>Own share</b>. Choose <b>Same family as</b> that person for each relative. Together they count as one share.</p>
      <p class="split-hint"><b>Not sharing</b> gives a person no share. They still get credit for bills they paid.</p>
      <div class="split-list">${rows}</div>
      <p id="splitError" class="family-warning" role="alert" tabindex="-1" hidden></p>
      <div id="splitPreview" aria-live="polite"></div>
      <div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save families</button></div>
    </form>`);
    const form = $("#splitForm"), preview = $("#splitPreview"), error = $("#splitError"), save = form.querySelector('[type="submit"]');
    const selects = [...form.querySelectorAll("select[name=split]")];
    bindFoodBandEditor(form,currentRules.foodBands);
    const addGuest = document.createElement('details');
    addGuest.className = 'family-add-guest';
    addGuest.innerHTML = `<summary>Add a child / traveller without a login</summary><label>Name<input data-family-new-name maxlength="80" placeholder="Child or traveller’s name"></label><label>Same family as<select data-family-new-parent>${names.map(name => `<option>${esc(name)}</option>`).join('')}</select></label><div class="family-age-fields"><label>Traveller type<select data-family-new-kind><option value="child">Child</option><option value="adult">Adult</option></select></label><label>Age at trip start<input data-family-new-age type="number" min="0" max="17" step="1" inputmode="numeric" placeholder="Optional for equal family sharing"></label></div><p>Added to this trip only. No email, password or separate account is needed.</p><button type="button" data-family-add-guest>Add to family</button>`;
    form.querySelector('.split-list').after(addGuest);
    addGuest.querySelector('[data-family-add-guest]').addEventListener('click', async event => {
      const name = addGuest.querySelector('[data-family-new-name]').value.trim(), kind = addGuest.querySelector('[data-family-new-kind]').value;
      const rawAge = addGuest.querySelector('[data-family-new-age]').value, age = rawAge === '' ? null : Number(rawAge);
      if (!name || /[+|]/.test(name) || names.some(n => n.toLowerCase() === name.toLowerCase())) return toast('Enter a distinct name without + or |.',true);
      if (kind === 'child' && age !== null && (!Number.isInteger(age) || age < 0 || age > 17)) return toast('Enter a whole-number child age from 0 to 17.',true);
      const draft = {mode:form.elements.familyMode.value,choices:selects.map(s => ({name:s.dataset.name,value:s.value})),profiles:{},foodBands:readFoodBandEditor(form)};
      names.forEach((n,i) => {draft.profiles[n.toLowerCase()]={kind:form.querySelector(`[data-family-kind="${i}"]`).value,age:form.querySelector(`[data-family-age="${i}"]`).value};});
      draft.choices.push({name,value:'with:'+addGuest.querySelector('[data-family-new-parent]').value});draft.profiles[name.toLowerCase()]={kind,age};
      const button=event.currentTarget;button.disabled=true;
      try {
        const record={id:uid(),name,role:'Viewer',createdAt:new Date().toISOString()};
        if (!state.demoMode) await api('addMember',authPayload({record}));
        state.data.members.push(record);
        openSplitMembers();
        const next=$('#splitForm');next.elements.familyMode.value=draft.mode;setFoodBandEditor(next,draft.foodBands);
        next.querySelectorAll('select[name=split]').forEach((select,index) => {
          const choice=draft.choices.find(c=>c.name===select.dataset.name),profile=draft.profiles[select.dataset.name.toLowerCase()];
          if(choice)select.value=choice.value;
          if(profile){next.querySelector(`[data-family-kind="${index}"]`).value=profile.kind;next.querySelector(`[data-family-age="${index}"]`).value=profile.age??'';}
        });
        next.dispatchEvent(new Event('change',{bubbles:true}));
        toast('Traveller added. Save families to apply the grouping and sharing rules.');
      } catch(error) {button.disabled=false;toast(error.message,true);}
    });

    const refresh = () => {
      const result = resolveTripShares(selects.map(s => ({ name: s.dataset.name, value: s.value })), state.data.expenses, groups, state.data.settlements || []);
      const profiles = {};
      names.forEach((name,index) => {
        const kind = form.querySelector(`[data-family-kind="${index}"]`).value;
        const ageInput = form.querySelector(`[data-family-age="${index}"]`);
        ageInput.closest('label').hidden = kind !== 'child';
        const age = ageInput.value === '' ? null : Number(ageInput.value);
        profiles[name.toLowerCase()] = {kind, age};
        if (kind === 'child' && form.elements.familyMode.value === 'category' && age === null) result.error = `Enter the age at trip start for ${name}.`;
      });
      const foodIssue=form.querySelector('[data-food-band-error]');foodIssue.hidden=true;
      try { result.rules = JSON.stringify(MyTripFamilySharing.rules({mode:form.elements.familyMode.value,profiles,foodBands:readFoodBandEditor(form)})); } catch (e) { result.error = e.message; foodIssue.textContent=e.message;foodIssue.hidden=false; }
      if (!result.error && state.data.expenses.some(bill => bill.sharingSnapshot && familySnapshot(bill).allocations.some(row => !result.groups.flat().some(n => n.toLowerCase() === row.lead.toLowerCase())))) result.error = 'Keep the recorded family leads in a sharing group while their saved expenses exist.';
      form.querySelector('.family-mode-help').textContent = form.elements.familyMode.value === 'category' ? (result.rules ? MyTripFamilySharing.foodSummary(JSON.parse(result.rules).foodBands) + '. Stay and cab: equal families. Train/flight: actual amounts.' : 'Check the food age bands and percentages below.') : 'Every family pays one equal share of all shared expenses. The number and ages of children do not affect the split. Child ages are optional.';
      error.textContent = result.error || "";
      error.hidden = !result.error;
      save.disabled = !!result.error;
      preview.replaceChildren();
      if (result.error) return result;
      const frozen = freezeLegacyFamilyExpenses();
      if (frozen.some(bill => familySnapshot(bill).allocations.some(row => !result.groups.flat().some(n => n.toLowerCase() === row.lead.toLowerCase())))) { result.error = "Keep everyone responsible for an existing expense in a sharing group."; error.textContent = result.error; error.hidden = false; save.disabled = true; return result; }
      const model = expenseSharingModel(frozen, expenseSharingUnits(result.groups));
      const count = result.groups.length, bills = state.data.expenses.length;
      preview.innerHTML = `<b>Preview · ${count} ${count === 1 ? "share" : "shares"}</b>
        <p>${bills ? `The amounts on ${bills} existing bill(s) stay saved. Earlier family costs follow their recorded lead if families are regrouped. Payments stay recorded.` : "This sets the default split for new bills."}</p>
        ${familyTable(model, names, state.data.expenses)}`;
      return result;
    };
    form.addEventListener("change", refresh);
    form.addEventListener("input", refresh);
    refresh();
    form.querySelector("[data-cancel]").addEventListener("click", closeModal);
    form.addEventListener("submit", async event => {
      event.preventDefault();
      if (form.dataset.saving) return;
      const currentNames = visibleTripMembers().map(m => String(m.name || "").trim()).filter(Boolean);
      if (!isAdmin() || state.data?.trip?.tripId !== tripId || String(state.data.trip.splitMembers || "") !== String(splitMembers || "") || String(state.data.trip.sharingRules || "") !== oldRules || JSON.stringify(names) !== JSON.stringify(currentNames)) {
        return toast("Trip settings changed. Reopen family setup.", true);
      }
      const { value, rules, error: issue } = refresh();
      if (issue) { error.focus(); return; }
      form.dataset.saving = "1";
      save.disabled = true;
      selects.forEach(s => { s.disabled = true; });
      try {
        if (!state.demoMode) {
          if (!backendInfo?.customFoodRules) throw new Error('To save editable food rules, install the supplied MyTrip Code.gs v4.36.0, run runAll and deploy a new version.');
          const saved = await api("updateTrip", authPayload({ trip: { splitMembers: value, sharingRules: rules, expectedSharingRules: oldRules, expectedSplitMembers: splitMembers || '' } }));
          const check = await api("getTrip", authPayload());
          const stored = (check?.trip || saved?.trip)?.splitMembers;
          if (String(stored ?? "") !== value || String((check?.trip || saved?.trip)?.sharingRules || "") !== rules || (!check?.trip && !saved?.trip)) throw new Error("Could not verify the saved families. Refresh the trip and check the sharing settings.");
        }
        if (state.data?.trip?.tripId !== tripId) return;
        state.data.expenses = freezeLegacyFamilyExpenses();
        state.data.trip.splitMembers = value;
        state.data.trip.sharingRules = rules;
        if (!state.demoMode) cacheTripBundle(state.data, {name:state.currentUser,role:state.accessRole,travellerId:state.travellerId,loginMode:state.loginMode});
        state.expenseSharingFilter = "any";
        financialMutationRevision++;
        if (form.isConnected) closeModal();
        render(); updatePrintArea(); toast("Family sharing saved. Earlier bill amounts and repayments kept.");
      } catch (e) { toast(e.message, true); }
      finally {
        delete form.dataset.saving;
        save.disabled = false;
        selects.forEach(s => { s.disabled = false; });
      }
    });
  }

  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-split-members]")) return;
    event.preventDefault(); openSplitMembers();
  });

  function settleUpPlan() {
    const members = visibleTripMembers().map((m) => String(m.name || "").trim()).filter(Boolean);
    const paid = new Map();
    const add = (name, amt) => { const k = name.toLowerCase(); if (!paid.has(k)) paid.set(k, { name, paid: 0 }); paid.get(k).paid += amt; };
    members.forEach((n) => add(n, 0));
    state.data.expenses.forEach((e) => { const n = String(e.paidBy || "").trim(); if (n) add(n, Number(e.amount || 0)); });
    let groups = splitGroups();
    if (!groups.length) groups = members.map((n) => [n]);
    const used = new Set();
    const units = groups.map((grp) => {
      grp.forEach((n) => { used.add(n.toLowerCase()); if (!paid.has(n.toLowerCase())) add(n, 0); });
      const people = grp.map((n) => paid.get(n.toLowerCase()));
      return { name: grp.length > 1 ? `${grp[0]} family` : grp[0], members: grp, lead: grp[0], paid: people.reduce((s, p) => s + p.paid, 0), shares: true };
    });
    [...paid.values()].forEach((p) => { if (!used.has(p.name.toLowerCase()) && p.paid > 0) units.push({ name: p.name, members: [p.name], lead: p.name, paid: p.paid, shares: false }); });
    const unitFor = (name) => { const k = String(name || "").trim().toLowerCase(); return units.find((u) => String(u.name).toLowerCase() === k || u.members.some((m) => m.toLowerCase() === k)); };
    // A later correction can remove the last bill paid by a participant.
    // Keep every recorded repayment participant so any refund is still owed.
    (state.data.settlements || []).forEach((payment) => {
      [payment.fromPerson, payment.toPerson].forEach((value) => {
        const name = String(value || "").trim();
        if (name && !unitFor(name)) units.push({ name, members: [name], lead: name, paid: 0, shares: false });
      });
    });
    const total = units.reduce((s, u) => s + u.paid, 0);
    const shareCount = units.filter((u) => u.shares).length;
    if (!units.length || (!total && !(state.data.settlements || []).length)) return { people: [], transfers: [], share: 0, total, shareCount: 0 };
    const share = shareCount ? total / shareCount : 0;
    const sharing = units.filter((u) => u.shares); units.forEach((u) => { u.owed = 0; });
    state.data.expenses.forEach((e) => {
      const amt = Number(e.amount || 0); if (!amt) return;
      expenseShareAllocations(e, sharing).forEach(({ unit, amount }) => { unit.owed = Math.round((unit.owed + amount) * 100) / 100; });
    });
    units.forEach((u) => { u.net = Math.round((u.paid - u.owed) * 100) / 100; });
    /* Administrator-confirmed settlement payments move money directly between
       two people outside the shared expense pool, so they adjust the net
       balance here rather than being added as a new trip expense (which
       would wrongly get split across everyone again). */
    (state.data.settlements || []).forEach((s) => {
      const amt = Number(s.amount || 0); if (!amt) return;
      const from = unitFor(s.fromPerson), to = unitFor(s.toPerson);
      if (from) from.net = Math.round((from.net + amt) * 100) / 100;
      if (to) to.net = Math.round((to.net - amt) * 100) / 100;
    });
    const owe = units.filter((u) => u.net < -0.005).map((u) => ({ ...u, left: -u.net })).sort((a, b) => b.left - a.left);
    const get = units.filter((u) => u.net > 0.005).map((u) => ({ ...u, left: u.net })).sort((a, b) => b.left - a.left);
    const transfers = [];
    let i = 0, j = 0;
    while (i < owe.length && j < get.length) {
      const amt = Math.min(owe[i].left, get[j].left);
      if (amt >= 0.005) transfers.push({ from: owe[i].name, to: get[j].name, amount: Math.round(amt * 100) / 100 });
      owe[i].left -= amt; get[j].left -= amt;
      if (owe[i].left < 0.005) i++; if (get[j].left < 0.005) j++;
    }
    return { people: units.sort((a, b) => b.net - a.net), transfers, share, total, shareCount, families: units.some((u) => u.members.length > 1) };
  }

  function settleShown() {
    const trip = (state.data && state.data.trip) || {};
    if (String(trip.settleVisible).toUpperCase() === "TRUE") return true;
    const end = trip.endDate ? new Date(`${String(trip.endDate).slice(0, 10)}T23:59:59`) : null;
    return Boolean(end && !Number.isNaN(end.getTime()) && Date.now() > end.getTime());
  }

  async function setSettleVisible(on) {
    const value = on ? "TRUE" : "FALSE";
    try {
      if (!state.demoMode) await api("updateTrip", authPayload({ trip: { settleVisible: value } }));
      state.data.trip.settleVisible = value; render(); toast(on ? "Settle up shown to everyone" : "Settle up hidden until the trip ends");
    } catch (error) { toast(error.message, true); }
  }

  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-settle-toggle]");
    if (!button) return;
    event.preventDefault(); setSettleVisible(button.dataset.settleToggle === "show");
  });

  function cashLedgerReady() { return state.demoMode || state.cashLedgerAvailable === true || Boolean(backendInfo && backendInfo.cashBorrowing === true); }
  function cashLoanModel() {
    const returns = uniqById(state.data.cashReturns || []);
    const loans = uniqById(state.data.cashLoans || []).map((loan) => {
      const payments = returns.filter((payment) => String(payment.loanId) === String(loan.id)).sort((a, b) => `${a.paidOn || ""}${a.createdAt || ""}`.localeCompare(`${b.paidOn || ""}${b.createdAt || ""}`));
      const borrowedCents = Math.round(Number(loan.amount || 0) * 100), returnedCents = payments.reduce((sum, payment) => sum + Math.round(Number(payment.amount || 0) * 100), 0);
      return { ...loan, borrowedCents, returnedCents, outstandingCents: borrowedCents - returnedCents, payments };
    }).sort((a, b) => Number(b.outstandingCents > 0) - Number(a.outstandingCents > 0) || `${b.borrowedOn || ""}`.localeCompare(`${a.borrowedOn || ""}`));
    return { loans, borrowedCents: loans.reduce((sum, loan) => sum + loan.borrowedCents, 0), returnedCents: loans.reduce((sum, loan) => sum + loan.returnedCents, 0), outstandingCents: loans.reduce((sum, loan) => sum + loan.outstandingCents, 0) };
  }
  function cashLedgerContents() {
    if (!canViewExpenses()) return "";
    if (!cashLedgerReady()) return `<p class="cash-help">Borrowing needs a one-time update before records can be saved across devices.</p>${isAdmin() ? `<button type="button" class="secondary" data-cash-setup>Enable cash records · setup</button>` : `<p>Ask the Administrator to enable cash records.</p>`}`;
    const model = cashLoanModel();
    const cards = model.loans.map((loan) => `<article class="cash-loan-card ${loan.outstandingCents > 0 ? "pending" : "closed"}"><header><div><b>${esc(loan.borrower)} <span>borrowed from</span> ${esc(loan.lender)}</b><small>${esc(displayDate(loan.borrowedOn))} · ${esc(loan.method || "Cash")}${loan.reference ? ` · Ref ${esc(loan.reference)}` : ""}</small></div><strong>${loan.outstandingCents > 0 ? `Still to return ${money.format(loan.outstandingCents / 100)}` : "✓ Returned fully"}</strong></header><div class="cash-loan-amounts"><span>Borrowed <b>${money.format(loan.borrowedCents / 100)}</b></span><span>Returned <b>${money.format(loan.returnedCents / 100)}</b></span></div>${loan.note ? `<p>${esc(loan.note)}</p>` : ""}<div class="cash-loan-actions">${canAdd("expense") && loan.outstandingCents > 0 ? `<button type="button" class="primary" data-cash-return="${esc(loan.id)}">Return cash</button>` : ""}${canEditRecords("CashLoans", loan) ? `<button type="button" data-cash-edit-loan="${esc(loan.id)}">Edit borrowing</button>` : ""}${isAdmin() && !loan.payments.length ? `<button type="button" data-cash-delete="${esc(loan.id)}" data-cash-sheet="CashLoans">Delete mistaken entry</button>` : ""}</div><details class="cash-return-history"><summary>Return history · ${loan.payments.length} ${loan.payments.length === 1 ? "payment" : "payments"}</summary>${loan.payments.map((payment) => `<div class="cash-return-row"><span><b>${money.format(payment.amount)}</b> · ${esc(displayDate(payment.paidOn))}<small>${esc(payment.method || "Cash")}${payment.reference ? ` · Ref ${esc(payment.reference)}` : ""}${payment.note ? ` · ${esc(payment.note)}` : ""}</small></span><span>${canEditRecords("CashReturns", payment) ? `<button type="button" data-cash-edit-return="${esc(payment.id)}">Edit return</button>` : ""}${isAdmin() ? `<button type="button" data-cash-delete="${esc(payment.id)}" data-cash-sheet="CashReturns">Undo return</button>` : ""}</span></div>`).join("") || `<p>No returns recorded yet.</p>`}</details></article>`).join("");
    return `<p class="cash-help">Record temporary money received from another person and its return. Borrowing does not increase trip expenses or count as a shared-expense settlement. If you use it to pay a trip bill, record that bill once as an expense paid by you.</p><div class="cash-ledger-totals"><span>Borrowed<b>${money.format(model.borrowedCents / 100)}</b></span><span>Returned<b>${money.format(model.returnedCents / 100)}</b></span><span>Still to return<b>${money.format(model.outstandingCents / 100)}</b></span></div><div class="cash-ledger-actions">${canAdd("expense") ? `<button type="button" class="primary" data-cash-add>＋ Cash borrowed</button>` : ""}${canPrintReports() ? `<button type="button" class="secondary" data-cash-print>Print borrowed &amp; returned</button>` : ""}<button type="button" data-cash-refresh>↻ Refresh</button></div><div class="cash-loan-list">${cards || `<p class="cash-empty">No cash borrowing recorded. Use “Cash borrowed” when someone gives you temporary cash to return.</p>`}</div>`;
  }
  function renderCashLedger() {
    if (!canViewExpenses()) return "";
    const model = cashLoanModel();
    return `<details class="cash-ledger" data-cash-disclosure${state.cashLedgerOpen ? " open" : ""}><summary><span><b>Borrowed &amp; returned</b><small>Temporary cash between people · separate from trip expenses</small></span><strong>${cashLedgerReady() ? `${money.format(model.outstandingCents / 100)} to return` : "One-time setup"}</strong></summary><div class="cash-ledger-body">${cashLedgerContents()}</div></details>`;
  }
  function showCashLedger() { if (!canViewExpenses()) return toast("Expense access is required", true); state.cashLedgerOpen = true; showModal("Borrowed & returned", `<div class="cash-ledger-modal">${cashLedgerContents()}</div>`); }
  function showCashSetup() {
    showModal("Enable Borrowed & returned", `<div class="modal-form"><p>This needs Google storage script v4.32.3. Your current expenses and settlements continue to work.</p><ol><li>Download the updated Code.gs below.</li><li>Open your existing MyTrip Apps Script project and replace the contents of Code.gs.</li><li>Save and run <b>runAll</b> once. This adds CashLoans and CashReturns to the same spreadsheet.</li><li>Deploy → Manage deployments → Edit → New version → Deploy. Keep the same web-app address.</li><li>Return to MyTrip, refresh and open Borrowed &amp; returned.</li></ol><a class="primary cash-download" href="backend/Code.gs" download="MyTrip-CodeGS-v4.32.3.txt">Download updated Code.gs</a></div>`);
  }
  function showCashForm(kind, id = "", loanId = "") {
    if (!canViewExpenses()) return toast("Expense access is required", true);
    if (!cashLedgerReady()) return showCashSetup();
    const isReturn = kind === "return", sheet = isReturn ? "CashReturns" : "CashLoans", collection = isReturn ? "cashReturns" : "cashLoans";
    const existing = id ? (state.data[collection] || []).find((row) => String(row.id) === String(id)) : null;
    if (id && !existing) return toast("Cash record not found. Refresh the ledger.", true);
    if (existing ? !canEditRecords(sheet, existing) : !canAdd("expense")) return toast("Your account cannot change this cash record", true);
    const loan = isReturn ? cashLoanModel().loans.find((row) => String(row.id) === String(existing ? existing.loanId : loanId)) : null;
    if (isReturn && !loan) return toast("Borrowing not found. Refresh the ledger.", true);
    const row = existing || {}, names = [...new Set([...visibleTripMembers().map((person) => person.name), ...cashLoanModel().loans.flatMap((item) => [item.lender, item.borrower])])];
    const maxReturn = loan ? (loan.outstandingCents + Math.round(Number(row.amount || 0) * 100)) / 100 : null;
    showModal(existing ? (isReturn ? "Correct cash return" : "Correct cash borrowing") : (isReturn ? "Return borrowed cash" : "Cash borrowed"), `<form class="modal-form cash-entry-form" data-cash-form="${kind}"><p class="cash-help">${isReturn ? `<b>${esc(loan.borrower)}</b> returns money to <b>${esc(loan.lender)}</b>. You can record part or all of the balance.` : "Who gave the cash, and who received it? This creates a borrowing record, not a trip expense."}</p>${isReturn ? `<input type="hidden" name="loanId" value="${esc(loan.id)}">` : `<datalist id="cashPeople">${names.map((name) => `<option value="${esc(name)}"></option>`).join("")}</datalist><div class="form-row"><label>Cash received from · lender<input name="lender" list="cashPeople" maxlength="80" value="${esc(row.lender || "")}" placeholder="Person who gave the cash" required></label><label>Cash received by · borrower<input name="borrower" list="cashPeople" maxlength="80" value="${esc(row.borrower || (state.currentUser !== "Traveller" ? state.currentUser : ""))}" placeholder="Person who took the cash" required></label></div>`}<div class="form-row"><label>${isReturn ? "Amount returned" : "Amount borrowed"}<input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01"${isReturn ? ` max="${maxReturn}"` : ""} value="${esc(row.amount || (isReturn ? maxReturn : ""))}" required>${isReturn ? `<small>Maximum ${money.format(maxReturn)} · part returns are allowed</small>` : ""}</label><label>${isReturn ? "Date returned" : "Date borrowed"}<input name="${isReturn ? "paidOn" : "borrowedOn"}" type="date" value="${esc(row.paidOn || row.borrowedOn || localDateKey())}" max="${esc(localDateKey())}"${isReturn ? ` min="${esc(loan.borrowedOn)}"` : ""} required></label></div><div class="form-row"><label>Payment method<select name="method">${SETTLE_METHODS.map((method) => `<option${method === (row.method || "Cash") ? " selected" : ""}>${esc(method)}</option>`).join("")}</select></label><label>Reference / UTR · optional<input name="reference" maxlength="60" value="${esc(row.reference || "")}"></label></div><label>Note · optional<textarea name="note" maxlength="300" rows="2">${esc(row.note || "")}</textarea></label><div class="form-actions"><button type="submit" class="primary">${existing ? "Save correction" : isReturn ? "Save return" : "Save borrowing"}</button><button type="button" data-cash-cancel>Cancel</button></div></form>`);
    const form = $('form[data-cash-form]'); form.dataset.cashRecordId = existing ? existing.id : uid();
    form.addEventListener("submit", (event) => saveCashForm(event, existing));
    form.querySelector("[data-cash-cancel]").addEventListener("click", showCashLedger);
  }
  async function saveCashForm(event, existing) {
    event.preventDefault(); const form = event.currentTarget; if (form.dataset.saving === "1") return;
    const isReturn = form.dataset.cashForm === "return", sheet = isReturn ? "CashReturns" : "CashLoans", collection = isReturn ? "cashReturns" : "cashLoans";
    if (!cashLedgerReady() || !canViewExpenses() || (existing ? !canEditRecords(sheet, existing) : !canAdd("expense"))) return toast("Cash changes are not allowed for this account", true);
    form.dataset.saving = "1"; const button = form.querySelector('button[type="submit"]'); button.disabled = true;
    const record = { ...(existing || {}), ...Object.fromEntries(new FormData(form).entries()), id: form.dataset.cashRecordId }; record.amount = Number(record.amount);
    try {
      if (!Number.isFinite(record.amount) || record.amount <= 0 || Math.abs(record.amount * 100 - Math.round(record.amount * 100)) > 0.000001) throw new Error("Enter a positive amount with at most two decimal places.");
      const date = String(record.paidOn || record.borrowedOn || "");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date + "T00:00:00Z").toISOString().slice(0, 10) !== date || date > localDateKey()) throw new Error("Enter a valid date, today or earlier.");
      const model = cashLoanModel();
      if (isReturn) {
        const loan = model.loans.find((item) => String(item.id) === String(record.loanId));
        if (!loan || date < loan.borrowedOn || Math.round(record.amount * 100) > loan.outstandingCents + Math.round(Number(existing && existing.amount || 0) * 100)) throw new Error("Return must fit the outstanding balance and cannot precede the borrowing date.");
      } else {
        record.lender = String(record.lender || "").trim(); record.borrower = String(record.borrower || "").trim();
        if (!record.lender || !record.borrower || record.lender.toLowerCase() === record.borrower.toLowerCase()) throw new Error("Enter two different people as lender and borrower.");
        const loan = model.loans.find((item) => String(item.id) === String(record.id));
        if (loan && (Math.round(record.amount * 100) < loan.returnedCents || loan.payments.some((payment) => payment.paidOn < record.borrowedOn))) throw new Error("Correct the existing returns before reducing the borrowed amount or moving its date after a return.");
      }
      if (state.demoMode) {
        record.createdBy = existing ? existing.createdBy : state.currentUser; record.createdByAccount = existing ? existing.createdByAccount : isAdmin() ? `administrator:${state.accountUsername}` : `traveller:${state.travellerId}`;
        record.createdAt = existing ? existing.createdAt : new Date().toISOString(); record.updatedAt = new Date().toISOString();
        state.data[collection] = [...(state.data[collection] || []).filter((item) => String(item.id) !== String(record.id)), record];
      } else {
        const access = authPayload(), principal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`;
        record.createdBy = existing ? existing.createdBy : state.currentUser;
        const saved = await api(existing ? "updateRecord" : isReturn ? "addCashReturn" : "addCashLoan", { ...access, ...(existing ? { sheet, id: record.id } : {}), record });
        financialMutationRevision++;
        if (saved && saved.id) record.id = form.dataset.cashRecordId = saved.id;
        const latest = await api("getTripSection", { ...access, section: "expenses" });
        const stored = (latest[collection] || []).find((item) => String(item.id) === String(record.id));
        if (!stored || Math.round(Number(stored.amount) * 100) !== Math.round(record.amount * 100) || (isReturn ? String(stored.loanId) !== String(record.loanId) : stored.lender !== record.lender || stored.borrower !== record.borrower)) throw new Error("The cash entry was submitted but its saved details could not be verified. Refresh before entering it again; retrying this form uses the same reference.");
        if (!state.data || String(state.data.trip.tripId) !== String(access.tripId) || principal !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}`) throw new Error("Cash entry saved to its original trip. Open that trip to see it.");
        mergeTripSection(latest);
      }
      financialMutationRevision++; state.cashLedgerOpen = true; closeModal(); render(); hydrateShell(); updatePrintArea();
      if (!state.demoMode) cacheTripBundle(state.data, { name: state.currentUser, role: state.accessRole, travellerId: state.travellerId, loginMode: state.loginMode });
      toast(existing ? "Cash record corrected · balance updated" : isReturn ? "Cash return recorded · balance updated" : "Cash borrowing recorded · trip expenses unchanged");
    } catch (error) { toast(error.message, true); }
    finally { if (form.isConnected) { form.dataset.saving = ""; button.disabled = false; } }
  }
  async function deleteCashEntry(sheet, id) {
    if (!isAdmin() || !cashLedgerReady()) return toast("Administrator access is required", true);
    if (!["CashLoans", "CashReturns"].includes(sheet)) return;
    if (sheet === "CashLoans" && (state.data.cashReturns || []).some((row) => String(row.loanId) === String(id))) return toast("This borrowing has recorded returns. Correct those returns first.", true);
    if (!confirm(sheet === "CashReturns" ? "Undo this recorded return? The amount will become outstanding again." : "Delete this mistaken borrowing entry?")) return;
    try {
      if (!state.demoMode) await api("deleteRecord", authPayload({ sheet, id }));
      financialMutationRevision++; const collection = sheet === "CashLoans" ? "cashLoans" : "cashReturns"; state.data[collection] = (state.data[collection] || []).filter((row) => String(row.id) !== String(id));
      state.cashLedgerOpen = true; closeModal(); render(); updatePrintArea(); toast("Cash record removed · balance updated");
    } catch (error) { toast(error.message, true); }
  }
  function renderCashLoanPrint() {
    if (!canPrintReports() || !canViewExpenses() || !cashLedgerReady()) return "";
    const model = cashLoanModel(); if (!model.loans.length) return "";
    const rows = model.loans.map((loan) => `<tr><td>${esc(displayDate(loan.borrowedOn))}</td><td>${esc(loan.lender)} → ${esc(loan.borrower)}${loan.note ? `<span class="print-tag">${esc(loan.note)}</span>` : ""}</td><td>${money.format(loan.borrowedCents / 100)}</td><td>${money.format(loan.returnedCents / 100)}</td><td>${loan.outstandingCents ? `${money.format(loan.outstandingCents / 100)} · ${esc(loan.borrower)} owes ${esc(loan.lender)}` : "RETURNED FULLY"}</td></tr>`).join("");
    const history = model.loans.flatMap((loan) => loan.payments.map((payment) => `<tr><td>${esc(displayDate(payment.paidOn))}</td><td>${esc(loan.borrower)} → ${esc(loan.lender)}</td><td>${money.format(payment.amount)}</td><td>${esc(payment.method || "Cash")}${payment.reference ? `<br>Ref ${esc(payment.reference)}` : ""}${payment.note ? `<br>${esc(payment.note)}` : ""}</td></tr>`)).join("");
    return `<section class="print-settlements print-cash-borrowing"><h2>Cash borrowed &amp; returned</h2><p>Separate personal borrowing ledger. These amounts are excluded from trip expenses and shared-expense settlement totals. Outstanding borrowing is payable by the named borrower directly to the named lender.</p><div class="print-totals"><span><small>Borrowed</small><b>${money.format(model.borrowedCents / 100)}</b></span><span><small>Returned</small><b>${money.format(model.returnedCents / 100)}</b></span><span><small>Still to return</small><b>${money.format(model.outstandingCents / 100)}</b></span></div><h3>Borrowing balances</h3><table class="print-expense-table"><thead><tr><th>Date borrowed</th><th>Lender → Borrower</th><th>Borrowed</th><th>Returned</th><th>Outstanding / status</th></tr></thead><tbody>${rows}</tbody></table><h3>Cash return history</h3><table class="print-expense-table"><thead><tr><th>Date returned</th><th>Borrower → Lender</th><th>Returned</th><th>Method / reference / note</th></tr></thead><tbody>${history || `<tr><td colspan="4">No returns recorded yet.</td></tr>`}</tbody></table></section>`;
  }
  document.addEventListener("toggle", (event) => { if (event.target.matches && event.target.matches("[data-cash-disclosure]")) state.cashLedgerOpen = event.target.open; }, true);
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-cash-add],[data-cash-return],[data-cash-edit-loan],[data-cash-edit-return],[data-cash-delete],[data-cash-setup],[data-cash-refresh],[data-cash-print]"); if (!button) return;
    event.preventDefault();
    if (button.hasAttribute("data-cash-add")) return showCashForm("loan");
    if (button.hasAttribute("data-cash-return")) return showCashForm("return", "", button.dataset.cashReturn);
    if (button.hasAttribute("data-cash-edit-loan")) return showCashForm("loan", button.dataset.cashEditLoan);
    if (button.hasAttribute("data-cash-edit-return")) return showCashForm("return", button.dataset.cashEditReturn);
    if (button.hasAttribute("data-cash-delete")) return deleteCashEntry(button.dataset.cashSheet, button.dataset.cashDelete);
    if (button.hasAttribute("data-cash-setup")) return showCashSetup();
    if (button.hasAttribute("data-cash-print")) { closeModal(); return printReport("cash"); }
    if (button.hasAttribute("data-cash-refresh")) { closeModal(); state.cashLedgerOpen = true; return refreshTrip(); }
  });

  function renderPostSettlementActions() {
    if (!canViewExpenses() || (!isAdmin() && !settleShown()) || !(state.data.settlements || []).length) return "";
    const actions = `${canAdd("expense") ? `<button type="button" class="primary" data-post-settlement-add>＋ Add missed expense</button>` : ""}${canEditRecords("Expenses") ? `<button type="button" class="secondary" data-post-settlement-edit>Find &amp; edit expense</button>` : ""}`;
    return `<section class="post-settlement-actions"><div><span class="kicker">AFTER SETTLEMENT</span><h3>Remembered another expense?</h3><p>Add the forgotten bill or correct an existing entry. Previous repayments stay recorded; only the remaining balance is recalculated, including any refund due.</p></div>${actions ? `<div class="post-settlement-buttons">${actions}</div>` : `<small>Ask an account with expense editing permission to make a correction.</small>`}</section>`;
  }

  function postSettlementExpenseHelp() {
    return (state.data.settlements || []).length ? `<p class="post-settlement-help"><b>Correction after settlement:</b> enter the actual bill date, payer and sharing families. Recorded repayments will be kept and the current balance recalculated automatically.</p>` : "";
  }

  function openPostSettlementExpenseReview() {
    if (!canViewExpenses() || !canEditRecords("Expenses")) return toast("Expense editing is not enabled for this account", true);
    const rows = state.data.expenses.filter((expense) => canEditRecords("Expenses", expense)).slice().sort((a, b) => `${b.date || ""}`.localeCompare(`${a.date || ""}`));
    showModal("Find & edit an expense", `<div class="post-settlement-review">${postSettlementExpenseHelp()}<label>Find an expense<input type="search" id="postSettlementSearch" placeholder="Description, date, payer or amount" autocomplete="off"></label><div id="postSettlementResults" class="post-settlement-results" aria-live="polite"></div><div class="form-actions"><button type="button" data-post-settlement-close>Close</button></div></div>`);
    const input = $("#postSettlementSearch"), results = $("#postSettlementResults");
    const draw = () => {
      const query = input.value.trim().toLowerCase();
      const matches = rows.filter((expense) => [expense.label, expense.date, displayDate(expense.date), expense.paidBy, expense.category, expense.notes, expense.amount].join(" ").toLowerCase().includes(query));
      results.innerHTML = matches.map((expense) => `<button type="button" class="post-settlement-result" data-post-settlement-expense="${esc(expense.id)}"><span><b>${esc(expense.label || expense.category || "Expense")}</b><small>${esc(displayDate(expense.date))} · Paid by ${esc(expense.paidBy || "—")}</small></span><strong>${money.format(expense.amount)}</strong><em>Edit →</em></button>`).join("") || `<p>No editable expenses match. Try another search.</p>`;
    };
    input.addEventListener("input", draw); draw(); input.focus();
    results.addEventListener("click", (event) => {
      const button = event.target.closest("[data-post-settlement-expense]");
      if (button) showEditRecord("Expenses", button.dataset.postSettlementExpense);
    });
    $("[data-post-settlement-close]").addEventListener("click", closeModal);
  }

  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-post-settlement-add]")) {
      event.preventDefault(); state.mtSettleOpen = true; showAddModal("expense");
    } else if (event.target.closest("[data-post-settlement-edit]")) {
      event.preventDefault(); openPostSettlementExpenseReview();
    }
  });

  function moneyBalanceCards(plan, balancesVisible = true) {
    const paid = new Map(expensePaidTotals(state.data.expenses).map(p => [p.name.toLowerCase(), p]));
    return `<div class="money-balance-cards">${plan.people.map(person => {
      const clear = Math.abs(person.net) < 0.005;
      const status = clear ? "clear" : person.net > 0 ? "receive" : "pay";
      return `<article class="money-balance-card settle-person" data-balance-kind="${balancesVisible ? status : "hidden"}">
        <header><span class="settle-name">${avatarSlot({ name: person.lead })}<b class="money-balance-name">${esc(person.name)}</b></span>${!person.shares ? '<small class="money-no-share">Not sharing bills</small>' : ""}</header>
        ${person.members.length > 1 ? `<p class="money-family-members">${person.members.map(esc).join(" · ")}</p>` : ""}
        <dl class="money-balance-values"><div><dt>Paid for bills</dt><dd>${money.format(person.paid)}</dd></div>${settleShown() ? `<div><dt>Expense share</dt><dd>${money.format(person.owed)}</dd></div>` : ""}</dl>
        ${balancesVisible ? `<div class="money-net"><span>${clear ? "Balance clear" : person.net > 0 ? "To receive" : "To pay"}</span><strong class="${clear ? "settle-clear" : person.net > 0 ? "settle-get" : "settle-owe"}">${clear ? "✓ Settled" : money.format(Math.abs(person.net))}</strong></div>` : '<p class="money-balance-note">Final shares and balances appear in Settle Up after the trip.</p>'}
        ${person.members.length > 1 ? `<details class="money-contributions"><summary>Who paid in this family</summary><ul>${person.members.map(name => `<li><span>${esc(name)}</span><b>${money.format((paid.get(name.toLowerCase())?.cents || 0) / 100)}</b></li>`).join("")}</ul><p>The family’s expense share combines its saved bill allocations. Each payment is credited to the member who made it.</p></details>` : ""}
      </article>`;
    }).join("")}</div>`;
  }

  function renderMoneyOverview(total, budget, phone = false) {
    const categories = new Map();
    for (const bill of state.data.expenses) {
      const name = String(bill.category || "Other");
      categories.set(name, (categories.get(name) || 0) + Math.round(Number(bill.amount || 0) * 100));
    }
    const rows = [...categories].sort((a,b) => b[1] - a[1]);
    const used = budget > 0 ? Math.round(total / budget * 100) : 0;
    const available = settleShown();
    const plan = available && state.settlementDataFresh !== false ? settleUpPlan() : null;
    const outstanding = plan ? plan.transfers.reduce((sum, item) => sum + Math.round(item.amount * 100), 0) / 100 : 0;
    return `<aside class="money-overview" aria-label="Whole-trip money overview"><details class="money-overview-disclosure"${phone ? "" : " open"}><summary>Whole-trip spending &amp; settlement</summary><div class="money-overview-sections">
      <section class="money-overview-card"><span class="kicker">WHOLE TRIP</span><h3>Spending overview</h3><p class="money-overview-scope">All ${state.data.expenses.length} saved bills · includes bills outside your filters</p>
        ${budget > 0 ? `<div class="money-budget-line"><b>${used}% of budget used</b><span>${money.format(budget)}</span></div><progress class="money-budget-progress${total > budget ? " over" : ""}" max="100" value="${Math.min(100, Math.max(0, used))}" aria-label="Trip budget used">${used}%</progress><p>${total > budget ? `${money.format(total-budget)} over budget` : `${money.format(budget-total)} left to spend`}</p>` : '<p>No trip budget set.</p>'}
        ${rows.length ? `<ul class="money-category-list">${rows.map(([name,cents]) => `<li><div><b>${esc(name)}</b><strong>${money.format(cents/100)}</strong></div><span class="money-category-track" aria-hidden="true"><i style="width:${total > 0 ? Math.min(100, Math.max(0, cents / (total*100) * 100)) : 0}%"></i></span></li>`).join("")}</ul>` : '<p>Add a bill to see category totals.</p>'}
      </section>
      <section class="money-overview-card money-overview-settlement"><span class="kicker">SETTLEMENT</span><h3>${!available ? "Settlement later" : !plan ? "Checking repayments" : outstanding > 0 ? "Still to settle" : total ? "Balances clear" : "No expenses yet"}</h3>
        ${plan && (total || state.data.settlements?.length) ? `<strong class="money-outstanding-total">${money.format(outstanding)}</strong><p>${plan.transfers.length ? `${plan.transfers.length} suggested payment${plan.transfers.length===1?"":"s"} · after recorded repayments` : 'No outstanding payments.'}</p>` : `<p>${available ? "Saved repayments are checked before showing the current balance." : "Final division and who pays whom appear after the trip."}</p>`}
        ${available || isAdmin() ? '<button type="button" data-expense-jump="settle">Open Settle Up →</button>' : ""}
        <button type="button" data-expense-jump="division">Families &amp; bill sharing →</button>
      </section></div></details>
    </aside>`;
  }

  function renderSettleUp() {
    if (state.settlementDataFresh === false) return `<section class="settle-collapsed"><div><b>Checking saved repayments…</b><small>The cached copy is being refreshed before showing who owes whom.</small></div><button type="button" data-settlement-refresh>↻ Refresh repayments</button></section>`;
    const plan = settleUpPlan();
    if (!plan.total && !(state.data.settlements || []).length) return "";
    const forced = String((state.data.trip || {}).settleVisible).toUpperCase() === "TRUE";
    if (!settleShown()) return isAdmin() ? `<section class="settle-collapsed"><div><b>Settle up is hidden</b><small>Travellers will see who owes whom after the trip ends.</small></div><div class="settle-collapsed-actions"><button type="button" data-split-members>Choose who shares</button><button type="button" data-resplit>Re-split past expenses</button><button type="button" data-currency-setup>Currency</button><button type="button" class="settle-show" data-settle-toggle="show">Show now</button></div></section>` : "";
    const rows = moneyBalanceCards(plan);
    const settlements = (state.data.settlements || []).slice().sort((x, y) => String(y.createdAt || "").localeCompare(String(x.createdAt || "")));
    const pendingRows = plan.transfers.map((t) => `<li class="settle-pending money-transfer-card"><div class="money-transfer-top"><em class="settle-status pending">TO PAY</em><strong>${money.format(t.amount)}</strong></div><div class="money-transfer-route"><span><small>From</small><b>${esc(t.from)}</b></span><i aria-hidden="true">→</i><span><small>To</small><b>${esc(t.to)}</b></span></div><span class="settle-move-actions"><a class="settle-remind" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`MyTrip · ${(state.data.trip || {}).name || "Trip"}: ${t.from} pays ${t.to} ${money.format(t.amount)} to settle up. Thank you!`)}">Share reminder</a>${isAdmin() ? `<button type="button" class="settle-mark-done" data-settle-from="${esc(t.from)}" data-settle-to="${esc(t.to)}" data-settle-amount="${t.amount}">Record payment</button>` : ""}</span></li>`).join("");
    const settledRows = settlements.map((x) => `<li class="settle-settled"><em class="settle-status settled">✓ SETTLED</em><b>${esc(x.fromPerson)}</b><span>paid</span><b>${esc(x.toPerson)}</b><strong>${money.format(x.amount)}</strong><small>${x.method ? `<b class="settle-method">${esc(x.method)}</b> · ` : ""}${displayDate(String(x.paidOn || x.createdAt || "").slice(0, 10))}${x.reference ? ` · Ref ${esc(x.reference)}` : ""}${x.settledBy ? ` · confirmed by ${esc(x.settledBy)}` : ""}${x.note ? ` · ${esc(x.note)}` : ""}</small>${isAdmin() ? `<button type="button" class="settle-undo" data-settle-undo="${esc(x.id)}">Undo</button>` : ""}</li>`).join("");
    const moves = `${pendingRows}${!plan.transfers.length ? `<li class="settle-done"><b>Nothing outstanding</b><span>All current balances are clear.</span></li>` : ""}`;
    const settledTotal = settlements.reduce((sum, x) => sum + Number(x.amount || 0), 0);
    const history = settlements.length ? `<p class="settle-history-foot settle-summary">✓ ${settlements.length} settlement${settlements.length === 1 ? "" : "s"} saved · ${money.format(settledTotal)} paid back${isAdmin() ? " · stored in your Google Sheet, tab “Settlements”" : ""}</p>` : `<p class="settle-history-foot">No recorded repayments loaded for this trip. If you already confirmed a payment, refresh the saved records before entering it again.</p>`;
    const banner = !plan.transfers.length && settlements.length ? `<div class="settle-allclear"><i>✓</i><div><b>ALL SETTLED</b><small>Current balances are clear. You can still add or correct an expense; any new balance will reopen automatically.</small></div></div>` : settlements.length ? `<div class="settle-recalculated"><b>Remaining balance after recorded payments</b><small>Earlier repayments are retained. New or corrected expenses can change who owes whom, including refunds after an overpayment.</small></div>` : "";
    return `<section class="settle-panel"><div class="settle-head"><div><span class="kicker">SETTLE UP</span><h2>Who owes whom</h2><button type="button" class="ghost-button trip-summary-button" data-share-trip-summary>↗ Share trip summary</button><p>${state.data.expenses.some((e) => (String(e.sharedBy || "").trim() || e.sharingSnapshot)) ? `Sharing is calculated for each expense separately · ${plan.shareCount} ${plan.families ? "family shares" : "travellers"} configured` : `Split equally across ${plan.shareCount} ${plan.families ? "family shares" : "travellers"} · about ${money.format(plan.share)} each; exact shares below`}</p></div>${isAdmin() ? `<div class="settle-admin">${canPrintReports() ? `<button type="button" class="ghost-button" data-print="settlements">▤ Print settlement</button>` : ""}<button type="button" class="ghost-button" data-settlement-refresh>↻ Refresh repayments</button></div>` : canPrintReports() ? `<button type="button" class="ghost-button" data-print="settlements">▤ Print settlement</button>` : ""}</div><details class="split-options"><summary>${isAdmin() ? "Split settings & calculation" : "How balances are calculated"}</summary>${isAdmin() ? `<div class="settle-admin"><button type="button" class="ghost-button" data-split-members>Choose who shares</button><button type="button" class="ghost-button" data-resplit>Re-split</button><button type="button" class="ghost-button" data-currency-setup>Currency</button>${forced ? `<button type="button" class="ghost-button" data-settle-toggle="hide">Hide</button>` : ""}</div>` : ""}<p class="settle-explainer">Trip spending totals ${money.format(plan.total)}. Each balance reflects what the traveller paid, their share and recorded repayments. Record repayments here to avoid counting them twice.</p></details>${banner}<div class="settle-grid"><section class="journey-outstanding"><h3>Outstanding now <strong>${money.format(plan.transfers.reduce((sum,t)=>sum+Number(t.amount),0))}</strong></h3><ol class="settle-moves">${moves}</ol></section><div class="settle-people money-balances"><h3>${plan.families ? "Family" : "Traveller"} balances</h3><p class="money-balance-note">Paid for bills − expense share + repayments sent − repayments received = current balance.</p>${rows}</div></div><details class="journey-repayment-history"${settlements.length ? " open" : ""}><summary>Repayment history · ${settlements.length} saved</summary><ol class="settle-moves">${settledRows}</ol>${history}</details></section>`;
  }
  const SETTLE_METHODS = ["Cash", "UPI (GPay / PhonePe / Paytm)", "Bank transfer", "Cheque", "Other"];
  function openSettlementConfirm(from, to, amount) {
    if (!isAdmin()) return toast("Administrator access is required to confirm a settlement", true);
    if (backendInfo && backendInfo.settlementRecords !== true) return toast("Your Google backend is out of date. In Apps Script paste the latest Code.gs, then Deploy → Manage deployments → Edit → New version. After that, Mark settled will save.", true);
    const amt = Math.round((Number(amount) || 0) * 100) / 100;
    showModal("Confirm settlement", `<form class="modal-form settle-confirm" data-form="settlement"><div class="settle-confirm-card"><div class="settle-confirm-who"><span><small>PAID BY</small><b>${esc(from)}</b></span><i>→</i><span><small>PAID TO</small><b>${esc(to)}</b></span></div><strong class="settle-confirm-amt" id="settleConfirmAmt">${money.format(amt)}</strong></div><div class="form-row"><label>Amount paid (₹)<input name="amount" id="settleAmountInput" type="number" min="0.01" step="0.01" value="${amt}" required></label><label>Date paid<input name="paidOn" type="date" value="${esc(localDateKey())}" max="${esc(localDateKey())}" required></label></div><div class="form-row"><label>How was it paid?<select name="method">${SETTLE_METHODS.map((m) => `<option>${m}</option>`).join("")}</select></label><label>Reference / UTR <small>(optional)</small><input name="reference" maxlength="60" placeholder="e.g. UPI transaction ID"></label></div><label>Note <small>(optional)</small><input name="note" maxlength="200" placeholder="e.g. Paid at the station"></label><input type="hidden" name="fromPerson" value="${esc(from)}"><input type="hidden" name="toPerson" value="${esc(to)}"><p class="settle-confirm-help">This is saved to the Settlements tab of your Google Sheet and counted against what is owed. It is not added as a trip expense.</p><div class="form-actions"><button type="button" id="cancelSettlement">Cancel</button><button type="submit" class="primary">Confirm &amp; save</button></div></form>`);
    const settleForm = $('form[data-form="settlement"]'); if (settleForm) settleForm.addEventListener("submit", saveForm);
    const cancelBtn = $("#cancelSettlement"); if (cancelBtn) cancelBtn.addEventListener("click", closeModal);
    const input = $("#settleAmountInput"); if (input) input.addEventListener("input", () => { const el = $("#settleConfirmAmt"); if (el) el.textContent = money.format(Number(input.value) || 0); });
  }
  async function undoSettlement(id) {
    if (!isAdmin()) return toast("Administrator access is required", true);
    if (!confirm("Undo this settlement? The amount will count as outstanding again in Settle Up.")) return;
    try {
      if (!state.demoMode) await api("deleteRecord", authPayload({ sheet: "Settlements", id }));
      financialMutationRevision++; state.data.settlements = (state.data.settlements || []).filter((s) => String(s.id) !== String(id)); state.mtSettleOpen = true;
      render(); updatePrintArea(); toast("Settlement removed · balances recalculated");
    } catch (error) { toast(error.message, true); }
  }
  document.addEventListener("click", (event) => {
    if (event.target.closest("[data-settlement-refresh]")) { event.preventDefault(); refreshTrip(); return; }
    const mark = event.target.closest("[data-settle-from]");
    if (mark) { openSettlementConfirm(mark.dataset.settleFrom, mark.dataset.settleTo, mark.dataset.settleAmount); return; }
    const undo = event.target.closest("[data-settle-undo]");
    if (undo) undoSettlement(undo.dataset.settleUndo);
  });

  function mtDefaultDate() {
    const t = new Date(), today = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
    const s = String(state.data.trip.startDate || "").slice(0,10), e = String(state.data.trip.endDate || "").slice(0,10);
    return (!s || today >= s) && (!e || today <= e) ? today : (s || today);
  }
  function expenseEntryPresets() { return [["Breakfast","Food"],["Lunch","Food"],["Dinner","Food"],["Taxi","Local travel"],["Hotel","Stay"],["Entry tickets","Activities"]]; }
  function recentExpensePresets(rows, defaults = expenseEntryPresets()) {
    const allowed = new Set(["Food","Stay","Cab / fuel / toll","Train","Flight","Train / flight","Travel","Local travel","Activities","Shopping","Other"]);
    const seen = new Set(defaults.map(([name]) => name.toLowerCase()));
    const results = [];
    for (const row of [...(Array.isArray(rows) ? rows : [])].reverse()) {
      const label = String(row.label || "").trim(), key = label.toLowerCase(), category = String(row.category || "");
      if (!label || label.length > 40 || seen.has(key) || !allowed.has(category)) continue;
      seen.add(key); results.push([label, category]);
      if (results.length === 3) break;
    }
    return results;
  }
  function currentExpensePresets() {
    const defaults = expenseEntryPresets();
    return defaults.concat(typeof state !== "undefined" && state.data && canViewExpenses() ? recentExpensePresets(state.data.expenses, defaults) : []);
  }
  function bindQuickExpenseEntry(form) {
    if (!form) return;
    const label = form.elements.label, category = form.elements.category;
    let manualCategory = false;
    const presets = typeof currentExpensePresets === "function" ? currentExpensePresets() : [];
    if (form.querySelectorAll) form.querySelectorAll("[data-expense-preset]").forEach(button => button.addEventListener("click", () => {
      const preset = presets[Number(button.dataset.expensePreset)];
      if (!preset) return;
      label.value = preset[0]; category.value = preset[1]; manualCategory = false;
      form.querySelectorAll("[data-expense-preset]").forEach(item => item.setAttribute?.("aria-pressed", String(item === button)));
      const amount = form.elements.amount;
      const recent = button.closest?.(".expense-recent-presets");
      if (recent) recent.open = false;
      if (!amount?.value || !amount.validity.valid) amount?.focus();
      else (recent?.querySelector("summary") || button).focus({preventScroll:true});
    }));
    category.addEventListener("change", () => { manualCategory = true; });
    const syncPreset = () => form.querySelectorAll?.("[data-expense-preset]").forEach(item => {
      item.setAttribute?.("aria-pressed", String(presets[Number(item.dataset.expensePreset)]?.[0] === label.value));
    });
    // Restoring a draft or accepting reviewed receipt fields also changes the description.
    form.addEventListener?.("change", event => { if (event.target === form) syncPreset(); });
    label.addEventListener("input", () => {
      syncPreset();
      if (manualCategory) return;
      const suggested = expenseCategoryFromText(label.value);
      if (suggested !== "Other" && Array.from(category.options).some(option => option.value === suggested)) category.value = suggested;
    });
  }
  function expenseAmountFromExpression(raw) {
    const source = String(raw || '').replace(/[,₹\s]/g, '');
    if (!source || source.length > 120 || /[^\d.+*/()\-]/.test(source)) throw new Error('Enter numbers with +, −, × or ÷.');
    const tokens = source.match(/(?:\d+(?:\.\d*)?|\.\d+)|[+*/()\-]/g) || [];
    if (tokens.join('') !== source || tokens.length > 80) throw new Error('Check the calculation.');
    let index = 0, depth = 0;
    const primary = () => {
      if (++depth > 12) throw new Error('Simplify the calculation.');
      let value, token = tokens[index++];
      if (token === '+' || token === '-') value = (token === '-' ? -1 : 1) * primary();
      else if (token === '(') { value = expression(); if (tokens[index++] !== ')') throw new Error('Close the brackets.'); }
      else if (token && /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(token)) value = Number(token);
      else throw new Error('Check the calculation.');
      depth--; return value;
    };
    const term = () => {
      let value = primary();
      while (tokens[index] === '*' || tokens[index] === '/') {
        const operator = tokens[index++], next = primary();
        if (operator === '/' && next === 0) throw new Error('Cannot divide by zero.');
        value = operator === '*' ? value * next : value / next;
      }
      return value;
    };
    const expression = () => {
      let value = term();
      while (tokens[index] === '+' || tokens[index] === '-') { const operator = tokens[index++], next = term(); value = operator === '+' ? value + next : value - next; }
      return value;
    };
    const value = expression();
    if (index !== tokens.length || !Number.isFinite(value) || value <= 0 || value > Number.MAX_SAFE_INTEGER / 100) throw new Error('Enter a valid positive bill amount.');
    const rounded = Math.round((value + Number.EPSILON) * 100) / 100;
    if (rounded < 0.01) throw new Error('The amount must be at least 0.01.');
    return rounded;
  }

  function enhanceExpenseEntry(form) {
    if (!form || form.dataset.entryConvenience) return;
    form.dataset.entryConvenience = 'true';
    const fields = form.elements, payer = fields.paidBy;
    if (payer?.tagName === 'SELECT' && payer.options.length) {
      const label = payer.closest('label'), wrapper = document.createElement('div'), strip = document.createElement('div');
      wrapper.className = 'entry-payer-choices'; strip.className = 'entry-choice-strip';
      strip.setAttribute('role','group'); strip.setAttribute('aria-label','Paid by');
      label.before(wrapper); wrapper.append(label,strip);
      const options = [...payer.options].filter(option => option.value && !option.disabled);
      for (const option of options) {
        const button = document.createElement('button'); button.type = 'button';
        button.textContent = option.textContent; button.dataset.entryPayer = option.value;
        button.setAttribute('aria-label','Paid by '+option.textContent);
        button.addEventListener('click', () => { payer.value = option.value; payer.dispatchEvent(new Event('change',{bubbles:true})); });
        strip.appendChild(button);
      }
      const sync = () => {
        const selected = options.some(option => option.value === payer.value);
        payer.classList.toggle('entry-native-choice',selected);
        payer.tabIndex = selected ? -1 : 0;
        for (const button of strip.children) button.setAttribute('aria-pressed',String(button.dataset.entryPayer === payer.value));
      };
      form.addEventListener('change',sync); form.addEventListener('input',sync); sync();
    }
    const icons = {Food:'🍽',Stay:'🏨',Travel:'✈', 'Local travel':'🚕',Activities:'🎟',Shopping:'🛍',Other:'•'};
    if (fields.category?.tagName === 'SELECT') for (const option of fields.category.options) {
      const value = option.value; option.value = value;
      option.textContent = (icons[value] ? icons[value]+' ' : '')+value;
    }
    const date = fields.date;
    if (date) {
      const label = date.closest('label'), shortcuts = document.createElement('div');
      shortcuts.className = 'entry-date-shortcuts'; shortcuts.setAttribute('role','group'); shortcuts.setAttribute('aria-label','Expense date shortcuts');
      const today = localDateKey(), yesterday = new Date(); yesterday.setDate(yesterday.getDate()-1);
      for (const [title,value] of [['Today',today],['Yesterday',localDateKey(yesterday)]]) {
        const button = document.createElement('button'); button.type='button'; button.textContent=title; button.dataset.entryDate=value;
        button.disabled = Boolean(date.min && value < date.min || date.max && value > date.max);
        button.addEventListener('click',()=>{date.value=value;date.dispatchEvent(new Event('change',{bubbles:true}));});shortcuts.appendChild(button);
      }
      const sync = () => {for(const button of shortcuts.children)button.setAttribute('aria-pressed',String(button.dataset.entryDate===date.value));};
      label.appendChild(shortcuts);form.addEventListener('change',sync);sync();
    }
    const amount = fields.amount, amountLabel = amount?.closest('.quick-expense-amount');
    if (amountLabel) {
      const wrap = document.createElement('div');wrap.className='entry-amount-tools';amountLabel.before(wrap);wrap.appendChild(amountLabel);
      const calc = document.createElement('details');calc.className='entry-calculator';
      calc.innerHTML='<summary aria-label="Calculate expense amount" title="Calculate amount"><svg aria-hidden="true" viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="5" y="2" width="14" height="20" rx="3"/><path d="M8 6h8M8 10h2m4 0h2m-8 4h2m4 0h2m-8 4h2m4 0h2"/></svg></summary><div class="entry-calculation"><label>Calculate bill total<input type="text" inputmode="text" autocomplete="off" maxlength="120" placeholder="e.g. 250 + 180 + 70" aria-label="Bill calculation"></label><p class="entry-calculation-status" role="status">Use +, −, × or ÷. The result is copied only when you choose Use amount.</p><button type="button" data-use-calculation>Use amount</button></div>';
      const input=calc.querySelector('input'), status=calc.querySelector('[role=status]');
      const apply=()=>{try{const value=expenseAmountFromExpression(input.value.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-'));amount.value=String(value);amount.dispatchEvent(new Event('input',{bubbles:true}));status.textContent='Amount entered';calc.open=false;amount.focus({preventScroll:true});}catch(error){status.textContent=error.message;input.focus();}};
      calc.querySelector('[data-use-calculation]').addEventListener('click',apply);
      input.addEventListener('keydown',event=>{if(event.key==='Enter'){event.preventDefault();apply();}});
      calc.addEventListener('toggle',()=>{if(calc.open)input.focus({preventScroll:true});});wrap.appendChild(calc);
    }
  }

  function expensePreferenceKey(context) {
    const trip = String(context.data?.trip?.tripId || "").trim();
    const user = String(context.accountUsername || context.travellerId || context.currentUser || "").trim().toLowerCase();
    if (!trip || !user || (!context.demoMode && !context.accountUsername && !context.travellerId)) return "";
    return "mytrip_expense_preferences_v2:" + JSON.stringify([context.demoMode ? "demo" : "live", trip, context.accessRole || "", user]);
  }
  function readExpensePreferences() {
    try { const key = expensePreferenceKey(state); return key ? JSON.parse(localStorage.getItem(key) || "{}") || {} : {}; } catch { return {}; }
  }
  function saveExpensePreferences(record) {
    try { const key = expensePreferenceKey(state); if (key) localStorage.setItem(key, JSON.stringify({ paidBy: record.paidBy, category: record.category })); } catch {}
  }
  // Expense layout changes presentation only. Native fields remain the source of truth
  // for draft recovery, receipt review, family allocations and the existing save API.
  function entryDefaults() {
    return { payer:'auto', limit:4, categories:'buttons', colors:true, presets:true,
      recent:true, dates:true, again:true, remember:true, details:true, address:false };
  }
  function entryLayoutKey(trip=state.data?.trip) {
    return 'mytrip.entry.layout.v1:' + JSON.stringify([state.demoMode?'demo':'live',String(trip?.tripId||'')]);
  }
  function readEntryLayout(trip) {
    const settings=entryDefaults();
    try {
      const saved=JSON.parse(localStorage.getItem(entryLayoutKey(trip)));
      if(saved) {
        for(const key of Object.keys(settings)) if(typeof settings[key]==='boolean' && typeof saved[key]==='boolean') settings[key]=saved[key];
        if(['auto','buttons','menu'].includes(saved.payer)) settings.payer=saved.payer;
        if(saved.categories==='menu') settings.categories='menu';
        if(Number.isInteger(saved.limit)&&saved.limit>=2&&saved.limit<=10) settings.limit=saved.limit;
      }
    } catch {}
    return settings;
  }
  function editEntryLayout(form) {
    if(!isAdmin() || !state.data?.trip || form?.dataset.saving==='1')return;
    const key=entryLayoutKey(), initial=readEntryLayout(), modal=document.createElement('dialog');
    modal.className='bill-layout';modal.setAttribute('aria-labelledby','billLayoutTitle');
    const choose=(name,title,list)=>'<label>'+title+'<select name="'+name+'">'+list.map(([v,t])=>'<option value="'+v+'">'+t+'</option>').join('')+'</select></label>';
    const switches=[['colors','Colour categories and payers'],['presets','Quick reasons'],['recent','Recent expenses'],['dates','Today and Yesterday shortcuts'],['details','Note and receipt'],['again','Save &amp; add another'],['remember','Remember my last payer and category'],['address','Show Address in stop details']];
    modal.innerHTML='<form><header><h2 id="billLayoutTitle">Expense layout</h2><button type="button" data-dismiss aria-label="Close layout">×</button></header>'+
      '<div class="layout-fields"><p>Administrator · '+esc(state.data.trip.name)+'<br>Saved for this trip on this device. The calculator is always available.</p>'+
      choose('payer','Paid by',[['auto','Automatic'],['buttons','Coloured buttons in one row'],['menu','Dropdown']])+
      choose('limit','Switch to dropdown above',Array.from({length:9},(_,i)=>[i+2,(i+2)+' payers']))+
      choose('categories','Category',[['buttons','Buttons in one row'],['menu','Dropdown']])+
      switches.map(([k,t])=>'<label class="bill-toggle"><span>'+t+'</span><input type="checkbox" name="'+k+'"></label>').join('')+
      '<small>Show Address adds a large address view to itinerary stops. It is off by default.</small>'+
      '<p role="alert" hidden></p></div><footer><button type="button" data-reset>Defaults</button><button type="submit">Save layout</button></footer></form>';
    document.body.appendChild(modal);
    const f=modal.querySelector('form'), fields=f.elements;
    const preview=()=>{fields.limit.closest('label').hidden=fields.payer.value!=='auto'};
    const fill=values=>{
      for(const [k,v] of Object.entries(values)) if(typeof v==='boolean')fields[k].checked=v;else fields[k].value=v;
      preview();
    };
    fill(initial);fields.payer.onchange=preview;
    f.querySelector('[data-reset]').onclick=()=>fill(entryDefaults());
    const close=()=>{modal.close?.();modal.remove()};
    modal.addEventListener('close',()=>modal.remove());
    modal.addEventListener('keydown',e=>e.stopPropagation());
    f.querySelector('[data-dismiss]').onclick=close;
    f.onsubmit=e=>{
      e.preventDefault();e.stopPropagation();
      if(!isAdmin()||key!==entryLayoutKey()||form?.dataset.saving==='1')return close();
      const prefs={payer:fields.payer.value,limit:Number(fields.limit.value),categories:fields.categories.value};
      for(const [k] of switches)prefs[k]=fields[k].checked;
      try {
        localStorage.setItem(key,JSON.stringify(prefs));
        if(!prefs.remember&&expensePreferenceKey(state)) localStorage.removeItem(expensePreferenceKey(state));
      }catch{
        const error=f.querySelector('[role=alert]');error.hidden=false;error.textContent='Could not save settings. Check device storage and retry.';return;
      }
      close();
      if(form?.isConnected){ form.applyEntryLayout?.();fitEntrySheet(); }
      if(!form || initial.address!==prefs.address)render();
      if(!form)toast('Layout saved on this device');
    };
    if(modal.showModal)modal.showModal();else modal.open=true;
  }

  function displayExpenseTotal(form,valid,amount) {
    const submit=form.querySelector('.expense-entry-actions .quick-expense-save, .quick-public-actions .quick-expense-save');
    if(!submit||form.dataset.saving==='1')return;
    const label=form.id==='quickExpenseForm' && quickExpenseEditId?'Save correction':'Save expense';
    const currency=form.id==='quickExpenseForm'?quickExpenseInfo?.trip?.currency:'';
    const value=valid?(currency&&currency!=='INR'?currency+' '+amount.toLocaleString('en-IN',{maximumFractionDigits:2}):money.format(amount)):'';
    if(submit.textContent===label+(value?' · '+value:'')&&(!value||submit.querySelector('strong')))return;
    submit.textContent=label;
    if(value) {
      const dot=document.createElement('span'),total=document.createElement('strong');
      dot.className='bill-dot';dot.textContent=' · ';dot.setAttribute('aria-hidden','true');
      total.textContent=value;submit.append(dot,total);
    }
  }
  function showBillShares(form,groups,split) {
    const panel=form.querySelector('.bill-shares');
    if(!panel)return;
    const field=form.elements.amount, amount=Number(field.value), valid=amount>0&&Number.isFinite(amount)&&field.validity.valid;
    panel.hidden=true;panel.replaceChildren();form.classList.remove('bill-inline-shares');
    if(!valid||!groups.length)return;
    const selected=[...form.querySelectorAll('[name=sharedUnit]:checked')].map(input=>groups[Number(input.value)]).filter(Boolean);
    if(!selected.length){panel.textContent='Choose who shares this bill';panel.hidden=false;return}
    let rows;
    if(form.dataset.familyPrepared){
      const live=form.querySelector('.family-split-live');
      if(!split){panel.textContent=live?.textContent||'Check the split';panel.hidden=false;return;}
      rows=split.allocations.map(row=>[row.lead,row.cents/100]);
      if(split.rule==='food'){
        const ages=new Set();
        for(const row of split.allocations)for(const name of row.members){
          const key=MyTripFamilySharing.key(name),p=split.profiles[key];
          if(p?.kind==='child'&&!split.excluded.includes(key))ages.add(p.age);
        }
        const summary=live.querySelector('summary');
        if(summary && ages.size && ages.size<=3){
          const note=document.createElement('span');note.className='bill-weights';
          note.textContent=[...ages].sort((a,b)=>a-b).map(age=>{
            const band=split.foodBands.find(b=>b.maxAge===null||age<=b.maxAge);
            return 'Age '+age+' at '+band.percent+'%';
          }).join(' · ');
          summary.prepend(note);
        }
      }
    }else{
      const units=selected.map(members=>({members}));
      rows=expenseShareAllocations({amount},units).map(row=>[row.unit.members[0],row.amount]);
    }
    if(rows.length<=3 && rows.reduce((n,r)=>n+r[0].length,0)<=32){
      form.classList.add('bill-inline-shares');
      for(const [name,share] of rows) {
        const part=document.createElement('span'),num=document.createElement('b');
        part.textContent=name+' ';num.textContent=money.format(share);part.append(num);panel.append(part);
      }
    }else{
      const kind=selected.some(group=>group.length>1)?'families':'travellers';
      const even=rows.length>1&&rows.every(r=>r[1]===rows[0][1]);
      panel.textContent=rows.length+' '+kind+' · '+(even?money.format(rows[0][1])+' each':split?familyRuleLabel(split.rule):'Equal shares');
    }
    panel.hidden=false;
  }

  function addBillKeypad(form) {
    const calc=form.querySelector('.entry-calculator');
    if(!calc)return;
    const input=calc.querySelector('input'),msg=calc.querySelector('[role=status]'),hint=msg.textContent;
    calc.querySelector('summary').insertAdjacentHTML('beforeend','<span>Calculator</span>');
    const pad=document.createElement('div');
    pad.className='bill-keypad';
    for(const key of ['C','(',')','⌫','7','8','9','÷','4','5','6','×','1','2','3','−','0','.','=','+']){
      const button=document.createElement('button'); button.type='button';button.textContent=key;
      if(key==='C'||key==='⌫')button.setAttribute('aria-label',key==='C'?'Clear calculation':'Backspace');
      if(!/^[0-9.]$/.test(key))button.className='operator';
      button.onclick=()=>{
        if(key==='C')input.value='';
        else if(key==='⌫'){
          const end=input.selectionEnd;
          const start=input.selectionStart===end?Math.max(0,end-1):input.selectionStart;
          input.setRangeText('',start,end,'end');
        }else if(key==='='){
          try{input.value=String(expenseAmountFromExpression(input.value.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-')))}
          catch(error){msg.textContent=error.message;return}
        }else if(input.value.length<120)input.setRangeText(key,input.selectionStart,input.selectionEnd,'end');
        input.dispatchEvent(new Event('input',{bubbles:true}));
      };
      pad.append(button);
    }
    input.addEventListener('input',()=>{
      if(!input.value){msg.textContent=hint;return}
      try{msg.textContent='= '+money.format(expenseAmountFromExpression(input.value.replaceAll('×','*').replaceAll('÷','/').replaceAll('−','-')))}
      catch{msg.textContent='Finish the calculation, then choose Use amount.'}
    });
    if(matchMedia('(pointer: coarse)').matches)input.inputMode='none';
    msg.after(pad);
  }

  function setupBillChoices(form,quick=false) {
    const fields=form.elements,category=fields.category;
    if(!category||form.applyEntryLayout)return;
    const native=category.closest('label'),amount=form.querySelector('.entry-amount-tools');
    if(!native||!amount)return;
    form.classList.add('bill-ui');
    const area=document.createElement('div'),strip=document.createElement('div');
    area.className='bill-categories';strip.className='bill-options';
    strip.setAttribute('role','group');strip.setAttribute('aria-label','Category');
    const titles=['Food','Stay','Cab','Train','Flight','Other'];
    const values=['Food','Stay','Cab / fuel / toll','Train','Flight','Other'];
    const icons=["M4 3v6q0 3 3 3t3-3V3M7 3v18M19 3q-5 1-5 11h5m0-11v18", "M3 19V5m0 11h18v3m0-3v-5q0-2-3-2h-6v7M9 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0", "M3 17v3h3v-3m12 0v3h3v-8l-3-7H6l-3 7v5h18M4 11h16M7 14h1m8 0h1", "M8 3h8q3 0 3 3v9q0 3-3 3H8q-3 0-3-3V6q0-3 3-3M5 11h14m-7-8v8M8 15h1m6 0h1m-7 3-3 3m9-3 3 3", "M21 3q2 2-1 5l-4 4 2 7-2 2-4-6-5 4v2l-1 1-4-4 1-1h2l4-5-6-4 2-2 7 2 4-4q3-3 5-1Z", "M6 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0M20 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0"];
    const pick=value=>{
      category.value=value;
      category.dispatchEvent(new Event('change',{bubbles:true}));
    };
    values.forEach((value,i)=>{
      const b=document.createElement('button');b.type='button';b.dataset.billCategory=value;
      b.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9" aria-hidden="true"><path d="'+icons[i]+'"/></svg>'+titles[i];
      b.onclick=()=>{if(i!==5||values.slice(0,5).includes(category.value))pick(value);else native.querySelector('select').focus()};
      strip.appendChild(b);
    });
    const payer=form.querySelector('.entry-payer-choices'),payers=payer?.querySelector('.entry-choice-strip');
    const when=native.parentElement;
    when.classList.add('bill-date');
    const heading=document.createElement('div');heading.className='bill-caption';heading.textContent='Category';
    native.firstChild.textContent='Category';
    amount.after(area);
    area.append(heading,strip,native);
    if(payer){
      area.after(payer);
      [...payers.children].forEach((b,i)=>{
        const name=b.textContent.trim();
        b.title=name;b.setAttribute('data-color',String(i%6));b.dataset.initial=Array.from(name)[0]?.toUpperCase()||'';
      });
    }
    const sync=()=>{
      const menu=area.dataset.menu==='1',index=category.value==='Local travel'?2:values.indexOf(category.value);
      const more=index<0||index===5;
      native.hidden=!(menu||more);
      native.firstChild.textContent=menu?'Category':'More categories';
      [...strip.children].forEach((b,i)=>b.setAttribute('aria-pressed',String(i===(more?5:index))));
      if(payer) {
        const show= payer.dataset.menu==='1'||!fields.paidBy.value;
        payers.hidden=show;
        fields.paidBy.classList.toggle('entry-native-choice',!show);
        fields.paidBy.tabIndex=show?0:-1;
        const chosen=payers.querySelector('[aria-pressed=true]');
        if(!show&&chosen && (chosen.offsetLeft<payers.scrollLeft||chosen.offsetLeft+chosen.offsetWidth>payers.scrollLeft+payers.clientWidth))
          payers.scrollLeft=chosen.offsetLeft-(payers.clientWidth-chosen.offsetWidth)/2;
      }
    };
    const disclosure=form.querySelector('.quick-expense-share-disclosure');
    const method=form.querySelector('.family-method');
    if(method && !quick){
      method.firstChild.textContent='Split this bill';
      when.append(method);
      when.after(form.querySelector('.family-actual-fields'),form.querySelector('.family-split-live'),disclosure);
    }else if(disclosure&&!quick){
      disclosure.querySelector('summary b').textContent='Split this bill';
      when.append(disclosure);
    }
    if(!quick) {
      const shares=document.createElement('button');shares.type='button';shares.hidden=true;shares.className='bill-shares';
      shares.setAttribute('aria-live','polite');shares.title='Review sharing';
      shares.onclick=()=>{
        const live=form.querySelector('.family-split-live');
        const dest=fields.familySplitRule?.value==='exact'?form.querySelector('.family-actual-fields'):live||disclosure;
        if(!dest)return;
        if(dest===disclosure)disclosure.open=true;
        else if(dest===live&&live.querySelector('details'))live.querySelector('details').open=true;
        dest.scrollIntoView({block:'center'});
      };
      form.querySelector('.expense-entry-actions').append(shares);
      if(isAdmin()){
        const button=document.createElement('button');button.type='button';
        button.className='bill-settings';button.textContent='Layout';button.setAttribute('aria-label','Expense layout');
        button.onclick=()=>editEntryLayout(form);
        $('#modalTitle').append(button);
      }
    }
    addBillKeypad(form);
    form.applyEntryLayout=()=>{
      const layout=readEntryLayout(quick?quickExpenseInfo?.trip:state.data?.trip);
      const menu=layout.categories==='menu';
      strip.hidden=heading.hidden=menu;area.dataset.menu=menu?'1':'0';
      if(payer)payer.dataset.menu=(layout.payer==='menu'||(layout.payer==='auto'&&payers.children.length>layout.limit))?'1':'0';
      form.classList.toggle('bill-neutral',!layout.colors);
      const toggle=(sel,visible)=>{const el=form.querySelector(sel);if(el)el.hidden=!visible};
      toggle('.entry-date-shortcuts',layout.dates);
      if(!quick){
        toggle('.expense-entry-scroll > .expense-preset-strip',layout.presets);
        toggle('.expense-recent-presets',layout.recent);
        toggle('.plan-extra-fields',layout.details||fields.notes?.value||receiptFileByForm.has(form));
        toggle('[data-again]',layout.again);
        form.classList.toggle('bill-one-action',!layout.again);
      }
      sync();
    };
    form.addEventListener('input',sync);form.addEventListener('change',sync);
    form.addEventListener('click',event=>{
      if(event.target.closest('[data-expense-preset]')){
        sync();updateExpenseSharePreview(form);
      }
    });
    form.applyEntryLayout();
    if(!quick)updateExpenseSharePreview(form);
  }

  function stopTitleButton(item, title) {
    if(!item.place || !readEntryLayout().address)return esc(title);
    return '<button class="trip-stop-name" type="button" data-stop-details="'+esc(item.id)+'">'+esc(title)+' <span aria-hidden="true">›</span></button>';
  }
  function tripStopDetails(id) {
    if(!canViewItinerary()||!readEntryLayout().address)return;
    const item=state.data.itinerary.find(r=>String(r.id)===id);
    if(!item?.place)return;
    const address=String(item.place), destination=String(state.data.trip.destination||'');
    const query=[address,destination&&!address.toLowerCase().includes(destination.toLowerCase())?destination:''].filter(Boolean).join(', ');
    const link='<a target="_blank" rel="noopener noreferrer" href="https://www.google.com/maps/dir/?api=1&amp;destination='+encodeURIComponent(query)+'">Navigate ↗</a>';
    const key=entryLayoutKey()+':stop:'+JSON.stringify([id,address]);
    let info={};
    try{info=JSON.parse(localStorage.getItem(key))||{}}catch{}
    const number=String(info.phone||'').replace(/[\s().-]/g,'');
    const tel=/^\+?\d{6,15}$/.test(number)?'<a href="tel:'+number+'">Call destination</a>':'';
    const editor=isAdmin()?'<details><summary>Edit address details</summary><form><label>Local name or landmark<input maxlength="125" dir="auto" value="'+esc(info.local||'')+'"></label><label>Destination phone (optional)<input type="tel" maxlength="25" value="'+esc(info.phone||'')+'"></label><small>These details stay on this device for this stop.</small><button type="submit">Save details</button></form></details>':'';
    showModal('Stop details','<section class="trip-stop-view"><div data-stop-main><small>'+esc(displayDate(item.date))+' · '+esc(displayTime(item.time)||'Any time')+'</small><h2>'+esc(item.title)+'</h2><p>'+esc(query)+'</p><div>'+link+'<button type="button" data-address>Show Address</button></div>'+editor+'</div><div data-stop-big hidden><button type="button" data-address-back>‹ Stop details</button><div dir="auto"><strong>'+esc(info.local||'')+'</strong><h2>'+esc(item.title)+'</h2><p>'+esc(query)+'</p></div><div>'+link+tel+'</div></div></section>');
    const panel=$('#modalBody .trip-stop-view');
    const toggle=large=>{
      panel.querySelector('[data-stop-main]').hidden=large;panel.querySelector('[data-stop-big]').hidden=!large;
      panel.querySelector(large?'[data-address-back]':'[data-address]').focus();
    };
    panel.querySelector('[data-address]').onclick=()=>toggle(true);
    panel.querySelector('[data-address-back]').onclick=()=>toggle(false);
    const edit=panel.querySelector('form');
    if(edit)edit.onsubmit=e=>{
      e.preventDefault();if(!isAdmin()||!readEntryLayout().address)return;
      const [local,phone]=edit.querySelectorAll('input');
      const n=phone.value.trim().replace(/[\s().-]/g,'');
      if(phone.value.trim()&&!/^\+?\d{6,15}$/.test(n)){phone.setCustomValidity('Use 6 to 15 digits or leave blank.');phone.oninput=()=>phone.setCustomValidity('');phone.reportValidity();return;}
      try{localStorage.setItem(key,JSON.stringify({local:local.value.trim(),phone:n}));}catch{return toast('Could not save on this device.',true)}
      tripStopDetails(id);
    };
  }


  function mtExpenseSheet() {
    const last = readEntryLayout().remember ? readExpensePreferences() : {};
    const categories = ["Food", "Stay", "Cab / fuel / toll", "Train", "Flight", "Train / flight", "Travel", "Local travel", "Activities", "Shopping", "Other"];
    const members = visibleTripMembers(), payers = members.length ? members : [{ name: state.currentUser }];
    const payer = payers.some(member => member.name === last.paidBy) ? last.paidBy : payers.some(member => member.name === state.currentUser) ? state.currentUser : payers[0].name;
    const presets = currentExpensePresets();
    const icons = ["☕","🍱","🍽️","🚕","🏨","🎟️"];
    const icon = index => icons[index] ? `<span aria-hidden="true">${icons[index]}</span>` : "";
    const presetButton = ([name],index) => `<button type="button" data-expense-preset="${index}" aria-pressed="false"${index>=6?' class="recent-expense-preset" title="Recently recorded in this trip"':""}>${icon(index)}${esc(name)}</button>`;
    const recent = presets.length > 6 ? `<details class="expense-recent-presets">
      <summary aria-label="Recent expenses"><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Recent</summary>
      <div class="expense-preset-strip">${presets.slice(6).map((p,i) => presetButton(p,i+6)).join("")}</div>
    </details>` : "";
    return `<form class="modal-form quick-expense-form expense-entry-form" data-form="expense">
      ${postSettlementExpenseHelp()}
      <label class="quick-expense-amount"><span>₹</span><input name="amount" type="number" inputmode="decimal" enterkeyhint="next" min="0.01" step="0.01" placeholder="0" aria-label="Expense amount" required autofocus></label>
      <div class="expense-purpose">
        <label>What was it for?<input name="label" maxlength="180" placeholder="e.g. Lunch, taxi, tickets" enterkeyhint="done" required></label>
        ${recent}
      </div>
      <div class="expense-preset-strip" aria-label="Common expenses">${presets.slice(0,6).map(presetButton).join("")}</div>
      <label>Paid by<select name="paidBy" required>${payers.map(member => `<option${member.name === payer ? " selected" : ""}>${esc(member.name)}</option>`).join("")}</select></label>
      ${quickExpenseShareFields({}, shareUnits())}
      <div class="quick-expense-two">
        <label>Category<select name="category">${categories.map(category => `<option${category === last.category ? " selected" : ""}>${esc(category)}</option>`).join("")}</select></label>
        <label>Date<input name="date" type="date" value="${esc(mtDefaultDate())}" required></label>
      </div>
      <details class="plan-extra-fields"><summary>Optional note &amp; receipt</summary><label>Note <small>(optional)</small><textarea name="notes" rows="2" maxlength="1000" placeholder="Any useful detail"></textarea></label>${receiptCaptureField()}</details>
      <div class="form-actions expense-entry-actions">
        <button type="submit" class="quick-expense-save">Save expense</button>
        <button type="submit" class="quick-expense-save-again" data-again>Save &amp; add another</button>
        <button type="button" data-cancel>Cancel</button>
      </div>
    </form>`;
  }

  function prepareTravelEntry(form) {
    const trip = document.createElement("span");
    trip.className = "expense-trip-name";
    trip.textContent = state.data.trip.name;
    $("#modalTitle").appendChild(trip);
    prepareExpenseSharing(form);
    bindQuickExpenseEntry(form);
    const footer = form.querySelector(".expense-entry-actions");
    const scroll = document.createElement("div");
    scroll.className = "expense-entry-scroll";
    while (form.firstChild && form.firstChild !== footer) scroll.appendChild(form.firstChild);
    form.insertBefore(scroll, footer);
    form.classList.add("mobile-expense-entry");
    setupBillChoices(form);
    watchExpenseDraft(form);
    if(form.elements.notes?.value) form.applyEntryLayout?.();
    const { amount, label } = form.elements;
    // The keyboard's Next key should never submit a partially entered bill.
    amount.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing) return;
      event.preventDefault();
      if (amount.reportValidity()) label.focus();
    });
    label.addEventListener("keydown", event => {
      if (event.key !== "Enter" || event.isComposing || !matchMedia("(max-width: 760px)").matches) return;
      event.preventDefault();
      if (label.reportValidity()) label.blur();
    });
    fitEntrySheet();
  }

  function startNextExpense(record) {
    showAddModal("expense");
    const form = $('#modalBody [data-form="expense"]');
    if (!form) return;
    form.elements.amount.value = "";
    form.elements.label.value = "";
    form.elements.paidBy.value = record.paidBy;
    form.elements.date.value = record.date;
    form.elements.date.dispatchEvent(new Event("change", { bubbles: true }));
    form.dataset.expenseBaseline = expenseFingerprint(form);
    const badge = $("#modalTitle .expense-trip-name");
    const name = badge.textContent;
    badge.classList.add("expense-saved");
    badge.setAttribute("role", "status");
    badge.textContent = `✓ ${money.format(record.amount)} saved`;
    form.addEventListener("input", () => {
      badge.removeAttribute("role");
      badge.classList.remove("expense-saved");
      badge.textContent = name;
    }, { once: true });
    form.elements.amount.focus({ preventScroll: true });
  }

  function savedExpenseClass(expense) {
    return String(expense.id) === state.justSavedExpenseId && Date.now() < state.justSavedExpenseUntil ? " expense-saved-highlight" : "";
  }
  function openExpenseRegister(saved) {
    state.expenseView = "expenses"; state.expenseSort = "newest"; state.expenseRenderLimit = 25;
    state.expenseFilters = {}; state.expenseTravellerFilter = ""; state.expenseSharingFilter = "any";
    state.expenseRowEditId = "";
    if (saved) {
      state.justSavedExpenseId = String(saved.id); state.justSavedExpenseUntil = Date.now() + 3500;
      // The acknowledged addition is already in the local snapshot. Avoid an unnecessary fetch.
      state.sectionLoadedAt.expenses = Date.now();
    }
    setTab("expenses");
    if (!saved) return;
    const tripId = state.data.trip.tripId;
    requestAnimationFrame(() => {
      if (state.tab !== "expenses" || state.data?.trip.tripId !== tripId || state.justSavedExpenseId !== String(saved.id)) return;
      const row = [...document.querySelectorAll("[data-saved-expense-id]")].find(el => el.dataset.savedExpenseId === String(saved.id));
      if (!row) return;
      const header = $("#dashboard .topbar");
      const top = window.scrollY + row.getBoundingClientRect().top - (header?.getBoundingClientRect().height || 0) - 12;
      window.scrollTo({ top: Math.max(0, top), behavior: "auto" });
      row.focus({ preventScroll: true });
    });
    setTimeout(() => {
      if (state.justSavedExpenseId !== String(saved.id)) return;
      state.justSavedExpenseId = "";
      document.querySelectorAll(".expense-saved-highlight").forEach(el => el.classList.remove("expense-saved-highlight"));
    }, 3500);
  }

  function renderCompactExpenseContent(expense, { quick = false, payer = "", enteredBy = "" } = {}) {
    const units = quick ? quickExpenseShareGroups().map((members, index) => ({ members, short: members[0], name: members.length > 1 ? `${members[0]} family` : members[0], code: String.fromCharCode(65 + index) })) : expenseSharingUnits();
    const paidBy = expense.paidBy || payer || "Not specified";
    return `<i class="mt-xcat">${esc(String(expense.category || "Other").slice(0, 1))}</i><span class="mt-xwhat"><span class="mt-xheading"><b>${esc(expense.label || expense.category || "Expense")}</b><strong class="mt-xamount">${money.format(Number(expense.amount || 0))}</strong></span>${expenseShareBadge(expense, units)}<small class="mt-xmeta"><span class="mt-xpayer">${avatarSlot({ name: paidBy })}</span><span class="mt-xmeta-text">Paid by ${esc(paidBy)} · ${esc(expense.category || "Other")} · ${esc(displayDate(expense.date, { day: "numeric", month: "short" }))}${expense.receiptUrl ? " · 🧾 Receipt" : ""}${expense.currency && Number(expense.foreignAmount) > 0 ? ` · ${esc(expense.currency)} ${Number(expense.foreignAmount).toLocaleString("en-IN")}` : ""}${expense.queued ? " · Waiting to sync" : ""}${enteredBy}</span></small></span>`;
  }

  function mtMoneyMobile() { return renderExpenseWorkspace(true); }
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-expense-more]");
    if (!button) return;
    const panel = button.closest(".journey-mobile-bill-actions, .expense-row-actions")?.querySelector(".expense-more-panel");
    if (!panel) return;
    panel.hidden = !panel.hidden;
    button.setAttribute("aria-expanded", String(!panel.hidden));
  });
  document.addEventListener("click", event => {
    const button = event.target.closest("[data-expense-jump]"); if (!button) return;
    if (["expenses", "paid", "division", "settle", "cash", "tools"].includes(button.dataset.expenseJump)) {
      event.preventDefault(); state.expenseView = button.dataset.expenseJump; render();
      document.querySelector(`.expense-view-tabs [data-expense-jump="${state.expenseView}"]`)?.focus({ preventScroll: true });
      return;
    }
    const targets = { expenses: ".mt-xlist, .expense-record-panel", paid: "[data-expense-paid-panel]", division: ".family-division", settle: "[data-expense-settle-panel], .settle-panel, .settle-collapsed", "entry-paid": ".entry-paid-view", "quick-entry": "#quickExpenseForm", "quick-paid": ".quick-link-paid-view", "quick-history": ".quick-expense-recent" };
    const selector = targets[button.dataset.expenseJump], target = selector && document.querySelector(selector);
    if (!target) return toast("Nothing to show here yet.");
    if (target.tagName === "DETAILS") target.open = true;
    button.closest(".expense-view-tabs")?.querySelectorAll("button").forEach(item => { const on = item === button; item.classList.toggle("on", on); item.setAttribute("aria-pressed", String(on)); });
    target.setAttribute("tabindex", "-1"); target.focus?.({ preventScroll: true }); target.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  document.addEventListener("toggle", event => {
    if (event.target.matches?.("[data-sharing-panel]")) state.expenseSharingPanelOpen = event.target.open;
  }, true);
  document.addEventListener("change", event => {
    if (!event.target.matches?.("[data-expense-sharing-select]")) return;
    const key = event.target.value;
    if (key !== "any" && !expenseSharingModel().categories.some(category => category.key === key)) return;
    state.expenseSharingFilter = key; state.expenseView = "expenses"; render();
  });
  document.addEventListener("click", (event) => { const c = event.target.closest("[data-mt-xfilter]"); if (c) { state.mtExpFilter = c.dataset.mtXfilter; render(); } });
  document.addEventListener("click", (event) => { const c = event.target.closest("[data-mt-xtraveller]"); if (c) { state.expenseTravellerFilter = c.dataset.mtXtraveller; render(); } });
  (() => {
    let sx = 0, sy = 0, row = null;
    document.addEventListener("touchstart", (e) => { const r = e.target.closest(".mt-xrow"); document.querySelectorAll(".mt-xrow-wrap.swiped").forEach((w) => { if (!r || w !== r.parentElement) w.classList.remove("swiped"); }); if (!r || !r.parentElement.querySelector(".mt-xrow-del")) { row = null; return; } row = r; sx = e.touches[0].clientX; sy = e.touches[0].clientY; }, { passive: true });
    document.addEventListener("touchend", (e) => { if (!row) return; const t = e.changedTouches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy); if (dy < 30 && dx < -50) row.parentElement.classList.add("swiped"); else if (dy < 30 && dx > 40) row.parentElement.classList.remove("swiped"); row = null; }, { passive: true });
    document.addEventListener("click", (e) => { const r = e.target.closest(".mt-xrow"); if (r && r.parentElement.classList.contains("swiped")) { e.stopPropagation(); e.preventDefault(); r.parentElement.classList.remove("swiped"); } }, true);
  })();
  function quickExpenseAdminCard() {
    if (!isAdmin()) return "";
    return `<section class="quick-expense-admin-card"><i>⚡</i><div><span class="kicker">TRAVEL MODE</span><h3>Quick expense links</h3><p>Create one trip-wide shared link or separate personal links. Expenses can be saved without login while the full dashboard stays protected.</p></div><button type="button" data-quick-expense-links>Manage links</button></section>`;
  }

  function createQuickExpenseToken() {
    const bytes = new Uint8Array(32); crypto.getRandomValues(bytes);
    return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }

  function quickExpensePublicLink(token) {
    const base = new URL(document.baseURI);
    // Preserve the independently installed Quick Expense app on its established origin.
    const target = quickExpenseStandalone ? "index.html" :
      base.origin === "https://mytrip.sutartech.com" ? "https://sutartech.github.io/QuickExpense/index.html" : "../QuickExpense/index.html";
    const url = new URL(target, base);
    url.searchParams.set("quick-expense", "1");
    if (apiUrlReady()) url.searchParams.set("api", apiUrl);
    return `${url.toString()}#qe=${encodeURIComponent(token)}`;
  }

  function quickExpenseDefaultExpiry() {
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const tripEnd = new Date(String((state.data.trip || {}).endDate || "") + "T12:00:00");
    const base = !isNaN(tripEnd.getTime()) && tripEnd > today ? tripEnd : new Date(today.getTime() + 30 * 86400000);
    base.setDate(base.getDate() + 2);
    return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, "0")}-${String(base.getDate()).padStart(2, "0")}`;
  }

  function quickExpensePassPeriod(pass, now = localDateKey()) {
    if (!pass) return "";
    const from = pass.activeFrom ? `${String(pass.activeFrom) > now ? "Starts" : "From"} ${displayDate(pass.activeFrom)}` : "Available immediately";
    const until = pass.expiresAt ? `until ${displayDate(pass.expiresAt)}` : "until manually disabled";
    return `${from} · ${until}`;
  }

  async function showQuickExpenseLinks() {
    if (!isAdmin()) return toast("Administrator access required", true);
    showModal("Quick expense links", `<div class="quick-pass-loading"><b>Loading secure links…</b><p>Only expense entry is opened by these links.</p></div>`);
    try {
      const data = state.demoMode ? { travellers: demoTravellerAccounts.map((t) => ({ travellerId: t.travellerId, name: t.name, active: t.active, expenseAccess: true })), passes: [] } : await api("listQuickExpensePasses", authPayload());
      renderQuickExpenseLinks(data);
    } catch (error) { $("#modalBody").innerHTML = `<div class="danger-note"><b>Links could not be loaded</b><p>${esc(error.message)}</p></div><div class="form-actions"><button type="button" data-cancel>Close</button></div>`; $("[data-cancel]").addEventListener("click", closeModal); }
  }

  function renderQuickExpenseLinks(data) {
    const passes = data.passes || [], now = localDateKey(), tripWideKey = "__TRIP_WIDE__";
    const tripPass = passes.filter((p) => p.tripWide || String(p.travellerId).toUpperCase() === tripWideKey).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    const tripGenerated = quickGeneratedLinks.get(tripWideKey), tripExpired = Boolean(tripPass && tripPass.expiresAt && String(tripPass.expiresAt) < now), tripScheduled = Boolean(tripPass && tripPass.enabled && !tripExpired && tripPass.activeFrom && String(tripPass.activeFrom) > now);
    const tripStatus = !tripPass ? "Not created" : tripExpired ? "Expired" : !tripPass.enabled ? "Disabled" : tripScheduled ? "Scheduled" : "Active";
    const tripStatusClass = !tripPass ? "new" : tripExpired ? "expired" : !tripPass.enabled ? "disabled" : tripScheduled ? "scheduled" : "active";
    const tripReason = tripPass ? `${quickExpensePassPeriod(tripPass, now)} · ${tripPass.dailyLimit}/day · ${tripPass.allowEdit ? `edit ${tripPass.editMinutes} min` : "past entries view only"} · history ${Number(tripPass.recentLimit) === 0 ? "all" : `last ${tripPass.recentLimit || 5}`} · any traveller may be selected` : "One shared no-login link for the whole trip";
    const tripShare = tripGenerated && tripPass && tripGenerated.passId === tripPass.id ? `<div class="quick-pass-share"><input value="${esc(tripGenerated.link)}" readonly aria-label="Trip-wide quick expense link"><button type="button" data-quick-copy="${tripWideKey}">Copy</button><button type="button" data-quick-share="${tripWideKey}">Share</button><small>Shown only now. Share privately with this trip group and regenerate if the copy is lost.</small></div>` : "";
    const tripWideRow = `<article class="quick-pass-row trip-wide ${tripStatusClass}"><div class="quick-pass-person"><span class="trip-wide-link-icon">◎</span><span><b>Trip-wide shared link</b><small>NO LOGIN · CHOOSE ANY PAYER</small></span></div><div class="quick-pass-status"><b>${tripStatus}</b><small>${esc(tripReason)}</small></div><div class="quick-pass-actions">${tripPass && !tripExpired ? `<button type="button" data-quick-toggle="${esc(tripPass.id)}" data-enabled="${tripPass.enabled ? "false" : "true"}">${tripPass.enabled ? "Disable" : "Enable"}</button>` : ""}${tripPass ? `<button type="button" data-quick-settings="${esc(tripPass.id)}">${tripExpired ? "Renew same link" : "Manage period"}</button>` : ""}<button type="button" class="primary" data-quick-create="${tripWideKey}">${tripPass ? "Generate new" : "Create trip-wide link"}</button></div>${tripShare}</article>`;
    const personalPasses = passes.filter((p) => !p.tripWide && String(p.travellerId).toUpperCase() !== tripWideKey);
    const rows = (data.travellers || []).map((traveller) => {
      const latest = personalPasses.filter((p) => String(p.travellerId).toUpperCase() === String(traveller.travellerId).toUpperCase()).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
      const generated = quickGeneratedLinks.get(String(traveller.travellerId).toUpperCase());
      const expired = Boolean(latest && latest.expiresAt && String(latest.expiresAt) < now), scheduled = Boolean(latest && latest.enabled && !expired && latest.activeFrom && String(latest.activeFrom) > now);
      const status = !latest ? "Not created" : expired ? "Expired" : !latest.enabled ? "Disabled" : scheduled ? "Scheduled" : "Active";
      const statusClass = !latest ? "new" : expired ? "expired" : !latest.enabled ? "disabled" : scheduled ? "scheduled" : "active";
      const unavailable = !traveller.active || !traveller.expenseAccess;
      const reason = !traveller.active ? "Traveller account inactive" : !traveller.expenseAccess ? "Expense access disabled" : latest ? `${quickExpensePassPeriod(latest, now)} · ${latest.dailyLimit}/day · ${latest.allowEdit ? `edit ${latest.editMinutes} min` : "past entries view only"} · history ${Number(latest.recentLimit) === 0 ? "all" : `last ${latest.recentLimit || 5}`} · ${latest.allowAnyPayer ? "any payer" : "payer locked"}` : "No expense-only link yet";
      const share = generated && latest && generated.passId === latest.id ? `<div class="quick-pass-share"><input value="${esc(generated.link)}" readonly aria-label="Quick expense link"><button type="button" data-quick-copy="${esc(traveller.travellerId)}">Copy</button><button type="button" data-quick-share="${esc(traveller.travellerId)}">Share</button><small>Shown only now. Regenerate later if this copy is lost.</small></div>` : "";
      return `<article class="quick-pass-row ${statusClass}"><div class="quick-pass-person">${avatarSlot(traveller)}<span><b>${esc(traveller.name)}</b><small>${esc(traveller.travellerId)}</small></span></div><div class="quick-pass-status"><b>${status}</b><small>${esc(reason)}</small></div><div class="quick-pass-actions">${latest && !expired ? `<button type="button" data-quick-toggle="${esc(latest.id)}" data-enabled="${latest.enabled ? "false" : "true"}">${latest.enabled ? "Disable" : "Enable"}</button>` : ""}${latest ? `<button type="button" data-quick-settings="${esc(latest.id)}">${expired ? "Renew same link" : "Manage period"}</button>` : ""}<button type="button" class="primary" data-quick-create="${esc(traveller.travellerId)}" ${unavailable ? "disabled" : ""}>${latest ? "Generate new" : "Create link"}</button></div>${share}</article>`;
    }).join("");
    $("#modalBody").innerHTML = `<div class="security-note traveller-note"><i>⚡</i><p>The <b>trip-wide link</b> is the simplest shared option: anyone holding it can choose who paid, without login. Set its active period, disable it instantly, or later re-enable the same shared URL. Use <b>Generate new</b> only when you want the older link retired.</p></div><h3 class="quick-pass-section-title">Recommended · whole trip</h3><div class="quick-pass-list">${tripWideRow}</div><h3 class="quick-pass-section-title personal">Optional · personal links</h3><div class="quick-pass-list">${rows || `<p class="form-help">Assign traveller accounts to this trip before creating personal links.</p>`}</div><div class="form-actions"><button type="button" data-cancel>Close</button></div>`;
    $("[data-cancel]").addEventListener("click", closeModal);
    $$("[data-quick-create]").forEach((button) => button.addEventListener("click", () => showQuickExpensePassForm(button.dataset.quickCreate)));
    $$("[data-quick-settings]").forEach((button) => button.addEventListener("click", () => {
      const pass = passes.find((item) => String(item.id) === String(button.dataset.quickSettings));
      if (pass) showQuickExpensePassSettings(pass);
    }));
    $$("[data-quick-toggle]").forEach((button) => button.addEventListener("click", async () => {
      try { button.disabled = true; await api("setQuickExpensePassEnabled", authPayload({ id: button.dataset.quickToggle, enabled: button.dataset.enabled === "true" })); toast(button.dataset.enabled === "true" ? "Quick link enabled" : "Quick link disabled"); await showQuickExpenseLinks(); } catch (error) { button.disabled = false; toast(error.message, true); }
    }));
    $$("[data-quick-copy]").forEach((button) => button.addEventListener("click", async () => { const key = button.dataset.quickCopy.toUpperCase(), item = quickGeneratedLinks.get(key); if (!item) return; try { await navigator.clipboard.writeText(item.link); toast(key === tripWideKey ? "Trip-wide expense link copied" : "Personal quick-expense link copied"); } catch { toast("Copy the link from the field", true); } }));
    $$("[data-quick-share]").forEach((button) => button.addEventListener("click", async () => { const key = button.dataset.quickShare.toUpperCase(), item = quickGeneratedLinks.get(key); if (!item) return; const tripWide = key === tripWideKey, name = (data.travellers || []).find((t) => t.travellerId === button.dataset.quickShare)?.name || "Traveller"; const instruction = tripWide ? "Use this private no-login link to add a trip expense and choose the traveller who paid." : item.allowAnyPayer ? "Use this private link to add an expense and select the traveller who paid." : `Use this private link to add expenses paid by ${name}.`; const shareData = { title: tripWide ? "MyTrip trip-wide expense link" : "MyTrip quick expense", text: `${instruction} Do not forward it outside the trip group.`, url: item.link }; if (navigator.share) { try { await navigator.share(shareData); } catch {} } else { try { await navigator.clipboard.writeText(`${shareData.text}\n${item.link}`); toast("Share message copied"); } catch {} } }));
  }

  function quickExpenseHistoryControls(pass = {}) {
    const recent = Number(pass.recentLimit) === 0 ? "ALL" : String([5, 10, 50].includes(Number(pass.recentLimit)) ? Number(pass.recentLimit) : 5);
    const allowEdit = pass.allowEdit !== false;
    return `<fieldset class="quick-history-controls"><legend>Past recorded expenses</legend><div class="form-row"><label>History visible in this link<select name="recentLimit"><option value="5"${recent === "5" ? " selected" : ""}>Latest 5 expenses</option><option value="10"${recent === "10" ? " selected" : ""}>Latest 10 expenses</option><option value="50"${recent === "50" ? " selected" : ""}>Latest 50 expenses</option><option value="ALL"${recent === "ALL" ? " selected" : ""}>All expenses from this link</option></select><small>This never reveals expenses entered through another link or the signed-in dashboard.</small></label><label class="edit-policy">Past-entry permission<select name="editPolicy"><option value="view"${allowEdit ? "" : " selected"}>View only</option><option value="edit"${allowEdit ? " selected" : ""}>Allow correction and deletion</option></select><small>View only is enforced by the backend, even if somebody alters the page.</small></label></div></fieldset>`;
  }

  function showQuickExpensePassForm(travellerId) {
    const tripWide = String(travellerId).toUpperCase() === "__TRIP_WIDE__";
    const identity = tripWide ? `<div class="profile-id-banner trip-wide-banner"><span>TRIP-WIDE SHARED ACCESS</span><b>${esc(state.data.trip.name || state.data.trip.destination || "This trip")}</b><small>No personal link owner · each entry chooses Paid by</small></div>` : `<div class="profile-id-banner"><span>LINK OWNER / AUDIT TRAIL</span><b>${esc(travellerId)}</b><small>This account identifies which personal link submitted each entry</small></div>`;
    const payerChoice = tripWide ? `<div class="quick-pass-payer-option fixed"><i>✓</i><span><b>Any assigned traveller may be selected as Paid by</b><small>The public form will also offer an optional Entered by field for a declared audit name.</small></span></div>` : `<label class="quick-pass-payer-option"><input name="allowAnyPayer" type="checkbox" value="true"><span><b>Allow expense in the name of any traveller</b><small>Anyone holding this no-login link can choose any assigned traveller in the <b>Paid by</b> field.</small></span></label>`;
    showModal(tripWide ? "Create trip-wide expense link" : "Create personal expense link", `<form class="modal-form quick-pass-form" id="quickExpensePassForm">${identity}${payerChoice}<div class="form-row quick-pass-period"><label>Active from<input name="activeFrom" type="date" value="${esc(localDateKey())}" required><small>The link remains blocked before this date.</small></label><label data-quick-expiry-field>Valid until<input name="expiresAt" type="date" min="${esc(localDateKey())}" value="${esc(quickExpenseDefaultExpiry())}" required></label></div><label class="quick-pass-payer-option"><input name="neverExpires" type="checkbox" value="true"><span><b>Keep valid until Administrator disables it</b><small>No automatic expiry. You can disable and later re-enable this same link.</small></span></label>${quickExpenseHistoryControls()}<div class="form-row"><label>Maximum new entries per day<input name="dailyLimit" type="number" min="1" max="100" value="30" required></label><label>Correction window<input name="editMinutes" type="number" min="1" max="1440" value="30" required><small>minutes after saving · used only when correction is allowed</small></label></div><div class="security-note"><i>!</i><p>Anyone who receives this link can use it without signing in, but only during the selected active period while the Administrator keeps it enabled. Generating a new link disables the older active ${tripWide ? "trip-wide link" : "personal link for this traveller"}.</p></div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Generate secure link</button></div></form>`);
    $("[data-cancel]").addEventListener("click", showQuickExpenseLinks);
    const expiryToggle = $("#quickExpensePassForm input[name=neverExpires]");
    expiryToggle.addEventListener("change", () => { const input = $("#quickExpensePassForm input[name=expiresAt]"); input.disabled = expiryToggle.checked; input.required = !expiryToggle.checked; $("[data-quick-expiry-field]").classList.toggle("disabled-field", expiryToggle.checked); });
    $("#quickExpensePassForm").addEventListener("submit", async (event) => {
      event.preventDefault(); const form = event.currentTarget, submit = form.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Generating…";
      const values = Object.fromEntries(new FormData(form).entries()); const token = createQuickExpenseToken(); const passId = uid();
      try {
        const allowAnyPayer = tripWide || Boolean(form.elements.allowAnyPayer?.checked), neverExpires = form.elements.neverExpires.checked;
        const allowEdit = values.editPolicy === "edit", recentLimit = values.recentLimit || "5";
        const result = state.demoMode ? { pass: { id: passId, allowAnyPayer, allowEdit, recentLimit: recentLimit === "ALL" ? 0 : Number(recentLimit) } } : await api("createQuickExpensePass", authPayload({ travellerId, quickToken: token, settings: { id: passId, activeFrom: values.activeFrom, expiresAt: neverExpires ? "" : values.expiresAt, neverExpires, dailyLimit: Number(values.dailyLimit), editMinutes: Number(values.editMinutes), allowEdit, recentLimit, allowAnyPayer } }));
        quickGeneratedLinks.set(travellerId.toUpperCase(), { passId: result.pass.id, link: quickExpensePublicLink(token), allowAnyPayer: Boolean(result.pass.allowAnyPayer) });
        toast(tripWide ? "Secure trip-wide expense link created" : "Secure personal expense link created"); await showQuickExpenseLinks();
      } catch (error) { submit.disabled = false; submit.textContent = "Generate secure link"; toast(error.message, true); }
    });
  }

  function showQuickExpensePassSettings(pass) {
    const tripWide = Boolean(pass.tripWide || String(pass.travellerId).toUpperCase() === "__TRIP_WIDE__");
    const expired = Boolean(pass.expiresAt && String(pass.expiresAt) < localDateKey());
    const identity = tripWide ? `<div class="profile-id-banner trip-wide-banner"><span>MANAGE SAME TRIP-WIDE LINK</span><b>${esc(state.data.trip.name || "This trip")}</b><small>The already-shared URL will not change</small></div>` : `<div class="profile-id-banner"><span>MANAGE SAME PERSONAL LINK</span><b>${esc(pass.travellerId)}</b><small>The already-shared URL will not change</small></div>`;
    const payerChoice = tripWide ? `<div class="quick-pass-payer-option fixed"><i>✓</i><span><b>Any assigned traveller may be selected as Paid by</b><small>This is fixed for a trip-wide link.</small></span></div>` : `<label class="quick-pass-payer-option"><input name="allowAnyPayer" type="checkbox" value="true" ${pass.allowAnyPayer ? "checked" : ""}><span><b>Allow expense in the name of any traveller</b><small>Otherwise this personal link remains locked to its owner.</small></span></label>`;
    showModal(expired ? "Renew the same expense link" : "Manage expense-link period", `<form class="modal-form quick-pass-form" id="quickExpenseSettingsForm">${identity}<label class="switch-field quick-pass-enabled-switch"><span><b>Link enabled</b><small>Turn off to block it immediately; turn on later to restore the same URL.</small></span><input name="enabled" type="checkbox" value="true" ${pass.enabled ? "checked" : ""}></label><div class="form-row quick-pass-period"><label>Active from<input name="activeFrom" type="date" value="${esc(pass.activeFrom || localDateKey())}" required><small>A future date schedules the link.</small></label><label data-quick-expiry-field>Valid until<input name="expiresAt" type="date" min="${esc(localDateKey())}" value="${esc(pass.expiresAt || quickExpenseDefaultExpiry())}" ${pass.expiresAt ? "required" : "disabled"}></label></div><label class="quick-pass-payer-option"><input name="neverExpires" type="checkbox" value="true" ${pass.expiresAt ? "" : "checked"}><span><b>Keep valid until Administrator disables it</b><small>No automatic expiry; manual Disable remains available.</small></span></label>${payerChoice}${quickExpenseHistoryControls(pass)}<div class="form-row"><label>Maximum new entries per day<input name="dailyLimit" type="number" min="1" max="100" value="${Number(pass.dailyLimit || 30)}" required></label><label>Correction window<input name="editMinutes" type="number" min="1" max="1440" value="${Math.max(1, Number(pass.editMinutes || 30))}" required><small>minutes · used only when correction is allowed</small></label></div><div class="security-note ${expired ? "danger-note" : "traveller-note"}"><i>${expired ? "!" : "✓"}</i><p>${expired ? "Choose a future Valid until date—or no automatic expiry—and keep Link enabled to reactivate this exact link." : "Saving changes keeps the same shared URL. If the URL is lost or may have reached the wrong person, cancel and use Generate new instead."}</p></div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save same link</button></div></form>`);
    const form = $("#quickExpenseSettingsForm"), expiryToggle = form.elements.neverExpires, expiryInput = form.elements.expiresAt;
    const syncExpiry = () => { expiryInput.disabled = expiryToggle.checked; expiryInput.required = !expiryToggle.checked; form.querySelector("[data-quick-expiry-field]").classList.toggle("disabled-field", expiryToggle.checked); };
    expiryToggle.addEventListener("change", syncExpiry); syncExpiry();
    form.querySelector("[data-cancel]").addEventListener("click", showQuickExpenseLinks);
    form.addEventListener("submit", async (event) => {
      event.preventDefault(); const submit = form.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Saving…";
      const values = Object.fromEntries(new FormData(form).entries()), neverExpires = expiryToggle.checked;
      try {
        if (!state.demoMode) await api("updateQuickExpensePassSettings", authPayload({ id: pass.id, settings: { enabled: form.elements.enabled.checked, activeFrom: values.activeFrom, expiresAt: neverExpires ? "" : values.expiresAt, neverExpires, dailyLimit: Number(values.dailyLimit), editMinutes: Number(values.editMinutes), allowEdit: values.editPolicy === "edit", recentLimit: values.recentLimit || "5", allowAnyPayer: tripWide || Boolean(form.elements.allowAnyPayer?.checked) } }));
        toast(form.elements.enabled.checked ? "Same expense link updated and enabled" : "Same expense link updated and disabled");
        await showQuickExpenseLinks();
      } catch (error) { submit.disabled = false; submit.textContent = "Save same link"; toast(error.message, true); }
    });
  }

  function expenseFilterPeople() {
    return [...new Set([...visibleTripMembers().map((m) => m.name), ...state.data.expenses.map((e) => e.paidBy).filter(Boolean)])];
  }
  function renderExpenses() {
    if (!canViewExpenses()) return `<section class="feature-locked"><i>₹</i><h2>Expenses hidden</h2><p>The Administrator has not enabled this feature for your Traveller ID.</p></section>`;
    return mtIsPhone() ? mtMoneyMobile() : renderExpenseWorkspace(false);
  }

  // Entry time is independent of the actual bill date; editing a bill does not
  // make it a new entry. Legacy rows without timestamps retain reverse register order.
  let compactNavigationState = (() => { try { const value = localStorage.getItem('mytrip_compact_navigation_v1'); return value === null ? null : value === 'true'; } catch { return null; } })();
  function applyCompactNavigation() {
    const collapsed = compactNavigationState === null ? window.matchMedia("(min-width: 761px) and (max-width: 1100px)").matches : compactNavigationState;
    document.body.classList.toggle('mt-sidebar-collapsed', collapsed);
    let button = document.getElementById('sidebarCompactToggle');
    // Cached Android pages can receive the current scripts before fresh HTML.
    if (!button) {
      const brand = document.querySelector('#dashboard .sidebar .brand');
      if (brand) {
        let row = brand.closest('.sidebar-brand-row');
        if (!row) {
          row = document.createElement('div');row.className = 'sidebar-brand-row';
          brand.before(row);row.appendChild(brand);
        }
        button = document.createElement('button');button.type = 'button';button.id = 'sidebarCompactToggle';
        button.setAttribute('aria-controls','mainNav');row.appendChild(button);
      }
    }
    if (button) {
      button.setAttribute('aria-expanded', String(!collapsed));
      button.setAttribute('aria-label', collapsed ? 'Expand navigation menu' : 'Collapse navigation menu');
      button.title = collapsed ? 'Expand navigation menu' : 'Collapse navigation menu';
      button.textContent = collapsed ? '›' : '‹';
    }
    document.querySelectorAll('#mainNav [data-tab]').forEach(item => {
      const name = item.querySelector('span')?.textContent?.trim();
      if (name) { item.title = name; item.setAttribute('aria-label', name); }
    });
    document.querySelector('#mainNav [data-night-toggle]')?.setAttribute('aria-label', 'Toggle night mode');
  }
  let desktopShortcutState = (() => { try { return localStorage.getItem('mytrip_keyboard_shortcuts_v1') === 'on'; } catch { return false; } })();
  function desktopShortcutsEnabled() { return desktopShortcutState; }
  function desktopShortcutSettings() {
    return `<div class="desktop-shortcut-setting"><label><input type="checkbox" data-keyboard-toggle${desktopShortcutsEnabled() ? ' checked' : ''}>Keyboard shortcuts</label><small>N · Add expense &nbsp; 1 · Today &nbsp; 2 · Plan &nbsp; 3 · Money<br>Active only on the desktop page, while you are not typing.</small></div>`;
  }
  function sortedExpenseRegister(rows, mode = state.expenseSort || 'newest') {
    const sorted = newestExpenseEntries(rows);
    if (mode === 'amount-desc') return sorted.sort((a,b)=>Number(b.amount || 0)-Number(a.amount || 0));
    if (mode === 'payer') return sorted.sort((a,b)=>String(a.paidBy || '').localeCompare(String(b.paidBy || ''), 'en', {sensitivity:'base'}));
    if (mode === 'date-desc' || mode === 'date-asc') return sorted.sort((a,b)=>{
      if (!a.date) return b.date ? 1 : 0;
      if (!b.date) return -1;
      return mode === 'date-asc' ? String(a.date).localeCompare(String(b.date)) : String(b.date).localeCompare(String(a.date));
    });
    return sorted;
  }
  function expenseSortControl() {
    const mode = state.expenseSort || 'newest';
    const options = [['newest','Newest entries first'],['date-desc','Bill date · latest first'],['date-asc','Bill date · earliest first'],['amount-desc','Amount · highest first'],['payer','Payer · A–Z']];
    return `<label class="expense-sort-control"><span>Sort</span><select data-expense-sort aria-label="Sort saved bills">${options.map(([value,label])=>`<option value="${value}"${value===mode?' selected':''}>${label}</option>`).join('')}</select></label>`;
  }
  document.addEventListener('click', event => {
    if (!event.target.closest('#sidebarCompactToggle')) return;
    const next = !document.body.classList.contains('mt-sidebar-collapsed');
    compactNavigationState = next;
    try { localStorage.setItem('mytrip_compact_navigation_v1', String(next)); } catch { toast('Navigation changed for this session.'); }
    applyCompactNavigation();
  });
  document.addEventListener('change', event => {
    if (event.target.matches('[data-keyboard-toggle]')) {
      desktopShortcutState = event.target.checked;
      try { localStorage.setItem('mytrip_keyboard_shortcuts_v1', event.target.checked ? 'on' : 'off'); }
      catch { return toast('Shortcut preference changed for this session.'); }
      toast(event.target.checked ? 'Desktop keyboard shortcuts enabled' : 'Desktop keyboard shortcuts off');
    }
    if (event.target.matches('[data-expense-sort]')) {
      if (!['newest','date-desc','date-asc','amount-desc','payer'].includes(event.target.value)) return;
      if (state.expenseRowEditId) return toast("Save or cancel the row edit before sorting.", true);
      state.expenseSort = event.target.value; state.expenseRenderLimit = 25; refreshExpenseRegisterResults();
      document.querySelector('[data-expense-sort]')?.focus({preventScroll:true});
    }
  });
  addEventListener('keydown', event => {
    if (event.defaultPrevented || event.repeat || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (!desktopShortcutsEnabled() || matchMedia('(max-width: 760px)').matches || !state.data || document.getElementById('dashboard').classList.contains('hidden')) return;
    if (event.target.closest?.('input,textarea,select,[contenteditable=true],[contenteditable=""],[role=textbox]') || event.target.isContentEditable) return;
    if (!document.getElementById('modal').classList.contains('hidden') || !document.getElementById('quickFindLayer').classList.contains('hidden') || document.querySelector('dialog[open],.bill-scan-layer,.camera-layer')) return;
    if (document.querySelector('[data-plan-row-form],[data-expense-row-form]')) return;
    const key = event.key.toLowerCase();
    if (key === 'n' && canAdd('expense')) {
      event.preventDefault(); showAddModal('expense'); document.querySelector('#modalBody [name=amount]')?.focus();
    } else {
      const tab = {1:'overview',2:'itinerary',3:'expenses'}[key];
      if (!tab || tab === 'itinerary' && !canViewItinerary() || tab === 'expenses' && !canViewExpenses()) return;
      event.preventDefault(); setTab(tab);
    }
  });

  function newestExpenseEntries(expenses) {
    const entryTime = row => {
      const raw = row.createdAt;
      const created = typeof raw === "number" ? raw : Date.parse(String(raw || ""));
      if (Number.isFinite(created) && created > 0) return created;
      const match = String(row.id || "").match(/^(\d{13})-/);
      return match ? Number(match[1]) : 0;
    };
    return expenses.map((row,index)=>({row,index,time:entryTime(row)}))
      .sort((a,b)=>b.time-a.time || b.index-a.index).map(item=>item.row);
  }

  function journeyFilteredExpenses(expenses) {
    const f = state.expenseFilters || {}, terms = String(f.query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
    return filterExpensesBySharing(expenses.filter(e => {
      const date = String(e.date || "").slice(0, 10);
      return terms.every(term => [e.label, e.notes, e.paidBy, e.category, e.amount, e.date].join(" ").toLowerCase().includes(term))
        && (!f.from || date >= f.from) && (!f.to || (date && date <= f.to))
        && (!state.expenseTravellerFilter || e.paidBy === state.expenseTravellerFilter)
        && (!f.category || String(e.category || "Other") === f.category)
        && (!f.receipt || (f.receipt === "with" ? Boolean(e.receiptUrl) : !e.receiptUrl));
    }));
  }

  function activeExpenseFilterCount() {
    const f=state.expenseFilters||{};
    return [String(f.query||"").trim(), f.from||f.to, state.expenseTravellerFilter, f.category, f.receipt, state.expenseSharingFilter && state.expenseSharingFilter!=="any"].filter(Boolean).length;
  }
  function journeyExpenseFilters() {
    const f = state.expenseFilters || {};
    const options = (values, selected, first) => `<option value="">${first}</option>` + values.map(v => `<option value="${esc(v)}"${v === selected ? " selected" : ""}>${esc(v)}</option>`).join("");
    const categoriesInTrip = [...new Set(state.data.expenses.map(e => e.category || "Other"))].sort();
    const sharing = expenseSharingModel().categories;
    return `<form class="journey-filters" data-journey-filters role="search" aria-label="Filter saved expenses"><label class="journey-filter-search">Search bills<input type="search" name="query" value="${esc(f.query || "")}" placeholder="Search bills or payer" title="Search bill, payer, date or amount" autocomplete="off"></label><button type="submit">Apply filters</button><details class="journey-filter-details"><summary>More filters${activeExpenseFilterCount() ? ` <b class="expense-filter-active">(${activeExpenseFilterCount()} active)</b>` : ""}</summary><div class="journey-filter-grid"><label>From<input type="date" name="from" value="${esc(f.from || "")}"></label><label>To<input type="date" name="to" value="${esc(f.to || "")}"></label><label>Paid by<select name="payer">${options(expenseFilterPeople(), state.expenseTravellerFilter, "Everyone")}</select></label><label>Category<select name="category">${options(categoriesInTrip, f.category, "All categories")}</select></label><label>Sharing<select name="sharing"><option value="any">All sharing</option>${sharing.map(c => `<option value="${esc(c.key)}"${c.key === state.expenseSharingFilter ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</select></label><label>Receipt<select name="receipt"><option value="">All bills</option><option value="with"${f.receipt === "with" ? " selected" : ""}>With receipt</option><option value="without"${f.receipt === "without" ? " selected" : ""}>Without receipt</option></select></label></div></details><div class="journey-filter-shortcuts"><button type="button" data-journey-day="today">Today</button><button type="button" data-journey-day="yesterday">Yesterday</button><button type="button" data-journey-clear>Clear filters</button></div></form>`;
  }

  function journeyExpenseWaiting(result, form) {
    if (!result?.queued) return false;
    const hasReceipt = form && receiptFileByForm.get(form);
    closeModal(); openExpenseRegister();
    toast(hasReceipt ? "Bill waiting to sync. Attach the receipt photo after it syncs; the photo has not been uploaded." : "Waiting to sync · saved on this device. Confirmed totals stay unchanged.", Boolean(hasReceipt));
    return true;
  }

  function journeyQueuedExpenses() {
    if (state.demoMode) return "";
    const pending = readOfflineQueue().filter(item => queueEntryForCurrentAccess(item) && (item.action === "addExpense" || item.payload.sheet === "Expenses")).sort((a,b)=>Number(b.at||0)-Number(a.at||0));
    if (!pending.length) return "";
    return `<section class="journey-pending" aria-label="Unsynced expense changes"><header><b>${pending.length} expense change${pending.length === 1 ? "" : "s"} on this device</b><button type="button" data-review-offline>Review &amp; retry</button></header><p>Waiting entries have not been confirmed in Google Sheets. Refresh after syncing to verify current totals and settlement.</p><ul>${pending.map(item => `<li><span>${esc(item.payload.record?.label || (item.action === "deleteRecord" ? "Delete expense" : "Expense correction"))}</span><b>${item.status === "failed" ? "Retry needed" : "Waiting to sync"}</b></li>`).join("")}</ul></section>`;
  }

  // Render only a small window of rows; totals and settlement still use all saved records.
  function renderExpenseRegisterResults(phone = false) {
    const total = spent();
    const visibleExpenses = sortedExpenseRegister(journeyFilteredExpenses(state.data.expenses));
    const filteredTotal = visibleExpenses.reduce((sum, e) => sum + Math.round(Number(e.amount || 0) * 100), 0) / 100;
    const renderedExpenses = visibleExpenses.slice(0, Math.max(25, Number(state.expenseRenderLimit) || 25));
    const columns=expenseVisibleColumns();
    const cells = (expense) => {
      const editable=canEditRecords("Expenses",expense);
      const receipt=expense.receiptUrl||editable?`<button type="button" class="receipt-btn${expense.receiptUrl?" has":""}" data-receipt-open="${esc(expense.id)}">${expense.receiptUrl?"View receipt":"Add receipt"}</button>`:"";
      const more=`${editable?`<button type="button" data-row-edit-expense="${esc(expense.id)}">Row edit</button>`:""}${receipt}${isAdmin()?`<button type="button" data-delete-expense="${esc(expense.id)}">Delete</button>`:""}`;
      return {
        date:esc(displayDate(expense.date,{day:"numeric",month:"short"})),
        amount:`<strong>${money.format(expense.amount)}</strong>`,
        reason:`<button type="button" class="expense-grid-title${phone?" expense-compact-card":""}" data-view-expense="${esc(expense.id)}" title="${esc(expense.label)}">${esc(expense.label||expense.category||"Expense")}</button>`,
        payer:esc(expense.paidBy||"Not specified"), category:esc(expense.category||"Other"), sharing:expenseShareBadge(expense),
        receipt:expense.receiptUrl?`<button type="button" class="expense-receipt-status" data-receipt-open="${esc(expense.id)}">Attached</button>`:`<span class="expense-no-receipt">—</span>`,
        actions:`${editable?`<button type="button" class="expense-direct-edit" data-edit data-sheet="Expenses" data-id="${esc(expense.id)}">Edit</button>`:""}${more?`<button type="button" class="expense-mobile-more" data-expense-more aria-expanded="false" aria-controls="expenseMore-${esc(expense.id)}" aria-label="More actions for ${esc(expense.label||"expense")}">More ⋯</button><div class="expense-more-panel" id="expenseMore-${esc(expense.id)}" role="group" aria-label="Additional expense actions" hidden>${more}</div>`:""}`
      };
    };
    const rows=renderedExpenses.map((expense,index)=>{
      if(String(state.expenseRowEditId)===String(expense.id)) return phone?`<tr class="expense-grid-editor"><td colspan="${columns.length}">${renderExpenseRowEditor(expense)}</td></tr>`:renderExpenseRowEditor(expense);
      const values=cells(expense), attributes=`data-saved-expense-id="${esc(expense.id)}" data-expense-stripe="${index%2}" tabindex="-1"`;
      return phone?`<tr class="journey-mobile-bill${savedExpenseClass(expense)}" ${attributes}>${columns.map(column=>`<td data-expense-column="${column.key}"${column.key==="amount"?' class="expense-grid-amount"':column.key==="actions"?' class="journey-mobile-bill-actions"':""}>${values[column.key]}</td>`).join("")}</tr>`:`<div class="expense-row${savedExpenseClass(expense)}" ${attributes}>${columns.map(column=>`<span data-expense-column="${column.key}"${column.key==="actions"?' class="expense-row-actions"':column.key==="amount"?' class="expense-amount"':column.key==="reason"?' class="expense-description"':""}>${values[column.key]}</span>`).join("")}</div>`;
    }).join("");
    return `<p class="expense-filter-result" role="status"><b>${visibleExpenses.length} of ${state.data.expenses.length} expenses · ${money.format(filteredTotal)} shown</b>${expenseSortControl()}${activeExpenseFilterCount() ? `<span class="expense-filter-active">${activeExpenseFilterCount()} active filter${activeExpenseFilterCount()===1?"":"s"} · whole trip ${money.format(total)}</span>` : ""}</p>${visibleExpenses.length ? phone ? `<div class="expense-grid-hint">One expense per row · swipe sideways for more columns</div><div class="expense-grid-scroll" role="region" aria-label="Expense register, scroll sideways for all columns" tabindex="0"><table class="expense-register-grid" style="--expense-grid-width:${columns.reduce((sum,column)=>sum+({date:74,amount:88,reason:170,payer:95,actions:132}[column.key]||110),0)}px"><thead><tr>${columns.map(column=>`<th scope="col" data-expense-column="${column.key}">${column.label}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table></div><div class="expense-register-top"><button type="button" data-expense-register-top>↑ Back to expense register</button></div>` : `<div class="expense-desktop-scroll" role="region" aria-label="Expense register, scroll sideways for all columns" tabindex="0"><div class="expense-table expense-action-table" style="${expenseColumnStyle()}"><div class="expense-table-header">${columns.map(column => `<span data-expense-column="${column.key}">${column.label}${column.key!=="actions" ? `<i class="expense-col-grip" data-exp-col="${expenseColumnDefinitions.indexOf(column)}" title="Drag to resize this column">⋮⋮</i>` : ""}</span>`).join("")}</div>${rows}</div></div>` : `<div class="expense-empty-row"><b>${state.data.expenses.length ? "No bills match these filters" : "Your first expense starts here"}</b><p>${state.data.expenses.length ? "Clear filters or choose a wider date range." : "Add a bill, scan a receipt or paste expense text."}</p><button type="button" ${state.data.expenses.length ? "data-journey-clear" : 'data-add="expense"'}>${state.data.expenses.length ? "Clear filters" : "Add expense"}</button></div>`}${visibleExpenses.length > 25 ? `<div class="expense-window-controls"><span role="status">Showing ${renderedExpenses.length} of ${visibleExpenses.length} matching expenses</span>${renderedExpenses.length < visibleExpenses.length ? `<button type="button" data-expense-load-more>Show 25 more · ${visibleExpenses.length - renderedExpenses.length} remaining</button>` : ""}</div>` : ""}`;
  }
  function renderExpenseRegister(phone = false) {
    return `<section class="table-panel expense-record-panel"><div class="table-headline"><div><span class="kicker">SAVED BILLS</span><h2>Expense register</h2></div>${!phone && canPrintReports() ? printOptionsMenu(`<label class="plan-print-line"><span>Column widths</span><button type="button" class="plan-tool" data-reset-expense-columns>⇔ Reset</button></label>`) : ""}</div>${journeyExpenseFilters()}${expenseColumnsMenu()}<div class="expense-register-results" tabindex="-1">${renderExpenseRegisterResults(phone)}</div></section>`;
  }
  function refreshExpenseRegisterResults() {
    const results = document.querySelector(".expense-register-results");
    if (!results || !state.data || state.tab !== "expenses" || state.expenseRowEditId) return;
    const left = results.querySelector(".expense-grid-scroll")?.scrollLeft || 0;
    results.innerHTML = renderExpenseRegisterResults(mtIsPhone());
    const scroll = results.querySelector(".expense-grid-scroll");
    if (scroll) scroll.scrollLeft = left;
    bindExpenseColumnResizers();
  }
  let expenseSearchTimer = 0;
  document.addEventListener("input", event => {
    const input = event.target.closest('[data-journey-filters] input[name="query"]');
    if (!input || state.expenseRowEditId) return;
    clearTimeout(expenseSearchTimer);
    const tripId = state.data?.trip.tripId;
    const owner = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`;
    expenseSearchTimer = setTimeout(() => {
      if (!input.isConnected || state.tab !== "expenses" || state.expenseView !== "expenses" || state.expenseRowEditId || tripId !== state.data?.trip.tripId || owner !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}`) return;
      state.expenseFilters = { ...state.expenseFilters, query: input.value };
      state.expenseRenderLimit = 25;
      refreshExpenseRegisterResults();
    }, 150);
  });
  document.addEventListener("click", event => {
    if (!event.target.closest("[data-expense-load-more]")) return;
    state.expenseRenderLimit = Math.max(25, Number(state.expenseRenderLimit) || 25) + 25;
    refreshExpenseRegisterResults();
    (document.querySelector("[data-expense-load-more]") || document.querySelector(".expense-register-results"))?.focus({preventScroll:true});
  });

  function renderExpenseWorkspace(phone = false) {
    const view = ["expenses", "paid", "division", "settle", "cash", "tools"].includes(state.expenseView) ? state.expenseView : "expenses";
    const budget = Number(state.data.trip.budget || 0), total = spent(), left = budget - total;
    const bills = view === "expenses" ? renderExpenseRegister(phone) : "";
    const actions = ["expenses","tools"].includes(view) ? `${canAdd("expense") ? `<button type="button" data-text-import="auto">Paste &amp; import</button>` : ""}${isAdmin() ? `<button type="button" data-quick-expense-links>Quick expense links</button>` : ""}${canPrintReports() ? `<button type="button" data-print="expenses">▤ Print expenses</button>` : ""}` : "";
    const content = view === "expenses" ? `<div class="money-workspace-grid"><div class="money-register-column">${journeyQueuedExpenses()}${bills}<details class="mp-disclosure sp-details"><summary>Expense tools &amp; cash ledger</summary><div class="journey-expense-actions">${actions}<button type="button" data-expense-jump="cash">Borrowed &amp; returned →</button></div></details></div>${renderMoneyOverview(total, budget, phone)}</div>`
      : view === "cash" ? `<section class="cash-ledger-modal"><h2>Borrowed &amp; returned</h2>${cashLedgerContents()}</section>`
      : view === "tools" ? `<section class="journey-view-intro money-insights"><h2>Spending insights</h2><p class="money-insights-intro">Your saved trip expenses, by category and day.</p>${renderSpendChart(total, budget) || "<p>Add an expense to see spending trends.</p>"}${actions ? `<details class="money-insight-tools"><summary>Import, links &amp; printing</summary><div class="journey-expense-actions">${actions}</div></details>` : ""}</section>`
      : view === "paid" ? `<section class="traveller-expense-panel" data-expense-paid-panel><div class="traveller-expense-heading"><div><span class="kicker">WHO PAID</span><h2>Who paid for trip bills</h2><p>Each bill is credited to the person who paid. Family division shows who shares the cost.</p></div><strong>${money.format(total)}</strong></div>${moneyBalanceCards(settleUpPlan(), settleShown() && state.settlementDataFresh !== false)}<details class="money-paid-bills"><summary>Bills grouped by payer</summary>${renderExpensePaidBreakdown(state.data.expenses)}</details><p class="money-balance-note">Paid for bills excludes repayments and borrowing. ${state.settlementDataFresh === false ? "Checking saved repayments before showing current balances." : "Current balances include recorded repayments."}</p></section>${renderCashLedger()}`
      : view === "division" ? renderExpenseSharingSummary()
      : `${renderSettleUp() || `<section class="journey-view-intro"><h2>No settlement yet</h2><p>Who owes whom will appear once shared expenses are recorded and settlement is visible for your account.</p></section>`}${renderPostSettlementActions() ? `<details class="journey-corrections"><summary>Corrections after settlement</summary>${renderPostSettlementActions()}</details>` : ""}${renderCashLedger()}`;
    return `<div class="journey-expenses">${heading("", "Money", "", "expense")}<section class="journey-money-summary" aria-label="Whole-trip expense summary"><article class="spent-card"><small>TRIP EXPENSES</small><strong>${money.format(total)}</strong><span>${state.data.expenses.length} saved bills</span></article><article class="money-summary-budget"><small>TRIP BUDGET</small><strong>${budget ? money.format(budget) : "Not set"}</strong><span>Planned spending</span></article><article class="${left < 0 ? "money-summary-over" : "money-summary-left"}"><small>${left < 0 ? "OVER BUDGET" : "BUDGET LEFT"}</small><strong>${budget ? money.format(Math.abs(left)) : "—"}</strong><span>${budget ? "All saved bills" : "Set a budget in Manage trip"}</span></article></section>${expenseViewShortcuts()}<section class="journey-expense-view" data-expense-view="${view}" aria-label="${{expenses:"Expenses",paid:"Who Paid",division:"Family Division",settle:"Settle Up",cash:"Borrowed and returned",tools:"Money tools"}[view]}">${content}</section></div>`;
  }

  document.addEventListener("submit", event => {
    if (!event.target.matches("[data-journey-filters]")) return;
    event.preventDefault();
    clearTimeout(expenseSearchTimer);
    if (state.expenseRowEditId) return toast("Save or cancel the row edit before filtering.", true);
    const values = Object.fromEntries(new FormData(event.target));
    if (values.from && values.to && values.from > values.to) return toast("Choose a To date on or after the From date", true);
    state.expenseFilters = values; state.expenseTravellerFilter = values.payer || ""; state.expenseSharingFilter = values.sharing || "any"; state.expenseRenderLimit = 25; refreshExpenseRegisterResults();
    document.querySelector(".expense-filter-result")?.scrollIntoView({block:"nearest",behavior:"smooth"});
  });
  document.addEventListener("click", event => {
    if (event.target.closest("[data-plan-register-top]")) { document.querySelector(".plan-record-panel")?.scrollIntoView({block:"start",behavior:"smooth"}); return; }
    if (event.target.closest("[data-expense-register-top]")) { document.querySelector(".expense-record-panel")?.scrollIntoView({block:"start",behavior:"smooth"}); return; }
    const clear = event.target.closest("[data-journey-clear]"), day = event.target.closest("[data-journey-day]");
    if (!clear && !day) return;
    state.expenseRenderLimit = 25;
    clearTimeout(expenseSearchTimer);
    if (clear) { state.expenseFilters = {}; state.expenseTravellerFilter = ""; state.expenseSharingFilter = "any"; }
    else { const d = new Date(); if (day.dataset.journeyDay === "yesterday") d.setDate(d.getDate()-1); const date=localDateKey(d); state.expenseFilters = {...state.expenseFilters,from:date,to:date}; }
    render();
  });
  document.addEventListener("keydown", event => {
    const button=event.target.closest(".expense-view-tabs [data-expense-jump]");
    if (!button || !["ArrowLeft","ArrowRight","Home","End"].includes(event.key)) return;
    const buttons=[...button.parentElement.querySelectorAll("button")], index=buttons.indexOf(button);
    const next=event.key === "Home" ? 0 : event.key === "End" ? buttons.length-1 : (index+(event.key === "ArrowRight" ? 1 : -1)+buttons.length)%buttons.length;
    event.preventDefault(); buttons[next].click();
  });


  function renderExpenseRowEditor(expense) {
    const categories = ["Food", "Stay", "Cab / fuel / toll", "Train", "Flight", "Train / flight", "Travel", "Local travel", "Activities", "Shopping", "Other"];
    if (expense.category && !categories.includes(expense.category)) categories.push(expense.category);
    const payers = [...new Set([...visibleTripMembers().map((member) => member.name), expense.paidBy, state.currentUser || "Traveller"].filter(Boolean))];
    return `<form class="expense-row expense-row-editing" data-expense-row-form="${esc(expense.id)}"><label><small>DESCRIPTION</small><input name="label" maxlength="180" value="${esc(expense.label)}" required></label><label><small>DATE</small><input name="date" type="date" value="${esc(expense.date)}" required></label><label><small>CATEGORY</small><select name="category">${categories.map((category) => `<option ${category === expense.category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></label><label><small>PAID BY</small><select name="paidBy" required>${payers.map((payer) => `<option ${payer === expense.paidBy ? "selected" : ""}>${esc(payer)}</option>`).join("")}</select></label><label><small>AMOUNT</small><input name="amount" type="number" min="0.01" step="0.01" value="${esc(expense.amount)}" required></label><span class="expense-row-actions editing"><button class="save" type="submit">Save row</button><button type="button" data-cancel-expense-row>Cancel</button></span></form>`;
  }

  function showExpenseDetails(id) { const r = showExpenseDetailsInner(id); injectReceiptBlock(id); return r; }
  function showExpenseDetailsInner(id) {
    const expense = state.data.expenses.find((item) => String(item.id) === String(id));
    if (!expense) return toast("Expense not found", true);
    const units = shareUnits().map((members) => ({ name: members.length > 1 ? `${members[0]} family` : members[0], members }));
    const allocations = expenseShareAllocations(expense, units), chosen = allocations.map(item => item.unit);
    const sharing = `${expense.sharingSnapshot ? `<p class="family-saved-rule">${esc(familyRuleLabel(familySnapshot(expense).rule))} · saved with this bill</p>${familySnapshot(expense).rule === "food" ? `<p>${esc(MyTripFamilySharing.foodSummary(familySnapshot(expense).foodBands))}</p>` : ""}` : ""}<details class="expense-view-disclosure"><summary>Who shares this expense <small>${chosen.length} ${chosen.length === 1 ? "share" : "shares"}</small></summary><section class="expense-split-detail"><p>${chosen.length} ${chosen.length === 1 ? "share" : "shares"} · ${money.format(Number(expense.amount || 0))} counted once in the trip total</p><div>${allocations.map(({ unit, amount }) => `<span><b>${esc(unit.name)}</b><strong>${money.format(amount)}</strong></span>`).join("")}</div><small>Paid by ${esc(expense.paidBy || "Not specified")}. Settle Up combines all expenses and repayments.</small></section></details>`;
    showModal("Expense details", `<div class="expense-view-card" data-expense-view-id="${esc(id)}"><div class="expense-view-scroll"><span class="expense-view-icon">₹</span><div><small>EXPENSE</small><h3>${esc(expense.label)}</h3><p>${esc(expense.notes || "No additional note")}</p></div><dl><div><dt>DATE</dt><dd>${displayDate(expense.date)}</dd></div><div><dt>CATEGORY</dt><dd>${esc(expense.category || "Other")}</dd></div><div><dt>PAID BY</dt><dd>${esc(expense.paidBy || "Not specified")}</dd></div><div><dt>AMOUNT</dt><dd>${money.format(expense.amount)}</dd></div></dl>${sharing}<details class="expense-view-disclosure expense-view-receipt"><summary>Receipt <small>${expense.receiptUrl ? "Photo attached" : "No photo"}</small></summary></details></div><div class="form-actions"><button id="closeExpenseView" type="button">Close</button>${canEditRecords("Expenses", expense) ? `<button id="editExpenseFromView" type="button">Edit expense</button>` : ""}</div></div>`);
    $("#closeExpenseView").addEventListener("click", closeModal);
    if ($("#editExpenseFromView")) $("#editExpenseFromView").addEventListener("click", () => showEditRecord("Expenses", expense.id));
  }

  async function saveExpenseRow(event) {
    event.preventDefault();
    const form = event.target.closest("[data-expense-row-form]");
    if (!form || form.dataset.saving === "1") return;
    const id = form.dataset.expenseRowForm;
    if (state.data.expenses.find(row => String(row.id) === String(id))?.sharingSnapshot) { showEditRecord("Expenses", id); return toast("Review the saved sharing calculation before changing this bill."); }
    const expense = state.data.expenses.find((item) => String(item.id) === String(id));
    if (!expense || !canEditRecords("Expenses", expense)) return toast("Expense editing is not allowed for this account or this entry", true);
    const update = Object.fromEntries(new FormData(form).entries());
    update.amount = Number(update.amount);
    const submit = form.querySelector('button[type="submit"]');
    form.dataset.saving = "1"; submit.disabled = true; submit.textContent = "Saving…";
    try {
      if (!state.demoMode && journeyExpenseWaiting(await api("updateRecord", authPayload({ sheet: "Expenses", id, record: update })), form)) return;
      financialMutationRevision++; Object.assign(expense, update); state.expenseRowEditId = ""; render(); hydrateShell(); updatePrintArea(); toast("Expense row saved to Google Sheet");
    } catch (error) { toast(error.message, true); }
    finally { if (form.isConnected) { delete form.dataset.saving; submit.disabled = false; submit.textContent = "Save row"; } }
  }

  function showDeleteExpenseConfirmation(id) {
    if (!isAdmin()) return toast("Administrator access is required to delete an expense", true);
    const expense = state.data.expenses.find((item) => String(item.id) === String(id));
    if (!expense) return toast("Expense not found", true);
    showModal("Delete expense", `<div class="delete-confirmation expense-delete-confirmation"><div class="security-note danger-note"><i>!</i><p>Delete <b>${esc(expense.label)}</b> for <b>${money.format(expense.amount)}</b>? This removes the row from the Expenses Google Sheet.</p></div><div class="form-actions"><button id="cancelExpenseDelete" type="button">Cancel</button><button class="danger-button" id="confirmExpenseDelete" type="button">Delete expense</button></div></div>`);
    $("#cancelExpenseDelete").addEventListener("click", closeModal);
    $("#confirmExpenseDelete").addEventListener("click", async () => { closeModal(); await deleteItem("Expenses", expense.id); });
  }

  function renderPeople() {
    if (!canViewTravellers()) return `<section class="feature-locked"><i>♙</i><h2>Traveller list hidden</h2><p>The Administrator has not enabled this feature for your Traveller ID.</p></section>`;
    const members = visibleTripMembers();
    const totals = Object.fromEntries(members.map((member) => [member.name, state.data.expenses.filter((expense) => expense.paidBy === member.name).reduce((sum, expense) => sum + Number(expense.amount), 0)]));
    const accessFields = ["canViewItinerary", "canViewExperiences", "canViewPlaces", "canViewExpenses", "canViewTravellers", "canPrint", "canWriteStickyNotes"];
    const cards = members.map((member) => {
      const assignment = member.travellerId ? assignmentForTraveller(member.travellerId) : null;
      const enabledFeatures = accessFields.filter((field) => assignmentAllows(assignment, field)).length;
      const accessBadge = isAdmin() && member.travellerId ? `<div class="feature-access-badge"><b>${enabledFeatures}/7 ACCESS OPTIONS</b><button data-feature-access="${esc(member.id)}">Control access</button></div>` : "";
      const paidTotal = canViewExpenses() ? `<span><small>PAID FOR TRIP</small><b>${money.format(totals[member.name] || 0)}</b></span>` : `<span><small>TRIP ACCESS</small><b>${esc(member.role)}</b></span>`;
      return `<article class="person ${member.travellerId ? "personal-access" : "shared-only"}" data-find-record="${esc(member.id)}"><i${isAdmin() && member.travellerId ? ` class="avatar-edit" data-photo-upload="${esc(member.travellerId)}" title="Change ${esc(member.name)}'s photo"` : ""}>${avatarSlot(member)}${isAdmin() && member.travellerId ? "<em>📷</em>" : ""}</i><div><h3>${esc(member.name)}</h3><p>${member.travellerId ? `Username · ${esc(member.travellerId)}` : (member.role === "Organiser" ? "Trip organiser" : "Trip member without an account")}</p></div><span>${esc(member.role)}</span><div class="person-access-badge ${member.travellerId ? "enabled" : "pending"}">${isAdmin() ? (member.travellerId ? "ENABLED FOR THIS TRIP" : (member.role === "Organiser" ? "ADMIN" : "ACCOUNT REQUIRED")) : (member.travellerId ? "TRAVELLER ACCOUNT" : (member.role === "Organiser" ? "ORGANISER" : "TRIP MEMBER"))}</div>${accessBadge}<footer>${paidTotal}<span class="person-footer-actions"><button type="button" data-safety-kind="Traveller" data-safety-id="${esc(member.travellerId || member.id)}">Report</button>${isAdmin() && member.travellerId ? `<button class="pin-reset-control" data-reset-member-pin="${esc(member.id)}" aria-label="Edit password for ${esc(member.name)}">✎ Edit password</button>` : ""}${isAdmin() && !member.travellerId && member.role !== "Organiser" ? `<button class="pin-reset-control" data-give-pin="${esc(member.id)}" aria-label="Create account for ${esc(member.name)}">＋ Create account</button>` : ""}${isAdmin() && member.role !== "Organiser" ? `<button class="delete-control trip-disable-control" data-remove-trip-member="${esc(member.id)}">Remove from trip</button>` : ""}</span></footer></article>`;
    }).join("");
    return `${heading("YOUR TRAVEL GROUP", isAdmin() ? "Traveller accounts and feature access" : "Travellers and trip members", isAdmin() ? "Open Control access on a traveller to show or hide each dashboard feature." : "The complete trip member list is shown here.", "travellers")}<div class="share-banner"><div><h3>${isAdmin() ? "Trip-specific traveller access" : `${members.length} trip ${members.length === 1 ? "member" : "members"}`}</h3><p>Trip ID <b>${esc(state.data.trip.tripId)}</b> · ${isAdmin() ? "Feature controls apply to each personal username; shared trip access remains separate" : "Full traveller and member list"}</p></div>${isAdmin() ? `<span class="banner-actions"><button data-add-existing-travellers>＋ Existing traveller</button><button data-add="travellers">＋ New traveller</button><button data-manage-current-trip>Manage access</button><button data-all-trips>All trips</button></span>` : `<span class="readonly-label">TRIP GROUP</span>`}</div><div class="people-grid">${cards || `<div class="empty-trip-members"><b>No trip members yet</b><p>No traveller or member has been added to this trip.</p></div>`}</div>`;
  }

  function renderPrint() {
    if (!canPrintReports()) return `<section class="feature-locked"><i>▤</i><h2>Print & Export hidden</h2><p>The Administrator has not enabled this feature for your Traveller ID.</p></section>`;
    const planCard = canViewItinerary() || canViewExperiences() ? `<article class="print-card"><i>▦</i><h3>Itinerary & experiences</h3><p>Print the plan and experience notes currently available to you.</p><button data-print="plan">Print itinerary →</button></article>` : "";
    const itineraryCard = canViewItinerary() ? `<article class="print-card"><i>▦</i><h3>Itinerary only</h3><p>A clean day-by-day table with a tick column — carry it before the trip for easy management.</p><button data-print="itinerary">Print itinerary →</button></article>` : "";
    const expenseCard = canViewExpenses() ? `<article class="print-card"><i>₹</i><h3>Expenses &amp; settlement</h3><p>Budget summary, every expense entry and the available final settlement report.</p><button data-print="expenses">Print expenses →</button></article>` : "";
    const settlementCard = canViewExpenses() && (isAdmin() || settleShown()) ? `<article class="print-card"><i>⇄</i><h3>Who owes whom</h3><p>Remaining payments, family balances and settlements already recorded, with dates and payment references.</p>${printOptionsMenu()}<button data-print="settlements">Print settlement →</button></article>` : "";
    return `${heading("READY FOR PAPER", "Print and export", "Create a clean A4 copy or save allowed reports as PDF.")}<div class="print-grid">${itineraryCard}${planCard}${expenseCard}${settlementCard}${isAdmin() ? `<article class="print-card"><i>⟲</i><h3>Access, history &amp; backups</h3><p>Review sign-ins, devices, shared-link submissions, data changes and nightly copies.</p><div class="csv-buttons"><button data-access-audit>Access &amp; audit</button><button data-history>Change history</button><button data-backups>Backups</button></div></article>` : ""}<article class="print-card"><i>⇩</i><h3>Excel / CSV</h3><p>Download a spreadsheet that opens in Excel or Google Sheets.</p><div class="csv-buttons">${canViewExpenses() ? `<button data-csv="expenses">Expenses ⇩</button>` : ""}${canViewItinerary() ? `<button data-csv="itinerary">Itinerary ⇩</button>` : ""}<button data-csv="checklist">Checklist ⇩</button></div></article><article class="print-card"><i>▤</i><h3>Available trip book</h3><p>Only the sections enabled by the Administrator are included.</p><button data-print="full">Print available sections →</button></article></div>`;
  }

  function skeletonView() {
    return `<div class="skeleton-view" aria-hidden="true"><div class="skeleton-head"></div>${[0,1,2,3,4].map(() => `<div class="skeleton-row"><i></i><i></i><i></i><i></i></div>`).join("")}</div>`;
  }

  function showSkeleton() { if ($("#view")) $("#view").innerHTML = skeletonView(); }

  const FAQ = [
    { group: "Getting started", go: "overview", items: [
      ["How do I sign in?", "Use your Traveller ID and password from the Administrator. For one shared trip, use the Trip ID and trip password."],
      ["How do I switch trips?", "Tap All trips (admin) or My trips (traveller) at the top, or in ⋯ More on mobile, then choose a trip."],
      ["How can a new person join?", "Administrator: Invite › Create link and send it on WhatsApp. They fill name and password; you tap Allow. The link expires after the trip."],
      ["How do I change my password?", "Open My trips and tap ⚿ Change my password. A trip creator can also reset travellers in their own trips."],
      ["What is on Overview?", "Days to go or today's plan, trip progress, what's next and the pinned sticky note."]] },
    { group: "Itinerary", go: "itinerary", items: [
      ["How do I add a plan?", "Tap ＋ (bottom right on mobile) or Add plan. Enter day, time, what and an optional remark, then Save."],
      ["How do I edit or delete a row?", "Use Row edit to change a row in place, or Edit to open all the details. Admins can tap Delete and confirm."],
      ["How do I change the order?", "Drag a row by its handle ⋮⋮ to a new place. Rows on the same day can also be sorted by time."],
      ["How do I mark a plan done?", "Tap Done on the plan card. A tick confirms it for everyone. Tap again to undo."],
      ["How do I record who paid?", "Tap ₹ on the row. The amount is added to Expenses with the payer's name."],
      ["How do I resize columns?", "Drag the edge of a column heading. The width is remembered on that device."]] },
    { group: "Expenses & settle up", go: "expenses", items: [
      ["How do I add an expense?", "Open Expenses and tap ＋. Choose Paid by carefully. It must match the traveller's name."],
      ["Who shares the cost?", "The Administrator taps Choose who shares. Each person can be Own share, Same family as someone, or Not sharing."],
      ["Someone skipped a day — how do I fix the split?", "Administrator: in Settle up tap Re-split past expenses. Choose Whole trip, One day or Pick expenses, untick who did not share, check the preview and tap Update."],
      ["Can I add a receipt photo?", "Yes. While adding an expense—or later from its Receipt box—tap 📷 Take photo or 🖼 Choose photo / file. It works in the signed-in dashboard and the no-login Quick Expense link, compresses the image and saves it in Drive. Rows with a bill show 🧾."],
      ["How do I enter a foreign currency?", "Administrator: Settle up › Currency, pick the currency and the ₹ rate. Then in Add expense choose that currency; MyTrip saves the ₹ value with the rate locked."],
      ["What if there is no signal?", "Keep adding. Entries are saved on the phone with an amber You're offline note and sync by themselves when signal returns."],
      ["How do I remind someone to pay?", "In Settle up tap ✆ Remind next to a payment. WhatsApp opens with a ready message."],
      ["When is Settle up shown?", "The Administrator decides. It can stay hidden until the journey ends, then show who pays whom."]] },
    { group: "Sticky notes", go: "overview", items: [
      ["What is the pinned sticky note?", "A shared note on Overview that every traveller on the trip can read."],
      ["Who can edit it?", "The Administrator, and any traveller the Administrator allows. Type directly in the note and tap Save."],
      ["Can the sticky note be hidden?", "Yes. Administrator: open the sticky panel and tap 🙈 Hide for travellers. Tap 👁 Show to travellers to bring it back."],
      ["Why don't I see my change?", "Always tap Save before leaving. Then pull to refresh or tap Refresh data on the other device."]] },
    { group: "Photos & travellers", go: "people", items: [
      ["How do I add my photo?", "Tap your name or picture, then Change photo. Admins can set anyone's photo."],
      ["How do I add trip photos?", "Open Trip photos and tap Upload. The Administrator can turn uploads on or off."],
      ["Why can't I choose Original photo?", "The Administrator sets photo quality and the number of photos for each traveller: Traveller chooses, Compressed only or Original only."],
      ["Why is a feature missing for me?", "The Administrator can hide features for each Traveller ID. Ask them to turn it on."]] },
    { group: "Checklist", go: "checklist", items: [
      ["How does the checklist work?", "Open Checklist (⋯ More on mobile). Add an item, choose who it is for and a day if needed, then tick it when done. Everyone sees it."],
      ["Who can delete an item?", "The person who added it, or the Administrator."]] },
    { group: "Print & settings", go: "print", items: [
      ["Is my data backed up?", "Yes, once the Administrator presses Run All. A full copy of the Sheet is saved every night in Drive › MyTrip Backups (latest 14 kept). Print & export › Backups shows them and has Back up now."],
      ["Can I see who used the dashboard or changed something?", "Administrator: open Access & Audit from the all-trips page, Security, or Print & export. It combines verified sign-ins, failed attempts, devices, no-login Quick Expense submissions and data changes. Shared-link names are marked unverified."],
      ["How do I download Excel?", "Open Print & export and tap Expenses, Itinerary or Checklist in the Excel / CSV card. It opens in Excel or Google Sheets."],
      ["How do I print expenses person-wise?", "Print & export › Print expenses, choose a person, font size, layout and alignment, then Print."],
      ["How do I print the itinerary?", "Open Print & export, choose wrap, layout and alignment, then Print or Save as PDF."],
      ["How do I make text bigger?", "Use A− / A+ at the top, or in ⋯ More on mobile. Your choice is remembered."],
      ["Why was I signed out?", "The Administrator can set auto sign-out after 5 min, 30 min, 1 hr or 2 hr without use."]] }
  ];
  /* Sticky notes is excluded from ratings: admin controls who may use it
     (and can hide it entirely for travellers), so it isn't a feature every
     traveller experiences the same way. */
  const FEEDBACK_FEATURES = [["overall", "Overall"], ["itinerary", "Itinerary"], ["expenses", "Expenses"], ["photos", "Photos"]];
  function feedbackKey() { return `mytrip.feedback.${state.data ? state.data.trip.tripId : ""}.${state.travellerId || state.accountUsername || state.currentUser || ""}`; }
  function feedbackDraft() {
    if (!state.feedbackDraft) { try { state.feedbackDraft = JSON.parse(localStorage.getItem(feedbackKey()) || "null"); } catch (e) {} }
    if (!state.feedbackDraft) state.feedbackDraft = { ratings: {}, suggestion: "" };
    return state.feedbackDraft;
  }
  function rateReminder() {
    // Demo pages already have their own Google Play button at the end.
    if (state.demoMode) return "";
    try {
      if (tripOverviewStage(localDateKey()) !== "completed") return "";
      if (state.ratingStatus && state.ratingStatus.required) return "";
      if (localStorage.getItem(feedbackKey()) || localStorage.getItem(feedbackKey() + ".later")) return "";
    } catch (e) { return ""; }
    return `<div class="rate-reminder"><span>${mtIcon("feedback")}</span><p><b>How was MyTrip?</b><small>Share your experience with us.</small></p><button type="button" data-play-feedback>Give feedback on Google Play</button><button type="button" class="rate-later" data-rate-later aria-label="Not now">×</button></div>`;
  }
  function maybeWelcome() {
    try {
      if (!state.data || state.welcomeShown || localStorage.getItem("mytrip.welcomed.v1")) return;
      state.welcomeShown = true; localStorage.setItem("mytrip.welcomed.v1", "1");
    } catch (e) { return; }
    const steps = [["overview", "Today at a glance", "Overview shows what's next, trip progress and the pinned sticky note."], ["itinerary", "Plan together", "Add plans, drag rows to reorder and tick them off as you go."], ["expenses", "Track money", "Record who paid. Settle up shows who owes whom when the Administrator allows it."], ["help", "Help is always here", "Open Help & Feedback in the menu for answers, or to rate features."]];
    setTimeout(() => {
      if (state.tab !== "overview" || !state.data || ($("#modal") && !$("#modal").classList.contains("hidden"))) return;
      showModal("Welcome to MyTrip", `<div class="welcome-tour">${steps.map(([icon, t, d], i) => `<div class="welcome-step"><span>${mtIcon(icon)}</span><p><b>${i + 1}. ${t}</b><small>${d}</small></p></div>`).join("")}<div class="welcome-actions"><button type="button" class="secondary" data-welcome-help>Open Help</button><button type="button" data-welcome-close>Got it</button></div></div>`);
      const body = $("#modalBody");
      body.querySelector("[data-welcome-close]").addEventListener("click", closeModal);
      body.querySelector("[data-welcome-help]").addEventListener("click", () => { closeModal(); setTab("help"); });
    }, 700);
  }
  function starRow(key, label, value) {
    return `<div class="fb-row"><span>${label}</span><div class="fb-stars" role="radiogroup" aria-label="${label}">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${n <= value ? "on" : ""}" data-fb-star="${key}:${n}" aria-label="${n} star${n > 1 ? "s" : ""}">★</button>`).join("")}</div></div>`;
  }
  function renderHelp() {
    const q = (state.helpQuery || "").trim().toLowerCase();
    const groups = FAQ.map((g) => ({ ...g, items: g.items.filter(([qq, a]) => !q || (qq + " " + a + " " + g.group).toLowerCase().includes(q)) })).filter((g) => g.items.length);
    const faq = groups.length ? groups.map((g) => `<div class="faq-group"><div class="faq-group-head"><h3>${g.group}</h3><button type="button" class="faq-go" data-go="${g.go}">Go there ›</button></div>${g.items.map(([qq, a]) => `<details class="faq-item" ${q ? "open" : ""}><summary>${esc(qq)}</summary><p>${esc(a)}</p></details>`).join("")}</div>`).join("") : `<p class="faq-empty">No answers match "${esc(state.helpQuery)}". Try another word, or send it as a suggestion below.</p>`;
    const d = feedbackDraft();
    const sent = d.sentAt ? `<small class="fb-sent">Sent ${esc(displayDate(d.sentAt.slice(0, 10)))} · you can change it any time</small>` : "";
    const rating = state.ratingStatus || {};
    const ratingRule = rating.required && rating.completed && !rating.rated ? `<div class="feedback-deadline ${rating.downgraded ? "overdue" : ""}"><b>${rating.downgraded ? "Rate to restore Complimentary Pro" : "Trip rating required"}</b><span>${rating.deadline ? `Deadline: ${esc(displayDate(rating.deadline, { day: "numeric", month: "short", year: "numeric" }))}` : "Please rate this completed trip."}${rating.complimentaryPlan ? " · Complimentary Pro rule" : ""}</span></div>` : (rating.rated ? `<div class="feedback-deadline complete"><b>Rating complete</b><span>Thank you—your response is saved in the trip feedback record.</span></div>` : "");
    const form = state.demoMode || !rating.required
      ? `<section class="fb-card" id="feedbackCard"><h3>Private feedback</h3><p>On the MyTrip listing, use your enrolled Google account and select “Write feedback” under “Private feedback to developer”.</p><button type="button" class="primary" data-play-feedback>Feedback on Google Play</button></section>`
      : `<section class="fb-card" id="feedbackCard">${ratingRule}<div class="fb-head"><span>${mtIcon("feedback")}</span><div><h3>Rate &amp; suggest</h3><p>Tap the stars for each feature. Only the Administrator sees replies.</p></div></div>${FEEDBACK_FEATURES.map(([k, l]) => starRow(k, l, Number(d.ratings[k] || 0))).join("")}<label class="fb-label" for="fbSuggestion">What would you like added or improved?</label><textarea id="fbSuggestion" rows="3" maxlength="600" placeholder="e.g. Show weather for each day">${esc(d.suggestion || "")}</textarea><div class="fb-actions">${sent}<button type="button" data-fb-send>${d.sentAt ? "Update feedback" : "Send feedback"}</button></div></section>`;
    const admin = isAdmin() ? renderFeedbackSummary() : "";
    return `<section class="help-page"><div class="view-head"><div><span class="kicker">HELP &amp; FEEDBACK</span><h2>How can we help?</h2></div><button type="button" class="help-update" data-app-update>↻ Clear cache &amp; update</button></div><p class="help-version">You are on FE v${frontendVersion}${backendVersion ? ` · BE v${esc(backendVersion)}` : ""}. If a new version doesn't show, tap Clear cache &amp; update.</p><div class="help-search"><span>${mtIcon("help")}</span><input id="helpSearch" type="search" placeholder="Search e.g. settle, sticky, print" value="${esc(state.helpQuery || "")}" autocomplete="off"></div><section class="fb-card"><h3>Safety and community</h3><p>Report inappropriate content or behaviour. Reports are prepared by email and reviewed separately.</p><button type="button" data-safety-kind="Other">Report a concern</button> · <a href="./community-guidelines.html" target="_blank" rel="noopener">Community guidelines</a></section><div class="help-grid"><div class="faq-list">${faq}</div><div class="help-side">${form}${admin}</div></div></section>`;
  }
  function renderFeedbackSummary() {
    const s = state.feedbackSummary;
    if (!s) { loadFeedbackSummary(); return `<section class="fb-card fb-admin"><h3>Feedback from travellers</h3><p class="fb-muted">Loading…</p></section>`; }
    const avg = FEEDBACK_FEATURES.map(([k, l]) => { const a = s.averages[k]; return `<div class="fb-avg"><span>${l}</span><b>${a && a.count ? `★ ${a.average.toFixed(1)}` : "—"}</b><small>${a && a.count ? `${a.count} rating${a.count > 1 ? "s" : ""}` : "No ratings"}</small></div>`; }).join("");
    const list = (s.suggestions || []).length ? s.suggestions.map((x) => `<li><p>${esc(x.suggestion)}</p><small>${esc(x.name || "Traveller")} · ${esc(x.tripId)} · ${esc(displayDate(String(x.updatedAt || "").slice(0, 10)))}</small></li>`).join("") : `<li class="fb-muted">No suggestions yet.</li>`;
    return `<section class="fb-card fb-admin"><div class="fb-admin-head"><h3>Feedback from travellers</h3><small>${s.total} repl${s.total === 1 ? "y" : "ies"} · all trips</small></div><div class="fb-avg-grid">${avg}</div><h4>Latest suggestions</h4><ul class="fb-list">${list}</ul></section>`;
  }
  async function loadFeedbackSummary() {
    if (state.feedbackLoading) return; state.feedbackLoading = true;
    try {
      if (state.demoMode) state.feedbackSummary = { total: 0, averages: {}, suggestions: [] };
      else state.feedbackSummary = await api("getFeedback", authPayload());
    } catch (error) { state.feedbackSummary = { total: 0, averages: {}, suggestions: [], error: error.message }; }
    state.feedbackLoading = false;
    if (state.tab === "help") render();
  }
  async function sendFeedback() {
    if (state.demoMode) return openTesterFeedback();
    const d = feedbackDraft();
    d.suggestion = ($("#fbSuggestion") || {}).value || "";
    if (state.ratingStatus && state.ratingStatus.required && state.ratingStatus.completed && !Number(d.ratings.overall)) return toast("Please select an Overall star rating to complete the required trip rating", true);
    if (!Object.keys(d.ratings).length && !d.suggestion.trim()) return toast("Tap some stars or write a suggestion first", true);
    const btn = $("[data-fb-send]"); if (btn) { btn.disabled = true; btn.textContent = "Sending…"; }
    try {
      let saved = null;
      if (!state.demoMode) saved = await api("saveFeedback", authPayload({ feedback: { ...d.ratings, suggestion: d.suggestion.trim(), name: state.currentUser || "" } }));
      d.sentAt = new Date().toISOString();
      try { localStorage.setItem(feedbackKey(), JSON.stringify(d)); } catch (e) {}
      try { localStorage.removeItem(feedbackKey() + ".later"); } catch (e) {}
      if (saved && saved.ratingStatus) state.ratingStatus = saved.ratingStatus;
      if (saved && saved.plan) { state.plan = saved.plan === "pro" ? "pro" : "free"; state.planSource = saved.planSource || state.planSource; renderPlanPill(); }
      state.feedbackSummary = null; toast("Thanks! Your feedback was sent"); render();
    } catch (error) { toast(error.message, true); if (btn) { btn.disabled = false; btn.textContent = "Send feedback"; } }
  }
  document.addEventListener("click", (event) => { if (event.target.closest("[data-app-update]")) clearAppCacheAndReload(); });
  document.addEventListener("click", (event) => {
    const star = event.target.closest("[data-fb-star]");
    if (star) { const [k, n] = star.dataset.fbStar.split(":"); const d = feedbackDraft(); const ta = $("#fbSuggestion"); if (ta) d.suggestion = ta.value; d.ratings[k] = Number(d.ratings[k]) === Number(n) ? 0 : Number(n); if (!d.ratings[k]) delete d.ratings[k]; render(); return; }
    if (event.target.closest("[data-fb-send]")) { sendFeedback(); return; }
    if (event.target.closest("[data-rate-later]")) { try { localStorage.setItem(feedbackKey() + ".later", "1"); } catch (e) {} render(); }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id !== "helpSearch") return;
    state.helpQuery = event.target.value;
    const pos = event.target.selectionStart; render();
    const el = $("#helpSearch"); if (el) { el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} }
  });

  /* ---------- v4.35.0: motion, night mode, weather, swipe, pull-to-refresh, offline, quick chips ---------- */
  // Tab changes render immediately, without forcing a synchronous layout or replaying a fade.

  const themeKey = "mytrip.theme";
  const themeCookieKey = "mytrip_theme";
  function validThemeChoice(value) { return ["light", "dark", "auto"].includes(String(value || "")) ? String(value) : ""; }
  function themeCookieChoice() {
    try {
      const row = document.cookie.split(";").map((item) => item.trim()).find((item) => item.startsWith(themeCookieKey + "="));
      return validThemeChoice(row ? decodeURIComponent(row.slice(themeCookieKey.length + 1)) : "");
    } catch { return ""; }
  }
  function themeChoice() {
    let choice = "";
    try { choice = validThemeChoice(localStorage.getItem(themeKey)); } catch {}
    if (!choice) choice = themeCookieChoice();
    /* Light is the safe default. Auto is used only after the user explicitly
       selects it, so a dark device setting cannot silently undo Night mode Off. */
    return choice || "light";
  }
  function saveThemeChoice(choice) {
    choice = validThemeChoice(choice) || "light";
    try { localStorage.setItem(themeKey, choice); } catch {}
    try { document.cookie = themeCookieKey + "=" + encodeURIComponent(choice) + "; Max-Age=31536000; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : ""); } catch {}
    return choice;
  }
  const darkQuery = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null;
  function applyTheme() {
    const choice = themeChoice();
    const dark = choice === "dark" || (choice === "auto" && darkQuery && darkQuery.matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.content = dark ? "#0E1418" : "#F7F6F2";
    $$("[data-night-label]").forEach((el) => { el.textContent = choice === "auto" ? "Auto" : (choice === "dark" ? "On" : "Off"); });
  }
  function setTheme(choice) { choice = saveThemeChoice(choice); applyTheme(); $$("[data-theme-set]").forEach((b) => b.classList.toggle("on", b.dataset.themeSet === choice)); }
  function nightModeRow() {
    const c = themeChoice();
    return `<div class="mt-more-row mt-more-theme"><span>Night mode</span><div class="theme-seg">${[["auto", "Auto"], ["light", "Off"], ["dark", "On"]].map(([v, l]) => `<button type="button" data-theme-set="${v}" class="${c === v ? "on" : ""}">${l}</button>`).join("")}</div></div>`;
  }
  if (darkQuery && darkQuery.addEventListener) darkQuery.addEventListener("change", applyTheme);
  addEventListener("storage", (event) => { if (event.key === themeKey) applyTheme(); });
  addEventListener("pageshow", applyTheme);
  applyTheme();

  const WMO = { 0: ["Clear sky", "☀"], 1: ["Mostly clear", "🌤"], 2: ["Partly cloudy", "⛅"], 3: ["Cloudy", "☁"], 45: ["Fog", "🌫"], 48: ["Fog", "🌫"], 51: ["Light drizzle", "🌦"], 53: ["Drizzle", "🌦"], 55: ["Heavy drizzle", "🌧"], 61: ["Light rain", "🌦"], 63: ["Rain", "🌧"], 65: ["Heavy rain", "🌧"], 80: ["Rain showers", "🌦"], 81: ["Rain showers", "🌧"], 82: ["Heavy showers", "⛈"], 95: ["Thunderstorm", "⛈"], 96: ["Thunderstorm", "⛈"], 99: ["Thunderstorm", "⛈"], 71: ["Snow", "🌨"], 73: ["Snow", "🌨"], 75: ["Heavy snow", "❄"] };
  function weatherTarget() {
    if (!state.data || !state.data.trip) return null;
    const trip = state.data.trip; const today = new Date().toISOString().slice(0, 10);
    const place = String(trip.destination || trip.name || "").split(/[,·|/-]/)[0].trim();
    if (!place || (trip.endDate && trip.endDate < today)) return null;
    const day = trip.startDate && trip.startDate > today ? trip.startDate : today;
    const ahead = Math.round((new Date(day) - new Date(today)) / 86400000);
    return { place, day, ahead: Math.max(0, Math.min(ahead, 15)) };
  }
  function weatherSlot() { return weatherTarget() ? `<div id="weatherSlot" class="weather-card weather-loading" aria-live="polite"></div>` : ""; }
  async function loadWeather() {
    const t = weatherTarget(); const slot = $("#weatherSlot"); if (!t || !slot) return;
    const key = "mytrip.weather." + t.place.toLowerCase() + "." + t.day;
    let w = null; try { w = JSON.parse(localStorage.getItem(key) || "null"); } catch {}
    if (!w || Date.now() - w.at > 3600000) {
      try {
        let geo = null; const gk = "mytrip.geo." + t.place.toLowerCase();
        try { geo = JSON.parse(localStorage.getItem(gk) || "null"); } catch {}
        if (!geo) {
          const g = await (await fetch("https://geocoding-api.open-meteo.com/v1/search?count=1&name=" + encodeURIComponent(t.place))).json();
          if (!g.results || !g.results.length) { slot.remove(); return; }
          geo = { lat: g.results[0].latitude, lon: g.results[0].longitude, name: g.results[0].name };
          try { localStorage.setItem(gk, JSON.stringify(geo)); } catch {}
        }
        const f = await (await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,weather_code&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto&start_date=${t.day}&end_date=${t.day}`)).json();
        w = { at: Date.now(), name: geo.name, now: f.current ? Math.round(f.current.temperature_2m) : null, code: t.ahead ? f.daily.weather_code[0] : (f.current ? f.current.weather_code : f.daily.weather_code[0]), max: Math.round(f.daily.temperature_2m_max[0]), min: Math.round(f.daily.temperature_2m_min[0]), rain: f.daily.precipitation_probability_max[0] };
        try { localStorage.setItem(key, JSON.stringify(w)); } catch {}
      } catch { if (!w) { slot.remove(); return; } }
    }
    const el = $("#weatherSlot"); if (!el) return;
    const [label, icon] = WMO[w.code] || ["Weather", "⛅"];
    const when = t.ahead ? `${displayDate(t.day, { weekday: "short", day: "numeric", month: "short" })} · first day` : "Today";
    const tip = w.rain >= 50 ? "Carry an umbrella" : (w.max >= 33 ? "Stay hydrated" : "Good day to be outside");
    el.classList.remove("weather-loading");
    el.innerHTML = `<span class="weather-icon" aria-hidden="true">${icon}</span><div class="weather-main"><b>${esc(w.name)} · ${t.ahead || w.now == null ? w.max : w.now}°</b><small>${when} · ${label} · ${w.min}°–${w.max}°</small></div><div class="weather-rain"><b>${w.rain ?? 0}%</b><small>rain</small></div><p class="weather-tip">${tip}</p>`;
  }

  function setOfflineState(offline) {
    document.body.classList.toggle("is-offline", !!offline);
    let bar = $("#offlineBar");
    if (offline && !bar) { bar = document.createElement("div"); bar.id = "offlineBar"; bar.setAttribute("role", "status"); bar.textContent = "Offline — showing your saved copy. Changes need internet."; document.body.appendChild(bar); }
    if (!offline && bar) bar.remove();
  }
  addEventListener("offline", () => { if (state.authenticated) setOfflineState(true); });
  addEventListener("online", () => { setOfflineState(false); if (state.authenticated && state.data && !state.demoMode) pullRefresh(true); });

  let pulling = false;
  async function pullRefresh(quiet = false) {
    if (pulling || !state.data || state.demoMode || navigator.onLine === false) return;
    if (state.expenseRowEditId || state.planRowEditId || state.planRowDeleteId) { if (!quiet) toast("Finish your current edit before refreshing."); return; }
    const tab = state.tab || "overview";
    if (quiet && (flushingQueue || loadTripSection.pending?.has(`${state.accessRole}:${state.accountUsername}:${state.travellerId}:${state.data.trip.tripId}:${tab}`))) return;
    pulling = true;
    const revision = financialMutationRevision, tripId = state.data.trip.tripId;
    const principal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`;
    try {
      const fresh = await api("getTripSection", authPayload({ section: tab }));
      if (!state.data || revision !== financialMutationRevision || state.data.trip.tripId !== tripId || principal !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}` || (state.tab || "overview") !== tab || state.expenseRowEditId || state.planRowEditId || state.planRowDeleteId) return;
      mergeTripSection(fresh);
      saveOfflineTripCache({ ...(readOfflineTripCache(state.data.trip.tripId) || {}), data: state.data });
      hydrateShell(); render(); updatePrintArea(); setOfflineState(false); if (!quiet) toast("This section is up to date");
    } catch (error) { if (!quiet) toast(error.message, true); }
    finally { pulling = false; }
  }

  (function bindTouchGestures() {
    const mobile = () => matchMedia("(max-width: 760px)").matches;
    let sx = 0, sy = 0, row = null, pull = 0, mode = "", ind = null;
    document.addEventListener("touchstart", (e) => {
      if (!mobile() || !state.authenticated || e.touches.length !== 1) return;
      const t = e.touches[0]; sx = t.clientX; sy = t.clientY; mode = ""; pull = 0;
      row = e.target.closest(".plan-row, .timeline-row");
      if (row && (!row.querySelector("[data-toggle-plan-done]") || row.querySelector("input, textarea") || e.target.closest("button, a, input, textarea, select, .plan-drag"))) row = null;
      if (!row && (document.scrollingElement.scrollTop > 0 || e.target.closest("#modal, input, textarea, .sticky-note"))) mode = "none";
    }, { passive: true });
    document.addEventListener("touchmove", (e) => {
      if (mode === "none" || !e.touches.length) return;
      const t = e.touches[0], dx = t.clientX - sx, dy = t.clientY - sy;
      if (!mode) { if (row && Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4) mode = "swipe"; else if (!row && dy > 12 && Math.abs(dy) > Math.abs(dx) && document.scrollingElement.scrollTop <= 0) mode = "pull"; else if (Math.abs(dx) > 10 || Math.abs(dy) > 10) mode = "none"; }
      if (mode === "swipe") { const x = Math.max(-120, Math.min(120, dx)); row.style.transform = `translateX(${x}px)`; row.classList.toggle("swipe-done", x > 60); row.classList.toggle("swipe-delete", x < -60 && isAdmin()); }
      if (mode === "pull") { pull = Math.min(110, dy * 0.5); if (!ind) { ind = document.createElement("div"); ind.id = "pullIndicator"; document.body.appendChild(ind); } ind.classList.add("show"); ind.style.transform = `translate(-50%, ${pull}px)`; ind.textContent = pull > 64 ? "↻ Release to refresh" : "↓ Pull to refresh"; }
    }, { passive: true });
    document.addEventListener("touchend", () => {
      if (mode === "swipe" && row) {
        const x = parseFloat((row.style.transform.match(/-?[\d.]+/) || [0])[0]);
        const id = row.querySelector("[data-toggle-plan-done]").dataset.togglePlanDone;
        row.style.transform = ""; row.classList.remove("swipe-done", "swipe-delete");
        if (x > 60) { togglePlanDone(id); if (navigator.vibrate) navigator.vibrate(12); }
        else if (x < -60 && isAdmin()) { state.planRowDeleteId = id; render(); }
      }
      if (mode === "pull" && ind) { const go = pull > 64; ind.remove(); ind = null; if (go) pullRefresh(); }
      row = null; mode = ""; pull = 0;
    });
  })();

  const QUICK_PLANS = [
    ["Flight", "Travel"], ["Train", "Travel"], ["Cab", "Travel"], ["Check-in", "Stay"],
    ["Check-out", "Stay"], ["Breakfast", "Food"], ["Lunch", "Food"], ["Dinner", "Food"],
    ["Sightseeing", "Sightseeing"], ["Temple visit", "Sightseeing"], ["Beach", "Activity"], ["Shopping", "Other"]
  ];

  function planEntrySheet() {
    const { trip, places = [] } = state.data;
    const start = String(trip.startDate || "").slice(0, 10);
    const end = String(trip.endDate || "").slice(0, 10);
    const day = state.tab === "itinerary" && state.planDayFilter;
    const date = day && (!start || day >= start) && (!end || day <= end) ? day : mtDefaultDate();
    const suggestions = canViewPlaces() ? [...new Set(places.map(p => String(p.name || "").trim()).filter(Boolean))] : [];
    return `<form class="modal-form plan-entry-form" data-form="plan">
      <div class="plan-entry-scroll">
        <label>Plan title<input name="title" placeholder="e.g. Sunset cruise" required></label>
        <div class="quick-plan-chips" role="group" aria-label="Quick plan titles">
          ${QUICK_PLANS.map(([title, category]) => `<button type="button" data-quick-plan="${esc(title)}" data-kind="${category}" aria-pressed="false">${esc(title)}</button>`).join("")}
        </div>
        <div class="plan-input-pair plan-when">
          <label><span>Date <small data-plan-date-label></small></span><input name="date" type="date" min="${esc(start)}" max="${esc(end)}" value="${esc(date)}" required></label>
          <label>Time<input name="time" type="time" value="10:00" required></label>
        </div>
        <label>Place<input name="place" placeholder="Place or address"${suggestions.length ? ' list="planSavedPlaces"' : ""} required></label>
        ${suggestions.length ? `<datalist id="planSavedPlaces">${suggestions.map(place => `<option value="${esc(place)}"></option>`).join("")}</datalist>` : ""}
        <details class="plan-extra-fields plan-note-fields"><summary>Notes &amp; reminders <small>Optional</small></summary><label class="plan-note-content">Planning note<textarea name="notes" rows="2" placeholder="Meeting point, tickets or reminders"></textarea></label></details>
        <details class="plan-extra-fields">
          <summary>Booking details <small data-plan-category>Optional</small></summary>
          <div class="plan-booking-fields">
            <div class="plan-input-pair">
              <label>Category<select name="category"><option value="">—</option>${planCategories.map(value => `<option>${value}</option>`).join("")}</select></label>
              <label>Status<select name="status"><option value="">—</option>${planStatuses.map(value => `<option${value === "To book" ? " selected" : ""}>${value}</option>`).join("")}</select></label>
            </div>
            <div class="plan-input-pair">
              <label>Booking reference<input name="bookingRef" maxlength="80" placeholder="PNR or reference"></label>
              <label>Planned cost (₹)<input name="cost" type="number" min="0" step="1" placeholder="0"></label>
            </div>
            <label>Photo link<input name="photoUrl" type="url" maxlength="1000" placeholder="Image or Google Drive link"></label>
          </div>
        </details>
      </div>
      ${actions}
    </form>`;
  }

  function bindPlanEntry(form) {
    const { title, date, category } = form.elements;
    const chips = form.querySelector(".quick-plan-chips");
    const buttons = [...chips.querySelectorAll("[data-quick-plan]")];
    const separator = " · ";
    let manualCategory = false;
    function matchingShortcut() {
      const value = title.value.trim().toLowerCase();
      return buttons.find(button => {
        const label = button.dataset.quickPlan.toLowerCase();
        return value === label || value.startsWith(label + separator);
      });
    }
    function syncTitle() {
      const selected = matchingShortcut();
      for (const button of buttons) button.setAttribute("aria-pressed", String(button === selected));
      if (!manualCategory) category.value = selected?.dataset.kind || "";
      form.querySelector("[data-plan-category]").textContent = category.value || "Optional";
    }
    chips.addEventListener("click", event => {
      const button = event.target.closest("[data-quick-plan]");
      if (!button) return;
      const prior = matchingShortcut();
      const text = title.value.trim();
      const custom = prior ? text.slice(prior.dataset.quickPlan.length + separator.length).trim() : text;
      title.value = button.dataset.quickPlan + (custom ? separator + custom : "");
      title.dispatchEvent(new Event("input", { bubbles: true }));
    });
    title.addEventListener("input", syncTitle);
    category.addEventListener("change", () => {
      manualCategory = true;
      syncTitle();
    });
    function syncDate() {
      form.querySelector("[data-plan-date-label]").textContent = date.value ? displayDate(date.value, {weekday:"short",day:"numeric",month:"short"}) : "";
    }
    date.addEventListener("input", syncDate);
    syncDate();
    form.addEventListener("invalid", event => {
      const details = event.target.closest("details");
      if (details) details.open = true;
    }, true);
    $("#modalBody").scrollTop = 0;
    fitEntrySheet();
  }

  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-theme-set]"); if (t) { setTheme(t.dataset.themeSet); return; }
    if (e.target.closest("[data-night-toggle]")) { setTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark"); toast("Night mode: " + (themeChoice() === "dark" ? "On" : "Off")); }
  });

  /* Day map — OpenStreetMap + Leaflet, loaded only when opened (v4.36.0) */
  const planMapKey = "mytrip_plan_map_v1";
  const geoCacheKey = "mytrip_geo_cache_v1";
  function planMapOpen() { try { return localStorage.getItem(planMapKey) === "1"; } catch { return false; } }
  function planMapPoints(items) {
    return items.filter((item) => String(item.place || item.title || "").trim()).slice(0, 25);
  }
  const planTravelModeKey = "mytrip_plan_travel_mode_v1";
  const planTravelModes = ["driving", "walking", "bicycling", "transit"];
  function planTravelMode() { try { const value = localStorage.getItem(planTravelModeKey); return planTravelModes.includes(value) ? value : "driving"; } catch { return "driving"; } }
  function planDirectionsAction(items) {
    if (!state.planDayFilter) return "";
    const stops = planMapPoints(items).map((item) => String(item.place || item.title || "").trim()).filter(Boolean);
    if (stops.length < 2) return "";
    const selected = stops.slice(0, 10), mode = planTravelMode();
    const params = ["api=1", "origin=" + encodeURIComponent(selected[0]), "destination=" + encodeURIComponent(selected[selected.length - 1]), "travelmode=" + mode];
    if (selected.length > 2) params.push("waypoints=" + encodeURIComponent(selected.slice(1, -1).join("|")));
    const url = "https://www.google.com/maps/dir/?" + params.join("&");
    const modes = [["driving", "Drive", "🚗"], ["walking", "Walk", "🚶"], ["bicycling", "Cycle", "🚲"], ["transit", "Transit", "🚌"]];
    return `<span class="plan-route-tools"><span class="plan-route-modes" role="group" aria-label="Route travel mode">${modes.map(([value, label, icon]) => `<button type="button" class="plan-route-mode${mode === value ? " active" : ""}" data-route-mode="${value}" aria-pressed="${mode === value}">${icon} <span>${label}</span></button>`).join("")}</span><a class="plan-tool plan-directions-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer" title="Open this day's stops in Google Maps using the selected travel mode">↗ ${stops.length > 10 ? "Route · first 10 stops" : "Open route"}</a></span>`;
  }
  function planMapSlot(items) {
    const pts = planMapPoints(items);
    const label = state.planDayFilter ? displayDate(state.planDayFilter, { weekday: "short", day: "numeric", month: "short" }) : "All days";
    return `<section class="plan-map-panel"><div class="plan-map-head"><b>Map · ${esc(label)}</b><small id="planMapStatus">${pts.length ? `${pts.length} stop${pts.length > 1 ? "s" : ""}` : "Add a place to a plan to see it here"}</small></div><div id="planMap" class="plan-map"></div><small class="plan-map-credit">Map © OpenStreetMap contributors</small></section>`;
  }
  let leafletPromise = null;
  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (leafletPromise) return leafletPromise;
    leafletPromise = new Promise((resolve, reject) => {
      const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"; document.head.appendChild(css);
      const s = document.createElement("script"); s.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"; s.async = true;
      s.onload = () => resolve(window.L); s.onerror = () => { leafletPromise = null; reject(new Error("Map could not load. Check the internet connection.")); };
      document.head.appendChild(s);
    });
    return leafletPromise;
  }
  function geoCache() { try { return JSON.parse(localStorage.getItem(geoCacheKey) || "{}"); } catch { return {}; } }
  function saveGeoCache(cache) { try { const keys = Object.keys(cache); if (keys.length > 400) keys.slice(0, keys.length - 400).forEach((k) => delete cache[k]); localStorage.setItem(geoCacheKey, JSON.stringify(cache)); } catch {} }
  let geoQueue = Promise.resolve();
  function geocode(query) {
    const key = query.toLowerCase().trim();
    const cache = geoCache();
    if (Object.prototype.hasOwnProperty.call(cache, key)) return Promise.resolve(cache[key]);
    geoQueue = geoQueue.then(() => new Promise((r) => setTimeout(r, 1100))).then(async () => {
      const c = geoCache(); if (Object.prototype.hasOwnProperty.call(c, key)) return c[key];
      try {
        const res = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&accept-language=en&q=${encodeURIComponent(query)}`, { headers: { Accept: "application/json" } });
        const list = res.ok ? await res.json() : [];
        const hit = list && list[0] ? [Number(list[0].lat), Number(list[0].lon)] : null;
        c[key] = hit; saveGeoCache(c); return hit;
      } catch { return undefined; }
    });
    return geoQueue;
  }
  let planMapInstance = null; let planMapRun = 0;
  async function initPlanMap() {
    const el = $("#planMap"); if (!el) return;
    const run = ++planMapRun;
    const all = sortedPlans();
    const items = planMapPoints(state.planDayFilter ? all.filter((i) => i.date === state.planDayFilter) : all);
    const status = $("#planMapStatus");
    if (points.length > 25) points.length = 25;
    let L;
    try { L = await loadLeaflet(); } catch (error) { if (status) status.textContent = error.message; return; }
    if (run !== planMapRun || !document.body.contains(el)) return;
    if (planMapInstance) { try { planMapInstance.remove(); } catch {} }
    const map = L.map(el, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
    planMapInstance = map;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, subdomains: "abc" }).addTo(map);
    const dest = String((state.data.trip && state.data.trip.destination) || "").trim();
    const home = dest ? await geocode(dest) : null;
    if (run !== planMapRun) return;
    map.setView(home || [20.59, 78.96], home ? 11 : 4);
    const layer = L.layerGroup().addTo(map); const line = [];
    let found = 0;
    for (let n = 0; n < items.length; n++) {
      const item = items[n];
      const place = String(item.place || item.title || "").trim();
      const query = dest && !place.toLowerCase().includes(dest.toLowerCase()) ? `${place}, ${dest}` : place;
      if (status) status.textContent = `Finding places… ${n + 1}/${items.length}`;
      let pt = await geocode(query);
      if (!pt && query !== place) pt = await geocode(place);
      if (run !== planMapRun) return;
      if (!pt) continue;
      found++; line.push(pt);
      const done = String(item.status || "").toLowerCase() === "done" || item.done === true || item.done === "true";
      const icon = L.divIcon({ className: "plan-pin-wrap", html: `<span class="plan-pin${done ? " done" : ""}">${n + 1}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
      const dirs = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}`;
      L.marker(pt, { icon }).addTo(layer).bindPopup(`<b>${esc(item.title || place)}</b><br><small>${esc([displayDate(item.date, { day: "numeric", month: "short" }), item.time].filter(Boolean).join(" · "))}</small><br><a href="${dirs}" target="_blank" rel="noopener">Directions ↗</a>`);
    }
    if (line.length > 1) L.polyline(line, { color: "#0F6E6A", weight: 3, opacity: .6, dashArray: "6 6" }).addTo(layer);
    if (line.length) map.fitBounds(L.latLngBounds(line).pad(0.25), { maxZoom: 15 });
    if (status) status.textContent = items.length ? `${found} of ${items.length} stop${items.length > 1 ? "s" : ""} on map${found < items.length ? " · add a clearer place name for the rest" : ""}` : "Add a place to a plan to see it here";
    setTimeout(() => { try { map.invalidateSize(); } catch {} }, 120);
  }
  document.addEventListener("click", (event) => {
    if (!event.target.closest("[data-plan-map]")) return;
    try { localStorage.setItem(planMapKey, planMapOpen() ? "0" : "1"); } catch {}
    render();
  });


  let placesMapInstance = null; let placesMapRun = 0;
  async function initPlacesMap() {
    const el = $("#placesMap"); if (!el) return;
    const run = ++placesMapRun, status = $("#placesMapStatus");
    const destination = String(state.data.trip.destination || state.data.trip.name || "").trim();
    const points = [];
    const seen = new Set();
    (state.data.places || []).forEach((place) => {
      const name = String(place.name || "").trim(), area = String(place.area || "").trim();
      const query = [name, area, destination].filter(Boolean).join(", ");
      const key = query.toLowerCase();
      if (name && !seen.has(key)) { seen.add(key); points.push({ kind: "saved", title: name, detail: [area, place.category, place.plannedDay].filter(Boolean).join(" · "), query }); }
    });
    (sortedPlans() || []).forEach((item) => {
      const name = String(item.place || "").trim();
      const query = [name, destination].filter(Boolean).join(", ");
      const key = query.toLowerCase();
      if (name && !seen.has(key)) { seen.add(key); points.push({ kind: "plan", title: String(item.title || name), detail: [displayDate(item.date, { day: "numeric", month: "short" }), item.time, name].filter(Boolean).join(" · "), query }); }
    });
    let L;
    try { L = await loadLeaflet(); } catch (error) { if (status) status.textContent = error.message; return; }
    if (run !== placesMapRun || !document.body.contains(el)) return;
    if (placesMapInstance) { try { placesMapInstance.remove(); } catch {} }
    const map = L.map(el, { zoomControl: true, attributionControl: false, scrollWheelZoom: false });
    placesMapInstance = map;
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, subdomains: "abc" }).addTo(map);
    const home = destination ? await geocode(destination) : null;
    if (run !== placesMapRun) return;
    map.setView(home || [20.59, 78.96], home ? 10 : 4);
    const layer = L.layerGroup().addTo(map), bounds = [];
    let found = 0;
    for (let n = 0; n < points.length; n++) {
      const point = points[n];
      if (status) status.textContent = `Locating stops… ${n + 1}/${points.length}`;
      let coordinates = await geocode(point.query);
      if (!coordinates && point.query !== point.title) coordinates = await geocode([point.title, destination].filter(Boolean).join(", "));
      if (run !== placesMapRun) return;
      if (!coordinates) continue;
      found++; bounds.push(coordinates);
      const icon = L.divIcon({ className: "places-pin-wrap", html: `<span class="places-pin ${point.kind}"><b>${n + 1}</b></span>`, iconSize: [30, 30], iconAnchor: [15, 15] });
      const directions = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(point.query)}`;
      L.marker(coordinates, { icon }).addTo(layer).bindPopup(`<b>${esc(point.title)}</b><br><small>${esc(point.detail || point.query)}</small><br><a href="${directions}" target="_blank" rel="noopener noreferrer">Directions ↗</a>`);
    }
    if (bounds.length) map.fitBounds(L.latLngBounds(bounds).pad(.22), { maxZoom: 14 });
    if (status) status.textContent = points.length ? `${found} of ${points.length} stops mapped${found < points.length ? " · refine any unclear place names" : ""}${(state.data.places || []).length + (sortedPlans() || []).length > 25 ? " · showing first 25" : ""}` : "Add saved places or itinerary stops to populate this map";
    setTimeout(() => { try { map.invalidateSize(); } catch {} }, 120);
  }

  /* Spending by category (v4.37.0) */
  const SPEND_COLORS = ["#0F6E6A", "#E0A526", "#4B3F99", "#C4553F", "#2F7FB8", "#7A8C84", "#B0548A", "#9AA1AB"];
  function renderSpendChart(total, budget) {
    if (!total) return "";
    const map = new Map();
    state.data.expenses.forEach((e) => { const k = String(e.category || "Other").trim() || "Other"; map.set(k, (map.get(k) || 0) + Number(e.amount || 0)); });
    let cats = [...map.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    if (cats.length > 7) { const rest = cats.slice(6).reduce((s, [, v]) => s + v, 0); cats = [...cats.slice(0, 6), ["Other", rest]]; }
    let acc = 0;
    const stops = cats.map(([, v], i) => { const from = acc / total * 100; acc += v; return `${SPEND_COLORS[i % SPEND_COLORS.length]} ${from.toFixed(2)}% ${(acc / total * 100).toFixed(2)}%`; }).join(",");
    const used = budget ? Math.round(total / budget * 100) : 0;
    const legend = cats.map(([k, v], i) => `<li><i style="background:${SPEND_COLORS[i % SPEND_COLORS.length]}"></i><span>${esc(k)}</span><b>${money.format(Math.round(v))}</b><small>${Math.round(v / total * 100)}%</small></li>`).join("");
    return `<section class="spend-chart"><div class="spend-ring" style="background:conic-gradient(${stops})"><div><b>${budget ? used + "%" : money.format(Math.round(total))}</b><small>${budget ? "OF BUDGET" : "SPENT"}</small></div></div><div class="spend-legend"><span class="kicker">WHERE THE MONEY WENT</span><ul>${legend}</ul></div>${spendByDay()}</section>`;
  }

  function spendByDay() {
    const m = new Map();
    state.data.expenses.forEach((e) => { const d = String(e.date || "").slice(0, 10); if (d) m.set(d, (m.get(d) || 0) + Number(e.amount || 0)); });
    const days = [...m.entries()].sort((a, b) => a[0] < b[0] ? -1 : 1).slice(-14);
    if (days.length < 2) return "";
    const max = Math.max(...days.map(([, v]) => v)) || 1; const top = days.reduce((a, b) => b[1] > a[1] ? b : a)[0];
    const bars = days.map(([d, v]) => `<li title="${esc(d)} · ${money.format(Math.round(v))}" class="${d === top ? "is-top" : ""}"><i style="height:${Math.max(6, Math.round(v / max * 100))}%"></i><small>${esc(d.slice(8, 10))}</small></li>`).join("");
    return `<div class="spend-days"><span class="kicker">LAST ${days.length} SPENDING DAYS · avg ${money.format(Math.round(days.reduce((s, [, v]) => s + v, 0) / days.length))}</span><ul>${bars}</ul></div>`;
  }
  /* Paste & Import: on-device text reader for itinerary and expense rows. */
  function textImportStrip(preferred = "auto") {
    return `<section class="text-import-strip"><span class="text-import-icon">▤</span><div><b>Have plans or expenses in WhatsApp, email or Notes?</b><p>Paste the text, review what MyTrip reads, then save the selected rows to Google Sheets.</p></div><button type="button" data-text-import="${esc(preferred)}">Paste &amp; import</button></section>`;
  }

  function importDefaultPayer() {
    const people = visibleTripMembers().map((member) => String(member.name || "").trim()).filter(Boolean);
    const current = String(state.currentUser || "").trim();
    return people.find((name) => name.toLowerCase() === current.toLowerCase()) || (current && !/^traveller$/i.test(current) ? current : "") || people[0] || "Traveller";
  }

  function validImportDate(year, month, day) {
    const d = new Date(Number(year), Number(month) - 1, Number(day), 12);
    if (d.getFullYear() !== Number(year) || d.getMonth() !== Number(month) - 1 || d.getDate() !== Number(day)) return "";
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }

  function parseImportDateValue(text) {
    const value = String(text || "").trim();
    let match = value.match(/\b(20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/);
    if (match) return validImportDate(match[1], match[2], match[3]);
    match = value.match(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](20\d{2}|\d{2})\b/);
    if (match) return validImportDate(match[3].length === 2 ? 2000 + Number(match[3]) : match[3], match[2], match[1]);
    match = value.match(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(20\d{2}|\d{2}))?\b/i);
    if (match) {
      const month = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(match[2].slice(0, 3).toLowerCase()) + 1;
      const year = match[3] ? (match[3].length === 2 ? 2000 + Number(match[3]) : Number(match[3])) : Number(String(state.data.trip.startDate || new Date().getFullYear()).slice(0, 4));
      return validImportDate(year, month, match[1]);
    }
    match = value.match(/\bday\s*(\d{1,3})\b/i);
    if (match) return tripDates()[Number(match[1]) - 1] || "";
    match = value.match(/\b(today|tomorrow)\b/i);
    if (match) { const d = new Date(); if (/tomorrow/i.test(match[1])) d.setDate(d.getDate() + 1); return validImportDate(d.getFullYear(), d.getMonth() + 1, d.getDate()); }
    match = value.match(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i);
    if (match) {
      const weekday = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(match[1].slice(0, 3).toLowerCase());
      return tripDates().find((date) => new Date(`${date}T12:00:00`).getDay() === weekday) || "";
    }
    return "";
  }

  function parseImportTimeValue(text) {
    const value = String(text || "");
    let match = value.match(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i);
    if (match) { let hour = Number(match[1]) % 12; if (/pm/i.test(match[3])) hour += 12; return `${String(hour).padStart(2, "0")}:${match[2] || "00"}`; }
    match = value.match(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/);
    return match ? `${String(match[1]).padStart(2, "0")}:${match[2]}` : "";
  }

  function importAmountInfo(text) {
    const value = String(text || "");
    const patterns = [
      /(?:₹|\bINR\b|\bRs\.?)(?:\s*)?([\d,]+(?:\.\d{1,2})?)/i,
      /\b(?:amount|cost|expense)\s*[:=-]?\s*([\d,]+(?:\.\d{1,2})?)/i,
      /\b([\d,]+(?:\.\d{1,2})?)\s+(?=paid\s+by\b)/i,
      /(?:^|[|\t,;–—-]\s*)([\d,]+(?:\.\d{1,2})?)\s*(?:\/-|only)?\s*$/i
    ];
    for (const pattern of patterns) {
      const match = value.match(pattern); const amount = match ? Number(String(match[1]).replace(/,/g, "")) : 0;
      if (Number.isFinite(amount) && amount > 0) return { amount, matched: match[0], number: match[1] };
    }
    return { amount: 0, matched: "", number: "" };
  }

  function expenseCategoryFromText(text) {
    const value = String(text || "").toLowerCase();
    if (/taxi|cab|auto|rickshaw|metro|uber|ola|parking|toll|fuel|petrol|diesel|local\s*travel/.test(value)) return "Local travel";
    if (/flight|airfare|train|rail|bus|ferry|cruise|ticket\s*fare/.test(value)) return "Travel";
    if (/hotel|hostel|resort|stay|room|accommodation|lodg/.test(value)) return "Stay";
    if (/breakfast|lunch|dinner|meal|food|restaurant|cafe|tea|coffee|snack|drink/.test(value)) return "Food";
    if (/activity|entry|entrance|museum|tour|guide|show|ride|boating|temple\s*ticket/.test(value)) return "Activities";
    if (/shop|souvenir|gift|purchase|market/.test(value)) return "Shopping";
    return "Other";
  }

  function importPayerFromText(text, parts = []) {
    const people = visibleTripMembers().map((member) => String(member.name || "").trim()).filter(Boolean);
    const value = String(text || "");
    const explicit = value.match(/\bpaid\s+by\s+([^|,;₹]+?)(?=\s+(?:₹|INR\b|Rs\.?|on\s+\d)|$)/i);
    const candidate = explicit ? explicit[1].trim() : "";
    const exactPart = parts.find((part) => people.some((name) => name.toLowerCase() === part.toLowerCase()));
    const known = people.find((name) => (candidate && name.toLowerCase() === candidate.toLowerCase()) || new RegExp(`(^|\\W)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=\\W|$)`, "i").test(value));
    return known || exactPart || candidate || importDefaultPayer();
  }

  function cleanImportLine(text) {
    return String(text || "").replace(/^\s*(?:[-*•▪◦]+|\d{1,3}[.)])\s*/, "").replace(/\s+/g, " ").trim();
  }

  function stripImportDecorations(text, amountInfo) {
    let value = cleanImportLine(text);
    value = value
      .replace(/\b(20\d{2})[-\/.](\d{1,2})[-\/.](\d{1,2})\b/g, " ")
      .replace(/\b(\d{1,2})[-\/.](\d{1,2})[-\/.](20\d{2}|\d{2})\b/g, " ")
      .replace(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s*,?\s*(?:20\d{2}|\d{2}))?\b/ig, " ")
      .replace(/\bday\s*\d{1,3}\b/ig, " ")
      .replace(/\b(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/ig, " ")
      .replace(/\b(?:today|tomorrow)\b/ig, " ")
      .replace(/\b\d{1,2}(?:[:.]\d{2})?\s*(?:am|pm)\b/ig, " ")
      .replace(/\b(?:[01]?\d|2[0-3])[:.]\d{2}\b/g, " ")
      .replace(/\bpaid\s+by\s+[^|,;₹]+?(?=\s+(?:₹|INR\b|Rs\.?|on\s+\d)|$)/ig, " ");
    if (amountInfo && amountInfo.matched) value = value.replace(amountInfo.matched, " ");
    return value.replace(/^[\s|,;:–—-]+|[\s|,;:–—-]+$/g, "").replace(/\s{2,}/g, " ").trim();
  }

  function isImportHeading(text) {
    const value = cleanImportLine(text).replace(/:$/, "").trim();
    if (/^(itinerary|schedule|travel plan|day[- ]?by[- ]?day)$/i.test(value)) return "itinerary";
    if (/^(expenses?|payments?|spending|costs?)$/i.test(value)) return "expenses";
    return "";
  }

  function parseImportedExpense(raw, fallbackDate) {
    const line = cleanImportLine(raw), parts = line.split(/\s*(?:\||\t)\s*/).map((part) => part.trim()).filter(Boolean);
    const amountInfo = importAmountInfo(line);
    let label = "", category = "", paidBy = "", date = "";
    if (parts.length > 1) {
      const categories = ["Food", "Stay", "Cab / fuel / toll", "Train", "Flight", "Train / flight", "Travel", "Local travel", "Activities", "Shopping", "Other"];
      const people = visibleTripMembers().map((member) => String(member.name || "").trim()).filter(Boolean);
      const leftovers = [];
      parts.forEach((part) => {
        const foundDate = parseImportDateValue(part);
        const foundCategory = categories.find((name) => name.toLowerCase() === part.toLowerCase());
        const foundPayer = people.find((name) => name.toLowerCase() === part.toLowerCase());
        if (!date && foundDate) date = foundDate;
        else if (!category && foundCategory) category = foundCategory;
        else if (!paidBy && foundPayer) paidBy = foundPayer;
        else if (!(importAmountInfo(part).amount > 0)) leftovers.push(part);
      });
      label = leftovers[0] || "";
    }
    date = date || parseImportDateValue(line) || fallbackDate || mtDefaultDate();
    category = category || expenseCategoryFromText(line);
    paidBy = paidBy || importPayerFromText(line, parts);
    label = label || stripImportDecorations(line, amountInfo).replace(/\b(?:Food|Stay|Travel|Local travel|Activities|Shopping|Other)\b\s*[:|-]?/i, "").trim();
    if (!label) label = category === "Other" ? "Expense" : category;
    return { date, label: label.slice(0, 180), category, paidBy, amount: amountInfo.amount };
  }

  function parseImportedPlan(raw, fallbackDate) {
    const line = cleanImportLine(raw), parts = line.split(/\s*(?:\||\t)\s*/).map((part) => part.trim()).filter(Boolean);
    let date = "", time = "", title = "", place = "", notes = "", category = "", cost = "";
    if (parts.length > 1) {
      const leftovers = [];
      parts.forEach((part) => {
        const foundDate = parseImportDateValue(part), foundTime = parseImportTimeValue(part);
        const foundCategory = planCategories.find((name) => name.toLowerCase() === part.toLowerCase());
        const amountInfo = importAmountInfo(part);
        if (!date && foundDate) date = foundDate;
        else if (!time && foundTime && /^(?:\d{1,2}(?::|\.)?\d{0,2}\s*(?:am|pm)?|[01]?\d|2[0-3])$/i.test(part)) time = foundTime;
        else if (!category && foundCategory) category = foundCategory;
        else if (!cost && amountInfo.amount > 0) cost = amountInfo.amount;
        else leftovers.push(part);
      });
      [title, place, ...notes] = leftovers;
      notes = notes.join(" · ");
    }
    const quick = parseQuickPlan(line);
    date = date || parseImportDateValue(line) || fallbackDate || quick.date;
    time = time || quick.time;
    title = title || quick.title;
    place = place || quick.place;
    category = category || quick.category || "";
    return { date, time, title: String(title || "").slice(0, 180), place: String(place || "").slice(0, 240), notes: String(notes || "").slice(0, 1000), category, status: "", bookingRef: "", cost };
  }

  function importLooksLikeExpense(text) {
    return importAmountInfo(text).amount > 0 && /(?:₹|\bINR\b|\bRs\.?|\bpaid\s+by\b|\bamount\b|\bcost\b|\bexpense\b|[|\t])/i.test(String(text || ""));
  }

  function isImportDuplicate(kind, record) {
    if (kind === "expenses") return state.data.expenses.some((item) => String(item.date) === String(record.date) && Number(item.amount) === Number(record.amount) && String(item.label || "").trim().toLowerCase() === String(record.label || "").trim().toLowerCase());
    return state.data.itinerary.some((item) => String(item.date) === String(record.date) && String(item.time || "") === String(record.time || "") && String(item.title || "").trim().toLowerCase() === String(record.title || "").trim().toLowerCase());
  }

  function parseTextImport(text, mode = "auto") {
    let lines = String(text || "").replace(/\r/g, "").split("\n").map((line) => line.trim()).filter(Boolean);
    if (lines.length === 1 && (lines[0].match(/;/g) || []).length > 0) lines = lines[0].split(/\s*;\s*/).filter(Boolean);
    lines = lines.slice(0, 100);
    let section = mode === "auto" ? "" : mode, contextDate = state.data.trip.startDate || mtDefaultDate();
    const items = [];
    lines.forEach((raw, index) => {
      const clean = cleanImportLine(raw), headingType = isImportHeading(clean);
      if (headingType) { if (mode === "auto") section = headingType; return; }
      const dateOnly = parseImportDateValue(clean);
      if (dateOnly && /^(?:day\s*\d{1,3}|(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*,?\s*)?(?:\d{1,2}(?:st|nd|rd|th)?[\s\/.-]+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2})[a-z]*[\s\/.-]*(?:20\d{2}|\d{2})?$|^day\s*\d{1,3}$/i.test(clean)) { contextDate = dateOnly; return; }
      const kind = mode === "auto" ? (section || (importLooksLikeExpense(clean) ? "expenses" : "itinerary")) : mode;
      const record = kind === "expenses" ? parseImportedExpense(clean, contextDate) : parseImportedPlan(clean, contextDate);
      const valid = kind === "expenses" ? record.amount > 0 && Boolean(record.label && record.date) : Boolean(record.title && record.date);
      const allowed = kind === "expenses" ? canAdd("expense") : canAdd("plan");
      const duplicate = valid && isImportDuplicate(kind, record);
      items.push({ index, raw: clean, kind, record, valid, allowed, duplicate });
    });
    return items;
  }

  function importModeOptions(selected) {
    return [["auto", "Auto-detect itinerary and expenses"], ["itinerary", "Itinerary only"], ["expenses", "Expenses only"]].map(([value, label]) => `<option value="${value}" ${selected === value ? "selected" : ""}>${label}</option>`).join("");
  }

  function openTextImport(preferred = "auto", preservedText = "") {
    const selected = ["itinerary", "expenses"].includes(preferred) ? preferred : "auto";
    const example = selected === "expenses" ? "26/09/2026 | Dinner | Food | Sarada | ₹1,250\nTaxi to hotel ₹480 paid by Sidharth" : selected === "itinerary" ? "Day 1 | 8:30 AM | Breakfast | Hotel restaurant\nDay 1 | 10:00 AM | Museum visit | City Palace" : "ITINERARY\nDay 1 | 10:00 AM | Museum visit | City Palace\n\nEXPENSES\n26/09/2026 | Dinner | Food | Sarada | ₹1,250";
    showModal("Paste & import", `<form class="modal-form text-import-form" id="textImportForm"><div class="security-note text-import-note"><i>▤</i><p><b>Paste from WhatsApp, email, Notes or a document.</b> Text is read on this device. Nothing is saved until you review and confirm the rows.</p></div><label>What does the text contain?<select name="mode">${importModeOptions(selected)}</select></label><label>Paste text<textarea name="source" rows="10" maxlength="30000" placeholder="${esc(example)}" required>${esc(preservedText)}</textarea></label><div class="text-import-examples"><b>Easy formats</b><span><strong>Plan:</strong> Day 2 | 9:30 AM | Boat ride | Poovar</span><span><strong>Expense:</strong> 27/09/2026 | Lunch | Food | Sarada | ₹850</span><small>One item per line works best. Dates such as Day 1, 27/09/2026 or 27 Sep 2026 are understood.</small></div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Read &amp; review</button></div></form>`);
    const form = $("#textImportForm");
    form.addEventListener("submit", (event) => { event.preventDefault(); const values = Object.fromEntries(new FormData(form).entries()); const items = parseTextImport(values.source, values.mode); showTextImportPreview(values.source, values.mode, items); });
    $("[data-cancel]").addEventListener("click", closeModal);
    setTimeout(() => form.elements.source.focus(), 80);
  }

  function textImportPreviewRow(item, previewIndex) {
    const disabled = !item.valid || !item.allowed;
    const checked = !disabled && !item.duplicate ? "checked" : "";
    const status = !item.allowed ? "Not allowed for this account" : !item.valid ? (item.kind === "expenses" ? "Amount not recognised" : "Plan title or date not recognised") : item.duplicate ? "Possible duplicate — left unticked" : "Ready to import";
    const common = `<label class="import-pick"><input type="checkbox" data-import-pick ${checked} ${disabled ? "disabled" : ""}><span>${item.kind === "expenses" ? "₹ EXPENSE" : "▦ ITINERARY"}</span></label><em class="import-status ${disabled ? "error" : item.duplicate ? "warn" : "ok"}">${esc(status)}</em><small class="import-source">${esc(item.raw)}</small>`;
    if (item.kind === "expenses") {
      const categories = ["Food", "Stay", "Cab / fuel / toll", "Train", "Flight", "Train / flight", "Travel", "Local travel", "Activities", "Shopping", "Other"];
      const payers = [...new Set([...visibleTripMembers().map((member) => member.name), item.record.paidBy, importDefaultPayer()].filter(Boolean))];
      return `<article class="text-import-row expense" data-import-row data-import-kind="expenses" data-import-index="${previewIndex}"><header>${common}</header><div class="text-import-fields"><label>Date<input data-import-field="date" type="date" value="${esc(item.record.date)}" required></label><label class="wide">Description<input data-import-field="label" value="${esc(item.record.label)}" maxlength="180" required></label><label>Category<select data-import-field="category">${categories.map((value) => `<option ${value === item.record.category ? "selected" : ""}>${value}</option>`).join("")}</select></label><label>Paid by<select data-import-field="paidBy">${payers.map((value) => `<option ${value === item.record.paidBy ? "selected" : ""}>${esc(value)}</option>`).join("")}</select></label><label>Amount (₹)<input data-import-field="amount" type="number" min="0.01" step="0.01" value="${esc(item.record.amount || "")}" required></label></div></article>`;
    }
    return `<article class="text-import-row plan" data-import-row data-import-kind="itinerary" data-import-index="${previewIndex}"><header>${common}</header><div class="text-import-fields"><label>Date<input data-import-field="date" type="date" min="${esc(state.data.trip.startDate || "")}" max="${esc(state.data.trip.endDate || "")}" value="${esc(item.record.date)}" required></label><label>Time<input data-import-field="time" type="time" value="${esc(item.record.time)}"></label><label class="wide">Plan title<input data-import-field="title" value="${esc(item.record.title)}" maxlength="180" required></label><label class="wide">Place<input data-import-field="place" value="${esc(item.record.place)}" maxlength="240"></label></div></article>`;
  }

  function showTextImportPreview(source, mode, items) {
    const usable = items.filter((item) => item.valid && item.allowed).length;
    const itineraryCount = items.filter((item) => item.kind === "itinerary" && item.valid).length;
    const expenseCount = items.filter((item) => item.kind === "expenses" && item.valid).length;
    $("#modalTitle").textContent = "Review imported rows";
    $("#modalBody").innerHTML = `<form class="modal-form text-import-review" id="textImportReview"><div class="text-import-summary"><span><b>${itineraryCount}</b><small>ITINERARY</small></span><span><b>${expenseCount}</b><small>EXPENSES</small></span><span><b>${items.filter((item) => item.duplicate).length}</b><small>POSSIBLE DUPLICATES</small></span></div><p class="form-help">Check every field. Untick anything you do not want. Possible duplicates are unticked automatically.</p><div class="text-import-rows">${items.map(textImportPreviewRow).join("") || `<div class="text-import-empty"><b>No rows recognised</b><p>Use one item per line and include an amount for every expense.</p></div>`}</div><div class="form-actions"><button type="button" data-import-back>← Edit pasted text</button><button type="submit" ${usable ? "" : "disabled"}>Import selected rows</button></div></form>`;
    const form = $("#textImportReview");
    form.addEventListener("submit", (event) => { event.preventDefault(); saveTextImport(form, items); });
    $("[data-import-back]").addEventListener("click", () => openTextImport(mode, source));
  }

  function collectTextImportRecords(form, items) {
    const records = [];
    form.querySelectorAll("[data-import-row]").forEach((row) => {
      const pick = row.querySelector("[data-import-pick]"); if (!pick || !pick.checked) return;
      const item = items[Number(row.dataset.importIndex)]; if (!item || !item.valid || !item.allowed) return;
      const value = (name) => String((row.querySelector(`[data-import-field="${name}"]`) || {}).value || "").trim();
      if (row.dataset.importKind === "expenses") {
        const amount = Number(value("amount")); if (!(amount > 0) || !value("date") || !value("label")) return;
        records.push({ kind: "expenses", raw: item.raw, record: { id: uid(), date: value("date"), label: value("label"), category: value("category") || "Other", paidBy: value("paidBy") || importDefaultPayer(), amount, createdBy: state.currentUser } });
      } else {
        if (!value("date") || !value("title")) return;
        records.push({ kind: "itinerary", raw: item.raw, record: { id: uid(), date: value("date"), time: value("time"), title: value("title"), place: value("place"), notes: item.record.notes || "", category: item.record.category || "", status: "", bookingRef: "", cost: item.record.cost || "", sortOrder: 0, createdBy: state.currentUser } });
      }
    });
    const nextByDate = new Map();
    records.filter((item) => item.kind === "itinerary").forEach((item) => { const date = item.record.date; const next = nextByDate.has(date) ? nextByDate.get(date) + 10 : nextPlanSortOrder(date); nextByDate.set(date, next); item.record.sortOrder = next; });
    return records;
  }

  async function saveTextImport(form, items) {
    const records = collectTextImportRecords(form, items);
    if (!records.length) return toast("Select at least one complete row to import", true);
    const button = form.querySelector('button[type="submit"]'); button.disabled = true; button.textContent = `Importing 0 of ${records.length}…`;
    const succeeded = [], failed = [], waiting = []; let cursor = 0, completed = 0;
    const worker = async () => {
      while (cursor < records.length) {
        const item = records[cursor++];
        try {
          if (item.kind === "expenses") prepareImportedFamilyExpense(item.record);
          const result = state.demoMode ? {} : await api(item.kind === "expenses" ? "addExpense" : "addPlan", authPayload({ record: item.record }));
          if (result?.queued) waiting.push(item); else succeeded.push(item);
        } catch (error) { failed.push({ ...item, error: error && error.message ? error.message : "Could not save" }); }
        completed += 1; button.textContent = `Importing ${completed} of ${records.length}…`;
      }
    };
    await Promise.all(Array.from({ length: Math.min(2, records.length) }, worker));
    succeeded.forEach((item) => state.data[item.kind].push(item.record));
    hydrateShell(); updatePrintArea();
    if (failed.length) {
      render();
      showModal("Import partly completed", `<div class="modal-form"><div class="security-note danger-note"><i>!</i><p><b>${succeeded.length} saved · ${failed.length} not saved.</b> The failed lines are listed below. You can copy them and try again.</p></div><ul class="text-import-failures">${failed.map((item) => `<li><b>${esc(item.raw)}</b><small>${esc(item.error)}</small></li>`).join("")}</ul><div class="form-actions"><button type="button" data-cancel>Close</button></div></div>`); $("[data-cancel]").addEventListener("click", closeModal);
      return toast(`${succeeded.length} rows imported; ${failed.length} need attention`, true);
    }
    closeModal(); render();
    if (waiting.length) return toast(`${succeeded.length} saved · ${waiting.length} waiting to sync on this device`);
    const planCount = succeeded.filter((item) => item.kind === "itinerary").length, expenseCount = succeeded.length - planCount;
    toast(`${succeeded.length} rows saved to Google Sheets${planCount && expenseCount ? ` · ${planCount} itinerary · ${expenseCount} expenses` : ""}`);
  }

  /* Quick add: "Wed 10am backwater cruise at Poovar" (v4.37.0) */
  function quickAddBar() {
    return `<form class="quick-add" data-quick-add><span class="quick-add-ico">＋</span><input name="q" autocomplete="off" placeholder="Quick add: Wed 10am backwater cruise at Poovar" aria-label="Quick add a plan"><button type="submit">Add</button><small class="quick-add-hint" id="quickAddHint">Type a day, time and what. Paste several lines to add many.</small></form>`;
  }
  function tripDates() {
    const t = state.data.trip; const out = [];
    const s = new Date(`${t.startDate}T12:00:00`), e = new Date(`${t.endDate || t.startDate}T12:00:00`);
    if (isNaN(s)) return out;
    for (let d = new Date(s); d <= e && out.length < 120; d.setDate(d.getDate() + 1)) out.push(d.toISOString().slice(0, 10));
    return out;
  }
  function parseQuickPlan(text) {
    let s = " " + String(text || "").replace(/\s+/g, " ").trim() + " ";
    const dates = tripDates();
    const fallback = state.planDayFilter || dates[0] || new Date().toISOString().slice(0, 10);
    let date = "", time = "";
    const take = (re, fn) => { const m = s.match(re); if (m) { const v = fn(m); if (v) { s = s.replace(m[0], " "); return v; } } return ""; };
    const iso = (d) => d.toISOString().slice(0, 10);
    time = take(/\b(\d{1,2})(?:[:.](\d{2}))?\s*(am|pm)\b/i, (m) => { let h = Number(m[1]) % 12; if (/pm/i.test(m[3])) h += 12; return `${String(h).padStart(2, "0")}:${m[2] || "00"}`; })
      || take(/\b([01]?\d|2[0-3])[:.]([0-5]\d)\b/, (m) => `${m[1].padStart(2, "0")}:${m[2]}`);
    date = take(/\b(\d{4})-(\d{2})-(\d{2})\b/, (m) => `${m[1]}-${m[2]}-${m[3]}`)
      || take(/\bday\s*(\d{1,2})\b/i, (m) => dates[Number(m[1]) - 1] || "")
      || take(/\b(today|tomorrow)\b/i, (m) => { const d = new Date(); if (/tomorrow/i.test(m[1])) d.setDate(d.getDate() + 1); return iso(d); })
      || take(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\/.-](jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\d{1,2})[a-z]*\.?(?:[\s\/.-](\d{4}|\d{2}(?![:.]\d)))?\b/i, (m) => {
          const months = "janfebmaraprmayjunjulaugsepoctnovdec"; const mon = isNaN(m[2]) ? months.indexOf(m[2].slice(0, 3).toLowerCase()) / 3 : Number(m[2]) - 1;
          if (mon < 0 || mon > 11) return ""; const y = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : Number((dates[0] || iso(new Date())).slice(0, 4));
          const d = new Date(y, mon, Number(m[1]), 12); return isNaN(d) ? "" : iso(d); })
      || take(/\b(sun|mon|tue|wed|thu|fri|sat)[a-z]*\b/i, (m) => { const w = "sunmontuewedthufrisat".indexOf(m[1].slice(0, 3).toLowerCase()) / 3; return dates.find((d) => new Date(`${d}T12:00:00`).getDay() === w) || ""; });
    s = s.replace(/\s+/g, " ").trim().replace(/^[-–·,:]+|[-–·,:]+$/g, "").trim();
    let place = "";
    const at = s.match(/^(.*\S)\s+(?:at|@|in)\s+(.+)$/i);
    if (at) { s = at[1]; place = at[2]; }
    const flight = s.match(/\b([A-Z0-9]{2})\s?(\d{2,4})\b/);
    let category = "";
    if (flight && /flight|pnr|dep|arr|→|->/i.test(text)) { category = "Travel"; if (!/flight/i.test(s)) s = `Flight ${flight[1]} ${flight[2]}`; }
    const title = s ? s.charAt(0).toUpperCase() + s.slice(1) : "";
    return { date: date || fallback, time, title, place, category };
  }
  async function submitQuickAdd(form) {
    const input = form.querySelector('input[name="q"]'); const btn = form.querySelector("button");
    const lines = String(input.value || "").split(/\n|;/).map((l) => l.trim()).filter(Boolean);
    const plans = lines.map(parseQuickPlan).filter((p) => p.title);
    if (!plans.length) return toast("Type what the plan is, e.g. Wed 10am backwater cruise", true);
    btn.disabled = true; btn.textContent = "Adding…";
    try {
      for (const p of plans) {
        const record = { id: uid(), date: p.date, time: p.time, title: p.title, place: p.place, notes: "", category: p.category, status: "", bookingRef: "", cost: "", sortOrder: nextPlanSortOrder(p.date), createdBy: state.currentUser };
        if (!state.demoMode) await api("addPlan", authPayload({ record }));
        state.data.itinerary.push(record);
      }
      toast(plans.length > 1 ? `${plans.length} plans added` : `Added · ${plans[0].title} on ${displayDate(plans[0].date, { weekday: "short", day: "numeric", month: "short" })}`);
      render();
    } catch (error) { toast(error.message, true); btn.disabled = false; btn.textContent = "Add"; }
  }
  document.addEventListener("submit", (event) => { const f = event.target.closest && event.target.closest("[data-quick-add]"); if (!f) return; event.preventDefault(); submitQuickAdd(f); });
  document.addEventListener("input", (event) => {
    const f = event.target.closest && event.target.closest("[data-quick-add]"); if (!f) return;
    const hint = $("#quickAddHint"); if (!hint) return;
    const v = event.target.value.trim(); if (!v) { hint.textContent = "Type a day, time and what. Paste several lines to add many."; return; }
    const p = parseQuickPlan(v.split(/\n|;/)[0]);
    hint.innerHTML = [`📅 ${esc(displayDate(p.date, { weekday: "short", day: "numeric", month: "short" }))}`, p.time ? `🕙 ${esc(p.time)}` : "", p.place ? `📍 ${esc(p.place)}` : "", p.title ? `<b>${esc(p.title)}</b>` : ""].filter(Boolean).map((x) => `<span>${x}</span>`).join("");
  });
  document.addEventListener("paste", (event) => {
    const input = event.target; if (!input.closest || !input.closest("[data-quick-add]")) return;
    const text = (event.clipboardData || window.clipboardData).getData("text");
    if (text && /\n/.test(text.trim())) { event.preventDefault(); input.value = text.trim().split(/\r?\n/).filter(Boolean).join("; "); input.dispatchEvent(new Event("input", { bubbles: true })); }
  });

  let lastCrashToast = 0;
  function reportCrash(reason) {
    try { console.error("MyTrip:", reason); } catch {}
    const now = Date.now(); if (now - lastCrashToast < 8000) return; lastCrashToast = now;
    try { toast(reason && reason.message ? reason.message : String(reason || ""), true); } catch {}
  }
  window.addEventListener("error", (event) => { if (event && event.target && event.target !== window) return; reportCrash(event.error || event.message); });
  window.addEventListener("unhandledrejection", (event) => { reportCrash(event.reason); });

  function render() {
    try { renderInner(); } catch (error) { reportCrash(error); try { $("#view").innerHTML = `<section class="crash-card"><h2>This screen didn't open</h2><p>Nothing is lost. Tap Try again, or open another tab.</p><button type="button" onclick="location.reload()">Try again</button></section>`; } catch {} }
  }
  function renderInner() {
    if (!state.data) { try { hideTabbar(); } catch (error) {} return; }
    responsiveRenderPending = false;
    updateTripHeaderCollage();
    const renderers = { overview: renderOverview, itinerary: renderItinerary, documents: renderDocuments, experiences: renderExperiences, photos: renderPhotos, places: renderPlaces, expenses: renderExpenses, people: renderPeople, checklist: renderChecklist, print: renderPrint, help: renderHelp };
    updateTripNotice();
    $("#view").innerHTML = (state.tab === "overview" ? greetingStrip() : "") + accessNotice() + renderers[state.tab]() + (state.tab === "overview" ? weatherSlot() + rateReminder() : "");
    maybeWelcome(); if (state.tab === "overview") loadWeather();
    if (state.tab === "itinerary" && planMapOpen()) { try { initPlanMap(); } catch (error) {} }
    if (state.tab === "places") { try { initPlacesMap(); } catch (error) {} }
    try { applyLineIcons(); } catch {} try { updateTabbar(); applyCompactNavigation(); } catch {}
    if (state.tab === "itinerary") { bindPlanColumnResizers(); bindPlanRowDragging(); }
    if (state.tab === "expenses") bindExpenseColumnResizers();
    const printMenu = $(".plan-print-menu");
    if (printMenu) printMenu.addEventListener("toggle", () => { state.printMenuOpen = printMenu.open; });
  }

  function handleViewClick(event) {
    const button = event.target.closest("button,[data-map]");
    if (!button || !$("#view").contains(button)) return;
    if(button.hasAttribute('data-stop-details')) return tripStopDetails(button.dataset.stopDetails);
    if (button.hasAttribute("data-ex-add-menu")) return openQuickAddSheet();
    if (button.dataset.safetyKind) return openSafetyReport(button.dataset.safetyKind, button.dataset.safetyId || "");
    if (button.dataset.moneyView) { state.expenseView = button.dataset.moneyView; return setTab("expenses"); }
    if (button.dataset.go) return setTab(button.dataset.go);
    if (button.hasAttribute("data-doc-upload")) return showDocumentUpload();
    if (button.dataset.docDownload) return downloadTripDocument(button.dataset.docDownload);
    if (button.dataset.docDelete) return deleteTripDocument(button.dataset.docDelete);
    if (button.dataset.routeMode && planTravelModes.includes(button.dataset.routeMode)) { try { localStorage.setItem(planTravelModeKey, button.dataset.routeMode); } catch {} return render(); }
    if (button.dataset.add) return showAddModal(button.dataset.add);
    if (button.dataset.print === "expenses" && !button.hasAttribute("data-xp-go")) { if (proLocked("personPrint")) state.printPerson = ""; return showExpensePrintSheet(); }
    if (button.dataset.print) { if (button.hasAttribute("data-xp-go")) closeModal(); return printReport(button.dataset.print); }
    if (button.dataset.map) return openMap(button.dataset.map);
    if (button.hasAttribute("data-invite")) return showInvite();
    if (button.hasAttribute("data-all-trips")) return showAllTrips();
    if (button.hasAttribute("data-my-trips")) return showMyTrips();
    if (button.hasAttribute("data-announcement")) return showTripAnnouncementSettings();
    if (button.hasAttribute("data-quick-expense-links")) return showQuickExpenseLinks();
    if (button.hasAttribute("data-security")) return showSecurity();
    if (button.hasAttribute("data-open-sticky")) return openStickyPanel();
    if (button.hasAttribute("data-open-quick-find")) return openQuickFind();
    if (button.dataset.textImport !== undefined) return openTextImport(button.dataset.textImport || "auto");
    if (button.hasAttribute("data-edit")) {
      showEditRecord(button.dataset.sheet, button.dataset.id);
      if (button.hasAttribute("data-edit-shares")) {
        const shares = $("#editRecordForm .quick-expense-share-disclosure");
        if (shares) {
          shares.open = true;
          requestAnimationFrame(() => shares.querySelector("summary")?.focus());
        }
      }
      return;
    }
    if (button.dataset.viewExpense) return showExpenseDetails(button.dataset.viewExpense);
    if (button.dataset.rowEditExpense) { state.expenseRowEditId = button.dataset.rowEditExpense; return render(); }
    if (button.dataset.movePlan) return movePlanRow(button.dataset.movePlan, Number(button.dataset.direction));
    if (button.hasAttribute("data-plan-view")) return togglePlanView();
    if (button.dataset.sortPlanTime !== undefined) return sortPlansByTime(button.dataset.sortPlanTime);
    if (button.dataset.planPay) return showPlanPayment(button.dataset.planPay);
    if (button.dataset.togglePlanDone) return togglePlanDone(button.dataset.togglePlanDone);
    if (button.dataset.experiencePhoto) { const item = state.data.experiences.find((e) => String(e.id) === String(button.dataset.experiencePhoto)); if (item && item.photoUrl) { showModal(item.place || "Trip photo", `<div class="trip-photo-view"><img src="${esc(item.photoUrl)}" alt="" loading="lazy" decoding="async"><div><span>MEMORY</span><h3>${esc(item.place || "A trip memory")}</h3></div><div class="form-actions"><button type="button" data-cancel>Close</button>${canEditRecords("ExperienceNotes", item) ? `<button type="button" data-edit data-sheet="ExperienceNotes" data-id="${esc(item.id)}">Edit</button>` : ""}</div></div>`); $('[data-cancel]').addEventListener("click", closeModal); } return; }
    if (button.dataset.planPhoto) { const item = sortedPlans().find((p) => String(p.id) === String(button.dataset.planPhoto)); if (item && item.photoUrl) { showModal(item.title || "Preview photo", `<div class="trip-photo-view"><img src="${esc(item.photoUrl)}" alt="" loading="lazy" decoding="async"><div><span>PREVIEW</span><h3>${esc(item.title || "")}</h3>${item.place ? `<p>⌖ ${esc(item.place)}</p>` : ""}</div><div class="form-actions"><button type="button" data-cancel>Close</button>${canEditRecords("Itinerary") ? `<button type="button" data-edit data-sheet="Itinerary" data-id="${esc(item.id)}">Edit</button>` : ""}</div></div>`); $('[data-cancel]').addEventListener("click", closeModal); } return; }
    if (button.dataset.duplicatePlan) return duplicatePlanRow(button.dataset.duplicatePlan);
    if (button.dataset.planDay !== undefined) { state.planDayFilter = button.dataset.planDay; return render(); }
    if (button.dataset.printDay) return printReport("itinerary", button.dataset.printDay);
    if (button.dataset.rowDeletePlan) { if (!isAdmin()) return toast("Administrator access is required to delete an itinerary row", true); state.planRowEditId = ""; state.planRowDeleteId = button.dataset.rowDeletePlan; return render(); }
    if (button.hasAttribute("data-cancel-plan-delete")) { state.planRowDeleteId = ""; return render(); }
    if (button.dataset.confirmPlanDelete) return deletePlanRow(button.dataset.confirmPlanDelete);
    if (button.hasAttribute("data-close-print-menu")) { const menu = button.closest(".plan-print-menu"); if (menu) { menu.open = false; state.printMenuOpen = false; menu.querySelector("summary")?.focus({ preventScroll: true }); } return; }
    if (button.closest(".plan-print-menu")) state.printMenuOpen = true;
    if (button.dataset.printWidth) return stepPrintWidth(Number(button.dataset.printWidth));
    if (button.dataset.printLayout) return setPrintLayout(button.dataset.printLayout);
    if (button.dataset.printAlign) return setPrintAlign(button.dataset.printAlign);
    if (button.hasAttribute("data-reset-plan-columns")) { savePlanColumns([...planColumnDefaults]); return render(); }
    if (button.hasAttribute("data-reset-expense-columns")) { saveExpenseColumns([...expenseColumnDefaults]); return render(); }
    if (button.hasAttribute("data-print-wrap")) return togglePrintWrap();
    if (button.dataset.rowEditPlan) { state.planRowEditId = button.dataset.rowEditPlan; return render(); }
    if (button.hasAttribute("data-cancel-plan-row")) { state.planRowEditId = ""; state.planAddDate = ""; return render(); }
    if (button.dataset.addPlanRow !== undefined) { if (!canAdd("plan")) return toast("Adding itinerary rows is not allowed for this account", true); state.planRowEditId = ""; state.planAddDate = button.dataset.addPlanRow || state.data.trip.startDate || localDateKey(); return render(); }
    if (button.hasAttribute("data-cancel-expense-row")) { state.expenseRowEditId = ""; return render(); }
    if (button.dataset.deleteExpense) return showDeleteExpenseConfirmation(button.dataset.deleteExpense);
    if (button.dataset.givePin) return showAddTravellersToCurrentTrip(state.data.members.find((member) => String(member.id) === String(button.dataset.givePin)));
    if (button.dataset.resetMemberPin) return showResetCurrentTravellerPin(state.data.members.find((member) => String(member.id) === String(button.dataset.resetMemberPin)));
    if (button.dataset.featureAccess) return showTravellerFeatureAccess(state.data.members.find((member) => String(member.id) === String(button.dataset.featureAccess)));
    if (button.hasAttribute("data-trip-photo")) return showTripPhotoSettings();
    if (button.hasAttribute("data-add-trip-photo")) return showTripGalleryPhotoEditor();
    if (button.dataset.editCaption) return editPhotoCaption(state.data.photos.find((photo) => String(photo.id) === String(button.dataset.editCaption)));
    if (button.dataset.replacePhoto) return showTripGalleryPhotoEditor(state.data.photos.find((photo) => String(photo.id) === String(button.dataset.replacePhoto)));
    if (button.dataset.deletePhoto) return showDeleteTripGalleryPhoto(state.data.photos.find((photo) => String(photo.id) === String(button.dataset.deletePhoto)));
    if (button.dataset.openPhoto) return showTripGalleryPhoto(state.data.photos.find((photo) => String(photo.id) === String(button.dataset.openPhoto)));
    if (button.hasAttribute("data-toggle-photo-uploads")) return toggleTripPhotoUploads();
    if (button.hasAttribute("data-add-existing-travellers")) return showAddExistingTravellersToCurrentTrip();
    if (button.hasAttribute("data-manage-current-trip")) return showCurrentTripTravellerAccess();
    if (button.dataset.removeTripMember) return showRemoveTravellerFromCurrentTrip(state.data.members.find((member) => String(member.id) === String(button.dataset.removeTripMember)));
    if (button.hasAttribute("data-delete")) return deleteItem(button.dataset.sheet, button.dataset.id);
    if (button.id === "mapSearchButton") {
      state.mapQuery = $("#mapQuery").value.trim() || state.data.trip.destination;
      openMap(state.mapQuery); render();
    }
  }

  function handleViewSubmit(event) {
    if (event.target.id === "tripDocumentForm") return submitDocumentUpload(event);
    if (event.target.matches("[data-expense-row-form]")) saveExpenseRow(event);
    if (event.target.matches("[data-plan-row-form]")) savePlanRow(event);
  }

  function openMap(query) { window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`, "_blank", "noopener,noreferrer"); }
  function showModal(title, html) {
    window.ensureMyTripStyles?.();
    const accountWording = String(html)
      .replaceAll("Edit PIN", "Edit password")
      .replaceAll("personal PIN", "personal password")
      .replaceAll("Their PIN", "Their password")
      .replaceAll("their PIN", "their password")
      .replaceAll("Traveller PIN", "shared trip password")
      .replaceAll("shared trip-PIN users", "shared one-trip users")
      .replaceAll("password/PIN", "password");
    closeQuickFind();
    requestAnimationFrame(addModalTextSizeControl);
    $("#modalTitle").textContent = title; $("#modalBody").innerHTML = accountWording; $("#modal").classList.remove("hidden");
    document.body.classList.add("overlay-open");
    requestAnimationFrame(() => {
      if (!$("#modal").classList.contains("hidden") && !$("#modal").contains(document.activeElement)) $("#closeModal").focus();
    });
  }
  // Guard intentional user dismissal, not successful programmatic save/close.
  function requestModalClose() {
    if ($("#passwordRecoveryForm")?.dataset.saving === "1") { toast("Resetting your password. Please wait for confirmation."); return false; }
    const form = document.querySelector('#modalBody form[data-form], #modalBody #editRecordForm');
    if (form?.dataset.saving === "1") { toast("Saving in progress. Please wait for confirmation."); return false; }
    if (form && (form.dataset.userEdited === "1" || expenseDraftActive(form))) {
      const localDraft = Boolean(form.dataset.expenseDraftKey);
      const question = localDraft
        ? "Close this expense? Its text draft is kept on this device; unsaved receipt photos will need to be attached again."
        : "Close without saving your changes?";
      if (!window.confirm(question)) return false;
      if (localDraft) storeExpenseDraft(form);
    }
    closeModal();
    return true;
  }
  document.addEventListener("input", event => {
    const form = event.target.closest?.('#modalBody form[data-form], #modalBody #editRecordForm');
    if (form) form.dataset.userEdited = "1";
  });
  document.addEventListener("change", event => {
    const form = event.target.closest?.('#modalBody form[data-form], #modalBody #editRecordForm');
    if (form && event.isTrusted) form.dataset.userEdited = "1";
  });
  document.addEventListener("click", event => {
    const cancel = event.target.closest?.("#modalBody [data-cancel]");
    if (!cancel || !cancel.closest("form[data-form],#editRecordForm")) return;
    event.preventDefault(); event.stopImmediatePropagation(); requestModalClose();
  }, true);
  function closeModal() { $("#modal").classList.add("hidden"); $("#modalBody").innerHTML = ""; if ($("#quickFindLayer").classList.contains("hidden")) document.body.classList.remove("overlay-open"); if (responsiveRenderPending) setTimeout(refreshResponsiveView,0); }
  const actions = `<div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save for everyone</button></div>`;

  function stickyStorageKey() {
    const tripId = state.data && state.data.trip ? String(state.data.trip.tripId || "TRIP") : "TRIP";
    return `${stickyStoragePrefix}:${tripId}`;
  }

  /* Google's text cleaner strips control characters, and \n is one of them.
     Sticky details therefore travel as U+2028 LINE SEPARATOR, which survives
     every backend build, and are decoded back to \n for display and editing. */
  const stickyLineSeparator = "\u2028";
  const encodeStickyText = (text) => String(text == null ? "" : text).replace(/\r\n?/g, "\n").split("\n").join(stickyLineSeparator);
  const decodeStickyText = (text) => String(text == null ? "" : text).replace(/\r\n?/g, "\n").replace(/\u2029/g, stickyLineSeparator).split(stickyLineSeparator).join("\n");

  function normaliseSticky(note, index) {
    const value = note || {};
    return {
      id: String(value.id || uid()),
      type: value.type === "Reminder" ? "Reminder" : "Target",
      title: String(value.title || "Untitled note").slice(0, 120),
      body: decodeStickyText(value.body || value.details).slice(0, 2000),
      dueDate: /^\d{4}-\d{2}-\d{2}$/.test(String(value.dueDate || "")) ? String(value.dueDate) : "",
      colour: stickyColours.includes(value.colour) ? value.colour : stickyColours[index % stickyColours.length],
      pinned: value.pinned === true || /^(true|1|yes)$/i.test(String(value.pinned || "")),
      completed: value.completed === true || /^(true|1|yes)$/i.test(String(value.completed || "")),
      x: Number.isFinite(Number(value.x)) ? Number(value.x) : Math.max(270, innerWidth - 390 - index * 22),
      y: Number.isFinite(Number(value.y)) ? Number(value.y) : 118 + index * 28,
      width: Math.min(520, Math.max(260, Number(value.width) || 330)),
      height: Math.min(620, Math.max(190, Number(value.height) || 260)),
      createdAt: String(value.createdAt || new Date().toISOString()),
      updatedAt: String(value.updatedAt || value.createdAt || ""),
      completedAt: String(value.completedAt || ""),
      completedBy: String(value.completedBy || "")
    };
  }

  /**
   * One note per id. If older builds left two copies of the same note (same
   * title), show only the most recently SAVED copy — never the longest one.
   * Showing the longest copy was why an edit looked lost after re-login and
   * why an unpinned note kept popping back: the other, stale copy was shown.
   */
  function dedupeStickyNotes(list) {
    const byId = new Map();
    list.forEach((note) => { if (!byId.has(String(note.id))) byId.set(String(note.id), note); });
    const byTitle = new Map();
    [...byId.values()].forEach((note) => {
      const key = note.title.trim().toLowerCase();
      const rival = byTitle.get(key);
      if (!rival || String(note.updatedAt || note.createdAt) > String(rival.updatedAt || rival.createdAt)) byTitle.set(key, note);
    });
    return [...byTitle.values()];
  }

  /* floatingStickyCard() clamps to the viewport at paint time, so a window
     resize only needs a repaint — the authored position is never rewritten. */
  function reflowStickyNotes() { renderStickyNotes(); }

  function loadStickyNotes() {
    if (state.data && !state.demoMode) {
      stickyNotes = dedupeStickyNotes((state.data.stickyNotes || []).map((note, index) => normaliseSticky({ ...note, body: note.details || note.body }, index)));
      renderStickyNotes();
      migrateDeviceStickyNotes();
      return;
    }
    let parsed = [];
    try { parsed = JSON.parse(localStorage.getItem(stickyStorageKey()) || "[]"); } catch { parsed = []; }
    stickyNotes = Array.isArray(parsed) ? parsed.map(normaliseSticky) : [];
    renderStickyNotes();
  }

  /**
   * One-time lift: notes left in this browser move into the shared Google Sheet.
   * Runs ONCE per trip per browser and skips any note whose id or title already
   * exists on the server — matching on title+body used to re-upload an older,
   * shorter copy of a note as a duplicate.
   */
  async function migrateDeviceStickyNotes() {
    if (stickyMigrationRunning || state.demoMode || !canWriteStickyNotes()) return;
    const doneKey = `${stickyStorageKey()}:migrated`;
    if (localStorage.getItem(doneKey)) { try { localStorage.removeItem(stickyStorageKey()); } catch {} return; }
    let parsed = [];
    try { parsed = JSON.parse(localStorage.getItem(stickyStorageKey()) || "[]"); } catch { parsed = []; }
    const serverIds = new Set(stickyNotes.map((item) => String(item.id)));
    const serverTitles = new Set(stickyNotes.map((item) => item.title.trim().toLowerCase()));
    const legacy = dedupeStickyNotes((Array.isArray(parsed) ? parsed : []).filter((note) => !note.completed).map(normaliseSticky))
      .filter((note) => !serverIds.has(String(note.id)) && !serverTitles.has(note.title.trim().toLowerCase()));
    try { localStorage.setItem(doneKey, new Date().toISOString()); } catch {}
    if (!legacy.length) { try { localStorage.removeItem(stickyStorageKey()); } catch {} return; }
    stickyMigrationRunning = true;
    let moved = 0;
    for (const note of legacy) {
      const saved = await persistStickyPosition(note);
      if (saved) { stickyNotes.push(normaliseSticky({ ...saved, body: saved.details }, stickyNotes.length)); moved++; }
    }
    stickyMigrationRunning = false;
    try { localStorage.removeItem(stickyStorageKey()); } catch {}
    if (moved) { renderStickyNotes(); toast(`${moved} sticky ${moved === 1 ? "note" : "notes"} moved into the shared trip sheet`); }
  }

  /** Re-seats every pinned note inside the current window and saves the position. */
  async function recallPinnedStickyNotes() {
    const pinned = stickyNotes.filter((note) => note.pinned && !note.completed);
    if (!pinned.length) return toast("No pinned notes to bring back");
    try { localStorage.setItem(pinnedScreenKey, "on"); } catch {}
    /* Tile the notes into a real grid, shrinking them (down to a readable
       minimum) so that every pinned note fits on screen at once. If even the
       minimum size cannot fit them all, the remainder cascades — and
       click-to-front then reaches any of them in one tap. */
    const gap = 12;
    const top = 96;
    const left = innerWidth < 1100 ? gap : 220;
    const areaWidth = innerWidth - left - gap;
    const areaHeight = innerHeight - top - gap;
    const minWidth = 260, minHeight = 190;

    let columns = Math.max(1, Math.min(pinned.length, Math.floor((areaWidth + gap) / (minWidth + gap))));
    let rows = Math.ceil(pinned.length / columns);
    while (rows * (minHeight + gap) - gap > areaHeight && columns < pinned.length) {
      columns += 1;
      rows = Math.ceil(pinned.length / columns);
    }
    const cellWidth = Math.floor((areaWidth - gap * (columns - 1)) / columns);
    const cellHeight = Math.floor((areaHeight - gap * (rows - 1)) / rows);
    const fits = cellWidth >= minWidth && cellHeight >= minHeight;

    let cascade = 0;
    pinned.forEach((note, index) => {
      if (fits) {
        note.width = Math.min(Math.max(note.width, minWidth), cellWidth);
        note.height = Math.min(Math.max(note.height, minHeight), cellHeight);
        note.x = left + (index % columns) * (cellWidth + gap);
        note.y = top + Math.floor(index / columns) * (cellHeight + gap);
        return;
      }
      note.width = Math.min(note.width, Math.max(minWidth, areaWidth));
      note.height = Math.min(note.height, Math.max(minHeight, areaHeight));
      note.x = Math.max(gap, Math.min(innerWidth - note.width - gap, left + cascade * 30));
      note.y = Math.max(top, Math.min(innerHeight - note.height - gap, top + cascade * 30));
      cascade++;
    });
    renderStickyNotes();
    if (canWriteStickyNotes()) await Promise.all(pinned.map((note) => persistStickyPosition(note)));
    toast(`${pinned.length} pinned ${pinned.length === 1 ? "note" : "notes"} brought into view`);
  }

  let stickyRefreshAt = 0;
  let stickyRefreshing = false;
  const stickyPendingSaves = new Set();
  let stickyLocalChangeAt = 0;
  function markStickyChanged() { stickyLocalChangeAt = Date.now(); }
  function stickySignature(list) {
    return JSON.stringify(list.map((note) => [note.id, note.title, note.body, note.pinned, note.colour, note.dueDate, Math.round(note.x), Math.round(note.y), Math.round(note.width), Math.round(note.height)]));
  }
  function stickyEditingNow() {
    const active = document.activeElement;
    return Boolean((active && active.closest && active.closest("[data-sticky-inline], #stickyEditorForm, .floating-sticky")) || $("#stickyEditorForm"));
  }

  /**
   * Pulls the sticky board straight from the Google Sheet and repaints it.
   * The shared board is the one thing two people edit at the same time, so it
   * is never trusted from a cached bundle — a stale copy was showing an older
   * version of a note (an earlier line count) on the second machine.
   */
  async function refreshStickyNotes(force = false) {
    if (state.demoMode || !state.data || stickyRefreshing || navigator.onLine === false) return;
    if (!force && Date.now() - stickyRefreshAt < 20000) return;
    if (stickyPendingSaves.size || stickyEditingNow() || Date.now() - stickyLocalChangeAt < 10000) return;
    stickyRefreshing = true;
    const principal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}:${state.data.trip.tripId}`;
    const badge = $("#stickyRefreshButton");
    if (badge) badge.classList.add("busy");
    try {
      const fresh = await api("getTripSection", authPayload({ section: "sticky" }));
      if (fresh && fresh.trip && state.data && principal === `${state.accessRole}:${state.accountUsername}:${state.travellerId}:${state.data.trip.tripId}` && String(fresh.trip.tripId) === String(state.data.trip.tripId)) {
        stickyRefreshAt = Date.now();
        if (stickyPendingSaves.size || stickyEditingNow() || Date.now() - stickyLocalChangeAt < 10000) return;
        const before = stickySignature(stickyNotes);
        state.data.stickyNotes = fresh.stickyNotes || [];
        state.data.stickyDiary = fresh.stickyDiary || [];
        const next = dedupeStickyNotes(state.data.stickyNotes.map((note, index) => normaliseSticky({ ...note, body: note.details || note.body }, index)));
        if (stickySignature(next) !== before) { stickyNotes = next; renderStickyNotes(); }
      }
    } catch {} finally {
      stickyRefreshing = false;
      if (badge) badge.classList.remove("busy");
    }
  }

  function stickyRecord(note) {
    return { id: note.id, type: note.type, title: note.title, details: encodeStickyText(note.body), dueDate: note.dueDate, colour: note.colour, pinned: note.pinned, x: Math.round(note.x), y: Math.round(note.y), width: Math.round(note.width), height: Math.round(note.height), createdAt: note.createdAt };
  }

  function mirrorStickyNotes() {
    if (state.data) state.data.stickyNotes = stickyNotes.map(stickyRecord);
  }

  let lastStickyError = "";

  /** Saves one shared note to the trip's StickyNotes Google Sheet so everyone sees it. */
  /**
   * Saves a note. Moving or resizing passes geometryOnly, which sends just the
   * position fields — a browser holding a stale copy of the text can no longer
   * overwrite a newer version simply by dragging the note.
   */
  async function persistStickyPosition(note) {
    if (!note || state.demoMode || !canWriteStickyNotes()) return null;
    markStickyChanged();
    const pendingKey = `pos:${note.id}:${Date.now()}`;
    stickyPendingSaves.add(pendingKey);
    try {
      return await api("saveStickyNote", authPayload({
        record: { id: note.id, title: note.title, pinned: note.pinned, x: Math.round(note.x), y: Math.round(note.y), width: Math.round(note.width), height: Math.round(note.height) },
        geometryOnly: true,
        author: state.currentUser
      }));
    } catch { return null; }
    finally { stickyPendingSaves.delete(pendingKey); markStickyChanged(); }
  }

  async function persistSticky(note, silent = false) {
    if (!note) return null;
    if (state.demoMode) { saveStickyNotes(); mirrorStickyNotes(); return note; }
    markStickyChanged();
    const pendingKey = `${note.id}:${Date.now()}:${Math.random()}`;
    stickyPendingSaves.add(pendingKey);
    try { return await persistStickyNow(note, silent); }
    finally { stickyPendingSaves.delete(pendingKey); markStickyChanged(); }
  }

  async function persistStickyNow(note, silent) {
    try {
      const saved = await api("saveStickyNote", authPayload({ record: stickyRecord(note), author: state.currentUser }));
      note.id = saved.id; note.createdAt = saved.createdAt || note.createdAt; note.updatedAt = saved.updatedAt || new Date().toISOString();
      /* Confirm the sheet kept every line, rather than trusting the request. */
      const storedBody = decodeStickyText(saved.details);
      const trim = (text) => String(text).replace(/\n+$/, "");
      if (trim(storedBody) !== trim(note.body)) {
        const lost = trim(note.body).length - trim(storedBody).length;
        note.body = storedBody;
        if (!silent && lost > 0) toast("Saved, but the trip sheet shortened the text — showing what was stored", true);
      } else {
        note.body = storedBody;
      } note.saved = true;
      mirrorStickyNotes();
      return saved;
    } catch (error) {
      lastStickyError = error.message || "The trip sheet did not accept the note.";
      if (/not found|no sticky/i.test(lastStickyError)) {
        try {
          const record = stickyRecord(note); delete record.id;
          const rescued = await api("saveStickyNote", authPayload({ record, author: state.currentUser }));
          note.id = rescued.id; mirrorStickyNotes(); lastStickyError = "";
          return rescued;
        } catch (retryError) { lastStickyError = retryError.message || lastStickyError; }
      }
      if (!silent) toast(lastStickyError, true);
      return null;
    }
  }

  function saveStickyNotes() {
    if (!state.demoMode) return;
    try { localStorage.setItem(stickyStorageKey(), JSON.stringify(stickyNotes)); }
    catch { toast("This browser could not save sticky notes", true); }
  }

  const stickyTabPositionKey = "mytrip_sticky_tab_position_v1";

  function applyStickyTabPosition() {
    const tab = $("#stickyEdgeTab");
    if (!tab) return;
    let saved = null;
    try { saved = JSON.parse(localStorage.getItem(stickyTabPositionKey) || "null"); } catch { saved = null; }
    if (!saved || !Number.isFinite(Number(saved.x)) || !Number.isFinite(Number(saved.y))) return;
    /* offsetWidth is 0 while the tab is still hidden, so fall back to its real size
       — otherwise the clamp parks the launcher off the bottom-right of the screen. */
    const width = tab.offsetWidth || 42;
    const height = tab.offsetHeight || 132;
    const x = Math.max(2, Math.min(Math.max(2, innerWidth - width - 2), Number(saved.x)));
    const y = Math.max(60, Math.min(Math.max(60, innerHeight - height - 8), Number(saved.y)));
    tab.style.left = `${Math.round(x)}px`;
    tab.style.top = `${Math.round(y)}px`;
    tab.style.right = "auto";
    tab.style.bottom = "auto";
    tab.style.transform = "rotate(180deg)";
  }

  /** The Administrator can drag the sticky launcher anywhere on the screen. */
  function makeStickyTabDraggable() {
    const tab = $("#stickyEdgeTab");
    if (!tab || tab.dataset.draggable === "true") return;
    tab.dataset.draggable = "true";
    let moved = false;
    tab.addEventListener("pointerdown", (event) => {
      if (!isAdmin()) return;
      const rect = tab.getBoundingClientRect();
      const offsetX = event.clientX - rect.left, offsetY = event.clientY - rect.top;
      moved = false;
      tab.setPointerCapture(event.pointerId);
      tab.classList.add("dragging");
      const move = (moveEvent) => {
        if (Math.abs(moveEvent.clientX - event.clientX) + Math.abs(moveEvent.clientY - event.clientY) > 4) moved = true;
        const x = Math.max(2, Math.min(innerWidth - tab.offsetWidth - 2, moveEvent.clientX - offsetX));
        const y = Math.max(60, Math.min(innerHeight - tab.offsetHeight - 8, moveEvent.clientY - offsetY));
        tab.style.left = `${Math.round(x)}px`; tab.style.top = `${Math.round(y)}px`;
        tab.style.right = "auto"; tab.style.bottom = "auto"; tab.style.transform = "rotate(180deg)";
      };
      const finish = () => {
        tab.removeEventListener("pointermove", move); tab.removeEventListener("pointerup", finish); tab.removeEventListener("pointercancel", finish);
        tab.classList.remove("dragging");
        if (moved) {
          const box = tab.getBoundingClientRect();
          try { localStorage.setItem(stickyTabPositionKey, JSON.stringify({ x: box.left, y: box.top })); } catch {}
        }
      };
      tab.addEventListener("pointermove", move); tab.addEventListener("pointerup", finish); tab.addEventListener("pointercancel", finish);
    });
    tab.addEventListener("click", (event) => { if (moved) { event.preventDefault(); event.stopPropagation(); moved = false; } }, true);
    tab.addEventListener("dblclick", (event) => { event.preventDefault(); event.stopPropagation(); if (isAdmin()) resetStickyTabPosition(); }, true);
    addEventListener("resize", () => { if (!tab.classList.contains("hidden")) applyStickyTabPosition(); });
  }

  /** Puts the launcher back on the right edge if it was dragged out of reach. */
  function resetStickyTabPosition(notify = true) {
    const tab = $("#stickyEdgeTab");
    if (!tab) return;
    try { localStorage.removeItem(stickyTabPositionKey); } catch {}
    tab.style.left = ""; tab.style.top = ""; tab.style.right = ""; tab.style.bottom = ""; tab.style.transform = "";
    if (notify) toast("Sticky button moved back to the right edge");
  }

  function stickyHiddenForTrip() { return String(((state.data && state.data.trip) || {}).stickyHidden).toUpperCase() === "TRUE"; }
  function stickyHiddenForMe() { return !isAdmin() && stickyHiddenForTrip(); }
  async function toggleStickyHidden() {
    if (!isAdmin()) return toast("Administrator access required", true);
    const hide = !stickyHiddenForTrip(); const value = hide ? "TRUE" : "FALSE";
    try {
      if (!state.demoMode) await api("updateTrip", authPayload({ trip: { stickyHidden: value } }));
      state.data.trip.stickyHidden = value; renderStickyNotes(); render();
      toast(hide ? "Sticky note hidden for all travellers in this trip" : "Sticky note shown to all travellers again");
    } catch (error) { toast(error.message, true); }
  }
  function setStickyControlsVisible(visible) {
    visible = visible && !stickyHiddenForMe();
    makeStickyTabDraggable();
    const tab = $("#stickyEdgeTab");
    tab.classList.toggle("draggable", isAdmin());
    tab.classList.toggle("hidden", !visible);
    if (visible) applyStickyTabPosition();
    if (!visible) closeStickyPanel();
    renderStickyNotes();
  }

  function openStickyPanel() {
    if (stickyHiddenForMe()) return toast("The Administrator has hidden the sticky note for this trip");
    const panel = $("#stickyPanel");
    clearTimeout(openStickyPanel.hideTimer);
    panel.classList.remove("hidden");
    $("#stickyPanelBackdrop").classList.remove("hidden");
    requestAnimationFrame(() => panel.classList.add("open"));
    panel.setAttribute("aria-hidden", "false");
    $("#stickyEdgeTab").setAttribute("aria-expanded", "true");
    refreshStickyNotes();
  }

  function closeStickyPanel() {
    const panel = $("#stickyPanel");
    if (!panel) return;
    panel.classList.remove("open");
    panel.setAttribute("aria-hidden", "true");
    $("#stickyPanelBackdrop").classList.add("hidden");
    $("#stickyEdgeTab").setAttribute("aria-expanded", "false");
    clearTimeout(openStickyPanel.hideTimer);
    openStickyPanel.hideTimer = setTimeout(() => { if (!panel.classList.contains("open")) panel.classList.add("hidden"); }, 260);
  }

  function stickyDueText(note) {
    if (!note.dueDate) return "No due date";
    const today = new Date().toISOString().slice(0, 10);
    const prefix = note.dueDate < today && !note.completed ? "Overdue · " : "Due · ";
    return prefix + displayDate(note.dueDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  }

  /** Escapes a note body, keeps its line breaks and renders **bold** runs. */
  function stickyBodyHtml(note) {
    const raw = note.body || (canWriteStickyNotes() ? "Tap to add details" : "No additional details");
    return esc(raw).replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");
  }

  function stickyPanelCard(note) {
    const inline = (field) => canWriteStickyNotes() ? ` contenteditable="plaintext-only" spellcheck="false" class="sticky-inline" data-sticky-inline="${esc(note.id)}" data-sticky-field="${field}" title="Click to edit"` : "";
    const controls = canWriteStickyNotes() ? `<footer><button data-sticky-pin="${esc(note.id)}">📌 ${note.pinned ? "Unpin" : "Pin"}</button><button class="complete" data-sticky-complete="${esc(note.id)}">✓ Complete</button><button data-sticky-edit="${esc(note.id)}">Edit</button><button class="delete" data-sticky-delete="${esc(note.id)}">Delete</button></footer>` : `<span class="sticky-readonly">VIEW ONLY · Editing disabled by Administrator</span>`;
    return `<article class="sticky-card colour-${esc(note.colour)}"><header><span>${esc(note.type)}</span><small>${esc(stickyDueText(note))}</small></header><h4${inline("title")}>${esc(note.title)}</h4><p${inline("body")}>${stickyBodyHtml(note)}</p>${controls}</article>`;
  }

  function stickyDiaryCard(note) {
    const completedOn = note.completedAt ? new Date(note.completedAt).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : "Completed";
    const byline = note.completedBy ? ` · ${esc(note.completedBy)}` : "";
    const controls = isAdmin() ? `<footer><button data-sticky-diary-reopen="${esc(note.id)}">Reopen</button><button data-sticky-diary-delete="${esc(note.id)}">Delete</button></footer>` : "";
    return `<article class="sticky-diary-card colour-${esc(note.colour)}"><small>✓ COMPLETED · ${esc(completedOn)}${byline}</small><span>${esc(note.type)} · ${esc(stickyDueText(note))}</span><b>${esc(note.title)}</b><p>${esc(note.body || note.details || "No additional details")}</p>${controls}</article>`;
  }

  function floatingStickyCard(note) {
    const inline = (field) => canWriteStickyNotes() ? ` contenteditable="plaintext-only" spellcheck="false" class="sticky-inline" data-sticky-inline="${esc(note.id)}" data-sticky-field="${field}" title="Click to edit"` : "";
    const safeWidth = Math.min(note.width, Math.max(260, innerWidth - 8));
    const safeHeight = Math.min(note.height, Math.max(190, innerHeight - 92));
    const safeX = Math.max(4, Math.min(Math.max(4, innerWidth - safeWidth - 4), note.x));
    const safeY = Math.max(76, Math.min(Math.max(76, innerHeight - safeHeight - 8), note.y));
    return `<article class="floating-sticky colour-${esc(note.colour)}" data-floating-sticky="${esc(note.id)}" style="left:${Math.round(safeX)}px;top:${Math.round(safeY)}px;width:${Math.round(safeWidth)}px;height:${Math.round(safeHeight)}px"><header class="sticky-drag-handle" data-sticky-drag="${esc(note.id)}"><span>${canWriteStickyNotes() ? "↕ Move note" : "📌 Pinned for everyone"}</span><button data-sticky-hide-screen title="Hide pinned notes from my screen">×</button></header><div class="floating-sticky-content"><small>${esc(note.type)} · ${esc(stickyDueText(note))}</small><h3${inline("title")}>${esc(note.title)}</h3><p${inline("body")}>${stickyBodyHtml(note)}</p></div>${canWriteStickyNotes() ? `<footer><button data-sticky-complete="${esc(note.id)}">✓ Complete</button><button data-sticky-edit="${esc(note.id)}">Edit</button><button data-sticky-autofit="${esc(note.id)}">Auto-fit</button></footer>` : ""}</article>`;
  }

  function renderStickyNotes() {
    if (!$("#stickyActiveList")) return;
    if (stickyHiddenForMe()) { $("#stickyEdgeTab").classList.add("hidden"); const layer = $("#floatingStickyLayer"); if (layer) { layer.innerHTML = ""; layer.classList.add("hidden"); } closeStickyPanel(); return; }
    if ($("#stickyHideToggle")) { $("#stickyHideToggle").classList.toggle("hidden", !isAdmin()); $("#stickyHideToggle").textContent = stickyHiddenForTrip() ? "👁 Show to travellers" : "🙈 Hide for travellers"; $("#stickyHideToggle").classList.toggle("is-on", stickyHiddenForTrip()); }
    const active = stickyNotes.filter((note) => !note.completed);
    const remoteCompleted = state.data ? (state.data.stickyDiary || []).map((note, index) => normaliseSticky({ ...note, body: note.details, completed: true }, index)) : [];
    const remoteIds = new Set(remoteCompleted.map((note) => String(note.id)));
    const legacyCompleted = stickyNotes.filter((note) => note.completed && !remoteIds.has(String(note.id)));
    const completed = [...remoteCompleted, ...legacyCompleted].sort((a, b) => String(b.completedAt).localeCompare(String(a.completedAt)));
    $("#stickyEdgeCount").textContent = active.length;
    $("#stickyActiveCount").textContent = `${active.length} active`;
    $("#stickyCompletedCount").textContent = `${completed.length} completed`;
    $("#addStickyNote").classList.toggle("hidden", !canWriteStickyNotes());
    if ($("#stickyAccessButton")) $("#stickyAccessButton").classList.toggle("hidden", !isAdmin());
    if ($("#stickyRecallButton")) $("#stickyRecallButton").classList.toggle("hidden", !active.some((note) => note.pinned));
    $(".sticky-device-note").innerHTML = { edit: `Pinned notes are shared with every traveller in this trip and saved in the <b>StickyNotes</b> Google Sheet. The Administrator allowed you to edit them.`, view: `Pinned notes are shared with every traveller. Your Traveller ID is <b>view only</b> — ask the Administrator for edit access.` }[stickyAccessLevel()];
    $("#stickyActiveList").innerHTML = active.map(stickyPanelCard).join("") || `<div class="sticky-empty"><b>No active sticky notes</b><p>${canWriteStickyNotes() ? "Add a target or reminder whenever something needs attention." : "The Administrator has not added an active note on this device."}</p></div>`;
    $("#stickyDiaryList").innerHTML = completed.map(stickyDiaryCard).join("") || `<div class="sticky-empty compact"><b>No completed notes yet</b></div>`;
    const pinned = active.filter((note) => note.pinned);
    const onScreen = pinnedOnScreen() ? pinned : [];
    const layer = $("#floatingStickyLayer");
    layer.classList.toggle("hidden", !state.data || !onScreen.length);
    layer.innerHTML = onScreen.map(floatingStickyCard).join("");
    const toggle = $("#stickyScreenToggle");
    if (toggle) {
      toggle.classList.toggle("hidden", !pinned.length);
      toggle.classList.toggle("on", pinnedOnScreen());
      toggle.textContent = pinnedOnScreen() ? "📌 Hide from screen" : `📌 Show ${pinned.length} on screen`;
    }
    bindStickyActions();
    bindStickyFrontmost();
  }

  /* Per browser, default OFF: pinned notes never pop over the dashboard by
     themselves. Pinning still shares the note with everyone; each person
     decides whether it floats on their own screen. */
  const pinnedScreenKey = "mytrip_pinned_on_screen_v1";
  function pinnedOnScreen() { return localStorage.getItem(pinnedScreenKey) === "on"; }
  function setPinnedOnScreen(on) {
    try { localStorage.setItem(pinnedScreenKey, on ? "on" : "off"); } catch {}
    renderStickyNotes();
  }

  function updateSticky(id, changes) {
    if (!canWriteStickyNotes()) return toast("Sticky-note writing is disabled by the Administrator", true);
    const note = stickyNotes.find((item) => item.id === id);
    if (!note) return;
    Object.assign(note, changes); markStickyChanged(); saveStickyNotes(); renderStickyNotes(); persistSticky(note);
  }

  function showStickyEditor(note) {
    if (!canWriteStickyNotes()) return toast("Sticky-note writing is disabled by the Administrator", true);
    const editing = Boolean(note);
    const current = note || normaliseSticky({ colour: stickyColours[stickyNotes.length % stickyColours.length] }, stickyNotes.length);
    showModal(editing ? "Edit sticky note" : "Add sticky note", `<form class="modal-form sticky-editor-form" id="stickyEditorForm"><div class="sticky-editor-preview colour-${esc(current.colour)}"><i>✦</i><div><b>${editing ? "UPDATE THIS NOTE" : "NEW TRIP STICKY"}</b><span>Colourful target or reminder</span></div></div><div class="form-row"><label>Note type<select name="type"><option ${current.type === "Target" ? "selected" : ""}>Target</option><option ${current.type === "Reminder" ? "selected" : ""}>Reminder</option></select></label><label>Due date <small>(optional)</small><input name="dueDate" type="date" value="${esc(current.dueDate)}"></label></div><label>Title<input name="title" maxlength="120" value="${editing ? esc(current.title) : ""}" placeholder="What needs attention?" required></label><label>Details<textarea name="body" rows="5" maxlength="2000" placeholder="Use multiple lines for tasks, ideas or preparation notes.">${editing ? esc(current.body) : ""}</textarea></label><label>Sticky colour<select name="colour">${stickyColours.map((colour) => `<option value="${colour}" ${current.colour === colour ? "selected" : ""}>${colour[0].toUpperCase() + colour.slice(1)}</option>`).join("")}</select></label><label class="sticky-pin-choice"><input name="pinned" type="checkbox" ${current.pinned ? "checked" : ""}><span><b>Pin above dashboard</b><small>You can drag and resize it after saving.</small></span></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">${editing ? "Save changes" : "Add sticky"}</button></div></form>`);
    const form = $("#stickyEditorForm");
    const colourInput = form.elements.colour;
    colourInput.addEventListener("change", () => { const preview = $(".sticky-editor-preview", form); stickyColours.forEach((colour) => preview.classList.remove(`colour-${colour}`)); preview.classList.add(`colour-${colourInput.value}`); });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(form).entries());
      const changes = { type: values.type, dueDate: values.dueDate || "", title: values.title, body: values.body || "", colour: values.colour, pinned: Boolean(values.pinned) };
      const target = editing ? Object.assign(note, changes) : normaliseSticky({ ...current, ...changes }, stickyNotes.length);
      if (!editing) stickyNotes.push(target);
      saveStickyNotes(); closeModal(); renderStickyNotes();
      const saved = await persistSticky(target);
      renderStickyNotes();
      if (saved) toast(editing ? "Sticky note updated for everyone" : "Sticky note saved for everyone");
      else if (!state.demoMode) toast(lastStickyError || "The note could not be saved to the trip sheet", true);
    });
    $("[data-cancel]").addEventListener("click", closeModal);
  }

  async function archiveStickyRecord(note, silent = false) {
    if (!note || !canWriteStickyNotes()) {
      if (!silent) toast("Sticky-note writing is disabled by the Administrator", true);
      return false;
    }
    const alreadySaved = (state.data.stickyDiary || []).find((item) => String(item.id) === String(note.id));
    try {
      const record = { id: note.id, type: note.type, title: note.title, details: encodeStickyText(note.body), dueDate: note.dueDate, colour: note.colour, createdAt: note.createdAt, completedBy: state.currentUser };
      const saved = alreadySaved || (state.demoMode ? { ...record, tripId: state.data.trip.tripId, completedAt: new Date().toISOString() } : await api("archiveStickyNote", authPayload({ record })));
      if (!alreadySaved) state.data.stickyDiary.push(saved);
      stickyNotes = stickyNotes.filter((item) => String(item.id) !== String(note.id));
      saveStickyNotes(); renderStickyNotes();
      if (!silent) toast("Completed note saved in the StickyNoteDiary Google Sheet");
      return true;
    } catch (error) {
      if (!silent) toast(error.message, true);
      return false;
    }
  }

  async function completeStickyNote(id) {
    const note = stickyNotes.find((item) => String(item.id) === String(id));
    await archiveStickyRecord(note);
  }

  async function migrateCompletedStickyNotes() {
    if (stickyMigrationRunning || !state.data || !canWriteStickyNotes()) return;
    const legacy = stickyNotes.filter((note) => note.completed);
    if (!legacy.length) return;
    stickyMigrationRunning = true;
    let migrated = 0;
    for (const note of legacy) if (await archiveStickyRecord(note, true)) migrated++;
    stickyMigrationRunning = false;
    if (migrated) toast(`${migrated} completed sticky ${migrated === 1 ? "entry" : "entries"} moved to Google Sheet`);
  }

  async function reopenStickyDiary(id) {
    if (!isAdmin()) return toast("Only the Administrator can reopen completed sticky notes", true);
    const note = (state.data.stickyDiary || []).find((item) => String(item.id) === String(id));
    if (!note) return toast("Completed sticky note not found", true);
    try {
      if (!state.demoMode) await api("deleteRecord", authPayload({ sheet: "StickyNoteDiary", id }));
      state.data.stickyDiary = state.data.stickyDiary.filter((item) => String(item.id) !== String(id));
      stickyNotes.push(normaliseSticky({ ...note, body: note.details, completed: false, completedAt: "", pinned: false }, stickyNotes.length));
      saveStickyNotes(); renderStickyNotes(); toast("Sticky note reopened on this device");
    } catch (error) { toast(error.message, true); }
  }

  async function deleteStickyDiary(id) {
    if (!isAdmin()) return toast("Only the Administrator can delete completed sticky notes", true);
    const note = (state.data.stickyDiary || []).find((item) => String(item.id) === String(id));
    if (!note || !confirm(`Delete completed sticky note “${note.title}” from Google Sheet?`)) return;
    try {
      if (!state.demoMode) await api("deleteRecord", authPayload({ sheet: "StickyNoteDiary", id }));
      state.data.stickyDiary = state.data.stickyDiary.filter((item) => String(item.id) !== String(id));
      renderStickyNotes(); toast("Completed sticky note deleted from Google Sheet");
    } catch (error) { toast(error.message, true); }
  }

  async function deleteSharedSticky(note) {
    if (!canWriteStickyNotes()) return toast("Sticky-note editing is disabled by the Administrator", true);
    try {
      if (!state.demoMode) await api("deleteStickyNote", authPayload({ id: note.id }));
    } catch (error) {
      if (!/not found/i.test(error.message)) return toast(error.message, true);
    }
    stickyNotes = stickyNotes.filter((item) => String(item.id) !== String(note.id));
    saveStickyNotes(); mirrorStickyNotes(); renderStickyNotes(); toast("Sticky note deleted for everyone");
  }

  /** Administrator control: who may edit or comment on the shared pinned board. */
  function showStickyBoardAccess() {
    if (!isAdmin()) return toast("Administrator access required", true);
    const members = visibleTripMembers().filter((member) => member.travellerId);
    if (!members.length) return toast("Create Traveller ID accounts for this trip first", true);
    const levels = ["view", "edit"];
    const rows = members.map((member) => {
      const assignment = assignmentForTraveller(member.travellerId) || {};
      const current = levels.includes(String(assignment.stickyNoteAccess || "").toLowerCase())
        ? String(assignment.stickyNoteAccess).toLowerCase()
        : (String(assignment.canWriteStickyNotes).toUpperCase() === "TRUE" ? "edit" : "view");
      return `<label class="sticky-access-row"><span><b>${esc(member.name)}</b><small>${esc(member.travellerId)}</small></span><select name="${esc(member.travellerId)}">${levels.map((level) => `<option value="${level}" ${current === level ? "selected" : ""}>${stickyAccessLabel(level)}</option>`).join("")}</select></label>`;
    }).join("");
    showModal("Who can work on the pinned sticky notes", `<form class="modal-form" id="stickyAccessForm"><div class="security-note"><i>📌</i><p>Every traveller in <b>${esc(state.data.trip.name)}</b> sees the pinned notes. Choose who may edit and complete them, and who may only read them.</p></div><div class="sticky-access-bulk"><label>Set everyone to<select id="stickyAccessBulkLevel">${levels.map((level) => `<option value="${level}">${stickyAccessLabel(level)}</option>`).join("")}</select></label><button type="button" id="stickyAccessApplyAll">Apply to all travellers</button></div><div class="sticky-access-list">${rows}</div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save access</button></div></form>`);
    const form = $("#stickyAccessForm");
    $("#stickyAccessApplyAll").addEventListener("click", () => {
      const level = $("#stickyAccessBulkLevel").value;
      $$("select[name]", form).forEach((select) => { select.value = level; });
      toast(`All travellers set to “${stickyAccessLabel(level)}” — press Save access`);
    });
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const picks = $$("select[name]", form).map((select) => [select.name, select.value]);
      const submit = form.querySelector("button[type=submit]");
      submit.disabled = true; submit.textContent = "Saving…";
      try {
        const sameLevel = picks.every(([, level]) => level === picks[0][1]);
        if (!state.demoMode) {
          if (sameLevel) await api("setTravellerStickyAccess", authPayload({ travellerId: "ALL", level: picks[0][1] }));
          else for (const [travellerId, level] of picks) await api("setTravellerStickyAccess", authPayload({ travellerId, level }));
        }
        picks.forEach(([travellerId, level]) => {
          const assignment = assignmentForTraveller(travellerId);
          if (assignment) { assignment.stickyNoteAccess = level; assignment.canWriteStickyNotes = level === "edit" ? "TRUE" : "FALSE"; }
        });
        closeModal(); render(); renderStickyNotes(); toast("Sticky note access updated");
      } catch (error) { submit.disabled = false; submit.textContent = "Save access"; toast(error.message, true); }
    });
    $("[data-cancel]").addEventListener("click", closeModal);
  }

  /** Saves an in-place edit made straight on the note. */
  async function saveInlineSticky(element) {
    const note = stickyNotes.find((item) => String(item.id) === String(element.dataset.stickyInline));
    if (!note) return;
    const field = element.dataset.stickyField;
    const placeholder = field === "body" ? "Tap to add details" : "";
    const next = (element.innerText || element.textContent || "").replace(/\u00a0/g, " ").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    const clean = next === placeholder ? "" : next;
    const previous = field === "title" ? note.title : note.body;
    if (clean === previous) return;
    if (field === "title" && !clean) { element.textContent = previous; return toast("A sticky note needs a title", true); }
    note[field] = field === "title" ? clean.slice(0, 120) : clean.slice(0, 2000);
    element.dataset.saving = "true";
    lastStickyError = "";
    const saved = await persistStickyPosition(note);
    delete element.dataset.saving;
    if (saved) { mirrorStickyNotes(); toast("Sticky note saved"); renderStickyNotes(); }
    else { note[field] = previous; element.textContent = previous; toast(lastStickyError || "The note could not be saved to the trip sheet", true); }
  }

  /** Wraps the selected words in ** ** so they render bold once saved. */
  function wrapStickySelection(element) {
    element.focus();
    const selection = window.getSelection();
    if (!selection || !selection.rangeCount || !element.contains(selection.anchorNode)) return toast("Select the words to make bold first", true);
    const text = selection.toString();
    if (!text.trim()) return toast("Select the words to make bold first", true);
    const bolded = /^\*\*[\s\S]+\*\*$/.test(text) ? text.slice(2, -2) : `**${text.trim()}**`;
    document.execCommand("insertText", false, bolded);
    element.dispatchEvent(new Event("input"));
  }

  function removeInlineActions(card) {
    const bar = card && card.querySelector(".sticky-inline-actions");
    if (bar) bar.remove();
  }

  /** Shows an explicit Save / Cancel bar while a note is being edited in place. */
  function showInlineActions(element) {
    const card = element.closest(".sticky-card, .floating-sticky");
    if (!card || card.querySelector(".sticky-inline-actions")) return;
    const bar = document.createElement("div");
    bar.className = "sticky-inline-actions";
    const boldButton = element.dataset.stickyField === "body" ? '<button type="button" class="bold" data-inline-bold title="Bold the selected words"><b>B</b></button>' : "";
    bar.innerHTML = '<span>Editing…</span>' + boldButton + '<button type="button" data-inline-cancel>Cancel</button><button type="button" class="primary" data-inline-save>✓ Save</button>';
    card.appendChild(bar);
    bar.querySelectorAll("button").forEach((button) => button.addEventListener("mousedown", (event) => event.preventDefault()));
    const bold = bar.querySelector("[data-inline-bold]");
    if (bold) bold.addEventListener("click", () => wrapStickySelection(element));
    bar.querySelector("[data-inline-save]").addEventListener("click", () => { element.dataset.commit = "true"; element.blur(); });
    bar.querySelector("[data-inline-cancel]").addEventListener("click", () => { element.dataset.revert = "true"; element.blur(); renderStickyNotes(); });
  }

  /** Tapping a pinned note raises it above the others. */
  function bindStickyFrontmost() {
    const layer = $("#floatingStickyLayer");
    if (!layer) return;
    $$("[data-floating-sticky]", layer).forEach((article) => {
      article.addEventListener("pointerdown", () => {
        if (article !== layer.lastElementChild) layer.appendChild(article);
      }, true);
    });
  }

  function bindStickyActions() {
    $$('[data-sticky-inline]').forEach((element) => {
      element.addEventListener("pointerdown", (event) => event.stopPropagation());
      element.addEventListener("click", (event) => { event.stopPropagation(); if (document.activeElement !== element) element.focus(); });
      element.addEventListener("keydown", (event) => {
        if (event.key === "Escape") { event.preventDefault(); element.blur(); renderStickyNotes(); }
        if (event.key === "Enter" && (element.dataset.stickyField === "title" || event.metaKey || event.ctrlKey)) { event.preventDefault(); element.blur(); }
      });
      element.addEventListener("focus", () => {
        const note = stickyNotes.find((item) => String(item.id) === String(element.dataset.stickyInline));
        if (note && element.dataset.stickyField === "body") element.textContent = note.body || "";
        if (element.textContent.trim() === "Tap to add details") element.textContent = "";
        showInlineActions(element);
      });
      element.addEventListener("input", () => showInlineActions(element));
      element.addEventListener("blur", () => {
        const card = element.closest(".sticky-card, .floating-sticky");
        if (element.dataset.revert === "true") { delete element.dataset.revert; removeInlineActions(card); return; }
        delete element.dataset.commit;
        removeInlineActions(card);
        saveInlineSticky(element);
      });
    });
    $$('[data-sticky-hide-screen]').forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); setPinnedOnScreen(false); toast("Pinned notes hidden from your screen · still in the sticky panel"); }));
    $$('[data-sticky-pin]').forEach((button) => button.addEventListener("click", (event) => { event.stopPropagation(); const note = stickyNotes.find((item) => item.id === button.dataset.stickyPin); if (note) updateSticky(note.id, { pinned: !note.pinned }); }));
    $$('[data-sticky-complete]').forEach((button) => button.addEventListener("click", () => completeStickyNote(button.dataset.stickyComplete)));
    $$('[data-sticky-diary-reopen]').forEach((button) => button.addEventListener("click", () => reopenStickyDiary(button.dataset.stickyDiaryReopen)));
    $$('[data-sticky-diary-delete]').forEach((button) => button.addEventListener("click", () => deleteStickyDiary(button.dataset.stickyDiaryDelete)));
    $$('[data-sticky-edit]').forEach((button) => button.addEventListener("click", () => showStickyEditor(stickyNotes.find((item) => item.id === button.dataset.stickyEdit))));
    $$('[data-sticky-delete]').forEach((button) => button.addEventListener("click", () => { const note = stickyNotes.find((item) => item.id === button.dataset.stickyDelete); if (note && confirm(`Delete shared sticky note “${note.title}” for everyone?`)) deleteSharedSticky(note); }));
    $$('[data-sticky-autofit]').forEach((button) => button.addEventListener("click", () => { const note = stickyNotes.find((item) => item.id === button.dataset.stickyAutofit), element = $(`[data-floating-sticky="${button.dataset.stickyAutofit}"]`); if (!note || !element) return; element.style.height = "auto"; element.style.width = `${Math.min(430, Math.max(290, element.scrollWidth + 8))}px`; element.style.height = `${Math.min(520, Math.max(190, element.scrollHeight + 8))}px`; const box = element.getBoundingClientRect(); updateSticky(note.id, { width: box.width, height: box.height }); }));
    if (canWriteStickyNotes()) $$('[data-sticky-drag]').forEach((handle) => {
      handle.addEventListener("pointerdown", (event) => {
        if (event.target.closest("button")) return;
        const note = stickyNotes.find((item) => item.id === handle.dataset.stickyDrag), element = handle.closest(".floating-sticky");
        if (!note || !element) return;
        event.preventDefault(); handle.setPointerCapture(event.pointerId);
        const rect = element.getBoundingClientRect(), offsetX = event.clientX - rect.left, offsetY = event.clientY - rect.top;
        const move = (moveEvent) => { const x = Math.max(4, Math.min(innerWidth - element.offsetWidth - 4, moveEvent.clientX - offsetX)); const y = Math.max(76, Math.min(innerHeight - 70, moveEvent.clientY - offsetY)); element.style.left = `${x}px`; element.style.top = `${y}px`; note.x = x; note.y = y; };
        const finish = () => { handle.removeEventListener("pointermove", move); handle.removeEventListener("pointerup", finish); handle.removeEventListener("pointercancel", finish); saveStickyNotes(); persistStickyPosition(note); };
        handle.addEventListener("pointermove", move); handle.addEventListener("pointerup", finish); handle.addEventListener("pointercancel", finish);
      });
    });
    $$('.floating-sticky').forEach((element) => element.addEventListener("pointerup", () => { const note = stickyNotes.find((item) => item.id === element.dataset.floatingSticky); if (!note) return; const box = element.getBoundingClientRect(); note.width = box.width; note.height = box.height; saveStickyNotes(); persistStickyPosition(note); }));
  }

  function ordinalDay(day) {
    const remainder100 = day % 100;
    if (remainder100 >= 11 && remainder100 <= 13) return `${day}th`;
    return `${day}${day % 10 === 1 ? "st" : (day % 10 === 2 ? "nd" : (day % 10 === 3 ? "rd" : "th"))}`;
  }

  function currentHeaderDateTime(now = new Date()) {
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const weekdays = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const time = now.toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit", hour12: true });
    return `◆ ${ordinalDay(now.getDate())}-${months[now.getMonth()]}-${now.getFullYear()} (${weekdays[now.getDay()]}) │ ${time}`;
  }

  function updateHeaderDateTime() {
    const value = currentHeaderDateTime();
    [$("#dashboardDateTime"), $("#hubDateTime")].filter(Boolean).forEach((element) => { if (element.textContent !== value) element.textContent = value; });
    updateTripNotice();
  }

  function updateVersionLabels() {
    const backendLabel = backendVersion ? `v${backendVersion}` : (backendState === "checking" ? "Checking…" : backendState === "configured" ? "On sign-in" : "Not connected");
    if ($("#loginFrontendVersion")) $("#loginFrontendVersion").textContent = `v${frontendVersion}`;
    if ($("#loginBackendVersion")) $("#loginBackendVersion").textContent = backendLabel;
    if ($("#dashboardVersion")) $("#dashboardVersion").textContent = `FE v${frontendVersion} · BE ${backendLabel}`;
    if ($("#hubVersion")) $("#hubVersion").textContent = `FE v${frontendVersion} · BE ${backendLabel}`;
    if ($("#quickExpenseFrontendVersion")) $("#quickExpenseFrontendVersion").textContent = `v${frontendVersion}`;
    if ($("#quickExpenseBackendVersion")) $("#quickExpenseBackendVersion").textContent = backendLabel;
  }

  function updateBackendStatus() {
    const button = $("#connectBackendButton");
    if (button) {
      button.textContent = backendState === "outdated" ? "Update backend settings" : (backendState === "missing" || backendState === "error" ? "Connect backend" : "Backend settings");
      button.classList.toggle("attention", backendState === "outdated" || backendState === "missing" || backendState === "error");
    }
    updateVersionLabels();
  }

  function showBackendSetup(afterConnect) {
    showModal("Connect Google backend", `<form class="modal-form" id="backendForm"><div class="setup-note"><i>G</i><div><b>MyTrip backend v${requiredBackendVersion} or newer required</b><p>Replace Apps Script <code>Code.gs</code>, run <code>setupMyTrip()</code>, and deploy a <b>New version</b>. This enables account login, email OTP, Access &amp; Audit, trip permissions, Drive photos and the Google Sheet registers.</p></div></div><label>Google Apps Script Web App URL<input name="apiUrl" type="url" value="${esc(apiUrl)}" placeholder="https://script.google.com/macros/s/…/exec" autocomplete="url" required></label><p class="form-help">Use the deployed <b>/exec</b> URL, not the testing <b>/dev</b> URL. Login, audit, OTP, traveller credentials, photo gallery, version and data capabilities are checked before saving.</p><a class="setup-guide-link" href="SETUP-GUIDE.md" target="_blank" rel="noreferrer">Open the Google setup guide ↗</a><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Test and connect</button></div></form>`);
    const form = $("#backendForm");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const candidate = String(new FormData(form).get("apiUrl") || "").trim();
      if (!validApiUrl(candidate)) return toast("Enter a valid Apps Script URL ending in /exec", true);
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true; submit.textContent = "Checking…";
      try {
        const info = await verifyBackendVersion(candidate);
        apiUrl = candidate; backendVersion = String(info.version || ""); backendInfo = info; backendVerifiedAt = Date.now(); backendVerifiedUrl = candidate; backendState = "ready"; saveStoredApiUrl(candidate); updateBackendStatus(); closeModal(); toast(`Google backend version ${backendVersion} connected`);
        if (typeof afterConnect === "function") afterConnect();
      } catch (error) {
        backendState = error.code === "BACKEND_UPGRADE_REQUIRED" ? "outdated" : "error";
        updateBackendStatus();
        toast(error.code === "BACKEND_UPGRADE_REQUIRED" ? error.message : `Could not connect: ${error.message}`, true);
        submit.disabled = false; submit.textContent = "Test version 4.6 & connect";
      }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  /* ---- personal trip order: each login arranges its own trip library ---- */
  function savedTripOrder() {
    return (state.libraryTrips || [])
      .filter((trip) => Number(trip.listOrder) > 0)
      .sort((a, b) => Number(a.listOrder) - Number(b.listOrder))
      .map((trip) => String(trip.tripId));
  }
  function orderedTrips(trips) {
    const order = savedTripOrder();
    if (!order.length) return [...trips];
    return [...trips].sort((a, b) => {
      const indexA = order.indexOf(String(a.tripId)), indexB = order.indexOf(String(b.tripId));
      if (indexA < 0 && indexB < 0) return 0;
      if (indexA < 0) return 1;
      if (indexB < 0) return -1;
      return indexA - indexB;
    });
  }
  /** Writes the shared order to the Trips sheet so every login sees it. */
  async function saveTripOrder(ids) {
    const order = ids.map(String);
    (state.libraryTrips || []).forEach((trip) => {
      const position = order.indexOf(String(trip.tripId));
      trip.listOrder = position < 0 ? 0 : (position + 1) * 10;
    });
    if (state.demoMode) return true;
    try { await api("setTripListOrder", { order, tripId: (state.libraryTrips[0] || {}).tripId || "", ...adminAuth(state.administratorSecret || state.pin) }); return true; }
    catch (error) { toast(error.message, true); return false; }
  }
  async function moveTripInOrder(tripId, direction, trips) {
    const ids = orderedTrips(trips).map((trip) => String(trip.tripId));
    const index = ids.indexOf(String(tripId));
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return false;
    ids.splice(target, 0, ids.splice(index, 1)[0]);
    return await saveTripOrder(ids);
  }
  /** Order + visibility controls as one bar: absolute on desktop, full-width row on mobile. */
  function libraryCoverTheme(trip) {
    const name = String(trip.destination || "") + " " + String(trip.name || "");
    if (/goa|beach|coast|pondicherry|puducherry|andaman/i.test(name)) return "coast";
    if (/kerala|alappuzha|alleppey|backwater|kumarakom/i.test(name)) return "water";
    if (/mysur|mysor|palace|heritage|jaipur|hampi/i.test(name)) return "heritage";
    if (/munnar|ooty|hill|mountain|kodaikanal|coorg/i.test(name)) return "mountain";
    return "journey";
  }
  function libraryCover(trip) {
    const today = new Date(); today.setHours(12, 0, 0, 0);
    const s = new Date(`${trip.startDate}T12:00:00`), e = new Date(`${trip.endDate || trip.startDate}T12:00:00`);
    let chip = "";
    if (!isNaN(s)) {
      const d = Math.round((s - today) / 86400000);
      chip = d > 1 ? `In ${d} days` : d === 1 ? "Tomorrow" : today <= e ? "On trip now" : "Completed";
    }
    const url = String(trip.photoUrl || "").trim();
    const letter = esc(String(trip.destination || trip.name || "T").trim().charAt(0).toUpperCase());
    const thumb = url ? tripThumbs()[String(trip.tripId || "").toUpperCase()] : "";
    return `<div class="library-cover cover-theme-${libraryCoverTheme(trip)}${url ? " has-photo" : ""}" data-cover-trip="${esc(String(trip.tripId || "").toUpperCase())}">${url ? `<img src="${esc(thumb || url)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" data-letter="${letter}">` : `<span class="library-cover-letter scenic-letter" aria-hidden="true">${letter}</span>`}${chip ? `<b class="library-chip${chip === "Completed" ? " done" : chip === "On trip now" ? " live" : ""}">${chip}</b>` : ""}</div>`;
  }

  function tripCardTools(trip, position, total) {
    return `<span class="trip-card-tools">${tripOrderControls(trip, position, total)}${tripVisibilityButton(trip)}</span>`;
  }

  function tripOrderControls(trip, position, total) {
    return `<span class="trip-order-controls"><b title="Position in your list">#${position + 1}</b><button type="button" data-move-trip="${esc(trip.tripId)}" data-direction="-1"${position === 0 ? " disabled" : ""} aria-label="Move up">↑</button><button type="button" data-move-trip="${esc(trip.tripId)}" data-direction="1"${position === total - 1 ? " disabled" : ""} aria-label="Move down">↓</button></span>`;
  }

  /* ---- personal hidden trips: kept out of this login's library view ---- */
  /* Hidden state and list order live in the Trips sheet, so they apply to
     every login on every device until the Administrator changes them. */
  function isTripHidden(tripId) {
    const trip = (state.libraryTrips || []).find((item) => String(item.tripId) === String(tripId));
    return Boolean(trip && trip.listHidden === true);
  }
  async function toggleTripHidden(tripId) {
    const trip = (state.libraryTrips || []).find((item) => String(item.tripId) === String(tripId));
    if (!trip) return false;
    const hidden = !(trip.listHidden === true);
    trip.listHidden = hidden;
    try {
      if (!state.demoMode) await api("setTripListHidden", { tripId, hidden, ...adminAuth(state.administratorSecret || state.pin) });
      toast(hidden ? `${tripId} hidden for everyone` : `${tripId} visible again`);
      return true;
    } catch (error) { trip.listHidden = !hidden; toast(/listHidden|not found/i.test(error.message) ? "Deploy backend 4.10.0 first: replace Code.gs, run runAll(), then Deploy a New version." : error.message, true); return false; }
  }
  function visibleLibraryTrips(trips) {
    state.libraryTrips = trips || state.libraryTrips || [];
    const all = orderedTrips(state.libraryTrips);
    return state.showHiddenTrips ? all : all.filter((trip) => !isTripHidden(trip.tripId));
  }
  function hiddenTripsBar(trips) {
    const count = (trips || []).filter((trip) => isTripHidden(trip.tripId)).length;
    if (!count && !state.showHiddenTrips) return "";
    return `<button id="toggleHiddenTrips" class="secondary-action${state.showHiddenTrips ? " on" : ""}" type="button"><i aria-hidden="true">${state.showHiddenTrips ? "◉" : "◎"}</i><span>${state.showHiddenTrips ? `Hide ${count} trips again` : `Show ${count} hidden trips`}</span></button>`;
  }
  function tripVisibilityButton(trip) {
    return `<button type="button" class="trip-hide-button${isTripHidden(trip.tripId) ? " hidden-on" : ""}" data-hide-trip="${esc(trip.tripId)}" title="${isTripHidden(trip.tripId) ? "Show this trip in your list" : "Hide this trip from your list"}">${isTripHidden(trip.tripId) ? "◎" : "◉"}</button>`;
  }

  function tripEnabled(trip) { return trip.enabled !== false && String(trip.enabled).toUpperCase() !== "FALSE"; }

  async function openListedTrip(tripId, pin, demoMode, role, traveller) {
    try {
      if (demoMode) {
        const summary = demoTrips.find((trip) => trip.tripId === tripId);
        if (!summary) return toast(`Trip ${tripId} is not available in the preview`, true);
        const bundle = clone(demo); bundle.trip = { ...bundle.trip, ...summary };
        /* the sample bundle only holds records for the sample trip — every other
           preview trip opens empty instead of showing another trip's data */
        if (String(demo.trip.tripId) !== String(tripId)) {
          ["itinerary", "places", "experiences", "expenses", "photos", "stickyNotes", "stickyDiary"].forEach((key) => { bundle[key] = []; });
        }
        if (traveller) {
          const assignment = bundle.assignments.find((item) => item.travellerId === traveller.travellerId && item.tripId === tripId) || { photoLimit: 0 };
          const photoCount = bundle.photos.filter((photo) => photo.uploaderId === traveller.travellerId).length;
          const photoLimit = Number(assignment.photoLimit || 0);
          bundle.permissions = { viewItinerary: true, viewExperiences: true, viewPlaces: true, viewExpenses: assignment.canViewExpenses !== false, viewTravellers: true, printReports: true, writeStickyNotes: false, viewPhotos: true, photoUploadsEnabled: true, photoUploadLimit: photoLimit, photoUploadCount: photoCount, photoUploadRemaining: Math.max(0, photoLimit - photoCount), addPhotos: photoCount < photoLimit };
        } else bundle.permissions = { viewPhotos: true, addPhotos: true, photoUploadsEnabled: true, photoUploadCount: bundle.photos.length };
        closeModal(); await openTrip(bundle, pin, true, traveller ? traveller.name : ((summary && summary.createdBy) || state.accountUsername || "Administrator"), role, traveller ? traveller.travellerId : "", traveller ? "personal" : "admin");
      } else {
        const payload = { tripId, username: state.accountUsername, password: pin, pin, ...(traveller ? { travellerId: traveller.travellerId } : {}) };
        const cached = readCachedTrip(tripId);
        if (cached && cached.meta && cached.meta.role === role && (traveller ? String(cached.meta.travellerId || "") === String(traveller.travellerId) && cached.meta.loginMode === "personal" : !cached.meta.travellerId && (cached.meta.loginMode || "admin") === "admin")) {
          closeModal();
          await openTrip({ ...cached.data, _settlementSnapshotCached: true }, pin, false, cached.meta.name, cached.meta.role, cached.meta.travellerId || "", cached.meta.loginMode || "admin");
          syncPill("refreshing");
          const refreshRevision = financialMutationRevision;
          const refreshPrincipal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`;
          api("getTrip", payload).then((fresh) => {
            if (!fresh || !state.data || refreshRevision !== financialMutationRevision || refreshPrincipal !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}` || String(state.data.trip.tripId) !== String(tripId)) return syncPill("");
            mergeTripSection(fresh);
            cacheTripBundle(state.data, cached.meta);
            const y = window.scrollY; loadStickyNotes(); hydrateShell(); render(); updatePrintArea(); stickyRefreshAt = Date.now(); try { window.scrollTo(0, y); } catch {}
            syncPill("done");
          }).catch(() => syncPill(navigator.onLine === false ? "offline" : ""));
          return;
        }
        showSkeleton();
        const bundle = await api("getTrip", payload);
        if (!bundle || !bundle.trip) { hideSkeletonSafe(); return toast("This trip could not be opened. It may have been removed or hidden. Please pick it again from the list.", true); }
        if (bundle && bundle.trip && String(bundle.trip.tripId).trim().toUpperCase() !== String(tripId).trim().toUpperCase()) {
          return toast(`The server returned ${bundle.trip.tripId} instead of ${tripId}. Please try again.`, true);
        }
        const meta = { name: traveller ? traveller.name : bundle.trip.createdBy, role, travellerId: traveller ? traveller.travellerId : "", loginMode: traveller ? "personal" : "admin" };
        cacheTripBundle(bundle, meta);
        closeModal(); await openTrip(bundle, pin, false, meta.name, role, meta.travellerId, meta.loginMode);
      }
    } catch (error) { toast(error.message, true); }
  }

  /** Administrator: how long any login may stay idle before it is signed out. */
  function showIdleSignoutSetting(administratorSecret, trips, demoMode) {
    showModal("Auto sign-out", `<form class="modal-form" id="idleSignoutForm"><div class="security-note"><i>⏻</i><p>Every Administrator and traveller login is signed out after this much inactivity, on every device. The change applies from each person's next action.</p></div><div class="idle-choice-grid">${idleChoices.map((minutes) => `<label class="idle-choice"><input type="radio" name="minutes" value="${minutes}"${minutes === idleMinutes ? " checked" : ""}><span>${idleLabel(minutes)}</span></label>`).join("")}</div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save for everyone</button></div></form>`);
    const form = $("#idleSignoutForm");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const minutes = Number(new FormData(form).get("minutes"));
      const submit = form.querySelector("button[type=submit]");
      submit.disabled = true; submit.textContent = "Saving…";
      try {
        if (!demoMode) await api("setIdleTimeout", { minutes, ...adminAuth(administratorSecret) });
        applyIdleMinutes(minutes);
        closeModal(); renderAllTrips(state.libraryTrips || trips, administratorSecret, demoMode);
        toast(`Auto sign-out set to ${idleLabel(minutes)} for everyone`);
      } catch (error) { submit.disabled = false; submit.textContent = "Save for everyone"; toast(error.message, true); }
    });
    $("[data-cancel]").addEventListener("click", closeModal);
  }

  function systemHealthDemo() {
    return { status: "ready", version: requiredBackendVersion, responseMs: 82, missingColumns: 0, trips: demoTrips.length, activeTrips: demoTrips.filter(tripEnabled).length, travellers: demoTravellerAccounts.length, activeTravellers: demoTravellerAccounts.length, activeQuickLinks: 2, photos: 18, expenses: 64, lastActivityAt: new Date().toISOString(), spreadsheetName: "MyTrip Data", spreadsheetUrl: "", rootFolderUrl: "", sheets: [{ name: "Trips", status: "ready", rows: demoTrips.length }, { name: "Expenses", status: "ready", rows: 64 }, { name: "TripPhotos", status: "ready", rows: 18 }, { name: "TravellerAccounts", status: "ready", rows: demoTravellerAccounts.length }], backup: { nightly: true, count: 7, lastAt: new Date(Date.now() - 86400000).toISOString(), folderUrl: "" } };
  }

  function systemHealthMarkup(info) {
    const ready = info.status === "ready" && !Number(info.missingColumns || 0);
    const cards = [
      ["Backend", `v${esc(info.version || "—")}`, ready ? "Healthy" : "Attention", "teal"],
      ["Spreadsheet", `${Number(info.sheets?.length || 0)} sheets`, info.missingColumns ? `${info.missingColumns} missing columns` : "Structure ready", info.missingColumns ? "coral" : "blue"],
      ["Backups", String(info.backup?.count || 0), info.backup?.nightly ? "Nightly backup on" : "Nightly backup off", "gold"],
      ["Response", `${Number(info.networkMs || info.responseMs || 0)} ms`, info.networkMs ? "Full round-trip" : "Backend processing", "purple"],
      ["Trips", `${Number(info.activeTrips || 0)}/${Number(info.trips || 0)}`, "Active / total", "teal"],
      ["Travellers", `${Number(info.activeTravellers || 0)}/${Number(info.travellers || 0)}`, "Active / total", "blue"],
      ["Quick links", String(info.activeQuickLinks || 0), "Currently active", "gold"],
      ["Records", `${Number(info.expenses || 0)} · ${Number(info.photos || 0)}`, "Expenses · photos", "purple"]
    ];
    const sheetRows = (info.sheets || []).map((sheet) => `<tr><td><b>${esc(sheet.name)}</b></td><td>${Number(sheet.rows || 0)}</td><td><span class="health-status ${sheet.status === "ready" ? "ready" : "attention"}">${sheet.status === "ready" ? "Ready" : "Attention"}</span></td><td>${sheet.missing?.length ? esc(sheet.missing.join(", ")) : "—"}</td></tr>`).join("");
    return `<section class="system-health"><div class="health-hero ${ready ? "ready" : "attention"}"><i>${ready ? "✓" : "!"}</i><div><span>SYSTEM HEALTH</span><h3>${ready ? "MyTrip is ready" : "MyTrip needs attention"}</h3><p>Checked ${new Date(info.checkedAt || Date.now()).toLocaleString()} · latest activity ${info.lastActivityAt ? new Date(info.lastActivityAt).toLocaleString() : "not recorded"}</p></div></div><div class="health-grid">${cards.map(([label, value, help, colour]) => `<article class="${colour}"><small>${label}</small><b>${value}</b><span>${help}</span></article>`).join("")}</div><div class="health-table-wrap"><table><thead><tr><th>Google Sheet</th><th>Rows</th><th>Status</th><th>Missing columns</th></tr></thead><tbody>${sheetRows}</tbody></table></div><div class="health-links">${info.spreadsheetUrl ? `<a href="${esc(info.spreadsheetUrl)}" target="_blank" rel="noopener">Open spreadsheet ↗</a>` : ""}${info.rootFolderUrl ? `<a href="${esc(info.rootFolderUrl)}" target="_blank" rel="noopener">Open MyTrip Drive folder ↗</a>` : ""}${info.backup?.folderUrl ? `<a href="${esc(info.backup.folderUrl)}" target="_blank" rel="noopener">Open backups ↗</a>` : ""}</div><div class="form-actions health-actions"><button type="button" id="healthRefresh">↻ Refresh</button><button type="button" id="healthBackup">Create backup</button><button type="button" id="healthRepair">Repair safely</button></div></section>`;
  }

  async function openSystemHealth() {
    if (!isAdmin()) return toast("Administrator access required", true);
    showModal("System Health", `<div class="access-audit-loading"><i>◆</i><b>Checking MyTrip…</b><p>Reviewing sheets, Drive folders, backups and response time.</p></div>`);
    try {
      const started = performance.now();
      const info = state.demoMode ? systemHealthDemo() : await api("getSystemHealth", adminAuth(state.administratorSecret || state.pin));
      if (!state.demoMode) info.networkMs = Math.round(performance.now() - started);
      $("#modalBody").innerHTML = systemHealthMarkup(info);
      const nightly = document.createElement("button"); nightly.type = "button"; nightly.id = "healthNightly"; nightly.textContent = info.backup?.nightly ? "Pause nightly backups" : "Enable nightly backups"; $(".health-actions").appendChild(nightly);
      nightly.addEventListener("click", async () => { const enabled = !info.backup?.nightly; if (!confirm(`${enabled ? "Enable" : "Pause"} the automatic nightly spreadsheet backup? Existing backups remain unchanged.`)) return; nightly.disabled = true; try { if (!state.demoMode) await api("setSystemNightlyBackup", { ...adminAuth(state.administratorSecret || state.pin), enabled }); toast(`Nightly backups ${enabled ? "enabled" : "paused"}`); openSystemHealth(); } catch (error) { nightly.disabled = false; toast(error.message, true); } });
      $("#healthRefresh").addEventListener("click", openSystemHealth);
      $("#healthBackup").addEventListener("click", async (event) => { const button = event.currentTarget; button.disabled = true; try { if (!state.demoMode) await api("runSystemBackup", adminAuth(state.administratorSecret || state.pin)); toast("Backup created"); await openSystemHealth(); } catch (error) { button.disabled = false; toast(error.message, true); } });
      $("#healthRepair").addEventListener("click", async (event) => { if (!confirm("Run a safe structure repair? No trip rows or credentials will be deleted.")) return; const button = event.currentTarget; button.disabled = true; try { if (!state.demoMode) await api("repairSystemHealth", adminAuth(state.administratorSecret || state.pin)); toast("Structure checked and repaired"); await openSystemHealth(); } catch (error) { button.disabled = false; toast(error.message, true); } });
    } catch (error) { $("#modalBody").innerHTML = `<div class="danger-note"><b>Health check could not finish</b><p>${esc(error.message)}</p></div>`; }
  }

  function tripLibraryBrandGraphic() {
    return `<img class="ex-library-brand" src="./welcome-v1.webp" width="1024" height="500" alt="Travel together. Stay organised. Plan trips, split expenses and settle balances." decoding="async" onerror="this.hidden=true">`;
  }
  function signatureTripFinance(trip) {
    const budget = Math.max(0, Number(trip.budget) || 0), spent = Number(trip.spent) || 0, remaining = budget - spent;
    const used = budget > 0 ? Math.round(spent / budget * 100) : 0;
    return `<section class="signature-finance" aria-label="Trip budget summary"><div class="signature-money"><span><small>Budget</small><b>${budget ? money.format(budget) : "Not set"}</b></span><span><small>Spent</small><b>${money.format(spent)}</b></span><span class="${budget && remaining < 0 ? "over" : ""}"><small>${budget && remaining < 0 ? "Over budget" : "Remaining"}</small><b>${budget ? money.format(Math.abs(remaining)) : "—"}</b></span></div><div class="trip-budget-meter ${budget && remaining < 0 ? "over" : ""}"><span><i style="width:${budget ? Math.max(0,Math.min(100,used)) : 0}%"></i></span><small>${budget ? used+"% used" : "No budget set"}</small></div></section>`;
  }
  function signatureJourneyArt() {
    return '<div class="signature-route" aria-hidden="true"><svg viewBox="0 0 300 120" xmlns="http://www.w3.org/2000/svg"><path d="M12 98C55 100 35 20 95 38S145 112 192 56 247 21 278 15" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="5 6"/><circle cx="12" cy="98" r="5" fill="currentColor"/><circle cx="192" cy="56" r="5" fill="currentColor"/><path d="M95 22c-15 0-19 15 0 33 19-18 15-33 0-33z" fill="currentColor" opacity=".3"/><circle cx="95" cy="34" r="4" fill="currentColor"/><path d="M263 18l-17-5 2-4 18 2 13-12 4 2-8 14 13 8-3 3-18-5-10 9-4-2z" fill="currentColor"/></svg><span>Every journey begins with a plan.</span></div>';
  }
  function renderAllTrips(trips, administratorSecret, demoMode) {
    loadProfilePhotos(); setTimeout(refreshTripThumbs, 0);
    const items = visibleLibraryTrips(trips);
    const activeTrips = trips.filter(tripEnabled).length;
    const assignedProfiles = trips.reduce((sum, trip) => sum + Number(trip.assignedTravellerCount || 0), 0);
    const totalSpent = trips.reduce((sum, trip) => sum + Number(trip.spent || 0), 0);
    const upcomingTrips = trips.filter((trip) => tripEnabled(trip) && String(trip.endDate || "") >= localDateKey()).length;
    const todayKey = localDateKey();
    const validTrips = trips.filter((trip) => /^\d{4}-\d{2}-\d{2}$/.test(String(trip.startDate || "")) && /^\d{4}-\d{2}-\d{2}$/.test(String(trip.endDate || trip.startDate || "")));
    const totalBudget = trips.reduce((sum, trip) => sum + Math.max(0, Number(trip.budget || 0)), 0);
    const completedTrips = trips.filter((trip) => String(trip.endDate || trip.startDate || "") < todayKey).length;
    const upcomingList = trips.filter((trip) => tripEnabled(trip) && String(trip.startDate || "") >= todayKey).sort((a, b) => String(a.startDate).localeCompare(String(b.startDate)));
    const nextTrip = upcomingList[0] || null;
    const daysToNextTrip = nextTrip ? Math.max(0, daysBetween(todayKey, String(nextTrip.startDate))) : null;
    const plannedTripDays = validTrips.reduce((sum, trip) => sum + Math.max(0, daysBetween(String(trip.startDate), String(trip.endDate || trip.startDate)) + 1), 0);
    const budgetUtilization = totalBudget > 0 ? Math.round(totalSpent / totalBudget * 100) : 0;
    const highestSpendTrip = [...trips].sort((a, b) => Number(b.spent || 0) - Number(a.spent || 0))[0] || null;
    const topSpendTrips = [...trips].filter((trip) => Number(trip.spent || 0) > 0).sort((a, b) => Number(b.spent || 0) - Number(a.spent || 0)).slice(0, 5);
    const maxTripSpend = Math.max(1, ...topSpendTrips.map((trip) => Number(trip.spent || 0)));
    const spendBars = topSpendTrips.map((trip) => `<div class="trip-intel-bar"><div><b>${esc(trip.name || trip.tripId)}</b><small>${esc(trip.destination || trip.tripId)}</small></div><span><i style="width:${Math.max(3, Number(trip.spent || 0) / maxTripSpend * 100)}%"></i></span><strong>${money.format(Number(trip.spent || 0))}</strong></div>`).join("");
    const intelligencePanel = `<section class="trip-intelligence" aria-label="Trip intelligence dashboard"><header><div><h2>Analytics</h2></div><span class="trip-intel-period">ALL-TIME SUMMARY</span></header><div class="trip-intel-metrics"><article><small>TOTAL TRIPS</small><b>${trips.length}</b><span>${activeTrips} enabled</span></article><article><small>PLANNED TRIP-DAYS</small><b>${plannedTripDays}</b><span>Inclusive calendar days</span></article><article><small>COMPLETED TRIPS</small><b>${completedTrips}</b><span>Based on end date</span></article><article><small>TOTAL BUDGET</small><b>${money.format(totalBudget)}</b><span>${budgetUtilization}% utilised</span></article></div><div class="trip-intel-lower"><article class="trip-intel-next"><span>NEXT UPCOMING TRIP</span>${nextTrip ? `<b>${esc(nextTrip.name || nextTrip.tripId)}</b><p>${esc(nextTrip.destination || "")} · ${displayDate(nextTrip.startDate, { day: "numeric", month: "short", year: "numeric" })}</p><strong>${daysToNextTrip === 0 ? "Starts today" : `${daysToNextTrip} days to go`}</strong>` : `<b>No upcoming trip</b><p>Create or enable a future trip to see its countdown.</p>`}<small>${upcomingTrips} enabled trips not yet ended</small></article><article class="trip-intel-highest"><span>HIGHEST-SPENDING TRIP</span>${highestSpendTrip ? `<b>${esc(highestSpendTrip.name || highestSpendTrip.tripId)}</b><p>${esc(highestSpendTrip.destination || "")}</p><strong>${money.format(Number(highestSpendTrip.spent || 0))}</strong>` : `<b>No spending recorded</b><p>Trip spend totals will appear here.</p>`}<small>Across all listed trips</small></article></div><article class="trip-intel-chart"><header><div><span>SPENDING COMPARISON</span><b>Highest-spending trips</b></div><small>Top ${topSpendTrips.length} by recorded spend</small></header>${spendBars || `<p class="trip-intel-empty">No trip spending data is available yet.</p>`}<p class="trip-intel-footnote">This chart compares total spending by trip. Monthly trends require dated expense records, which are not included in the administrator trip summary.</p></article><section class="trip-intel-dated"><header><div><span>DATED TRANSACTIONS</span><b>Monthly &amp; destination analytics</b></div><button id="loadDatedTripAnalytics" type="button">Load detailed analytics</button></header><p>Fetches each trip’s actual expense records on request. No estimates or sample monthly figures are used.</p><div id="datedTripAnalyticsResult" aria-live="polite"></div></section></section>`;

    const cards = items.map((trip, position) => `<article class="trip-library-card signature-trip-card ${tripEnabled(trip) ? "" : "disabled-trip"}" data-trip-enabled="${tripEnabled(trip) ? "true" : "false"}" data-trip-start="${esc(trip.startDate || "")}" data-trip-end="${esc(trip.endDate || trip.startDate || "")}" data-trip-spent="${Number(trip.spent || 0)}" data-trip-budget="${Number(trip.budget || 0)}" data-trip-order="${position}">${libraryCover(trip)}<div class="trip-card-copy"><h3>${esc(trip.name)}</h3><span class="trip-code">${esc(trip.tripId)}</span><p>${esc(trip.destination)} · ${displayDate(trip.startDate, { day: "numeric", month: "short", year: "numeric" })}–${displayDate(trip.endDate, { day: "numeric", month: "short", year: "numeric" })}</p><small>${Number(trip.travellerCount || 0)} travellers${trip.startDate && trip.endDate && daysBetween(trip.startDate,trip.endDate)>=0 ? ` · ${daysBetween(trip.startDate,trip.endDate)+1} days` : ""}</small><b class="status-pill ${tripEnabled(trip) ? "active" : "disabled"}">${tripEnabled(trip) ? "ACCESS ENABLED" : "ACCESS DISABLED"}</b></div>${signatureTripFinance(trip)}<div class="trip-card-actions"><button class="trip-open-primary" data-open-admin-trip="${esc(trip.tripId)}" type="button">Open trip →</button><details class="library-trip-menu"><summary aria-label="Manage trip">Manage</summary><div><p class="ex-trip-meta">Organiser ${esc(trip.createdBy || "—")} · ${Number(trip.assignedTravellerCount || 0)} assigned profiles${trip.updatedAt ? ` · Updated ${displayDate(String(trip.updatedAt).slice(0, 10))}` : ""}</p>${tripCardTools(trip, position, items.length)}<button data-edit-listed-trip="${esc(trip.tripId)}" type="button">✎ Edit details</button><button data-assign-trip="${esc(trip.tripId)}" type="button">♙ Travellers & access</button><button data-toggle-trip="${esc(trip.tripId)}" data-enabled="${tripEnabled(trip)}" type="button">${tripEnabled(trip) ? "○ Disable trip" : "● Enable trip"}</button><button class="danger-link" data-delete-trip="${esc(trip.tripId)}" type="button">Delete permanently</button></div></details></div></article>`).join("");
    const commandCentre = `<section class="admin-command-center ex-admin-tools" aria-label="Administrator control centre"><details class="mp-disclosure mp-admin-tools"><summary>Administration & statistics</summary><div class="admin-command-stats"><article><i>◆</i><span><small>Enabled trips</small><b>${activeTrips}</b></span></article><article><i>⌁</i><span><small>UPCOMING</small><b>${upcomingTrips}</b></span></article><article><i>♙</i><span><small>ASSIGNMENTS</small><b>${assignedProfiles}</b></span></article><article><i>₹</i><span><small>TOTAL SPENT</small><b>${money.format(totalSpent)}</b></span></article></div><div class="admin-command-actions">${!demoMode ? '<button id="createClosedTestTrip" type="button"><i>✓</i><span><b>Closed testing trip</b><small>Create or open dedicated test trip</small></span></button>' : ""}<button id="manageTravellerAccounts" type="button"><i>♙</i><span><b>Traveller profiles</b><small>Accounts, access and limits</small></span></button><button id="globalAccessAudit" type="button"><i>◆</i><span><b>Access &amp; audit</b><small>Sign-ins, links and changes</small></span></button><button id="systemHealthButton" type="button"><i>✓</i><span><b>System Health</b><small>Sheets, Drive and backups</small></span></button><button id="changeAdministratorLogin" type="button"><i>⚿</i><span><b>Login &amp; email OTP</b><small>Administrator security</small></span></button><button id="testingTabSetting" type="button" data-testing-tab><i>⚙</i><span><b>Testing tab</b><small>${testingTabEnabled() ? "Shown" : "Hidden"} · this device</small></span></button><button id="idleSignoutSetting" type="button"><i>⏻</i><span><b>Auto sign-out</b><small>${idleLabel(idleMinutes)} for everyone</small></span></button>${hiddenTripsBar(trips)}<button id="resetTripOrder" type="button"><i>↕</i><span><b>Reset trip order</b><small>Restore automatic order</small></span></button></div></details></section>`;
    $("#accountHubContent").innerHTML = `<section class="account-hub-shell ex-library"><header class="ex-library-heading ex-branded-heading signature-heading"><div class="ex-library-title"><h1>My trips</h1><p>${items.length} visible ${items.length === 1 ? "trip" : "trips"} · Administrator</p><button id="createFromTrips" type="button" class="ex-primary">＋ Create trip</button><div class="ex-hero-stats" aria-label="Visible trip summary"><span><b>${items.length}</b> Trips</span><span><b>${items.filter(t => String(t.startDate || "") > todayKey).length}</b> Upcoming</span><span><b>${items.filter(t => String(t.endDate || t.startDate || "") && String(t.endDate || t.startDate || "") < todayKey).length}</b> Completed</span><span><b>${items.reduce((sum,t)=>sum+Number(t.travellerCount||0),0)}</b> Traveller entries</span></div></div>${signatureJourneyArt()}${tripLibraryBrandGraphic()}</header><div class="ex-library-list"><div class="trip-library-tools" role="search" aria-label="Search and filter trips"><label class="trip-library-search"><span aria-hidden="true">⌕</span><input id="tripLibrarySearch" type="search" placeholder="Search trips, destinations or trip ID…" autocomplete="off" aria-label="Search trips"></label><label class="trip-library-filter"><span>STATUS</span><select id="tripLibraryStatus" aria-label="Filter trips by status"><option value="all">All trips</option><option value="active">Access enabled</option><option value="upcoming">Upcoming</option><option value="completed">Completed</option><option value="disabled">Disabled</option></select></label><label class="trip-library-sort"><span>SORT BY</span><select id="tripLibrarySort" aria-label="Sort trips"><option value="default">Custom order</option><option value="date-new">Start date · Newest</option><option value="date-old">Start date · Oldest</option><option value="spent-high">Spending · Highest</option><option value="spent-low">Spending · Lowest</option><option value="budget-high">Budget · Highest</option><option value="budget-low">Budget · Lowest</option></select></label><span id="tripLibraryResultCount" class="trip-library-result-count">${items.length} trips</span></div><div class="trip-library admin-library">${cards || `<div class="empty-trips"><b>No trips yet</b><p>Create your first trip to get started.</p></div>`}</div></div><div class="ex-library-secondary">${commandCentre}<details class="mp-disclosure mp-analytics"><summary>Travel analytics</summary>${intelligencePanel}</details><details class="mp-disclosure mp-account-note"><summary>Account & profile</summary><div class="ex-profile"><i class="avatar-edit admin-avatar" data-photo-upload="admin" title="Change administrator photo">${avatarSlot({ name: state.currentUser || "Administrator", isAdmin: true })}<em>📷</em></i><div><b>${esc(state.accountUsername)}</b>${contactVerificationBadges(state.accountProfile || {})}</div></div><p class="global-access-note">This administrator account controls all trips and traveller profiles.</p></details></div></section>`;
    const datedAnalyticsButton = $("#loadDatedTripAnalytics");
    if (datedAnalyticsButton) datedAnalyticsButton.addEventListener("click", async () => {
      const output = $("#datedTripAnalyticsResult");
      if (!output || datedAnalyticsButton.disabled) return;
      datedAnalyticsButton.disabled = true;
      datedAnalyticsButton.textContent = "Loading trip records…";
      output.innerHTML = '<p class="trip-intel-loading">Loading dated expense records securely from each trip…</p>';
      try {
        const monthly = new Map(), destinations = new Map();
        let actualSpend = 0, allExpenseSpend = 0, datedRows = 0, totalExpenseRows = 0, loadedTripCount = 0, loadedTravelDays = 0;
        const varianceRows = [];
        for (let index = 0; index < trips.length; index++) {
          const trip = trips[index];
          const bundle = demoMode
            ? (String(demo.trip.tripId) === String(trip.tripId) ? demo : null)
            : await api("getTrip", { tripId: trip.tripId, username: state.accountUsername, password: administratorSecret, pin: administratorSecret });
          if (!bundle || !Array.isArray(bundle.expenses)) continue;
          loadedTripCount++;
          const tripStart = String((bundle.trip && bundle.trip.startDate) || trip.startDate || ""), tripEnd = String((bundle.trip && bundle.trip.endDate) || trip.endDate || tripStart);
          if (/^\\d{4}-\\d{2}-\\d{2}$/.test(tripStart) && /^\\d{4}-\\d{2}-\\d{2}$/.test(tripEnd)) loadedTravelDays += Math.max(1, daysBetween(tripStart, tripEnd) + 1);
          const tripSpend = bundle.expenses.reduce((sum, expense) => sum + Math.max(0, Number(expense.amount || 0)), 0);
          allExpenseSpend += tripSpend;
          const budget = Math.max(0, Number((bundle.trip && bundle.trip.budget) || trip.budget || 0));
          varianceRows.push({ name: trip.name || trip.tripId, budget, spend: tripSpend, variance: budget - tripSpend });
          const destination = String((bundle.trip && bundle.trip.destination) || trip.destination || "Unspecified").trim() || "Unspecified";
          const dest = destinations.get(destination) || { name: destination, spend: 0, count: 0 };
          dest.spend += tripSpend; dest.count += bundle.expenses.length; destinations.set(destination, dest);
          bundle.expenses.forEach((expense) => {
            const amount = Math.max(0, Number(expense.amount || 0));
            totalExpenseRows++;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(String(expense.date || ""))) return;
            const monthKey = String(expense.date).slice(0, 7);
            const month = monthly.get(monthKey) || { key: monthKey, spend: 0, count: 0 };
            month.spend += amount; month.count++; monthly.set(monthKey, month);
            actualSpend += amount; datedRows++;
          });
        }
        const months = [...monthly.values()].sort((a, b) => a.key.localeCompare(b.key));
        const monthMax = Math.max(1, ...months.map((item) => item.spend));
        const monthBars = months.slice(-12).map((item) => `<div class="trip-intel-bar"><div><b>${esc(new Date(item.key + "-15T12:00:00").toLocaleDateString("en-IN", { month: "short", year: "2-digit" }))}</b><small>${item.count} dated entries</small></div><span><i style="width:${Math.max(2, item.spend / monthMax * 100)}%"></i></span><strong>${money.format(item.spend)}</strong></div>`).join("");
        const destRows = [...destinations.values()].sort((a, b) => b.spend - a.spend).slice(0, 5).map((item) => `<div class="trip-intel-destination"><b>${esc(item.name)}</b><span>${item.count} expenses</span><strong>${money.format(item.spend)}</strong></div>`).join("");
        const totalBudgetVariance = varianceRows.reduce((sum, item) => sum + item.variance, 0);
        const averageTripSpend = loadedTripCount ? allExpenseSpend / loadedTripCount : 0;
        const averageDailySpend = loadedTravelDays ? allExpenseSpend / loadedTravelDays : 0;
        const years = new Map();
        months.forEach((item) => { const year = item.key.slice(0, 4); years.set(year, (years.get(year) || 0) + item.spend); });
        const annualRows = [...years.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([year, amount]) => `<div class="trip-intel-destination"><b>${year}</b><span>Recorded expenses</span><strong>${money.format(amount)}</strong></div>`).join("");
        const reportData = { generatedAt: new Date().toISOString(), totalSpend: allExpenseSpend, datedSpend: actualSpend, averageTripSpend, averageDailySpend, budgetVariance: totalBudgetVariance, monthly: months, destinations: [...destinations.values()].sort((a,b)=>b.spend-a.spend), annual: [...years.entries()].sort((a,b)=>a[0].localeCompare(b[0])), trips: varianceRows, loadedTripCount, totalTrips: trips.length, datedRows, totalExpenseRows };
        const csvCell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
        const reportRows = [
          ["MyTrip Travel Analytics"],["Generated",reportData.generatedAt],["Trips analysed",loadedTripCount],["Total trips",trips.length],
          ["Total expenditure",allExpenseSpend],["Dated expenditure",actualSpend],["Average expenditure per trip",averageTripSpend],
          ["Average expenditure per travel day",averageDailySpend],["Budget variance",totalBudgetVariance],[],
          ["Monthly expenditure"],["Month","Amount","Dated entries"],...months.map((item)=>[item.key,item.spend,item.count]),[],
          ["Annual expenditure"],["Year","Amount"],...reportData.annual,[],
          ["Destination expenditure"],["Destination","Amount","Expense entries"],...reportData.destinations.map((item)=>[item.name,item.spend,item.count]),[],
          ["Trip budget variance"],["Trip","Budget","Actual spend","Variance"],...varianceRows.map((item)=>[item.name,item.budget,item.spend,item.variance])
        ];
        const downloadCsv = () => {
          const csv = "\ufeff" + reportRows.map((row)=>row.map(csvCell).join(",")).join("\r\n");
          const url = URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"}));
          const link=document.createElement("a"); link.href=url; link.download="MyTrip-Travel-Analytics.csv"; document.body.appendChild(link); link.click(); link.remove(); setTimeout(()=>URL.revokeObjectURL(url),1500);
        };
        const printReport = () => {
          const popup=window.open("","_blank");
          if(!popup){ toast("Allow pop-ups to print or save the PDF report.",true); return; }
          const escHtml=(value)=>String(value??"").replace(/[&<>"']/g,(ch)=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[ch]));
          const table=(headers,rows)=>`<table><thead><tr>${headers.map((v)=>`<th>${escHtml(v)}</th>`).join("")}</tr></thead><tbody>${rows.map((row)=>`<tr>${row.map((v)=>`<td>${escHtml(v)}</td>`).join("")}</tr>`).join("")}</tbody></table>`;
          popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>MyTrip Travel Analytics</title><style>
            body{font:12px Arial,sans-serif;color:#183b49;margin:28px}h1{font-size:24px;margin:0 0 5px}h2{font-size:15px;margin:22px 0 8px;color:#13796e}.muted{color:#667b80;font-size:10px}.metrics{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin:18px 0}.metric{border:1px solid #dce8e4;border-radius:8px;padding:10px}.metric b{display:block;font-size:16px;margin-top:5px}table{width:100%;border-collapse:collapse;margin:8px 0 16px}th,td{text-align:left;padding:7px;border-bottom:1px solid #e5ece9;font-size:10px}th{background:#eef6f3}@media print{body{margin:12mm}.no-print{display:none}}
            </style></head><body><h1>MyTrip · Travel Analytics</h1><p class="muted">Generated ${escHtml(new Date(reportData.generatedAt).toLocaleString())} · ${loadedTripCount} of ${trips.length} trips loaded</p>
            <div class="metrics">${[["Total expenditure",money.format(allExpenseSpend)],["Dated expenditure",money.format(actualSpend)],["Average per trip",money.format(averageTripSpend)],["Average per travel day",money.format(averageDailySpend)],["Budget variance",money.format(totalBudgetVariance)],["Dated entries",datedRows]].map(([label,value])=>`<div class="metric"><span>${escHtml(label)}</span><b>${escHtml(value)}</b></div>`).join("")}</div>
            <h2>Monthly expenditure</h2>${table(["Month","Amount","Entries"],months.map((x)=>[x.key,money.format(x.spend),x.count]))}
            <h2>Annual expenditure</h2>${table(["Year","Amount"],reportData.annual.map(([y,v])=>[y,money.format(v)]))}
            <h2>Destination expenditure</h2>${table(["Destination","Amount","Entries"],reportData.destinations.map((x)=>[x.name,money.format(x.spend),x.count]))}
            <h2>Trip budget variance</h2>${table(["Trip","Budget","Actual spend","Variance"],varianceRows.map((x)=>[x.name,money.format(x.budget),money.format(x.spend),money.format(x.variance)]))}
            <p class="muted">Monthly and annual summaries include only expenses with valid dates. Total expenditure includes all expense entries.</p>
            <button class="no-print" onclick="window.print()">Print / Save as PDF</button></body></html>`);
          popup.document.close(); popup.focus();
        };
        output.innerHTML = `<div class="trip-intel-detail-metrics"><article><small>TOTAL EXPENDITURE</small><b>${money.format(allExpenseSpend)}</b></article><article><small>DATED EXPENDITURE</small><b>${money.format(actualSpend)}</b></article><article><small>AVERAGE / TRIP</small><b>${money.format(averageTripSpend)}</b></article><article><small>AVERAGE / TRAVEL DAY</small><b>${money.format(averageDailySpend)}</b></article><article><small>BUDGET VARIANCE</small><b class="${totalBudgetVariance < 0 ? "negative" : "positive"}">${money.format(totalBudgetVariance)}</b></article></div><div class="trip-intel-detail-grid"><article><header><b>Monthly expenditure</b><small>Last 12 months with dated expenses</small></header>${monthBars || '<p class="trip-intel-empty">No dated expenses found.</p>'}</article><article><header><b>Destination-wise spending</b><small>Top five destinations</small></header>${destRows || '<p class="trip-intel-empty">No expense data found.</p>'}</article><article><header><b>Annual expenditure</b><small>Calendar year totals</small></header>${annualRows || '<p class="trip-intel-empty">No dated expenses found.</p>'}</article></div><p class="trip-intel-footnote">Analysed ${datedRows} dated expense entries from ${loadedTripCount} of ${trips.length} trips. ${totalExpenseRows - datedRows} entries without a valid date were excluded from monthly and annual totals. Average per trip and per travel day use successfully loaded trips and their recorded travel dates.</p>`;
        const exportActions = document.createElement("div");
        exportActions.className = "trip-intel-export-actions";
        exportActions.innerHTML = '<button type="button" data-analytics-csv>↓ Download Excel-compatible CSV</button><button type="button" data-analytics-pdf>▤ Print / Save PDF</button>';
        output.prepend(exportActions);
        exportActions.querySelector("[data-analytics-csv]").addEventListener("click", downloadCsv);
        exportActions.querySelector("[data-analytics-pdf]").addEventListener("click", printReport);
        datedAnalyticsButton.textContent = "Refresh detailed analytics";
      } catch (error) {
        output.innerHTML = `<p class="trip-intel-loading">Analytics could not be loaded: ${esc(error.message || "Please try again.")}</p>`;
        datedAnalyticsButton.textContent = "Retry detailed analytics";
      } finally { datedAnalyticsButton.disabled = false; }
    });
    const libraryGrid = $(".trip-library.admin-library");
    const librarySearch = $("#tripLibrarySearch");
    const libraryStatus = $("#tripLibraryStatus");
    const librarySort = $("#tripLibrarySort");
    const libraryCount = $("#tripLibraryResultCount");
    const applyLibraryControls = () => {
      if (!libraryGrid) return;
      const query = String(librarySearch?.value || "").trim().toLocaleLowerCase();
      const status = libraryStatus?.value || "all";
      const sort = librarySort?.value || "default";
      const todayKey = localDateKey();
      const cardsNow = Array.from(libraryGrid.querySelectorAll(":scope > .trip-library-card"));
      const matches = cardsNow.filter((card) => {
        const enabled = card.dataset.tripEnabled === "true";
        const start = card.dataset.tripStart || "";
        const end = card.dataset.tripEnd || start;
        const isCompleted = Boolean(end) && end < todayKey;
        const isUpcoming = Boolean(start) && start > todayKey;
        const statusMatch = status === "all"
          || (status === "active" && enabled)
          || (status === "upcoming" && enabled && isUpcoming)
          || (status === "completed" && isCompleted)
          || (status === "disabled" && !enabled);
        const searchMatch = !query || card.textContent.toLocaleLowerCase().includes(query);
        return statusMatch && searchMatch;
      });
      const number = (card, key) => Number(card.dataset[key] || 0);
      const date = (card) => card.dataset.tripStart || "";
      matches.sort((a, b) => {
        if (sort === "date-new") return date(b).localeCompare(date(a));
        if (sort === "date-old") return date(a).localeCompare(date(b));
        if (sort === "spent-high") return number(b, "tripSpent") - number(a, "tripSpent");
        if (sort === "spent-low") return number(a, "tripSpent") - number(b, "tripSpent");
        if (sort === "budget-high") return number(b, "tripBudget") - number(a, "tripBudget");
        if (sort === "budget-low") return number(a, "tripBudget") - number(b, "tripBudget");
        return number(a, "tripOrder") - number(b, "tripOrder");
      });
      const fragment = document.createDocumentFragment();
      matches.forEach((card) => { card.hidden = false; fragment.appendChild(card); });
      libraryGrid.appendChild(fragment);
      cardsNow.filter((card) => !matches.includes(card)).forEach((card) => { card.hidden = true; libraryGrid.appendChild(card); });
      if (libraryCount) libraryCount.textContent = `${matches.length} of ${cardsNow.length} trips`;
      let empty = $("#tripLibraryNoResults");
      if (!matches.length && cardsNow.length) {
        if (!empty) {
          empty = document.createElement("div");
          empty.id = "tripLibraryNoResults";
          empty.className = "trip-library-no-results";
          empty.innerHTML = "<b>No matching trips</b><span>Try another search or change the status filter.</span>";
          libraryGrid.appendChild(empty);
        }
        empty.hidden = false;
      } else if (empty) empty.hidden = true;
    };
    [librarySearch, libraryStatus, librarySort].forEach((control) => {
      control?.addEventListener(control === librarySearch ? "input" : "change", applyLibraryControls);
    });
    applyLibraryControls();
    $$('[data-move-trip]').forEach((button) => button.addEventListener("click", async () => {
      button.disabled = true;
      if (await moveTripInOrder(button.dataset.moveTrip, Number(button.dataset.direction), items)) { renderAllTrips(state.libraryTrips, administratorSecret, demoMode); toast("Trip order saved for everyone"); }
      else button.disabled = false;
    }));
    if ($("#resetTripOrder")) $("#resetTripOrder").addEventListener("click", async () => { await saveTripOrder([]); renderAllTrips(state.libraryTrips, administratorSecret, demoMode); toast("Trip order reset for everyone"); });
    $$('[data-hide-trip]').forEach((button) => button.addEventListener("click", async () => { button.disabled = true; await toggleTripHidden(button.dataset.hideTrip); renderAllTrips(state.libraryTrips, administratorSecret, demoMode); }));
    if ($("#toggleHiddenTrips")) $("#toggleHiddenTrips").addEventListener("click", () => { state.showHiddenTrips = !state.showHiddenTrips; renderAllTrips(trips, administratorSecret, demoMode); });
    showAccountHub("administrator", `ADMINISTRATOR · ${state.accountUsername}`);
    $("#createFromTrips").addEventListener("click", () => { closeModal(); showCreateTrip(); });
    $("#createClosedTestTrip")?.addEventListener("click", () => { const existing = trips.find(t => String(t.name || "").trim() === "MyTrip – Closed Testing 2026"); if (existing) return openListedTrip(existing.tripId, administratorSecret, false, "administrator"); closeModal(); showCreateTrip(true); });
    $("#changeAdministratorLogin").addEventListener("click", () => showAdministratorLoginChange(administratorSecret, items, demoMode));
    $("#idleSignoutSetting").addEventListener("click", () => showIdleSignoutSetting(administratorSecret, trips, demoMode));
    $("#manageTravellerAccounts").addEventListener("click", () => loadTravellerAccounts(administratorSecret, items, demoMode));
    $("#globalAccessAudit").addEventListener("click", openAccessAudit);
    $("#systemHealthButton").addEventListener("click", openSystemHealth);
    $$('[data-open-admin-trip]').forEach((button) => button.addEventListener("click", () => openListedTrip(button.dataset.openAdminTrip, administratorSecret, demoMode, "administrator")));
    $$('[data-edit-listed-trip]').forEach((button) => button.addEventListener("click", async () => { await openListedTrip(button.dataset.editListedTrip, administratorSecret, demoMode, "administrator"); showEditTrip(); }));
    $$('[data-assign-trip]').forEach((button) => button.addEventListener("click", () => showTripTravellerAssignments(items.find((trip) => trip.tripId === button.dataset.assignTrip), items, administratorSecret, demoMode)));
    $$('[data-toggle-trip]').forEach((button) => button.addEventListener("click", async () => {
      const tripId = button.dataset.toggleTrip, enabled = button.dataset.enabled !== "true";
      try {
        if (demoMode) { const trip = demoTrips.find((item) => item.tripId === tripId); if (trip) trip.enabled = enabled; }
        else await api("setTripEnabled", { tripId, username: state.accountUsername, password: administratorSecret, pin: administratorSecret, enabled });
        toast(`Trip ${enabled ? "enabled" : "disabled"}`); await loadAllTrips(administratorSecret, demoMode);
      } catch (error) { toast(error.message, true); }
    }));
    $$('[data-delete-trip]').forEach((button) => button.addEventListener("click", () => showDeleteTripConfirmation(button.dataset.deleteTrip, administratorSecret, demoMode)));
  }

  function showAdministratorLoginChange(currentPassword, trips, demoMode) {
    const profile = state.accountProfile || {};
    showModal("Administrator login & email OTP", `<form class="modal-form" id="administratorLoginForm"><div class="security-note"><i>⚿</i><p>Choose the Administrator username and password, and control email OTP login. Old login details stop working immediately after saving.</p></div><label>Administrator username<input name="newUsername" minlength="3" maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,39}" value="${esc(state.accountUsername)}" autocomplete="username" required></label><div class="form-row"><label>Mobile number <small>(contact and password login only)</small><input name="phone" type="tel" maxlength="30" value="${esc(profile.phone || "")}" placeholder="e.g. +91 98765 43210"></label><label>Email address <small>(OTP and recovery)</small><input name="email" type="email" maxlength="120" value="${esc(profile.email || "")}" placeholder="name@example.com"></label></div><label class="otp-admin-toggle"><input name="otpEnabled" type="checkbox"${profile.otpEnabled ? " checked" : ""}><span><b>Allow email OTP login</b><small>Every verification and password-reset code is sent only to this email. Mobile verification and SMS are not used.</small></span></label><div class="form-row"><label>New password<input name="newPassword" type="password" minlength="6" maxlength="64" autocomplete="new-password" placeholder="6–64 characters" required></label><label>Confirm new password<input name="confirmPassword" type="password" minlength="6" maxlength="64" autocomplete="new-password" required></label></div><p class="form-help">The same account can sign in with its username, registered mobile number or email. Shared trip passwords and Traveller passwords are not changed.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save login & OTP</button></div></form>`);
    $("#administratorLoginForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const formData = new FormData(event.currentTarget), values = Object.fromEntries(formData.entries()); values.otpEnabled = formData.has("otpEnabled");
      if (values.newPassword !== values.confirmPassword) return toast("The two password entries do not match", true);
      try {
        const updated = demoMode ? { account: { username: values.newUsername, email: values.email, phone: values.phone, otpEnabled: values.otpEnabled, role: "administrator" } } : await api("changeAdministratorLogin", { username: state.accountUsername, password: currentPassword, newUsername: values.newUsername, newPassword: values.newPassword, email: values.email, phone: values.phone, otpEnabled: values.otpEnabled });
        const savedLogin = readSavedAccountLogin();
        state.accountUsername = String(values.newUsername || "").trim().toLowerCase();
        state.accountProfile = updated.account || { username: state.accountUsername, email: values.email, phone: values.phone, otpEnabled: values.otpEnabled, role: "administrator" };
        state.pin = String(values.newPassword);
        if (savedLogin) saveAccountLogin(state.accountUsername);
        closeModal();
        renderAllTrips(trips, state.pin, demoMode);
        toast(`Administrator login updated · OTP ${values.otpEnabled ? "enabled" : "disabled"}`);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showDeleteTripConfirmation(tripId, administratorSecret = state.pin, demoMode = state.demoMode) {
    showModal("Permanently delete trip", `<form class="modal-form" id="deleteTripForm"><div class="danger-note"><b>This cannot be undone</b><p>All plans, places, expenses, members and traveller assignments for <strong>${esc(tripId)}</strong> will be deleted.</p></div><label>Type the exact Trip ID to confirm<input name="confirmTripId" autocomplete="off" placeholder="${esc(tripId)}" required></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button class="danger-submit" type="submit">Delete permanently</button></div></form>`);
    $("#deleteTripForm").addEventListener("submit", async (event) => {
      event.preventDefault(); const confirmation = String(new FormData(event.currentTarget).get("confirmTripId") || "").trim().toUpperCase();
      if (confirmation !== tripId) return toast(`Type ${tripId} exactly`, true);
      try {
        if (demoMode) { const index = demoTrips.findIndex((trip) => trip.tripId === tripId); if (index >= 0) demoTrips.splice(index, 1); }
        else await api("deleteTrip", { tripId, username: state.accountUsername, password: administratorSecret, pin: administratorSecret, confirmTripId: confirmation });
        toast(`Trip ${tripId} deleted`); await loadAllTrips(administratorSecret, demoMode);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  async function loadAllTrips(administratorSecret, demoMode, username = state.accountUsername || "administrator") {
    try {
      state.accountUsername = String(username || "administrator").trim().toLowerCase(); state.pin = administratorSecret; state.administratorSecret = administratorSecret; state.demoMode = demoMode; state.authenticated = true; state.accessRole = "administrator";
      const result = demoMode ? { trips: demoTrips, account: { username: state.accountUsername, role: "administrator", email: "", phone: "", otpEnabled: false, emailOnlyOtp: true } } : await api("listTrips", { username: state.accountUsername, password: administratorSecret, pin: administratorSecret });
      state.accountProfile = result.account || state.accountProfile || {};
      const trips = result.trips || [];
      await window.ensureMyTripStyles?.();
      renderAllTrips(trips, administratorSecret, demoMode);
    } catch (error) { toast(error.message, true); }
  }

  function showAllTrips() {
    if (state.authenticated && isAdmin()) return loadAllTrips(state.pin, state.demoMode, state.accountUsername);
    performLogout("Please sign in with your username and password.");
  }

  async function loadMyTrips(pin, traveller, demoMode) {
    try {
      state.accountUsername = String(traveller.travellerId || state.accountUsername || "").trim().toUpperCase(); state.pin = pin; state.demoMode = demoMode; state.authenticated = true; state.accessRole = "traveller"; state.travellerId = state.accountUsername;
      const result = demoMode ? { traveller, trips: demoTrips.filter((trip) => tripEnabled(trip) && traveller.tripIds.includes(trip.tripId)) } : await api("listMyTrips", { username: state.accountUsername, password: pin, travellerId: state.accountUsername, pin });
      state.accountProfile = result.traveller || state.accountProfile || {};
      await window.ensureMyTripStyles?.();
      renderMyTrips(result.trips || [], pin, result.traveller || traveller, demoMode);
    } catch (error) { toast(error.message, true); }
  }

  function travellerTripQuotaInfo(traveller) {
    const fallbackLimit = traveller?.canCreateTrips === true ? 1 : 0;
    const limit = Math.max(0, Number.isFinite(Number(traveller?.tripCreationLimit)) ? Number(traveller.tripCreationLimit) : fallbackLimit);
    const created = Math.max(0, Number(traveller?.createdTripCount || 0));
    const remaining = Math.max(0, Number.isFinite(Number(traveller?.tripCreationRemaining)) ? Number(traveller.tripCreationRemaining) : limit - created);
    return { limit, created, remaining, enabled: limit > 0, canCreateAnother: limit > 0 && remaining > 0 };
  }

  function travellerTripQuotaLabel(quota) {
    if (!quota.enabled) return "TRIP CREATION DISABLED";
    if (!quota.canCreateAnother) return `LIMIT REACHED · ${quota.created}/${quota.limit}`;
    return `CREATED ${quota.created} OF ${quota.limit} · ${quota.remaining} LEFT`;
  }

  function renderMyTrips(trips, pin, traveller, demoMode) {
    state.pwCtx = { pin, traveller, demoMode };
    loadProfilePhotos(); setTimeout(refreshTripThumbs, 0);
    const quota = travellerTripQuotaInfo(traveller);
    const canCreateTrips = quota.enabled;
    const canCreateAnotherTrip = quota.canCreateAnother;
    const orderedList = visibleLibraryTrips(trips);
    const tripCards = orderedList.map((trip, position) => {
      const permissions = trip.permissions || {};
      const details = [];
      if (permissions.viewTravellers !== false && typeof trip.travellerCount !== "undefined") details.push(`${Number(trip.travellerCount || 0)} travellers`);
      if (permissions.viewExpenses !== false && typeof trip.spent !== "undefined") details.push(`${money.format(Number(trip.spent || 0))} spent`);
      const featureCount = ["viewItinerary", "viewExperiences", "viewPlaces", "viewExpenses", "viewTravellers", "printReports", "writeStickyNotes"].filter((key) => permissions[key] === true || (key !== "writeStickyNotes" && permissions[key] !== false)).length;
      details.push(`${featureCount}/7 access options available`);
      return `<article class="trip-library-card scenic-traveller-card">${libraryCover(trip)}<div><span class="trip-code">TRIP ID · ${esc(trip.tripId)}</span><h3>${esc(trip.name)}</h3><p>${esc(trip.destination)} · ${displayDate(trip.startDate, { day: "numeric", month: "short", year: "numeric" })}–${displayDate(trip.endDate, { day: "numeric", month: "short", year: "numeric" })}</p><small>${details.join(" · ")}</small></div><button data-open-my-trip="${esc(trip.tripId)}" type="button">Open →</button></article>`;
    }).join("");
    $("#accountHubContent").innerHTML = `<section class="account-hub-shell"><div class="account-hub-hero traveller ex-traveller-branded"><div><h1>My trips</h1><p>Signed in as <b>${esc(traveller.travellerId)}</b></p><p>${trips.length} ${trips.length === 1 ? "trip" : "trips"}</p></div>${tripLibraryBrandGraphic()}</div><div class="all-trips-modal"><div class="self-profile-card"><i class="avatar-edit" data-photo-upload="${esc(traveller.travellerId)}" title="Change my photo">${avatarSlot(traveller)}<em>📷</em></i><div><span>USERNAME · ${esc(traveller.travellerId)}</span><h3>${esc(traveller.name)}</h3><p>${[traveller.phone, traveller.email, traveller.city].filter(Boolean).map(esc).join(" · ") || "Personal traveller profile"}</p></div><b class="${canCreateAnotherTrip ? "trip-creation-allowed" : ""}">${travellerTripQuotaLabel(quota)}</b></div><details class="mp-disclosure mp-profile-tools"><summary>Membership & account settings</summary>${proMemberCard(traveller)}<div class="pw-tools"><button type="button" class="secondary-action" data-change-my-pw>⚿ Change my password</button><button type="button" class="secondary-action" data-owner-reset-pw>♙ Reset traveller password</button></div></details><div class="profile-trip-heading self"><div><h3>Trip library</h3></div>${canCreateAnotherTrip ? `<button id="createTravellerTrip" type="button">＋ Create trip (${quota.remaining} left)</button>` : ""}</div><div class="trip-library">${tripCards || `<div class="empty-trips"><b>No active trips assigned</b><p>${canCreateAnotherTrip ? "Create a new trip using the button above." : `Ask the Administrator to assign trips or increase the creation limit for username ${esc(traveller.travellerId)}.`}</p></div>`}</div><p class="global-access-note">♙ ${canCreateTrips ? (canCreateAnotherTrip ? `The Global Administrator allows up to ${quota.limit} created ${quota.limit === 1 ? "trip" : "trips"}; ${quota.remaining} ${quota.remaining === 1 ? "slot remains" : "slots remain"}.` : `Your creation limit is ${quota.limit}; existing trips are preserved, but no new trip can be created until the Administrator increases the limit.`) : "Trip creation is disabled. This account still shows every active trip assigned now or in the future."}</p></div></section>`;
    $(".self-profile-card>div")?.insertAdjacentHTML("beforeend", contactVerificationBadges(traveller));

    showAccountHub("traveller", `TRAVELLER · ${traveller.travellerId}`);
    $$('[data-open-my-trip]').forEach((button) => button.addEventListener("click", () => openListedTrip(button.dataset.openMyTrip, pin, demoMode, "traveller", traveller)));
    if ($("#createTravellerTrip")) $("#createTravellerTrip").addEventListener("click", () => showTravellerCreateTrip(trips, pin, traveller, demoMode));
  }

  function showTravellerCreateTrip(trips, personalPassword, traveller, demoMode) {
    const quota = travellerTripQuotaInfo(traveller);
    if (!quota.enabled) return toast("The Global Administrator has disabled trip creation for this account", true);
    if (!quota.canCreateAnother) return toast(`Trip-creation limit reached (${quota.created} of ${quota.limit})`, true);
    showModal("Create a new trip", `<form class="modal-form" id="travellerCreateTripForm"><div class="security-note traveller-note"><i>＋</i><p>You may create <b>${quota.remaining}</b> more ${quota.remaining === 1 ? "trip" : "trips"} under the Administrator-set limit of <b>${quota.limit}</b>. You will be recorded as organiser, while the Global Administrator retains full control.</p></div><label>Trip name<input name="name" maxlength="100" placeholder="e.g. Kerala family holiday" required></label><label>Destination<input name="destination" maxlength="120" placeholder="e.g. Kochi, Kerala" required></label><div class="form-row"><label>Start date<input name="startDate" type="date" required></label><label>End date<input name="endDate" type="date" required></label></div><label>Total budget (₹)<input name="budget" type="number" min="0" step="0.01" value="50000" required></label><div class="form-row"><label>Shared password for this trip<input name="sharedPassword" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="4–64 characters" required></label><label>Confirm shared password<input name="confirmSharedPassword" type="password" minlength="4" maxlength="64" autocomplete="new-password" required></label></div><p class="form-help">The shared password opens only this trip. It must be different from your personal account password.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Create trip</button></div></form>`);
    $("#travellerCreateTripForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      if (new Date(values.endDate) < new Date(values.startDate)) return toast("End date cannot be before the start date", true);
      if (values.sharedPassword !== values.confirmSharedPassword) return toast("The two shared-password entries do not match", true);
      if (values.sharedPassword === personalPassword) return toast("Choose a shared trip password different from your personal password", true);
      const submit = event.currentTarget.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Creating…";
      try {
        let tripId;
        if (demoMode) {
          const prefix = String(values.destination || "TRIP").replace(/[^A-Za-z]/g, "").toUpperCase().padEnd(3, "X").slice(0, 3);
          tripId = `${prefix}${Math.floor(100 + Math.random() * 900)}`;
          const summary = { tripId, name: values.name, destination: values.destination, startDate: values.startDate, endDate: values.endDate, budget: Number(values.budget), spent: 0, travellerCount: 1, assignedTravellerCount: 1, assignedTravellerIds: [traveller.travellerId], enabled: true, createdBy: traveller.name, permissions: { viewItinerary: true, viewExperiences: true, viewPlaces: true, viewExpenses: true, viewTravellers: true, printReports: true, writeStickyNotes: false } };
          demoTrips.push(summary); traveller.tripIds = [...new Set([...(traveller.tripIds || []), tripId])];
          const demoAccount = demoTravellerAccounts.find((item) => item.travellerId === traveller.travellerId);
          traveller.createdTripCount = Number(traveller.createdTripCount || 0) + 1; traveller.tripCreationRemaining = Math.max(0, Number(traveller.tripCreationLimit || 0) - traveller.createdTripCount); traveller.canCreateAnotherTrip = traveller.tripCreationRemaining > 0;
          if (demoAccount) { demoAccount.tripIds = [...new Set([...(demoAccount.tripIds || []), tripId])]; demoAccount.tripCount = demoAccount.tripIds.length; demoAccount.createdTripCount = Number(demoAccount.createdTripCount || 0) + 1; demoAccount.tripCreationRemaining = Math.max(0, Number(demoAccount.tripCreationLimit || 0) - demoAccount.createdTripCount); demoAccount.canCreateAnotherTrip = demoAccount.tripCreationRemaining > 0; }
        } else {
          const result = await api("createTravellerTrip", { username: traveller.travellerId, password: personalPassword, trip: { name: values.name, destination: values.destination, startDate: values.startDate, endDate: values.endDate, budget: Number(values.budget) }, sharedPassword: values.sharedPassword });
          tripId = result.trip.tripId;
        }
        await loadMyTrips(personalPassword, traveller, demoMode);
        toast(`Trip created successfully · ${tripId}`);
      } catch (error) { submit.disabled = false; submit.textContent = "Create trip"; toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showMyTrips() {
    if (state.authenticated && state.travellerId) return loadMyTrips(state.pin, { travellerId: state.travellerId, name: state.currentUser, tripIds: demoTraveller.tripIds || ["GOA26", "KER27"] }, state.demoMode);
    performLogout("Please sign in with your username and password.");
  }

  async function loadTravellerAccounts(administratorSecret, trips, demoMode) {
    try {
      const travellers = demoMode ? demoTravellerAccounts : (await api("listTravellerAccounts", { ...adminAuth(administratorSecret) })).travellers;
      renderTravellerAccounts(travellers || [], trips || [], administratorSecret, demoMode);
    } catch (error) { toast(error.message, true); }
  }

  function renderTravellerAccounts(travellers, trips, administratorSecret, demoMode) {
    travellers = [...travellers].sort((a, b) => String(a.name || a.travellerId).localeCompare(String(b.name || b.travellerId), undefined, { sensitivity: "base" }));
    state.planCtx = { travellers, trips, administratorSecret, demoMode };
    showModal("Traveller profiles", `<div class="traveller-manager"><div class="all-trips-summary"><span><small>PERMANENT TRAVELLER DIRECTORY</small><b>${travellers.length} profiles</b></span><span class="summary-actions"><button id="backToAllTrips" class="secondary-action" type="button">← All trips</button><button id="proRulesToggle" type="button" class="secondary-action">Pro rules…</button><button id="createTravellerAccount" type="button">＋ Add traveller</button></span></div><p class="directory-note">Use <b>Edit details</b> to manage unique mobile/email login and email OTP access. Mobile numbers are saved but are not verified. Use <b>Trip limit</b> to cap how many trips a traveller may create.</p><div class="account-list">${travellers.map((traveller) => `<article class="account-card ${traveller.active ? "" : "inactive"}"><span class="account-avatar${isAdmin() || state.administratorSecret ? " avatar-edit" : ""}"${isAdmin() || state.administratorSecret ? ` data-photo-upload="${esc(traveller.travellerId)}" title="Change ${esc(traveller.name)}'s photo"` : ""}>${avatarSlot(traveller)}${isAdmin() || state.administratorSecret ? "<em>📷</em>" : ""}</span><div class="account-profile"><span>${esc(traveller.travellerId)}</span><h3>${esc(traveller.name)}</h3><p>${[traveller.phone, traveller.email].filter(Boolean).map(esc).join(" · ") || "Contact details not added"}</p><small>${[traveller.city, traveller.emergencyContact ? `Emergency: ${traveller.emergencyContact}` : ""].filter(Boolean).map(esc).join(" · ") || "City and emergency contact not added"}</small><b class="otp-status-pill ${traveller.otpEnabled ? "enabled" : ""}">${traveller.otpEnabled ? "EMAIL OTP ENABLED" : "EMAIL OTP DISABLED"}</b><div class="account-trip-status ${Number(traveller.tripCount || 0) ? "assigned" : "unassigned"}">${Number(traveller.tripCount || 0) ? `${Number(traveller.tripCount)} assigned ${Number(traveller.tripCount) === 1 ? "trip" : "trips"}: ${(traveller.tripIds || []).map(esc).join(", ")}` : "NO TRIP ASSIGNED"}</div></div><div class="account-actions"><button data-view-account="${esc(traveller.travellerId)}">View profile</button><button data-account-trips="${esc(traveller.travellerId)}">Assign trips</button><button class="pin-account-control" data-edit-account-login="${esc(traveller.travellerId)}">✎ Edit login</button><button class="plan-account-control${traveller.plan === "pro" ? " is-pro" : ""}" data-account-plan="${esc(traveller.travellerId)}">${traveller.plan === "pro" ? `<span class="pro-coin" aria-hidden="true">✦</span>PRO MEMBER` : "Free · tap to give Pro"}${traveller.plan === "pro" && traveller.planExpires ? ` · till ${esc(traveller.planExpires)}` : ""}</button><button class="global-profile-control" data-toggle-account="${esc(traveller.travellerId)}" data-active="${Boolean(traveller.active)}">${traveller.active ? "Disable everywhere" : "Enable profile"}</button><button class="delete-profile-control" data-delete-account="${esc(traveller.travellerId)}">Delete profile</button></div></article>`).join("") || `<div class="empty-trips"><b>No traveller profiles</b><p>Add a traveller profile now. A trip does not need to be assigned.</p></div>`}</div></div>`);
    $("#modalBody").scrollTop = 0;
    const directorySummary = $(".traveller-manager .all-trips-summary b");
    if (directorySummary) directorySummary.textContent = `${travellers.length} traveller profiles`;
    const directoryNote = $(".traveller-manager .directory-note");
    if (directoryNote) directoryNote.outerHTML = `<details class="directory-note"><summary>About traveller profiles</summary><p>Every permanent login profile is listed below. Search by name, username, mobile, email, city or Trip ID. Names added only inside one trip are trip members until an account is created for them.</p></details>`;
    const directoryList = $(".traveller-manager .account-list");
    if (directoryList) {
      directoryList.id = "travellerDirectoryList";
      directoryList.insertAdjacentHTML("beforebegin", `<div class="traveller-directory-tools"><label><span>⌕</span><input id="travellerDirectorySearch" type="search" autocomplete="off" placeholder="Search all traveller profiles…" aria-label="Search all traveller profiles"></label><b id="travellerDirectoryCount">Showing all ${travellers.length} profiles</b></div>`);
      directoryList.insertAdjacentHTML("beforeend", `<div class="empty-trips hidden" id="travellerDirectoryEmpty"><b>No matching profile</b><p>Clear the search to show all ${travellers.length} profiles.</p></div>`);
    }
    travellers.forEach((traveller) => {
      const viewButton = $$('[data-view-account]').find((button) => button.dataset.viewAccount === traveller.travellerId);
      const card = viewButton?.closest(".account-card");
      if (!card) return;
      card.dataset.directoryCard = "true";
      card.dataset.directorySearch = [traveller.name, traveller.travellerId, traveller.phone, traveller.email, traveller.city, ...(traveller.tripIds || [])].filter(Boolean).join(" ").toLowerCase();
      card.querySelector(".account-profile>p")?.insertAdjacentHTML("afterend", contactVerificationBadges(traveller));
      const quota = travellerTripQuotaInfo(traveller);
      card.querySelector(".account-profile")?.insertAdjacentHTML("beforeend", `<span class="trip-create-permission-status ${quota.canCreateAnother ? "allowed" : ""}">${esc(travellerTripQuotaLabel(quota))}</span>`);
      card.querySelector(".account-actions")?.insertAdjacentHTML("afterbegin", `<button class="trip-create-permission-control ${quota.enabled ? "allowed" : ""}" data-set-trip-limit="${esc(traveller.travellerId)}">Set trip limit</button>`);
    });
    const directorySearch = $("#travellerDirectorySearch");
    const updateDirectoryFilter = () => {
      const query = String(directorySearch?.value || "").trim().toLowerCase();
      let shown = 0;
      $$('[data-directory-card]').forEach((card) => {
        const visible = !query || String(card.dataset.directorySearch || "").includes(query);
        card.classList.toggle("hidden", !visible);
        if (visible) shown++;
      });
      const count = $("#travellerDirectoryCount");
      if (count) count.textContent = query ? `Showing ${shown} of ${travellers.length} profiles` : `Showing all ${travellers.length} profiles`;
      $("#travellerDirectoryEmpty")?.classList.toggle("hidden", shown !== 0 || travellers.length === 0);
      if (query && directorySearch) directorySearch.scrollIntoView?.({ block: "nearest" });
    };
    directorySearch?.addEventListener("input", updateDirectoryFilter);
    $("#backToAllTrips").addEventListener("click", () => renderAllTrips(trips, administratorSecret, demoMode));
    $("#createTravellerAccount").addEventListener("click", () => showCreateTravellerAccount(trips, administratorSecret, demoMode));
    $$('[data-view-account]').forEach((button) => button.addEventListener("click", () => showTravellerProfile(travellers.find((item) => item.travellerId === button.dataset.viewAccount), trips, administratorSecret, demoMode)));
    $$('[data-account-trips]').forEach((button) => button.addEventListener("click", () => showTravellerTripAssignments(travellers.find((item) => item.travellerId === button.dataset.accountTrips), trips, administratorSecret, demoMode)));
    $$('[data-edit-account-login]').forEach((button) => button.addEventListener("click", () => showEditTravellerCredentials(travellers.find((item) => item.travellerId === button.dataset.editAccountLogin), trips, administratorSecret, demoMode)));
    $$('[data-delete-account]').forEach((button) => button.addEventListener("click", () => showDeleteTravellerAccount(travellers.find((item) => item.travellerId === button.dataset.deleteAccount), trips, administratorSecret, demoMode)));
    $$('[data-set-trip-limit]').forEach((button) => button.addEventListener("click", () => showTravellerTripCreationLimit(travellers.find((item) => item.travellerId === button.dataset.setTripLimit), trips, administratorSecret, demoMode)));
    $$('[data-toggle-account]').forEach((button) => button.addEventListener("click", async () => {
      const travellerId = button.dataset.toggleAccount, active = button.dataset.active !== "true";
      try {
        if (demoMode) { const account = demoTravellerAccounts.find((item) => item.travellerId === travellerId); if (account) account.active = active; }
        else await api("setTravellerActive", { ...adminAuth(administratorSecret), travellerId, active });
        toast(active ? "Traveller profile enabled across assigned trips" : "Traveller profile disabled everywhere"); await loadTravellerAccounts(administratorSecret, trips, demoMode);
      } catch (error) { toast(error.message, true); }
    }));
  }

  function showTravellerTripCreationLimit(traveller, trips, administratorSecret, demoMode) {
    if (!traveller) return toast("Traveller profile not found", true);
    const quota = travellerTripQuotaInfo(traveller);
    showModal("Traveller trip-creation limit", `<form class="modal-form trip-creation-quota-form" id="travellerTripCreationLimitForm"><div class="profile-id-banner"><span>TRAVELLER USERNAME</span><b>${esc(traveller.travellerId)}</b><small>${esc(traveller.name)}</small></div><div class="quota-summary"><span><small>CREATED BY TRAVELLER</small><b>${quota.created}</b></span><span><small>CURRENT LIMIT</small><b>${quota.limit}</b></span><span><small>REMAINING</small><b>${quota.remaining}</b></span></div><label>Maximum trips this traveller may create<input name="tripCreationLimit" type="number" min="0" max="100" step="1" value="${quota.limit}" required></label><div class="security-note traveller-note"><i>◆</i><p>Enter <b>0</b> to disable trip creation. You can increase or reduce this limit later. Existing trips are never deleted; if the limit is reduced below the number already created, only further creation is blocked.</p></div><p class="form-help">Trips merely assigned by the Administrator are not counted. Only trips created by this traveller use the quota.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save trip limit</button></div></form>`);
    $("#travellerTripCreationLimitForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const limit = Number(new FormData(event.currentTarget).get("tripCreationLimit"));
      if (!Number.isInteger(limit) || limit < 0 || limit > 100) return toast("Enter a whole-number limit from 0 to 100", true);
      const submit = event.currentTarget.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Saving…";
      try {
        if (demoMode) {
          const account = demoTravellerAccounts.find((item) => item.travellerId === traveller.travellerId);
          if (account) { account.tripCreationLimit = limit; account.canCreateTrips = limit > 0; account.tripCreationRemaining = Math.max(0, limit - Number(account.createdTripCount || 0)); account.canCreateAnotherTrip = account.tripCreationRemaining > 0; }
        } else await api("setTravellerTripCreationLimit", { ...adminAuth(administratorSecret), travellerId: traveller.travellerId, limit });
        toast(limit > 0 ? `Trip-creation limit set to ${limit}` : "Trip creation disabled for this traveller");
        await loadTravellerAccounts(administratorSecret, trips, demoMode);
      } catch (error) { submit.disabled = false; submit.textContent = "Save trip limit"; toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", () => loadTravellerAccounts(administratorSecret, trips, demoMode));
  }

  function showDeleteTravellerAccount(traveller, trips, administratorSecret, demoMode) {
    if (!traveller) return toast("Traveller profile not found", true);
    const tripIds = traveller.tripIds || [];
    showModal("Delete duplicate traveller profile", `<form class="modal-form" id="deleteTravellerAccountForm"><div class="danger-note"><b>Permanent profile deletion</b><p>This permanently deletes <strong>${esc(traveller.name)}</strong> · ${esc(traveller.travellerId)} and removes that Traveller ID from ${tripIds.length} assigned ${tripIds.length === 1 ? "trip" : "trips"}.</p></div><p class="trip-access-note">Use this only for a duplicate or mistakenly created account. Historical expenses and experience notes already written under this name will remain unchanged.</p><label>Type the exact Traveller ID to confirm<input name="confirmTravellerId" autocomplete="off" placeholder="${esc(traveller.travellerId)}" required></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button class="danger-submit" type="submit">Delete profile permanently</button></div></form>`);
    $("#deleteTravellerAccountForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const confirmTravellerId = String(new FormData(event.currentTarget).get("confirmTravellerId") || "").trim().toUpperCase();
      if (confirmTravellerId !== String(traveller.travellerId).trim().toUpperCase()) return toast("Type the exact Traveller ID to confirm deletion", true);
      const submit = event.currentTarget.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Deleting…";
      try {
        if (demoMode) {
          const index = demoTravellerAccounts.findIndex((item) => item.travellerId === traveller.travellerId);
          if (index >= 0) demoTravellerAccounts.splice(index, 1);
          demoTrips.forEach((trip) => { trip.assignedTravellerIds = (trip.assignedTravellerIds || []).filter((id) => id !== traveller.travellerId); trip.assignedTravellerCount = trip.assignedTravellerIds.length; });
          demo.assignments = (demo.assignments || []).filter((item) => item.travellerId !== traveller.travellerId);
          demo.members = (demo.members || []).filter((item) => item.travellerId !== traveller.travellerId);
          if (state.data) { state.data.assignments = (state.data.assignments || []).filter((item) => item.travellerId !== traveller.travellerId); state.data.members = (state.data.members || []).filter((item) => item.travellerId !== traveller.travellerId); }
        } else await api("deleteTravellerAccount", { ...adminAuth(administratorSecret), travellerId: traveller.travellerId, confirmTravellerId });
        toast(`Duplicate profile ${traveller.travellerId} deleted. Historical expenses were preserved.`);
        await loadTravellerAccounts(administratorSecret, trips, demoMode);
      } catch (error) { submit.disabled = false; submit.textContent = "Delete profile permanently"; toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", () => loadTravellerAccounts(administratorSecret, trips, demoMode));
  }

  function currentTripTravellerIds() {
    const tripId = String(state.data.trip.tripId || "").trim().toUpperCase();
    const assigned = new Set((state.data.assignments || []).filter((assignment) => !assignment.tripId || String(assignment.tripId).trim().toUpperCase() === tripId).map((assignment) => String(assignment.travellerId || "").trim().toUpperCase()).filter(Boolean));
    state.data.members.filter((member) => member.travellerId).forEach((member) => assigned.add(String(member.travellerId).trim().toUpperCase()));
    return assigned;
  }

  function updateDemoCurrentTripAssignments(selected, travellers = demoTravellerAccounts) {
    const tripId = String(state.data.trip.tripId || "").trim().toUpperCase();
    const profiles = new Map(travellers.map((traveller) => [String(traveller.travellerId).trim().toUpperCase(), traveller]));
    const existingMembers = new Map(state.data.members.filter((member) => member.travellerId).map((member) => [String(member.travellerId).trim().toUpperCase(), member]));
    const existingAssignments = new Map((state.data.assignments || []).filter((assignment) => assignment.travellerId).map((assignment) => [String(assignment.travellerId).trim().toUpperCase(), assignment]));
    state.data.assignments = [...selected].map((travellerId) => ({ ...(existingAssignments.get(travellerId) || {}), id: existingAssignments.get(travellerId)?.id || uid(), tripId, travellerId, role: existingAssignments.get(travellerId)?.role || existingMembers.get(travellerId)?.role || "Editor" }));
    state.data.members = [...state.data.members.filter((member) => !member.travellerId), ...[...selected].map((travellerId) => {
      const member = existingMembers.get(travellerId), profile = profiles.get(travellerId);
      return member || { id: uid(), travellerId, name: profile?.name || travellerId, role: "Editor" };
    })];
    demoTravellerAccounts.forEach((account) => {
      account.tripIds = account.tripIds || [];
      account.tripIds = selected.has(String(account.travellerId).trim().toUpperCase()) ? [...new Set([...account.tripIds, tripId])] : account.tripIds.filter((id) => String(id).trim().toUpperCase() !== tripId);
      account.tripCount = account.tripIds.length;
    });
    const tripSummary = demoTrips.find((trip) => String(trip.tripId).trim().toUpperCase() === tripId);
    if (tripSummary) { tripSummary.assignedTravellerIds = [...selected]; tripSummary.assignedTravellerCount = selected.size; tripSummary.travellerCount = state.data.members.length; }
    if (String(demo.trip.tripId).trim().toUpperCase() === tripId) { demo.assignments = clone(state.data.assignments); demo.members = clone(state.data.members); }
  }

  async function reloadCurrentTripAccess() {
    if (state.demoMode) return;
    const latest = await api("getTrip", authPayload());
    state.data = normalize(latest); state.accessRole = latest.accessRole; state.permissions = latest.permissions || {};
  }

  async function showCurrentTripTravellerAccess() {
    if (!isAdmin()) return toast("Administrator access required", true);
    try {
      const travellers = state.demoMode ? demoTravellerAccounts : (await api("listTravellerAccounts", { ...adminAuth() })).travellers || [];
      const current = currentTripTravellerIds();
      showModal(`Trip access · ${state.data.trip.tripId}`, `<form class="modal-form assignment-form" id="currentTripTravellerAccessForm"><div class="security-note traveller-note"><i>♙</i><p>Choose the traveller profiles allowed to open <b>${esc(state.data.trip.name)}</b>.</p></div><p class="trip-access-note"><b>Trip-specific control:</b> unchecking a traveller disables only this trip. Their personal PIN, profile and other trip assignments are not changed.</p><div class="check-list">${travellers.map((traveller) => { const travellerId = String(traveller.travellerId).trim().toUpperCase(); return `<label class="check-card ${traveller.active ? "" : "inactive"}"><input type="checkbox" name="travellerIds" value="${esc(travellerId)}" ${current.has(travellerId) ? "checked" : ""}><span><b>${esc(traveller.name)}</b><small>${esc(travellerId)} · ${traveller.active ? "Profile active" : "Profile globally disabled"}</small></span></label>`; }).join("") || `<p>No traveller profiles exist yet. Add a traveller profile first.</p>`}</div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save trip access</button></div></form>`);
      $("#currentTripTravellerAccessForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const submit = event.currentTarget.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Saving…";
        const selected = new Set(new FormData(event.currentTarget).getAll("travellerIds").map((id) => String(id).trim().toUpperCase()));
        const additions = [...selected].filter((id) => !current.has(id)), removals = [...current].filter((id) => !selected.has(id));
        try {
          if (state.demoMode) updateDemoCurrentTripAssignments(selected, travellers);
          else {
            if (additions.length) await api("assignTravellers", authPayload({ travellerIds: additions }));
            for (const travellerId of removals) await api("removeTravellerAssignment", authPayload({ travellerId }));
            await reloadCurrentTripAccess();
          }
          closeModal(); hydrateShell(); render(); updatePrintArea(); toast("Trip access updated. Other trips were not changed.");
        } catch (error) { submit.disabled = false; submit.textContent = "Save trip access"; toast(error.message, true); }
      });
      $('[data-cancel]').addEventListener("click", closeModal);
    } catch (error) { toast(error.message, true); }
  }

  async function showAddExistingTravellersToCurrentTrip() {
    if (!isAdmin()) return toast("Administrator access required", true);
    try {
      const travellers = state.demoMode ? demoTravellerAccounts : (await api("listTravellerAccounts", { ...adminAuth() })).travellers || [];
      const current = currentTripTravellerIds();
      const available = travellers.filter((traveller) => !current.has(String(traveller.travellerId || "").trim().toUpperCase()));
      showModal("Add existing traveller", `<form class="modal-form assignment-form" id="addExistingTravellerForm"><div class="security-note traveller-note"><i>♙</i><p>Select saved traveller profiles to add to <b>${esc(state.data.trip.name)}</b>. Their existing Traveller ID and personal PIN will continue to work.</p></div><p class="trip-access-note"><b>Reusable profile:</b> adding a traveller here does not remove or alter any of their other trips.</p><div class="check-list">${available.map((traveller) => { const tripIds = (traveller.tripIds || []).filter((id) => String(id).trim().toUpperCase() !== String(state.data.trip.tripId).trim().toUpperCase()); return `<label class="check-card ${traveller.active ? "" : "inactive"}"><input type="checkbox" name="travellerIds" value="${esc(traveller.travellerId)}" ${traveller.active ? "" : "disabled"}><span><b>${esc(traveller.name)}</b><small>${esc(traveller.travellerId)} · ${tripIds.length ? `Already in: ${tripIds.map(esc).join(", ")}` : "Saved profile · no other trip"}${traveller.active ? "" : " · Profile disabled"}</small></span></label>`; }).join("") || `<div class="empty-trips"><b>No available traveller profiles</b><p>Every saved profile is already assigned to this trip, or no profiles have been created.</p></div>`}</div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit" ${available.some((traveller) => traveller.active) ? "" : "disabled"}>Add selected travellers</button></div></form>`);
      $("#addExistingTravellerForm").addEventListener("submit", async (event) => {
        event.preventDefault();
        const selectedIds = new FormData(event.currentTarget).getAll("travellerIds").map((id) => String(id).trim().toUpperCase());
        if (!selectedIds.length) return toast("Select at least one existing traveller", true);
        const submit = event.currentTarget.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Adding…";
        try {
          if (state.demoMode) updateDemoCurrentTripAssignments(new Set([...current, ...selectedIds]), travellers);
          else { await api("assignTravellers", authPayload({ travellerIds: selectedIds })); await reloadCurrentTripAccess(); }
          closeModal(); hydrateShell(); render(); updatePrintArea(); toast(`${selectedIds.length} existing ${selectedIds.length === 1 ? "traveller" : "travellers"} added. Other trips are unchanged.`);
        } catch (error) { submit.disabled = false; submit.textContent = "Add selected travellers"; toast(error.message, true); }
      });
      $('[data-cancel]').addEventListener("click", closeModal);
    } catch (error) { toast(error.message, true); }
  }

  function showRemoveTravellerFromCurrentTrip(member) {
    if (!isAdmin()) return toast("Administrator access required", true);
    if (!member) return toast("Traveller not found", true);
    if (member.role === "Organiser") return toast("The trip organiser cannot be removed", true);
    const profileNote = member.travellerId
      ? "Their permanent traveller profile, personal PIN and access to every other trip will remain unchanged. You can add them to this trip again from Manage trip access."
      : "Only this trip-member entry will be removed.";
    showModal("Remove traveller from trip", `<div class="trip-disable-confirmation"><div class="danger-note"><b>Remove from this trip only</b><p><strong>${esc(member.name)}</strong> will be removed from <strong>${esc(state.data.trip.name)}</strong>.</p></div><p class="trip-access-note">${profileNote} Existing expense records paid by ${esc(member.name)} will remain in the expense statement.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button class="danger-confirm" id="confirmRemoveTripTraveller" type="button">Remove from trip</button></div></div>`);
    $("#confirmRemoveTripTraveller").addEventListener("click", async (event) => {
      const button = event.currentTarget; button.disabled = true; button.textContent = "Removing…";
      try {
        if (state.demoMode) {
          if (member.travellerId) { const selected = currentTripTravellerIds(); selected.delete(String(member.travellerId).trim().toUpperCase()); updateDemoCurrentTripAssignments(selected); }
          else state.data.members = state.data.members.filter((item) => String(item.id) !== String(member.id));
        } else {
          if (member.travellerId && currentTripTravellerIds().has(String(member.travellerId).trim().toUpperCase())) await api("removeTravellerAssignment", authPayload({ travellerId: member.travellerId }));
          else await api("deleteRecord", authPayload({ sheet: "Members", id: member.id }));
          await reloadCurrentTripAccess();
        }
        closeModal(); hydrateShell(); render(); updatePrintArea(); toast(`${member.name} removed from ${state.data.trip.tripId}. Profile and other trips are unchanged.`);
      } catch (error) { button.disabled = false; button.textContent = "Remove from trip"; toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showCreateTravellerAccount(trips, administratorSecret, demoMode) {
    showModal("Add traveller account", `<form class="modal-form" id="createTravellerAccountForm"><div class="security-note traveller-note"><i>♙</i><p>This creates an independent username and password. <b>No trip will be assigned automatically.</b></p></div><div class="form-row"><label>Traveller name<input name="name" maxlength="80" placeholder="e.g. Anita Sutar" required></label><label>Username <small>(optional)</small><input name="travellerId" maxlength="30" placeholder="Generated if blank"></label></div><div class="form-row"><label>Mobile number <small>(no verification)</small><input name="phone" type="tel" maxlength="30" placeholder="e.g. +91 98765 43210"></label><label>Email <small>(OTP and recovery)</small><input name="email" type="email" maxlength="120" placeholder="name@example.com"></label></div><label class="otp-admin-toggle"><input name="otpEnabled" type="checkbox"><span><b>Allow email OTP login for this traveller</b><small>An email address is required. MyTrip does not send SMS or verify mobile numbers.</small></span></label><label>City or location<input name="city" maxlength="80" placeholder="e.g. Bengaluru"></label><label>Emergency contact<input name="emergencyContact" maxlength="120" placeholder="Name and phone number"></label><label>Notes<textarea name="notes" rows="3" maxlength="1000" placeholder="Food preference, accessibility requirement or other useful note"></textarea></label><label>Personal password<input name="pin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="4–64 characters" required></label><p class="form-help">This account may sign in with its username, unique mobile number or unique email. The Administrator controls email OTP access.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Create account</button></div></form>`);
    const createForm = $("#createTravellerAccountForm");
    createForm.querySelector(".form-actions").insertAdjacentHTML("beforebegin", `<label>Trip-creation limit<input type="number" name="tripCreationLimit" min="0" max="100" step="1" value="0" required><small>Use 0 to disable creation. The Administrator can increase or reduce this limit later.</small></label>`);
    createForm.addEventListener("submit", async (event) => {
      event.preventDefault(); const formData = new FormData(event.currentTarget), values = Object.fromEntries(formData.entries()); values.otpEnabled = formData.has("otpEnabled"); values.tripCreationLimit = Number(values.tripCreationLimit); values.canCreateTrips = values.tripCreationLimit > 0;
      try {
        let created;
        if (demoMode) { created = { ...values, travellerId: String(values.travellerId || `TRV-${Math.floor(100 + Math.random() * 900)}`).toUpperCase(), active: true, tripCount: 0, tripIds: [] }; delete created.pin; demoTravellerAccounts.push(created); }
        else created = await api("createTravellerAccount", { ...adminAuth(administratorSecret), traveller: values });
        toast(`Traveller profile saved without a trip · ID ${created.travellerId}`); await loadTravellerAccounts(administratorSecret, trips, demoMode);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", () => loadTravellerAccounts(administratorSecret, trips, demoMode));
  }

  function showTravellerProfile(traveller, trips, administratorSecret, demoMode) {
    if (!traveller) return toast("Traveller profile not found", true);
    const allowed = (traveller.tripIds || []).map((tripId) => trips.find((trip) => trip.tripId === tripId)).filter(Boolean);
    showModal("Traveller profile", `<div class="traveller-profile-view"><div class="profile-hero"><i class="avatar-edit" data-photo-upload="${esc(traveller.travellerId)}" title="Change this traveller's photo">${avatarSlot(traveller)}<em>📷</em></i><div><span>${esc(traveller.travellerId)}</span><h2>${esc(traveller.name)}</h2><p>${traveller.active ? "Active personal access" : "Inactive personal access"}</p></div></div><div class="profile-detail-grid"><span><small>PHONE</small><b>${esc(traveller.phone || "Not added")}</b></span><span><small>EMAIL</small><b>${esc(traveller.email || "Not added")}</b></span><span><small>CITY</small><b>${esc(traveller.city || "Not added")}</b></span><span><small>EMERGENCY CONTACT</small><b>${esc(traveller.emergencyContact || "Not added")}</b></span></div>${traveller.notes ? `<div class="profile-notes"><small>NOTES</small><p>${esc(traveller.notes)}</p></div>` : ""}<div class="profile-trip-heading"><div><span class="kicker">ALLOWED TRIPS</span><h3>${allowed.length} ${allowed.length === 1 ? "trip" : "trips"} in this profile</h3></div><button id="profileAssignTrips" type="button">Manage trips</button></div><div class="profile-trip-list">${allowed.map((trip) => `<article><div><span>TRIP ID · ${esc(trip.tripId)}</span><h4>${esc(trip.name)}</h4><p>${esc(trip.destination)} · ${displayDate(trip.startDate, { day: "numeric", month: "short", year: "numeric" })}–${displayDate(trip.endDate, { day: "numeric", month: "short", year: "numeric" })}</p></div><b class="status-pill ${tripEnabled(trip) ? "active" : "disabled"}">${tripEnabled(trip) ? "ACCESS ENABLED" : "ACCESS DISABLED"}</b></article>`).join("") || `<div class="empty-profile-trips"><b>No trip assigned</b><p>This permanent profile is ready. Trips can be added later.</p></div>`}</div><div class="form-actions profile-actions"><button id="profileBack" type="button">← Back</button><button id="profileTripLimit" type="button">Trip limit</button><button id="profileEdit" type="button">Edit details</button><button id="profileEditLogin" class="pin-primary-action" type="button">✎ Edit login</button></div></div>`);
    const quota = travellerTripQuotaInfo(traveller);
    $(".profile-hero>div")?.insertAdjacentHTML("beforeend", contactVerificationBadges(traveller));
    $(".profile-detail-grid")?.insertAdjacentHTML("beforeend", `<span><small>EMAIL OTP</small><b>${traveller.otpEnabled ? "ENABLED" : "DISABLED"}</b></span><span class="trip-creation-detail ${quota.canCreateAnother ? "allowed" : ""}"><small>TRIP CREATION</small><b>${esc(travellerTripQuotaLabel(quota))}</b></span>`);
    $("#profileAssignTrips").addEventListener("click", () => showTravellerTripAssignments(traveller, trips, administratorSecret, demoMode));
    $("#profileTripLimit").addEventListener("click", () => showTravellerTripCreationLimit(traveller, trips, administratorSecret, demoMode));
    $("#profileEdit").addEventListener("click", () => showEditTravellerAccount(traveller, trips, administratorSecret, demoMode));
    $("#profileEditLogin").addEventListener("click", () => showEditTravellerCredentials(traveller, trips, administratorSecret, demoMode));
    $("#profileBack").addEventListener("click", () => loadTravellerAccounts(administratorSecret, trips, demoMode));
  }

  function showEditTravellerAccount(traveller, trips, administratorSecret, demoMode) {
    if (!traveller) return toast("Traveller profile not found", true);
    showModal("Edit traveller details & email OTP", `<form class="modal-form" id="editTravellerAccountForm"><div class="profile-id-banner"><span>TRAVELLER ID</span><b>${esc(traveller.travellerId)}</b><small>${Number(traveller.tripCount || 0) ? `${Number(traveller.tripCount)} assigned trips` : "No trip assigned"}</small></div><label>Traveller name<input name="name" maxlength="80" value="${esc(traveller.name)}" required></label><div class="form-row"><label>Mobile number <small>(no verification)</small><input name="phone" type="tel" maxlength="30" value="${esc(traveller.phone || "")}"></label><label>Email <small>(OTP and recovery)</small><input name="email" type="email" maxlength="120" value="${esc(traveller.email || "")}"></label></div><label class="otp-admin-toggle"><input name="otpEnabled" type="checkbox"${traveller.otpEnabled ? " checked" : ""}><span><b>Allow email OTP login</b><small>An email address is required. Mobile and email must remain unique, but only email is verified.</small></span></label><label>City or location<input name="city" maxlength="80" value="${esc(traveller.city || "")}"></label><label>Emergency contact<input name="emergencyContact" maxlength="120" value="${esc(traveller.emergencyContact || "")}"></label><label>Notes<textarea name="notes" rows="3" maxlength="1000">${esc(traveller.notes || "")}</textarea></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save details & OTP</button></div></form>`);
    $("#editTravellerAccountForm .profile-id-banner")?.insertAdjacentHTML("afterend", `<div class="edit-email-verification-status">${contactVerificationBadges(traveller)}<p>${traveller.emailVerified ? "This email was verified by the traveller using an email OTP." : "The traveller must sign out and complete one email-OTP sign-in to verify this address."}</p></div>`);
    $("#editTravellerAccountForm").addEventListener("submit", async (event) => {
      event.preventDefault(); const formData = new FormData(event.currentTarget), values = Object.fromEntries(formData.entries()); values.otpEnabled = formData.has("otpEnabled");
      const submit = event.currentTarget.querySelector('button[type="submit"]');
      submit.disabled = true; submit.textContent = "Saving…";
      try {
        if (demoMode) Object.assign(traveller, values);
        else {
          const saved = await api("updateTravellerAccount", { ...adminAuth(administratorSecret), travellerId: traveller.travellerId, traveller: values });
          ["name", "phone", "email", "otpEnabled", "emailVerified", "emailVerifiedAt", "city", "emergencyContact", "notes", "updatedAt"].forEach((field) => {
            if (typeof saved[field] !== "undefined") traveller[field] = saved[field];
          });
        }
        toast("Traveller details updated");
        showTravellerProfile(traveller, trips, administratorSecret, demoMode);
      } catch (error) { submit.disabled = false; submit.textContent = "Save details & OTP"; toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", () => loadTravellerAccounts(administratorSecret, trips, demoMode));
  }

  function showResetTravellerPin(traveller, trips, administratorSecret, demoMode) {
    showModal("Edit traveller password", `<form class="modal-form" id="resetTravellerPinForm"><div class="security-note traveller-note"><i>♙</i><p>Administrator is setting a new password for <b>${esc(traveller.name)}</b> · username ${esc(traveller.travellerId)}. Their old password will stop working immediately.</p></div><label>New personal password<input name="newPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="4–64 characters" required></label><label>Confirm new password<input name="confirmPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="Enter the same password again" required></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save new password</button></div></form>`);
    $("#resetTravellerPinForm").addEventListener("submit", async (event) => {
      event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      if (values.newPin !== values.confirmPin) return toast("The two password entries do not match", true);
      try { if (!demoMode) await api("resetTravellerPin", { username: state.accountUsername, password: administratorSecret, pin: administratorSecret, travellerId: traveller.travellerId, newPin: values.newPin }); toast("Traveller password updated"); await loadTravellerAccounts(administratorSecret, trips, demoMode); }
      catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", () => loadTravellerAccounts(administratorSecret, trips, demoMode));
  }

  function showEditTravellerCredentials(traveller, trips, administratorSecret, demoMode) {
    const oldId = String(traveller.travellerId || "").trim().toUpperCase();
    showModal("Edit traveller login", `<form class="modal-form" id="editTravellerCredentialsForm"><div class="security-note traveller-note"><i>♙</i><p>The Administrator can change both the username and password for <b>${esc(traveller.name)}</b>. The old login will stop working immediately.</p></div><label>Traveller username<input name="newTravellerId" value="${esc(oldId)}" minlength="3" maxlength="30" pattern="[A-Za-z0-9][A-Za-z0-9-]{2,29}" autocomplete="username" required></label><div class="form-row"><label>New personal password<input name="newPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="4–64 characters" required></label><label>Confirm new password<input name="confirmPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" required></label></div><label>Type current username to confirm<input name="confirmTravellerId" maxlength="30" placeholder="${esc(oldId)}" autocomplete="off" required></label><p class="form-help">Changing the username updates all assigned trips. Historical expenses and diary entries remain unchanged.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save new login</button></div></form>`);
    $("#editTravellerCredentialsForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      const newId = String(values.newTravellerId || "").trim().toUpperCase();
      if (String(values.confirmTravellerId || "").trim().toUpperCase() !== oldId) return toast("Type the current username exactly to confirm", true);
      if (values.newPin !== values.confirmPin) return toast("The two password entries do not match", true);
      try {
        if (demoMode) {
          if (demoTravellerAccounts.some((item) => item !== traveller && String(item.travellerId).trim().toUpperCase() === newId)) throw new Error("That traveller username already exists.");
          traveller.travellerId = newId;
          demoTrips.forEach((trip) => { trip.assignedTravellerIds = (trip.assignedTravellerIds || []).map((id) => String(id).trim().toUpperCase() === oldId ? newId : id); });
          demo.assignments.forEach((assignment) => { if (String(assignment.travellerId).trim().toUpperCase() === oldId) assignment.travellerId = newId; });
          demo.members.forEach((member) => { if (String(member.travellerId).trim().toUpperCase() === oldId) member.travellerId = newId; });
        } else {
          await api("updateTravellerCredentials", { ...adminAuth(administratorSecret), travellerId: oldId, newTravellerId: newId, newPin: values.newPin, confirmTravellerId: values.confirmTravellerId });
        }
        toast(`Traveller login updated · ${newId}`);
        const refreshedTrips = demoMode ? demoTrips : ((await api("listTrips", { ...adminAuth(administratorSecret) })).trips || []);
        await loadTravellerAccounts(administratorSecret, refreshedTrips, demoMode);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", () => showTravellerProfile(traveller, trips, administratorSecret, demoMode));
  }

  function showTripTravellerAssignments(trip, trips, administratorSecret, demoMode) {
    if (!trip) return toast("Trip not found", true);
    const continueWith = (travellers) => {
      const current = new Set(trip.assignedTravellerIds || []);
      showModal(`Travellers · ${trip.tripId}`, `<form class="modal-form assignment-form" id="tripTravellerAssignmentForm"><div class="security-note"><i>♙</i><p>Select the traveller profiles allowed to open <b>${esc(trip.name)}</b>. One traveller can be assigned to many trips.</p></div><p class="trip-access-note"><b>Independent access:</b> unchecking a profile disables only this trip. Their PIN, profile and other trips remain unchanged.</p><div class="check-list">${travellers.map((traveller) => `<label class="check-card ${traveller.active ? "" : "inactive"}"><input type="checkbox" name="travellerIds" value="${esc(traveller.travellerId)}" ${current.has(traveller.travellerId) ? "checked" : ""}><span><b>${esc(traveller.name)}</b><small>${esc(traveller.travellerId)} · ${traveller.active ? "Profile active" : "Profile globally disabled"}</small></span></label>`).join("") || `<p>No traveller accounts exist yet.</p>`}</div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save trip access</button></div></form>`);
      $("#tripTravellerAssignmentForm").addEventListener("submit", async (event) => {
        event.preventDefault(); const selected = new Set(new FormData(event.currentTarget).getAll("travellerIds")); const additions = [...selected].filter((id) => !current.has(id)); const removals = [...current].filter((id) => !selected.has(id));
        try {
          if (demoMode) {
            trip.assignedTravellerIds = [...selected]; trip.assignedTravellerCount = selected.size;
            demoTravellerAccounts.forEach((account) => { account.tripIds = account.tripIds || []; account.tripIds = selected.has(account.travellerId) ? [...new Set([...account.tripIds, trip.tripId])] : account.tripIds.filter((id) => id !== trip.tripId); account.tripCount = account.tripIds.length; });
          } else {
            if (additions.length) await api("assignTravellers", { tripId: trip.tripId, ...adminAuth(administratorSecret), travellerIds: additions });
            for (const travellerId of removals) await api("removeTravellerAssignment", { tripId: trip.tripId, ...adminAuth(administratorSecret), travellerId });
          }
          toast("Trip access updated. Other trips were not changed."); await loadAllTrips(administratorSecret, demoMode);
        } catch (error) { toast(error.message, true); }
      });
      $('[data-cancel]').addEventListener("click", () => renderAllTrips(trips, administratorSecret, demoMode));
    };
    if (demoMode) continueWith(demoTravellerAccounts); else api("listTravellerAccounts", { ...adminAuth(administratorSecret) }).then((result) => continueWith(result.travellers || [])).catch((error) => toast(error.message, true));
  }

  function showTravellerTripAssignments(traveller, trips, administratorSecret, demoMode) {
    const current = new Set(traveller.tripIds || []);
    showModal(`Assign trips · ${traveller.name}`, `<form class="modal-form assignment-form" id="travellerTripAssignmentForm"><div class="security-note traveller-note"><i>♙</i><p>Select every trip that <b>${esc(traveller.name)}</b> should open with personal Traveller ID ${esc(traveller.travellerId)}.</p></div><p class="trip-access-note">Each checkbox controls only that trip. Removing one trip does not change the traveller’s PIN, profile or other trip access.</p><div class="check-list">${trips.map((trip) => `<label class="check-card"><input type="checkbox" name="tripIds" value="${esc(trip.tripId)}" ${current.has(trip.tripId) ? "checked" : ""}><span><b>${esc(trip.name)}</b><small>${esc(trip.tripId)} · ${tripEnabled(trip) ? "Active" : "Disabled"}</small></span></label>`).join("")}</div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save trip access</button></div></form>`);
    $("#travellerTripAssignmentForm").addEventListener("submit", async (event) => {
      event.preventDefault(); const selected = new Set(new FormData(event.currentTarget).getAll("tripIds")); const additions = [...selected].filter((id) => !current.has(id)); const removals = [...current].filter((id) => !selected.has(id));
      try {
        if (demoMode) { traveller.tripIds = [...selected]; traveller.tripCount = selected.size; demoTrips.forEach((trip) => { trip.assignedTravellerIds = trip.assignedTravellerIds || []; trip.assignedTravellerIds = selected.has(trip.tripId) ? [...new Set([...trip.assignedTravellerIds, traveller.travellerId])] : trip.assignedTravellerIds.filter((id) => id !== traveller.travellerId); trip.assignedTravellerCount = trip.assignedTravellerIds.length; }); }
        else {
          if (additions.length) await api("assignTravellerToTrips", { ...adminAuth(administratorSecret), travellerId: traveller.travellerId, tripIds: additions, role: "Editor" });
          for (const tripId of removals) await api("removeTravellerAssignment", { tripId, ...adminAuth(administratorSecret), travellerId: traveller.travellerId });
        }
        toast("Traveller trip access updated independently"); await loadTravellerAccounts(administratorSecret, trips, demoMode);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", () => loadTravellerAccounts(administratorSecret, trips, demoMode));
  }

  function travellerPinRow(index, member) {
    const lockedName = Boolean(member);
    return `<section class="bulk-traveller-row"><header><b>Traveller ${index + 1}</b>${lockedName ? `<span>Existing trip member</span>` : `<button type="button" data-remove-traveller aria-label="Remove traveller">×</button>`}</header><div class="form-row"><label>Traveller name<input data-field="name" maxlength="80" value="${esc(member ? member.name : "")}" ${lockedName ? "readonly" : ""} placeholder="Full name" required></label><label>Personal password<input data-field="pin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="4–64 characters" required></label></div><div class="form-row"><label>Phone <small>(optional)</small><input data-field="phone" type="tel" maxlength="30" placeholder="+91 …"></label><label>Email <small>(optional)</small><input data-field="email" type="email" maxlength="120" placeholder="name@example.com"></label></div><div class="form-row"><label>City <small>(optional)</small><input data-field="city" maxlength="80"></label><label>Trip role<select data-field="role"><option>Editor</option><option>Viewer</option></select></label></div></section>`;
  }

  function showAddTravellersToCurrentTrip(existingMember) {
    if (!isAdmin()) return toast("Administrator access required", true);
    const singleMember = Boolean(existingMember);
    showModal(singleMember ? "Create traveller account" : "Add travellers with passwords", `<form class="modal-form" id="bulkTravellerForm"><div class="security-note traveller-note"><i>♙</i><p>${singleMember ? `Create username/password access for <b>${esc(existingMember.name)}</b> and assign it to this trip.` : `Add several travellers to <b>${esc(state.data.trip.name)}</b>. Enter a different password for every traveller.`}</p></div><div id="newTravellerRows"></div>${singleMember ? "" : `<button class="add-row-button" id="addTravellerRow" type="button">＋ Add another traveller</button>`}<p class="form-help">Each traveller receives a permanent Traveller ID used as username. Passwords are securely hashed and cannot be viewed later.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">${singleMember ? "Create account and assign" : "Create and add to trip"}</button></div></form>`);
    const rows = $("#newTravellerRows");
    const addRow = (member) => {
      rows.insertAdjacentHTML("beforeend", travellerPinRow(rows.children.length, member));
      $$('[data-remove-traveller]', rows).forEach((button) => { button.onclick = () => { button.closest(".bulk-traveller-row").remove(); $$(".bulk-traveller-row header b", rows).forEach((label, index) => { label.textContent = `Traveller ${index + 1}`; }); }; });
    };
    addRow(existingMember || null);
    if ($("#addTravellerRow")) $("#addTravellerRow").addEventListener("click", () => addRow(null));
    $("#bulkTravellerForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const travellers = $$(".bulk-traveller-row", rows).map((row) => Object.fromEntries(["name", "pin", "phone", "email", "city", "role"].map((field) => [field, row.querySelector(`[data-field="${field}"]`).value.trim()])));
      if (!travellers.length) return toast("Add at least one traveller", true);
      const pinSet = new Set(travellers.map((traveller) => traveller.pin));
      if (pinSet.size !== travellers.length) return toast("Choose a different personal password for every traveller", true);
      try {
        let assigned;
        if (state.demoMode) {
          assigned = travellers.map((traveller) => {
            const travellerId = `${traveller.name.replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 8) || "TRV"}-${Math.floor(100 + Math.random() * 900)}`;
            const profile = { ...traveller, travellerId, active: true, tripCount: 1, tripIds: [state.data.trip.tripId] }; delete profile.pin; demoTravellerAccounts.push(profile);
            const member = state.data.members.find((item) => !item.travellerId && item.name === traveller.name);
            if (member) { member.travellerId = travellerId; member.role = traveller.role; }
            else state.data.members.push({ id: uid(), travellerId, name: traveller.name, role: traveller.role });
            return { traveller: profile, role: traveller.role };
          });
        } else {
          const result = await api("assignTravellers", authPayload({ travellers })); assigned = result.travellers || [];
          const latest = await api("getTrip", authPayload()); state.data = normalize(latest); state.accessRole = latest.accessRole; state.permissions = latest.permissions || {};
        }
        hydrateShell(); render(); updatePrintArea(); showCreatedTravellerAccess(travellers, assigned);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showCreatedTravellerAccess(travellers, assigned) {
    const accessRows = travellers.map((traveller, index) => ({ ...traveller, travellerId: assigned[index] && assigned[index].traveller ? assigned[index].traveller.travellerId : "Created" }));
    const copyText = accessRows.map((item) => `${item.name}\nUsername: ${item.travellerId}\nPassword: ${item.pin}\nAssigned trip: ${state.data.trip.tripId}`).join("\n\n");
    showModal("Traveller accounts created", `<div class="created-access"><div class="success-note"><b>✓ ${accessRows.length} traveller ${accessRows.length === 1 ? "account" : "accounts"} created</b><p>Give each traveller only their own username and password. Passwords are shown once on this screen.</p></div><div class="created-access-list">${accessRows.map((item) => `<article><i>${avatarSlot(item)}</i><div><h3>${esc(item.name)}</h3><span>USERNAME <b>${esc(item.travellerId)}</b></span><span>PASSWORD <b>${esc(item.pin)}</b></span><span>ASSIGNED TRIP <b>${esc(state.data.trip.tripId)}</b></span></div></article>`).join("")}</div><div class="form-actions"><button id="copyTravellerAccess" type="button">Copy all account details</button><button id="finishTravellerAccess" type="button">Done</button></div></div>`);
    $("#copyTravellerAccess").addEventListener("click", async () => { try { await navigator.clipboard.writeText(copyText); toast("Traveller access details copied"); } catch { toast("Could not copy automatically", true); } });
    $("#finishTravellerAccess").addEventListener("click", closeModal);
  }

  function showTravellerFeatureAccess(member) {
    if (!isAdmin()) return toast("Administrator access required", true);
    if (!member || !member.travellerId) return toast("Create personal Traveller ID access first", true);
    const assignment = assignmentForTraveller(member.travellerId) || {};
    const currentPhotoLimit = Math.max(0, Number(assignment.photoLimit || 0));
    const currentPhotoCount = state.data.photos.filter((photo) => String(photo.uploaderId || "").toUpperCase() === String(member.travellerId).toUpperCase()).length;
    const options = [
      ["itineraryAccess", "canViewItinerary", "Itinerary", "Plans, dates, places and planning notes"],
      ["experienceAccess", "canViewExperiences", "Experiences", "Colourful diary entries and writer names"],
      ["placesAccess", "canViewPlaces", "Places & Map", "Saved places and Google Maps tools"],
      ["expenseAccess", "canViewExpenses", "Expenses", "Budget, payments, receipts and traveller totals"],
      ["travellersAccess", "canViewTravellers", "Traveller list", "Names, roles and Traveller IDs in this trip"],
      ["printAccess", "canPrint", "Print & Export", "Printable reports for other enabled sections"],
    ];
    const levels = [["hidden", "Hidden"], ["view", "View only"], ["add", "View + add"], ["edit-own", "Edit own entries"], ["full", "Full control"]];
    const stickyLevels = ["view", "edit"];
    const currentStickyLevel = stickyLevels.includes(String(assignment.stickyNoteAccess || "").toLowerCase())
      ? String(assignment.stickyNoteAccess).toLowerCase()
      : (String(assignment.canWriteStickyNotes).toUpperCase() === "TRUE" ? "edit" : "view");
    showModal("Control traveller access", `<form class="modal-form" id="featureAccessForm"><div class="profile-id-banner"><span>TRAVELLER ID</span><b>${esc(member.travellerId)}</b><small>${esc(member.name)}</small></div><div class="security-note"><i>◆</i><p>Choose a precise permission level for each part of <b>${esc(state.data.trip.name)}</b>. “Edit own” protects entries created by other travellers.</p></div><div class="permission-level-legend"><b>Hidden</b><span>View</span><span>Add</span><span>Edit own</span><strong>Full</strong></div><div class="feature-access-list">${options.map(([permission, field, label, help]) => { const current = assignmentAccessLevel(assignment, permission, field); return `<label class="feature-access-option permission-select"><span><b>${label}</b><small>${help}</small></span><select name="${permission}" aria-label="${label} permission">${levels.map(([value, text]) => `<option value="${value}" ${current === value ? "selected" : ""}>${text}</option>`).join("")}</select></label>`; }).join("")}</div><div class="feature-access-actions"><button type="button" id="allowAllFeatures">Set all to full</button><button type="button" id="hideAllFeatures">Hide all</button></div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save access</button></div></form>`);
    const form = $("#featureAccessForm");
    ["travellersAccess", "printAccess"].forEach(name => { const input = form.elements[name], allowed = input.value !== "hidden"; input.replaceChildren(new Option("Hidden", "hidden", false, !allowed), new Option(name === "printAccess" ? "Print allowed sections" : "View traveller list", "view", false, allowed)); });
    const accessHelp = document.createElement("p"); accessHelp.className = "form-help"; accessHelp.textContent = "Full control here means add and edit all entries in that section. Deletion, account management and trip security remain Administrator-only. Traveller list and Print are view/allow switches."; form.querySelector(".feature-access-list").after(accessHelp);
    form.querySelector(".feature-access-actions").insertAdjacentHTML("beforebegin", `<label class="sticky-level-control"><span><b>Pinned sticky notes</b><small>Everyone sees the pinned board. Choose whether this traveller may edit it.</small></span><select name="stickyAccess">${stickyLevels.map((level) => `<option value="${level}" ${currentStickyLevel === level ? "selected" : ""}>${stickyAccessLabel(level)}</option>`).join("")}</select></label><label class="photo-limit-control"><span><b>Maximum photos this traveller may add</b><small>${currentPhotoCount} currently stored · enter 0 to disable photo addition for this traveller · maximum 50</small></span><input name="photoLimit" type="number" min="0" max="50" step="1" value="${currentPhotoLimit}" required></label><label class="photo-limit-control"><span><b>Photo quality for this traveller</b><small>Compressed ≈ 1 MB (fast, saves Drive space) · Original = full size up to 20 MB</small></span><select name="photoQuality">${[["choice", "Traveller chooses"], ["compressed", "Compressed only"], ["original", "Original only"]].map(([v, l]) => `<option value="${v}" ${(String(assignment.photoQuality || "choice").toLowerCase()) === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>`);
    $("#allowAllFeatures").addEventListener("click", () => options.forEach(([permission]) => { form.elements[permission].value = ["travellersAccess", "printAccess"].includes(permission) ? "view" : "full"; }));
    $("#hideAllFeatures").addEventListener("click", () => options.forEach(([permission]) => { form.elements[permission].value = "hidden"; }));
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const permissions = Object.fromEntries(options.map(([permission]) => [permission, form.elements[permission].value]));
      permissions.stickyAccess = form.elements.stickyAccess.value;
      const photoLimit = Number(form.elements.photoLimit.value);
      if (!Number.isInteger(photoLimit) || photoLimit < 0 || photoLimit > 50) return toast("Photo limit must be a whole number from 0 to 50", true);
      try {
        let saved = permissions;
        if (!state.demoMode) {
          const result = await api("setTravellerFeatureAccess", authPayload({ travellerId: member.travellerId, permissions }));
          saved = result.permissions || permissions;
          await api("setTravellerPhotoLimit", authPayload({ travellerId: member.travellerId, limit: photoLimit, quality: form.elements.photoQuality.value }));
        }
        assignment.photoLimit = photoLimit; assignment.photoQuality = form.elements.photoQuality.value;
        const fieldByPermission = Object.fromEntries(options.map(([permission, field]) => [permission, field]));
        Object.entries(saved).forEach(([permission, level]) => { if (fieldByPermission[permission]) { assignment[permission] = level; assignment[fieldByPermission[permission]] = level === "hidden" ? "FALSE" : "TRUE"; } });
        assignment.stickyNoteAccess = permissions.stickyAccess;
        assignment.canWriteStickyNotes = permissions.stickyAccess === "edit" ? "TRUE" : "FALSE";
        closeModal(); render(); toast(`Feature access updated for ${member.name}`);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function updateLocalPhotoUsage(change) {
    if (isAdmin()) return;
    const nextCount = Math.max(0, Number(state.permissions.photoUploadCount || 0) + change);
    const limit = Number(state.permissions.photoUploadLimit || 0);
    state.permissions.photoUploadCount = nextCount;
    state.permissions.photoUploadRemaining = Math.max(0, limit - nextCount);
    state.permissions.addPhotos = photoUploadsEnabled() && limit > nextCount;
  }

  /* Shrink big phone photos before upload (keeps them sharp: max 2048px, JPEG ~85%). */
  const photoOriginalMax = 20971520;
  function keepOriginalPref(value) { try { if (typeof value === "boolean") localStorage.setItem("mytrip_photo_original", value ? "1" : "0"); return localStorage.getItem("mytrip_photo_original") !== "0"; } catch { return true; } }
  function adminPhotoQuality() { if (isAdmin()) return "choice"; const q = String((state.permissions || {}).photoQuality || "choice").toLowerCase(); return q === "compressed" || q === "original" ? q : "choice"; }
  function originalToggle() { const aq = adminPhotoQuality(); if (aq !== "choice") return `<fieldset class="photo-quality-choice"><legend>Photo quality</legend><input type="hidden" name="photoQuality" value="${aq === "original" ? "original" : "smaller"}"><p class="pq-fixed">${aq === "original" ? "<b>Original quality</b> · set by the Administrator (up to 20 MB)" : "<b>Compressed</b> · about 1 MB · set by the Administrator"}</p></fieldset>`; if (proLocked("originalPhotos")) return `<fieldset class="photo-quality-choice"><legend>Photo quality</legend><label><input type="radio" name="photoQuality" value="smaller" checked><span><b>Smaller</b><small>About 1 MB · faster, saves space</small></span></label><button type="button" class="pro-inline" data-pro-feature="originalPhotos">🔒 Original quality is a Pro feature</button></fieldset>`; const o = keepOriginalPref(); return `<fieldset class="photo-quality-choice"><legend>Photo quality</legend><label><input type="radio" name="photoQuality" value="original" ${o ? "checked" : ""}><span><b>Original</b><small>Full size, up to 20 MB · best for printing</small></span></label><label><input type="radio" name="photoQuality" value="smaller" ${o ? "" : "checked"}><span><b>Smaller</b><small>About 1 MB · faster, saves space</small></span></label></fieldset>`; }
  const mtFileCache = new WeakMap();
  const receiptFileByForm = new WeakMap();
  const receiptPreviewByForm = new WeakMap();
  document.addEventListener("change", (e) => {
    const input = e.target;
    if (!input || input.type !== "file" || !input.files) return;
    Array.from(input.files).forEach((f) => { if (!mtFileCache.has(f)) mtFileCache.set(f, f.arrayBuffer().then((buf) => new File([buf], f.name || "photo.jpg", { type: f.type || guessImageType(f.name), lastModified: f.lastModified })).catch(() => null)); });
  }, true);
  function guessImageType(name) {
    const ext = String(name || "").split(".").pop().toLowerCase();
    return ({ jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", heic: "image/heic", heif: "image/heif" })[ext] || "image/jpeg";
  }
  async function snapshotFile(file) {
    if (!file) return file;
    const cached = mtFileCache.get(file);
    if (cached) { const f = await cached; if (f && f.size) return f; }
    try { const buf = await file.arrayBuffer(); if (buf.byteLength) return new File([buf], file.name || "photo.jpg", { type: file.type || guessImageType(file.name) }); } catch {}
    throw new Error("Phone could not open this photo. In Gallery/Google Photos tap ⋮ → Download (save to phone), then choose it again.");
  }
  async function fileToBase64(file) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    let out = "";
    for (let i = 0; i < bytes.length; i += 0x8000) out += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(out);
  }
  async function fileToDataUrl(file) { return "data:" + (file.type || "image/jpeg") + ";base64," + await fileToBase64(file); }
  async function preparePhoto(file, keepOriginal) {
    file = await snapshotFile(file);
    if (/image\/(heic|heif)/.test(file.type)) keepOriginal = false;
    keepOriginalPref(Boolean(keepOriginal));
    const okType = ["image/jpeg", "image/png", "image/webp"].includes(file.type);
    if (keepOriginal && okType && file.size <= photoOriginalMax) return file;
    if (keepOriginal && okType && file.size > photoOriginalMax) toast("Photo is over 20 MB, so it was reduced slightly");
    return shrinkPhoto(file, keepOriginal ? 4096 : 2048, keepOriginal ? 14000000 : 2800000);
  }
  async function shrinkPhoto(file, maxSide = 2048, maxBytes = 2800000) {
    if (!file) return file;
    if (file.size <= 1500000 && ["image/jpeg", "image/png", "image/webp"].includes(file.type)) return file;
    let bitmap;
    try { bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }); }
    catch { try { bitmap = await createImageBitmap(file); } catch { bitmap = null; } }
    let img = bitmap;
    if (!img) {
      img = await new Promise((resolve, reject) => { const i = new Image(); i.onload = () => resolve(i); i.onerror = () => reject(new Error("This photo type can't be opened. Choose a JPEG, PNG or WebP photo.")); i.src = URL.createObjectURL(file); });
    }
    const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
    let side = maxSide, quality = 0.85, blob = null;
    for (let attempt = 0; attempt < 6; attempt++) {
      const scale = Math.min(1, side / Math.max(w0, h0));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(w0 * scale); canvas.height = Math.round(h0 * scale);
      const ctx = canvas.getContext("2d");
      ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
      if (blob && blob.size <= maxBytes) break;
      if (quality > 0.7) quality -= 0.08; else side = Math.round(side * 0.8);
    }
    if (bitmap && bitmap.close) bitmap.close();
    if (!blob) throw new Error("Could not prepare that photo. Try another one.");
    const name = String(file.name || "photo").replace(/\.[^.]+$/, "") + ".jpg";
    return new File([blob], name, { type: "image/jpeg" });
  }

  function validateGalleryPhotoFile(file) {
    if (!file) throw new Error("Choose a photo from this device.");
    if (file.size > photoOriginalMax) throw new Error("This photo is too large. Try another one.");
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG or WebP photo.");
  }

  async function readPhotoFile(file) {
    const f = await snapshotFile(file);
    return { name: f.name, type: f.type || "image/jpeg", data: await fileToBase64(f) };
  }

  function receiptCaptureField(existingUrl = "") {
    return `<fieldset class="receipt-capture" data-receipt-capture data-existing-receipt-url="${esc(existingUrl)}"><legend>Receipt photo <small>(optional)</small></legend><div class="receipt-capture-preview${existingUrl ? " has-photo" : ""}" data-receipt-preview>${existingUrl ? `<img src="${esc(existingUrl)}" alt="Current receipt photo" loading="lazy" referrerpolicy="no-referrer"><span><b>Current receipt</b><small>Take or choose another photo to replace it</small></span>` : `<i>🧾</i><span><b>No receipt selected</b><small>Photograph a bill or choose an existing image</small></span>`}</div><div class="receipt-capture-actions"><button type="button" data-receipt-camera-live>📷 Take photo</button><label>🖼 Choose photo / file<input type="file" accept="image/jpeg,image/png,image/webp" data-receipt-choose hidden></label><button type="button" class="receipt-selection-clear hidden" data-receipt-selection-clear>✕ Clear</button></div><p class="receipt-camera-help">Works with a phone camera or a permitted webcam on a computer. JPEG, PNG or WebP; compressed before upload.</p></fieldset>`;
  }

  let receiptScannerPromise = null;
  function loadReceiptScanner() {
    if (window.MyTripReceiptScanner && window.MyTripBillParser) return Promise.resolve();
    if (receiptScannerPromise) return receiptScannerPromise;
    const load = (file) => new Promise((resolve, reject) => {
      const script = document.createElement("script");
      let assetBase = document.baseURI;
      if (quickExpenseStandalone && config.QUICK_EXPENSE_ASSET_BASE) { try { assetBase = new URL(config.QUICK_EXPENSE_ASSET_BASE, document.baseURI).href; } catch {} }
      script.src = new URL(`${file}?v=${frontendVersion}`, assetBase).href;
      const timer = setTimeout(() => { script.remove(); reject(new Error("Bill scanner could not load. Reconnect and try again.")); }, 20000);
      script.onload = () => { clearTimeout(timer); resolve(); };
      script.onerror = () => { clearTimeout(timer); script.remove(); reject(new Error("Bill scanner files are missing. Upload receipt-parser.js, receipt-scan.js and the ocr folder.")); };
      document.head.appendChild(script);
    });
    receiptScannerPromise = load("receipt-parser.js").then(() => load("receipt-scan.js")).catch(error => { receiptScannerPromise = null; throw error; });
    return receiptScannerPromise;
  }
  function receiptPayloadAsFile(payload) {
    if (!payload?.data || !["image/jpeg", "image/png", "image/webp"].includes(payload.type)) throw new Error("The saved receipt could not be opened.");
    const raw = atob(payload.data), bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new File([bytes], payload.name || "receipt.jpg", { type: payload.type });
  }
  function applyBillSuggestions(form, selected) {
    if (!form?.isConnected) throw new Error("The expense form closed. Reopen it before applying bill details.");
    const existingNotes = form.querySelector('[name="notes"]')?.value.trim() || "";
    const combinedNotes = [existingNotes, String(selected.notes || "").trim()].filter(Boolean).join("\n");
    if (selected.notes && combinedNotes.length > 1000) throw new Error("The bill text plus existing Notes exceeds 1,000 characters. Untick extracted text, shorten it, or keep only the invoice details.");
    Object.entries({ description: "label", amount: "amount", date: "date", category: "category" }).forEach(([source, target]) => {
      if (!(source in selected)) return;
      const fields = [...form.querySelectorAll(`[name="${target}"]`)];
      if (!fields.length) return;
      if (fields[0].type === "radio") fields.forEach(input => { input.checked = input.value === selected[source]; });
      else fields[0].value = selected[source];
    });
    if (selected.notes) {
      let notes = form.querySelector('[name="notes"]');
      if (!notes) { const label = document.createElement("label"); label.textContent = "Bill / expense notes"; notes = document.createElement("textarea"); notes.name = "notes"; notes.rows = 4; notes.maxLength = 1000; label.appendChild(notes); const before = form.querySelector("[data-receipt-capture], .form-actions, .mt-x-actions"); form.insertBefore(label, before); }
      notes.value = combinedNotes;
    }
    if (form.dataset.form === "expense") form.dispatchEvent(new Event("change", { bubbles: true }));
    toast("Reviewed details copied. Check Paid by, then Save the expense.");
  }
  async function scanExpenseReceipt(form, id = "", url = "", quickContext = false) {
    const quick = quickContext || form?.id === "quickExpenseForm";
    const file = form && receiptFileByForm.get(form);
    const canApply = Boolean(form && (quick || canEditRecords("Expenses") || form.dataset.form === "expense" && canAdd("expense")));
    await loadReceiptScanner();
    const loadReceipt = !file && id ? async () => {
      if (state.demoMode && url.startsWith("blob:")) return new File([await (await fetch(url)).blob()], "receipt.jpg", { type: "image/jpeg" });
      const result = await api(quick ? "quickGetExpenseReceipt" : "getExpenseReceipt", quick ? { quickToken: quickExpenseToken, id } : authPayload({ id }));
      return receiptPayloadAsFile(result);
    } : null;
    window.MyTripReceiptScanner.open({ file, loadReceipt, canApply, ...(quick ? { tripStart: quickExpenseInfo.trip.startDate, tripEnd: quickExpenseInfo.trip.endDate } : {}), onApply: (selected, chosenFile) => { applyBillSuggestions(form, selected); if (chosenFile && form) { setReceiptSelection(form, chosenFile); const block = form.querySelector("[data-receipt-block]"); if (block) { let notice = block.querySelector("[data-scanned-receipt-notice]"); if (!notice) { notice = document.createElement("small"); notice.dataset.scannedReceiptNotice = ""; block.appendChild(notice); } notice.textContent = "Scanned bill selected · will attach when you Save changes."; } } } });
  }
  function decorateReceiptScanner(capture) {
    if (!capture || capture.querySelector("[data-scan-bill]")) return;
    const button = document.createElement("button"); button.type = "button"; button.className = "bill-scan-trigger"; button.dataset.scanBill = ""; button.textContent = "✦ Scan bill text · review & fill";
    capture.appendChild(button);
    const hint = document.createElement("small"); hint.className = "bill-scan-inline-hint"; hint.textContent = "Optional · choose / photograph a bill, then scan. Paid by stays under your control."; capture.appendChild(hint);
  }
  // Forms are rendered on demand; the observer adds only the small trigger, not OCR code.
  const receiptScanObserver = new MutationObserver(records => records.forEach(record => record.addedNodes.forEach(node => { if (node.nodeType !== 1) return; if (node.matches("[data-receipt-capture]")) decorateReceiptScanner(node); node.querySelectorAll("[data-receipt-capture]").forEach(decorateReceiptScanner); })));
  receiptScanObserver.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("click", async event => {
    const button = event.target.closest("[data-scan-bill],[data-saved-receipt-scan],[data-quick-receipt-scan]"); if (!button) return;
    event.preventDefault(); event.stopPropagation(); const form = button.closest("form");
    const id = button.dataset.savedReceiptScan || button.dataset.quickReceiptScan || (form?.id === "quickExpenseForm" ? quickExpenseEditId : "");
    const url = button.closest("[data-receipt-capture]")?.dataset.existingReceiptUrl || state.data?.expenses?.find(row => String(row.id) === String(id))?.receiptUrl || "";
    button.disabled = true;
    try { await scanExpenseReceipt(form, id, url, Boolean(button.dataset.quickReceiptScan)); } catch (error) { toast(error.message, true); } finally { if (button.isConnected) button.disabled = false; }
  });

  function clearReceiptSelection(form) {
    const oldUrl = receiptPreviewByForm.get(form);
    if (oldUrl) URL.revokeObjectURL(oldUrl);
    receiptPreviewByForm.delete(form); receiptFileByForm.delete(form);
    const input = form && form.querySelector("[data-receipt-choose]"); if (input) input.value = "";
    const capture = form && form.querySelector("[data-receipt-capture]"), existingUrl = capture ? String(capture.dataset.existingReceiptUrl || "") : "";
    const preview = form && form.querySelector("[data-receipt-preview]");
    if (preview) { preview.classList.toggle("has-photo", Boolean(existingUrl)); preview.innerHTML = existingUrl ? `<img src="${esc(existingUrl)}" alt="Current receipt photo" loading="lazy" referrerpolicy="no-referrer"><span><b>Current receipt</b><small>No replacement selected</small></span>` : `<i>🧾</i><span><b>No receipt selected</b><small>Photograph a bill or choose an existing image</small></span>`; }
    const clear = form && form.querySelector("[data-receipt-selection-clear]"); if (clear) clear.classList.add("hidden");
  }

  function setReceiptSelection(form, file) {
    if (!form || !file) return;
    if (!String(file.type || "").startsWith("image/")) throw new Error("Choose a receipt photo.");
    const oldUrl = receiptPreviewByForm.get(form); if (oldUrl) URL.revokeObjectURL(oldUrl);
    const previewUrl = URL.createObjectURL(file);
    receiptFileByForm.set(form, file); receiptPreviewByForm.set(form, previewUrl);
    const preview = form.querySelector("[data-receipt-preview]");
    if (preview) { preview.classList.add("has-photo"); preview.innerHTML = `<img src="${esc(previewUrl)}" alt="Selected receipt preview"><span><b>${esc(file.name || "Camera receipt")}</b><small>${Math.max(1, Math.round(Number(file.size || 0) / 1024)).toLocaleString("en-IN")} KB · ready to save</small></span>`; }
    const clear = form.querySelector("[data-receipt-selection-clear]"); if (clear) clear.classList.remove("hidden");
  }

  async function openDeviceCamera(onCapture) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error("A camera is not available in this browser. Use Choose photo / file instead.");
    const layer = document.createElement("div");
    layer.className = "receipt-camera-layer";
    layer.innerHTML = `<section class="receipt-camera-card" role="dialog" aria-modal="true" aria-label="Take receipt photo"><header><div><small>RECEIPT CAMERA</small><h2>Fit the full bill inside the frame</h2></div><button type="button" data-camera-close aria-label="Close camera">✕</button></header><div class="receipt-camera-view"><video autoplay playsinline muted></video><span>Keep the receipt flat and text readable</span></div><div class="receipt-camera-controls"><button type="button" data-camera-cancel>Cancel</button><button type="button" class="camera-shutter" data-camera-shutter>● Take photo</button></div></section>`;
    document.body.appendChild(layer);
    let stream = null, closed = false, keyHandler = null;
    const stop = () => { if (closed) return; closed = true; if (keyHandler) document.removeEventListener("keydown", keyHandler); if (stream) stream.getTracks().forEach((track) => track.stop()); layer.remove(); };
    layer.querySelectorAll("[data-camera-close],[data-camera-cancel]").forEach((button) => button.addEventListener("click", stop));
    layer.addEventListener("click", (event) => { if (event.target === layer) stop(); });
    keyHandler = (event) => { if (event.key === "Escape") stop(); };
    document.addEventListener("keydown", keyHandler);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
      if (closed) { stream.getTracks().forEach((track) => track.stop()); return; }
      const video = layer.querySelector("video"); video.srcObject = stream; await video.play();
      layer.querySelector("[data-camera-shutter]").addEventListener("click", async () => {
        const button = layer.querySelector("[data-camera-shutter]"); button.disabled = true; button.textContent = "Preparing…";
        try {
          const canvas = document.createElement("canvas"), width = video.videoWidth || 1280, height = video.videoHeight || 720;
          canvas.width = width; canvas.height = height; canvas.getContext("2d").drawImage(video, 0, 0, width, height);
          const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", .9));
          if (!blob) throw new Error("The camera could not create a photo. Please try again.");
          const file = new File([blob], `receipt-${Date.now()}.jpg`, { type: "image/jpeg", lastModified: Date.now() });
          await onCapture(file); stop();
        } catch (error) { button.disabled = false; button.textContent = "● Take photo"; toast(error.message, true); }
      });
    } catch (error) {
      stop();
      throw new Error(/denied|permission|notallowed/i.test(String(error && (error.name + " " + error.message))) ? "Camera permission was not allowed. Enable camera access for this site or use Choose photo / file." : "No usable camera was found. Use Choose photo / file instead.");
    }
  }

  async function prepareReceiptPhoto(file) {
    return shrinkPhoto(file, 1600, 700000);
  }

  document.addEventListener("click", async (event) => {
    const camera = event.target.closest("[data-receipt-camera-live]");
    if (camera) {
      event.preventDefault();
      const form = camera.closest("form"); if (!form) return;
      try { await openDeviceCamera((file) => { setReceiptSelection(form, file); toast("Receipt photo is ready to save"); }); }
      catch (error) { toast(error.message, true); }
      return;
    }
    const clear = event.target.closest("[data-receipt-selection-clear]");
    if (clear) { event.preventDefault(); const form = clear.closest("form"); if (form) clearReceiptSelection(form); }
  }, true);
  document.addEventListener("change", (event) => {
    const input = event.target.closest && event.target.closest("[data-receipt-choose]");
    if (!input || !input.files || !input.files[0]) return;
    const form = input.closest("form"); if (!form) return;
    try { setReceiptSelection(form, input.files[0]); } catch (error) { toast(error.message, true); }
  }, true);

  function showTripGalleryPhotoEditor(photo = null) {
    if (!isAdmin() && (!state.travellerId || (photo ? !mayReplacePhoto(photo) : state.permissions.addPhotos !== true))) return toast("Photo addition or replacement is not allowed for this account", true);
    const replacing = Boolean(photo);
    showModal(replacing ? "Replace trip photo" : "Add trip photo", `<form class="modal-form trip-gallery-photo-form" id="tripGalleryPhotoForm"><div class="security-note traveller-note"><i>▣</i><p>${replacing ? "The new image will replace this photo without using another allowance slot." : "Upload one selected trip photo. It will be stored in Google Drive."} JPEG, PNG or WebP · original up to 20 MB · fast thumbnail in the dashboard.</p></div>${replacing ? `<div class="photo-preview"><img loading="lazy" decoding="async" src="${esc(photo.photoUrl)}" alt="Current photo"></div>` : ""}<label>${replacing ? "Replacement photo" : "Photo from this device"}<input name="photoFile" type="file" accept="image/jpeg,image/png,image/webp" required></label>${originalToggle()}<label>Caption <small>(optional)</small><input name="caption" maxlength="240" value="${esc(photo?.caption || "")}" placeholder="What should everyone remember about this photo?"></label><p class="form-help">Travellers can replace only their own photos. The Administrator can replace any photo.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">${replacing ? "Replace photo" : "Save photo"}</button></div></form>`);
    const form = $("#tripGalleryPhotoForm");
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      let file = form.elements.photoFile.files[0];
      const caption = String(form.elements.caption.value || "").trim();
      const submit = form.querySelector('button[type="submit"]');
      try {
        if (!file) throw new Error("Choose a photo from this device.");
        submit.disabled = true; submit.textContent = "Preparing photo…";
        file = await preparePhoto(file, (adminPhotoQuality() === "original" || !proLocked("originalPhotos")) && (form.querySelector('input[name="photoQuality"]:checked, input[type="hidden"][name="photoQuality"]') || {}).value !== "smaller");
        submit.textContent = "Uploading…";
        validateGalleryPhotoFile(file);
        submit.disabled = true; submit.textContent = replacing ? "Replacing…" : "Uploading…";
        let savedPhoto;
        if (state.demoMode) {
          savedPhoto = { ...(photo || {}), id: photo?.id || uid(), photoUrl: URL.createObjectURL(file), caption, uploadedBy: photo?.uploadedBy || state.currentUser, uploaderId: photo?.uploaderId || state.travellerId, createdAt: photo?.createdAt || new Date().toISOString(), updatedAt: new Date().toISOString() };
        } else {
          const filePayload = await readPhotoFile(file);
          const result = await api(replacing ? "replaceTripMemoryPhoto" : "uploadTripMemoryPhoto", authPayload({ ...(replacing ? { photoId: photo.id } : {}), file: filePayload, caption }));
          savedPhoto = result.photo;
        }
        if (replacing) {
          const index = state.data.photos.findIndex((item) => String(item.id) === String(photo.id));
          if (index >= 0) state.data.photos[index] = savedPhoto;
        } else {
          state.data.photos.push(savedPhoto); updateLocalPhotoUsage(1);
        }
        closeModal(); render(); toast(replacing ? "Photo replaced in Google Drive" : "Photo saved to Google Drive");
      } catch (error) { submit.disabled = false; submit.textContent = replacing ? "Replace photo" : "Save photo"; toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showTripGalleryPhoto(photo) {
    if (!photo) return toast("Photo not found", true);
    showModal("Trip photo", `<div class="trip-photo-view"><img src="${esc(tripPhotoUrl(photo.photoUrl, 600))}" loading="lazy" decoding="async" alt="${esc(photo.caption || "Trip photo")}"><div><span>TRIP MEMORY</span><h3>${esc(photo.caption || "A trip memory")}</h3><p>Uploaded by <b>${esc(photo.uploadedBy || "Trip member")}</b>${photo.createdAt ? ` · ${displayDate(String(photo.createdAt).slice(0, 10))}` : ""}</p></div><div class="form-actions"><button type="button" data-cancel>Close</button>${mayManagePhoto(photo) ? `<button id="editViewedPhotoCaption" type="button">Edit caption</button>` : ""}${mayReplacePhoto(photo) ? `<button id="replaceViewedPhoto" type="button">Replace</button>` : ""}</div></div>`);
    $('[data-cancel]').addEventListener("click", closeModal);
    if ($("#replaceViewedPhoto")) $("#replaceViewedPhoto").addEventListener("click", () => showTripGalleryPhotoEditor(photo));
    if ($("#editViewedPhotoCaption")) $("#editViewedPhotoCaption").addEventListener("click", () => editPhotoCaption(photo));
  }

  function editPhotoCaption(photo) {
    if (!photo || !mayManagePhoto(photo)) return toast("You can edit captions only for photos you uploaded", true);
    showModal("Edit caption", `<form class="modal-form" id="editCaptionForm"><div class="photo-preview"><img loading="lazy" decoding="async" src="${esc(tripPhotoUrl(photo.photoUrl, 400))}" alt="Trip photo"></div><label>Caption <small>(optional)</small><input name="caption" maxlength="240" value="${esc(photo.caption || "")}" placeholder="What should everyone remember about this photo?"></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save caption</button></div></form>`);
    $('[data-cancel]').addEventListener("click", closeModal);
    $("#editCaptionForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const caption = String(event.currentTarget.elements.caption.value || "").trim();
      const button = event.submitter; if (button) { button.disabled = true; button.textContent = "Saving…"; }
      try {
        if (!state.demoMode) await api("updateRecord", authPayload({ sheet: "TripPhotos", id: photo.id, record: { caption } }));
        const stored = state.data.photos.find((item) => String(item.id) === String(photo.id));
        if (stored) stored.caption = caption;
        closeModal(); render(); updatePrintArea(); toast("Caption updated");
      } catch (error) { if (button) { button.disabled = false; button.textContent = "Save caption"; } toast(error.message, true); }
    });
  }

  function showDeleteTripGalleryPhoto(photo) {
    if (!photo || !mayManagePhoto(photo)) return toast("You can delete only photos that you uploaded", true);
    showModal("Delete trip photo", `<div class="delete-confirmation"><div class="danger-note"><b>Delete this photo?</b><p>The image will be moved to Google Drive trash and removed from the TripPhotos Google Sheet.</p></div><div class="photo-preview"><img src="${esc(tripPhotoUrl(photo.photoUrl, 600))}" loading="lazy" decoding="async" alt="${esc(photo.caption || "Trip photo")}"></div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button class="danger-button" id="confirmTripPhotoDelete" type="button">Delete photo</button></div></div>`);
    $("#confirmTripPhotoDelete").addEventListener("click", async (event) => {
      const button = event.currentTarget; button.disabled = true; button.textContent = "Deleting…";
      try {
        if (!state.demoMode) await api("deleteTripMemoryPhoto", authPayload({ photoId: photo.id }));
        state.data.photos = state.data.photos.filter((item) => String(item.id) !== String(photo.id)); updateLocalPhotoUsage(-1);
        closeModal(); render(); toast("Photo deleted from the trip gallery");
      } catch (error) { button.disabled = false; button.textContent = "Delete photo"; toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  async function toggleTripPhotoUploads() {
    if (!isAdmin()) return toast("Administrator access required", true);
    const enabled = !photoUploadsEnabled();
    try {
      if (!state.demoMode) await api("setTripPhotoUploadEnabled", authPayload({ enabled }));
      state.data.trip.photoUploadsEnabled = enabled ? "TRUE" : "FALSE";
      state.permissions.photoUploadsEnabled = enabled;
      render(); toast(enabled ? "Traveller photo uploads enabled" : "Traveller photo uploads disabled for this trip");
    } catch (error) { toast(error.message, true); }
  }

  function showTripPhotoSettings() {
    if (!isAdmin()) return toast("Administrator access required to change the trip photo", true);
    const current = String(state.data.trip.photoUrl || "");
    showModal(current ? "Change trip photo" : "Add trip photo", `<form class="modal-form" id="tripPhotoForm"><button type="button" data-trip-header-settings>▦ Choose trip header collage (4–5 photos)</button><div class="security-note traveller-note"><i>▣</i><p>Upload any JPEG, PNG or WebP original up to 20 MB. The original is stored in Google Drive; the dashboard loads a smaller thumbnail for speed. You can alternatively paste a public HTTPS image link.</p></div><label>Upload from this device<input name="photoFile" type="file" accept="image/jpeg,image/png,image/webp"></label>${originalToggle()}<div class="or"><span>or</span></div><label>Public photo link <small>(optional)</small><input name="photoUrl" type="url" value="${esc(current)}" placeholder="https://…"></label>${current ? `<div class="photo-preview"><img loading="lazy" decoding="async" src="${esc(tripPhotoUrl(current))}" alt="Current trip photo"></div>` : ""}<div class="form-actions">${current ? `<button type="button" id="removeTripPhoto" class="danger-link">Remove photo</button>` : `<button type="button" data-cancel>Cancel</button>`}<button type="submit">Save photo</button></div></form>`);
    const form = $("#tripPhotoForm");
    const savePhoto = async () => {
      try {
        let file = form.elements.photoFile.files[0];
        const photoUrl = String(form.elements.photoUrl.value || "").trim();
        if (!file && !photoUrl) return toast("Choose a photo file or enter a public photo link", true);
        if (file) { try { toast("Preparing photo…"); file = await preparePhoto(file, (form.querySelector('input[name="photoQuality"]:checked, input[type="hidden"][name="photoQuality"]') || {}).value !== "smaller"); } catch (error) { return toast(error.message, true); } }
        if (file && file.size > photoOriginalMax) return toast("This photo is too large. Try another one.", true);
        if (file && !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return toast("Choose a JPEG, PNG or WebP photo", true);
        if (photoUrl && !/^https:\/\//i.test(photoUrl)) return toast("Trip photo link must start with https://", true);
        let savedUrl = photoUrl;
        if (file) {
          if (state.demoMode) savedUrl = URL.createObjectURL(file);
          else {
            const dataUrl = await fileToDataUrl(file);
            const thumb = await makeCardThumb(file).catch(() => "");
            const result = await api("uploadTripPhoto", authPayload({ file: { name: file.name, type: file.type, data: dataUrl.split(",")[1] || "", thumb } }));
            if (thumb) setTripThumb(state.data.trip.tripId, thumb);
            savedUrl = result.photoUrl;
          }
        } else if (!state.demoMode) await api("updateTrip", authPayload({ trip: { photoUrl } }));
        state.data.trip.photoUrl = savedUrl; closeModal(); render(); updatePrintArea(); toast("Trip photo updated");
      } catch (error) { toast(error.message, true); }
    };
    form.addEventListener("submit", (event) => { event.preventDefault(); savePhoto(); });
    if ($("#removeTripPhoto")) $("#removeTripPhoto").addEventListener("click", async () => {
      try {
        if (!state.demoMode) await api("removeTripPhoto", authPayload());
        state.data.trip.photoUrl = ""; closeModal(); render(); updatePrintArea(); toast("Trip photo removed");
      } catch (error) { toast(error.message, true); }
    });
    if ($('[data-cancel]')) $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showResetCurrentTravellerPin(member) {
    if (!isAdmin()) return toast("Administrator access required", true);
    if (!member || !member.travellerId) return toast("This traveller does not have personal access yet", true);
    showModal("Edit traveller password", `<form class="modal-form" id="currentTravellerPinForm"><div class="profile-id-banner"><span>USERNAME</span><b>${esc(member.travellerId)}</b><small>${esc(member.name)}</small></div><div class="security-note"><i>⚿</i><p>Only the Administrator can change this personal password. The traveller’s old password will stop working immediately.</p></div><label>New personal password<input name="newPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="4–64 characters" required></label><label>Confirm new password<input name="confirmPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" required></label><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save new password</button></div></form>`);
    $("#currentTravellerPinForm").addEventListener("submit", async (event) => {
      event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      if (values.newPin !== values.confirmPin) return toast("The two password entries do not match", true);
      try {
        if (!state.demoMode) await api("resetTravellerPin", { username: state.accountUsername, password: state.pin, pin: state.pin, travellerId: member.travellerId, newPin: values.newPin });
        closeModal(); toast(`Personal password updated for ${member.name}`);
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  // On Android the keyboard can shrink the visual viewport without changing 100dvh.
  function fitEntrySheet() {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const scroll = $("#modalBody .expense-entry-scroll, #modalBody .plan-entry-scroll");
    if (!scroll) return;
    const modal = $("#modal");
    const key = scroll.classList.contains("plan-entry-scroll") ? "--plan" : "--expense";
    if (viewport.scale > 1.01 || !viewport.height) {
      modal.style.removeProperty(key + "-height");
      modal.style.removeProperty(key + "-top");
      return;
    }
    modal.style.setProperty(key + "-height", Math.floor(viewport.height) + "px");
    modal.style.setProperty(key + "-top", Math.round(viewport.offsetTop || 0) + "px");
    const field = document.activeElement;
    if (!scroll.contains(field) || !field.matches("input,textarea,select")) return;
    const frame = scroll.getBoundingClientRect(), target = field.getBoundingClientRect();
    if (target.bottom > frame.bottom) scroll.scrollTop += target.bottom - frame.bottom + 6;
    else if (target.top < frame.top) scroll.scrollTop -= frame.top - target.top + 6;
  }
  window.visualViewport?.addEventListener("resize", fitEntrySheet);
  window.visualViewport?.addEventListener("scroll", fitEntrySheet);

  function showAddModal(type) {
    if (!canAdd(type)) return toast("Global Administrator access required for this action", true);
    if (type === "travellers") return showAddTravellersToCurrentTrip();
    if (type === "plan") {
      showModal("Add to itinerary", planEntrySheet());
      bindPlanEntry($("#modalBody .plan-entry-form"));
    }
    if (type === "experience") {
      const writer = state.currentUser === "Traveller" ? "" : state.currentUser;
      const writerNames = [...new Set(visibleTripMembers().map((member) => member.name).filter(Boolean))];
      showModal("Add experience note", `<form class="modal-form" data-form="experience"><div class="security-note traveller-note"><i>✍</i><p>This note will appear below the itinerary and in the printed trip book with the writer’s name.</p></div><div class="form-row"><label>Experience date<input name="date" type="date" min="${esc(state.data.trip.startDate)}" max="${esc(state.data.trip.endDate)}" value="${esc(state.data.trip.startDate)}" required></label><label>Place <small>(optional)</small><input name="place" maxlength="180" placeholder="e.g. Padmanabhaswamy Temple"></label></div><label>Experience note${noteToolbarHtml()}<textarea name="note" rows="5" maxlength="4000" placeholder="What happened? What did you enjoy, learn or want to remember?" required></textarea></label><div class="form-row"><label>Written by<input name="writer" list="experienceWriterNames" maxlength="80" value="${esc(writer)}" placeholder="Enter the writer’s name" required><datalist id="experienceWriterNames">${writerNames.map((name) => `<option value="${esc(name)}"></option>`).join("")}</datalist></label><label>Who can see this<select name="visibility"><option value="Everyone" selected>Everyone on the trip</option><option value="Only me">Only me</option></select></label></div><label>What kind of note is this?<select name="noteType"><option value="Memory" selected>✍ Memory — something worth remembering</option><option value="Learning">💡 Learning — a shortcoming or tip for next time</option></select></label>${experiencePhotoFieldHtml("")}${actions}</form>`);
    }
    if (type === "place") showModal("Save a place", `<form class="modal-form" data-form="place"><label>Place name<input name="name" placeholder="e.g. Dudhsagar Falls" required></label><label>Area or address<input name="area" placeholder="Goa" required></label><div class="form-row"><label>Category<select name="category"><option>Beach</option><option>Food</option><option>Culture</option><option>Nature</option><option>Shopping</option><option>Stay</option></select></label><label>Plan for<select name="plannedDay"><option>Unplanned</option><option>Day 1</option><option>Day 2</option><option>Day 3</option><option>Day 4</option><option>Day 5</option></select></label></div>${actions}</form>`);
    if (type === "expense") showModal("Add expense", mtExpenseSheet());
    if (type === "traveller") showModal("Add a traveller", `<form class="modal-form" data-form="member"><label>Name<input name="name" placeholder="Traveller’s name" required></label><label>Access role<select name="role"><option>Editor</option><option>Viewer</option></select></label>${actions}</form>`);
    const form = $('#modalBody [data-form]');
    if (form && type === "expense") prepareTravelEntry(form);
    if (form) form.addEventListener("submit", saveForm);
    $('[data-cancel]')?.addEventListener("click", closeModal);
  }

  // Reuse the reference for an unchanged retry, not for a separate new bill.
  const expenseAttemptByForm = new WeakMap();
  function expenseAttemptId(form, record) {
    const signature = JSON.stringify(Object.fromEntries(Object.entries(record).filter(([key]) => key !== "id")));
    const previous = expenseAttemptByForm.get(form);
    if (previous && previous.signature === signature) return previous.id;
    expenseAttemptByForm.set(form, { signature, id: record.id });
    storeExpenseDraft(form);
    return record.id;
  }
  function expenseFingerprint(form) {
    return JSON.stringify(Array.from(new FormData(form).entries()).filter(([,value]) => typeof value === "string"));
  }
  // Local-only, account/trip-scoped add-expense recovery. No credentials or files are stored.
  const expenseDraftFields = new Set(["amount","label","paidBy","category","date","notes","sharedUnit","familySplitRule","familyIncludedPerson", ...Array.from({length:200},(_,i)=>"familyExact_"+i), ...Array.from({length:200},(_,i)=>"familyExtra_"+i)]);
  function expenseDraftKey() {
    if (state.demoMode || !state.authenticated || state.loginMode === "shared" || !state.accountUsername || !state.data?.trip?.tripId) return "";
    return "mytrip_expense_draft_v1:" + expensePreferenceKey(state);
  }
  function clearExpenseDraft(form) {
    const key = form?.dataset?.expenseDraftKey;
    if (!key) return;
    try { localStorage.removeItem(key); } catch {}
  }
  function storeExpenseDraft(form) {
    const key = form?.dataset?.expenseDraftKey;
    if (!key || key !== expenseDraftKey()) return;
    try {
      if (form.dataset.expenseBaseline === expenseFingerprint(form) && !expenseAttemptByForm.has(form)) {
        localStorage.removeItem(key); return;
      }
      const fields = Array.from(new FormData(form).entries()).filter(([name,value]) => expenseDraftFields.has(name) && typeof value === "string");
      localStorage.setItem(key, JSON.stringify({at:Date.now(), fields, groups:JSON.stringify(shareUnits()), attempt:expenseAttemptByForm.get(form)||null}));
    } catch {}
  }
  function restoreExpenseDraft(form) {
    const key = expenseDraftKey();
    if (!key) return;
    form.dataset.expenseDraftKey = key;
    let draft;
    try { draft = JSON.parse(localStorage.getItem(key)||"null"); } catch {}
    if (draft) {
      if (!Array.isArray(draft.fields) || Date.now()-Number(draft.at||0)>7*86400000) {
        clearExpenseDraft(form);
      } else if (draft.attempt?.id && ((state.data.expenses||[]).some(row=>String(row.id)===String(draft.attempt.id)) ||
        readOfflineQueue().some(item=>item.action==="addExpense" && String(item.payload.tripId)===String(state.data.trip.tripId) && String(item.payload.record?.id)===String(draft.attempt.id)))) {
        clearExpenseDraft(form);
      } else {
        const values = new Map();
        for (const entry of draft.fields) if (Array.isArray(entry) && expenseDraftFields.has(entry[0]) && typeof entry[1]==="string") {
          if (!values.has(entry[0])) values.set(entry[0],[]);
          values.get(entry[0]).push(entry[1]);
        }
        const sameGroups = draft.groups===JSON.stringify(shareUnits());
        if (sameGroups) {
          for (const control of form.elements) {
            const saved = values.get(control.name);
            if (!saved) {
              // An unticked group has no FormData entry. Do not turn an empty selection into everyone.
              if (["sharedUnit","familyIncludedPerson"].includes(control.name)) control.checked = false;
              continue;
            }
            if (control.type==="checkbox" || control.type==="radio") control.checked=saved.includes(control.value);
            else if (control.tagName==="SELECT") { if (Array.from(control.options).some(option=>option.value===saved[0])) control.value=saved[0]; }
            else if (control.type!=="file") control.value=saved[0];
          }
          if (draft.attempt && typeof draft.attempt.id==="string" && typeof draft.attempt.signature==="string") expenseAttemptByForm.set(form,draft.attempt);
          if(form.dataset.familyPrepared && values.has("familySplitRule") && form.elements.familySplitRule.value !== MyTripFamilySharing.suggested(form.elements.category.value,familyFormContext(form).settings)) form.dataset.familyManualRule="1";
          form.dispatchEvent(new Event("change",{bubbles:true}));
          const note=document.createElement("p"); note.className="form-help"; note.textContent="Draft restored from this device. Review before saving. Receipt photos must be attached again. ";
          const discard=document.createElement("button"); discard.type="button"; discard.textContent="Discard draft";
          discard.addEventListener("click",()=>{ clearExpenseDraft(form); expenseAttemptByForm.delete(form); showAddModal("expense"); });
          note.appendChild(discard); form.prepend(note);
        } else {
          // Do not restore obsolete family indices into a changed sharing arrangement.
          toast("An old draft has a different sharing arrangement and was not restored. Please enter the bill again.",true);
          clearExpenseDraft(form);
        }
      }
    }
    const save=()=>storeExpenseDraft(form);
    form.addEventListener("input",save);
    form.addEventListener("change",save);
    form.addEventListener("click",event=>{if(event.target.closest("[data-expense-preset]")) save();});
  }
  function watchExpenseDraft(form) {
    if (!form) return;
    form.dataset.expenseBaseline = expenseFingerprint(form);
    if (form.dataset.form==="expense") restoreExpenseDraft(form);
  }
  function expenseDraftActive(form) {
    return Boolean(form && (form.dataset.saving === "1" || receiptFileByForm.get(form) ||
      (form.dataset.expenseBaseline !== undefined && form.dataset.expenseBaseline !== expenseFingerprint(form))));
  }
  window.addEventListener("beforeunload", event => {
    if (!expenseDraftActive(document.querySelector('#modalBody [data-form="expense"], #modalBody #editRecordForm[data-expense-edit]')) &&
        !expenseDraftActive(document.getElementById("quickExpenseForm")) &&
        !document.querySelector("[data-expense-row-form]")) return;
    event.preventDefault();
    event.returnValue = "";
  });

  async function persistVerifiedSettlement(form, record) {
    const access = authPayload(), tripId = access.tripId;
    const principal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`;
    // Retrying the SAME form must reuse the ID if a save succeeded but its
    // verification request failed. The backend already deduplicates by ID.
    form.dataset.settlementId = form.dataset.settlementId || record.id;
    record.id = form.dataset.settlementId;
    const saved = await api("addSettlement", { ...access, record });
    financialMutationRevision++;
    if (saved && saved.id) record.id = form.dataset.settlementId = String(saved.id);
    let latest;
    try { latest = await api("getTrip", access); }
    catch (error) { throw new Error("The payment was submitted, but its saved record could not be reloaded. Refresh to check it before recording another payment. Retrying this same form reuses its reference."); }
    const stored = Array.isArray(latest.settlements) && latest.settlements.find((payment) => String(payment.id) === String(record.id));
    const sameName = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();
    if (!stored || !Number.isFinite(Number(stored.amount)) || Math.round(Number(stored.amount) * 100) !== Math.round(record.amount * 100) || !sameName(stored.fromPerson, record.fromPerson) || !sameName(stored.toPerson, record.toPerson)) {
      throw new Error("The backend did not return a matching saved settlement. This payment has not been marked settled here. Refresh and check the Settlements sheet; do not create a second payment for the same transfer.");
    }
    if (!state.data || String(state.data.trip.tripId) !== String(tripId) || principal !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}`) throw new Error("The payment was saved to its original trip. Reopen that trip to see the updated settlement.");
    mergeTripSection(latest);
    return { ...record, ...stored, amount: Number(stored.amount) };
  }

  async function saveForm(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.dataset.saving === "1") return;
    const expense = form.dataset.form === "expense";
    const active = event.submitter || form.querySelector("button[type=submit]");
    const caption = active && active.textContent;
    form.setAttribute("aria-busy", "true");
    form.dataset.saving = "1";
    form.querySelectorAll("button[type=submit]").forEach(b => { b.disabled = true; });
    if (active) { active.setAttribute("aria-busy","true"); active.textContent = "Saving…"; }
    try { return await saveFormInner(event, form); }
    finally {
      if (form.isConnected) {
        form.dataset.saving = "";
        form.removeAttribute("aria-busy");
        form.querySelectorAll("button[type=submit]").forEach(b => { b.disabled = false; });
        if (active) { active.removeAttribute("aria-busy"); active.textContent = caption; }
        if (expense) updateExpenseSharePreview(form);
      }
    }
  }
  async function saveFormInner(event, form) {
    const type = form.dataset.form, values = Object.fromEntries(new FormData(form).entries());
    if (!canAdd(type)) return toast("Global Administrator access required for this action", true);
    const record = { id: uid(), ...values }; if (type === "expense") { record.amount = Number(record.amount); if (!String(record.label || "").trim()) record.label = record.category || "Expense"; try { const sharedBy = expenseSharedByFromForm(form); if (sharedBy !== null) record.sharedBy = sharedBy; delete record.sharedUnit; applyFamilyExpense(form, record); } catch (error) { return toast(error.message, true); } }
    const again = type === "expense" && event.submitter && event.submitter.hasAttribute("data-again");
    if (type === "plan") { record.cost = Number(record.cost) > 0 ? Number(record.cost) : ""; record.sortOrder = nextPlanSortOrder(record.date); }
    if (type === "settlement") { record.amount = Number(record.amount); record.settledBy = state.currentUser; record.createdAt = new Date().toISOString(); state.mtSettleOpen = true; }
    record.createdBy = type === "experience" ? values.writer : state.currentUser;
    record.createdByAccount = isAdmin() ? `administrator:${state.accountUsername}` : state.travellerId ? `traveller:${state.travellerId}` : `shared:${state.data.trip.tripId}`;
    if (type === "expense") { record.id = expenseAttemptId(form, record); record.createdAt = new Date(Number(record.id.split("-")[0]) || Date.now()).toISOString(); }
    const collection = { plan: "itinerary", place: "places", expense: "expenses", experience: "experiences", member: "members", settlement: "settlements" }[type];
    try {
      if (!state.demoMode) {
        if (type === "settlement") Object.assign(record, await persistVerifiedSettlement(form, record));
        else { const result = await api(`add${type[0].toUpperCase()}${type.slice(1)}`, authPayload({ record })); if (type === "expense") { clearExpenseDraft(form); if (journeyExpenseWaiting(result, form)) return; financialMutationRevision++; } }
      }
      let receiptWarning = "";
      const receipt = type === "expense" ? receiptFileByForm.get(form) : null;
      if (receipt) {
        try {
          const prepared = await prepareReceiptPhoto(receipt);
          if (state.demoMode) record.receiptUrl = URL.createObjectURL(prepared);
          else { const uploaded = await api("uploadExpenseReceipt", authPayload({ id: record.id, file: await readPhotoFile(prepared) })); record.receiptUrl = uploaded.receiptUrl || ""; }
        } catch (photoError) { receiptWarning = photoError.message || "Receipt photo could not be uploaded"; }
      }
      if (type === "expense" || type === "settlement") { financialMutationRevision++; state.mtSettleOpen = true; } state.data[collection] = uniqById([...state.data[collection], record]);
      if (type === "plan" && state.tab === "itinerary" && state.planDayFilter) state.planDayFilter = record.date;
      if (!again) closeModal();
      if (type === "expense" && !again) openExpenseRegister(record);
      else render();
      hydrateShell(); updatePrintArea();
      if (type === "expense") {
        if(readEntryLayout().remember) saveExpensePreferences(record);
        if (again) startNextExpense(record);
        if (!receiptWarning && !(state.data.settlements || []).length) {
          if (!again) toast(`${money.format(record.amount)} expense saved · Paid by ${record.paidBy}`);
          return;
        }
      }
      toast(receiptWarning ? `Expense saved, but receipt failed: ${receiptWarning}` : type === "experience" ? `Experience note saved · Written by ${values.writer}` : type === "settlement" ? (state.demoMode ? "Demo settlement recorded" : "Settlement saved and verified in your Google Sheet") : type === "expense" && (state.data.settlements || []).length ? "Expense added · balances recalculated · earlier repayments kept" : `${type === "member" ? "Traveller" : type[0].toUpperCase() + type.slice(1)} saved for everyone`, Boolean(receiptWarning));
    } catch (error) { toast(error.message, true); }
  }

  function inviteMessage(link) {
    return `You're invited to view and manage our trip "${(state.data.trip || {}).name || "our trip"}" on MyTrip.\n\nOpen this link: ${link}\nTrip code: ${state.data.trip.tripId}\n\nIf you don't have a login yet, use "Join by link" on that page — the Administrator will approve you.`;
  }
  function showInvite() {
    if (!isAdmin()) return toast("Global Administrator access required to invite travellers", true);
    const inviteParams = new URLSearchParams({ trip: state.data.trip.tripId });
    if (!validApiUrl(config.API_URL) && apiUrlReady()) inviteParams.set("api", apiUrl);
    const link = mytripPublicLink(inviteParams);
    showModal("Invite your travel group", `<div class="join-admin" id="joinAdmin"><span class="kicker">JOIN BY LINK · NO PASSWORD TO SHARE</span><p class="form-help">Loading…</p></div><div class="invite-box"><p>Share this link and only this trip’s Traveller PIN. Never share the global Administrator password/PIN.</p><div class="copy-field"><input id="inviteLink" value="${esc(link)}" readonly><button id="copyInvite">Copy</button></div><div class="pin-box"><span>TRIP CODE<b>${esc(state.data.trip.tripId)}</b></span><span>TRAVELLER PIN<b>••••</b></span></div><small>The Traveller PIN is different for each trip and is not displayed after creation.</small></div><div class="invite-share"><div class="invite-share-head"><span class="kicker">SEND TO YOUR TRAVELLERS</span><button type="button" id="copyInviteMessage" class="ghost-button">📋 Copy message</button></div><div id="inviteShareList" class="invite-share-list"><p class="form-help">Loading travellers…</p></div></div>`);
    $("#copyInvite").addEventListener("click", async () => { try { await navigator.clipboard.writeText(link); } catch {} toast("Invite link copied"); });
    $("#copyInviteMessage").addEventListener("click", async () => { try { await navigator.clipboard.writeText(inviteMessage(link)); } catch {} toast("Message copied — paste it in a group chat or email"); });
    loadJoinAdmin();
    loadInviteShareList(link);
  }
  async function loadInviteShareList(link) {
    const slot = $("#inviteShareList");
    if (!slot) return;
    try {
      const travellers = state.demoMode ? demoTravellerAccounts : (await api("listTravellerAccounts", { ...adminAuth() })).travellers || [];
      const tripId = state.data.trip.tripId;
      const here = travellers.filter((t) => Array.isArray(t.tripIds) && t.tripIds.includes(tripId));
      if (!here.length) { slot.innerHTML = `<p class="form-help">No traveller accounts are assigned to this trip yet.</p>`; return; }
      const message = inviteMessage(link);
      slot.innerHTML = here.map((t) => {
        const mail = t.email ? `<a href="mailto:${encodeURIComponent(t.email)}?subject=${encodeURIComponent(`Join "${(state.data.trip || {}).name || "our trip"}" on MyTrip`)}&body=${encodeURIComponent(message)}">✉ Email</a>` : `<span class="invite-share-muted">No email on file</span>`;
        const wa = t.phone ? `<a target="_blank" rel="noopener" href="https://wa.me/${String(t.phone).replace(/[^0-9]/g, "")}?text=${encodeURIComponent(message)}">✆ WhatsApp</a>` : `<span class="invite-share-muted">No phone on file</span>`;
        return `<div class="invite-share-row"><b>${esc(t.name)}</b><span class="invite-share-actions">${mail}${wa}</span></div>`;
      }).join("");
    } catch (error) { slot.innerHTML = `<p class="form-help">Couldn’t load travellers — ${esc(error.message)}</p>`; }
  }

  function showSecurity() {
    if (!isAdmin()) return toast("Global Administrator access required for Security settings", true);
    showModal("Account & security", `<form class="modal-form" id="securityForm"><div class="security-note"><i>◆</i><p>The Administrator username and password open every trip. The shared trip password below changes only for <b>${esc(state.data.trip.name)}</b>.</p></div><label>Administrator username<input name="adminUsername" minlength="3" maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,39}" value="${esc(state.accountUsername)}" autocomplete="username" required></label><label>New Administrator password<input name="adminPin" type="password" minlength="6" maxlength="64" autocomplete="new-password" placeholder="6–64 characters" required></label><label>New shared password for this trip<input name="travellerPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="4–64 characters" required></label>${actions}</form>`);
    $("#securityForm")?.insertAdjacentHTML("beforebegin", `<button type="button" class="access-audit-launch" data-access-audit><i>◆</i><span><b>Open Access &amp; Audit</b><small>Sign-ins, devices, failed attempts, shared-link use and data changes</small></span><em>›</em></button>`);
    $("#securityForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      if (values.adminPin === values.travellerPin) return toast("The Administrator password and shared trip password must be different", true);
      try {
        if (!state.demoMode) await api("changePins", { tripId: state.data.trip.tripId, username: state.accountUsername, password: state.pin, pin: state.pin, adminUsername: values.adminUsername, adminPin: values.adminPin, travellerPin: values.travellerPin });
        state.accountUsername = String(values.adminUsername).trim().toLowerCase(); state.pin = String(values.adminPin); closeModal(); hydrateShell(); toast("Administrator username/password and this trip’s shared password were updated");
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showTripAnnouncementSettings() {
    if (!isAdmin()) return toast("Global Administrator access required to manage trip announcements", true);
    const trip = state.data.trip;
    const enabled = tripSettingOn(trip.announcementEnabled);
    const ratingRequired = tripSettingOn(trip.ratingRequired);
    const style = ["warning", "info", "success"].includes(String(trip.announcementStyle || "").toLowerCase()) ? String(trip.announcementStyle).toLowerCase() : "warning";
    const speed = ["slow", "normal", "fast"].includes(String(trip.announcementSpeed || "").toLowerCase()) ? String(trip.announcementSpeed).toLowerCase() : "normal";
    showModal("Trip announcement", `<form class="modal-form announcement-settings" id="announcementForm"><div class="announcement-preview warning"><b>LIVE TRIP NOTICE</b><span>Tap pause to read the full notice.</span></div><label class="switch-field"><span><b>Show custom announcement</b><small>Visible to everyone who opens this trip.</small></span><input name="announcementEnabled" type="checkbox"${enabled ? " checked" : ""}></label><label>Announcement text<textarea name="announcementText" rows="4" maxlength="500" placeholder="e.g. Meet in the hotel lobby at 7:30 AM">${esc(trip.announcementText || "")}</textarea></label><div class="form-row"><label>Colour<select name="announcementStyle"><option value="warning"${style === "warning" ? " selected" : ""}>Warning · yellow and red</option><option value="info"${style === "info" ? " selected" : ""}>Information · blue</option><option value="success"${style === "success" ? " selected" : ""}>Good news · green</option></select></label><label>Scroll speed<select name="announcementSpeed">${["slow","normal","fast"].map(v=>`<option value="${v}"${speed === v ? " selected" : ""}>${v}</option>`).join("")}</select></label></div><div class="form-row"><label>Show from <small>(optional)</small><input name="announcementStart" type="date" value="${esc(String(trip.announcementStart || "").slice(0, 10))}"></label><label>Show until <small>(optional)</small><input name="announcementEnd" type="date" value="${esc(String(trip.announcementEnd || "").slice(0, 10))}"></label></div><div class="rating-policy-box"><label class="switch-field"><span><b>Require rating after trip completion</b><small>A separate warning appears automatically after the trip.</small></span><input name="ratingRequired" type="checkbox"${ratingRequired ? " checked" : ""}></label><label>Days allowed after completion<input name="ratingGraceDays" type="number" min="1" max="30" step="1" value="${esc(trip.ratingGraceDays || 7)}" required></label><p>Only <b>Complimentary Pro</b> accounts can be downgraded. Protected/Paid Pro is never affected. Rating later restores Complimentary Pro after all overdue ratings are completed.</p></div><div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save announcement</button></div></form>`);
    $("#announcementForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = Object.fromEntries(new FormData(form).entries());
      if (values.announcementStart && values.announcementEnd && values.announcementEnd < values.announcementStart) return toast("Announcement end date cannot be before its start date", true);
      const update = {
        announcementEnabled: form.elements.announcementEnabled.checked ? "TRUE" : "FALSE",
        announcementText: String(values.announcementText || "").trim(),
        announcementStyle: values.announcementStyle,
        announcementStart: values.announcementStart || "",
        announcementEnd: values.announcementEnd || "",
        announcementSpeed: values.announcementSpeed,
        ratingRequired: form.elements.ratingRequired.checked ? "TRUE" : "FALSE",
        ratingGraceDays: Math.max(1, Math.min(30, Number(values.ratingGraceDays || 7)))
      };
      if (update.announcementEnabled === "TRUE" && !update.announcementText) return toast("Write the announcement text, or turn off the custom announcement", true);
      try {
        let saved = update;
        if (!state.demoMode) saved = await api("updateTrip", authPayload({ trip: update }));
        else {
          const sample = demoTrips.find(item => item.tripId === trip.tripId);
          if (sample) Object.assign(sample, update);
        }
        state.data.trip = { ...trip, ...saved, ...update };
        closeModal(); render(); toast("Trip announcement and rating rule saved");
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  function showEditTrip() {
    if (!isAdmin()) return toast("Global Administrator access required to edit trip settings", true);
    const trip = state.data.trip;
    showModal("Edit trip settings", `<form class="modal-form" id="editTripForm"><label>Trip name<input name="name" value="${esc(trip.name)}" required></label><label>Destination<input name="destination" value="${esc(trip.destination)}" required></label><div class="form-row"><label>Start date<input name="startDate" type="date" value="${esc(trip.startDate)}" required></label><label>End date<input name="endDate" type="date" value="${esc(trip.endDate)}" required></label></div><label>Total budget (₹)<input name="budget" type="number" min="0" step="0.01" value="${esc(trip.budget)}" required></label>${actions}</form>`);
    $("#editTripForm").addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      if (new Date(values.endDate) < new Date(values.startDate)) return toast("End date cannot be before the start date", true);
      const update = { ...values, budget: Number(values.budget) };
      try {
        if (!state.demoMode) await api("updateTrip", authPayload({ trip: update }));
        state.data.trip = { ...trip, ...update }; closeModal(); hydrateShell(); render(); updatePrintArea(); toast("Trip settings updated by administrator");
      } catch (error) { toast(error.message, true); }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  async function toggleCurrentTripStatus() {
    if (!isAdmin()) return toast("Administrator access required", true);
    const enabled = !(state.data.trip.enabled !== false && String(state.data.trip.enabled).toUpperCase() !== "FALSE");
    try {
      if (!state.demoMode) await api("setTripEnabled", authPayload({ enabled }));
      state.data.trip.enabled = enabled; hydrateShell(); render(); toast(`Trip ${enabled ? "enabled" : "disabled"}`);
    } catch (error) { toast(error.message, true); }
  }

  function showEditRecord(sheet, id) { const r = showEditRecordInner(sheet, id); if (sheet === "Expenses") injectReceiptBlock(id); return r; }
  function expensePayerOptions(current) {
    const names = visibleTripMembers().map(m => String(m.name || "").trim()).filter(Boolean);
    const original = String(current || "").trim();
    const selected = names.find(n => n.toLowerCase() === original.toLowerCase()) || original;
    if (selected && !names.includes(selected)) names.push(selected);
    return (selected ? "" : '<option value="">Choose payer</option>') + names.map(n => `<option${n === selected ? " selected" : ""}>${esc(n)}</option>`).join("");
  }

  function showEditRecordInner(sheet, id) {
    if (!canEditRecords(sheet)) return toast("The Administrator has hidden this feature for your Traveller ID", true);
    const collection = { Itinerary: "itinerary", ExperienceNotes: "experiences", Places: "places", Expenses: "expenses" }[sheet];
    const record = collection && state.data[collection].find((item) => String(item.id) === String(id));
    if (!record) return toast("Record not found", true);
    if (!canEditRecords(sheet, record)) return toast("Edit own allows changes only to entries created by your account", true);
    let fields = "";
    if (sheet === "Itinerary") fields = `<label>Plan title<input name="title" value="${esc(record.title)}" required></label><div class="form-row"><label>Date<input name="date" type="date" value="${esc(record.date)}" required></label><label>Time<input name="time" type="time" value="${esc(record.time)}"></label></div><label>Place<input name="place" value="${esc(record.place || "")}"></label><label>Planning note<textarea name="notes" rows="3">${esc(record.notes || "")}</textarea></label><details class="plan-extra-fields"${record.photoUrl ? " open" : ""}><summary>Optional booking detail</summary><div class="form-row"><label>Category<select name="category"><option value="">—</option>${planCategories.map((value) => `<option${record.category === value ? " selected" : ""}>${value}</option>`).join("")}</select></label><label>Status<select name="status"><option value="">—</option>${planStatuses.map((value) => `<option${record.status === value ? " selected" : ""}>${value}</option>`).join("")}</select></label></div><div class="form-row"><label>Booking reference<input name="bookingRef" maxlength="80" value="${esc(record.bookingRef || "")}"></label><label>Planned cost (₹)<input name="cost" type="number" min="0" step="1" value="${esc(record.cost || "")}"></label></div><label>Preview photo link <small>(optional — paste an image link so you can visualise this before the trip)</small><input name="photoUrl" type="url" maxlength="1000" value="${esc(record.photoUrl || "")}" placeholder="e.g. a Google Images link for Kanyakumari sunset"></label></details>`;
    if (sheet === "ExperienceNotes") fields = `<div class="form-row"><label>Experience date<input name="date" type="date" min="${esc(state.data.trip.startDate)}" max="${esc(state.data.trip.endDate)}" value="${esc(record.date)}" required></label><label>Place <small>(optional)</small><input name="place" maxlength="180" value="${esc(record.place || "")}"></label></div><label>Experience note${noteToolbarHtml()}<textarea name="note" rows="5" maxlength="4000" required>${esc(record.note || "")}</textarea></label><div class="form-row"><label>Written by<input name="writer" maxlength="80" value="${esc(record.writer || "")}" required></label><label>Who can see this<select name="visibility"><option value="Everyone"${record.visibility === "Only me" ? "" : " selected"}>Everyone on the trip</option><option value="Only me"${record.visibility === "Only me" ? " selected" : ""}>Only me</option></select></label></div><label>What kind of note is this?<select name="noteType"><option value="Memory"${record.noteType === "Learning" ? "" : " selected"}>✍ Memory — something worth remembering</option><option value="Learning"${record.noteType === "Learning" ? " selected" : ""}>💡 Learning — a shortcoming or tip for next time</option></select></label>${experiencePhotoFieldHtml(record.photoUrl || "")}`;
    if (sheet === "Places") fields = `<label>Place name<input name="name" value="${esc(record.name)}" required></label><label>Area or address<input name="area" value="${esc(record.area || "")}"></label><div class="form-row"><label>Category<input name="category" value="${esc(record.category || "")}"></label><label>Planned day<input name="plannedDay" value="${esc(record.plannedDay || "Unplanned")}"></label></div><label>Notes<textarea name="notes" rows="3">${esc(record.notes || "")}</textarea></label>`;
    if (sheet === "Expenses") fields = `<label>Expense description<input name="label" value="${esc(record.label)}" required></label><div class="form-row"><label>Amount<input name="amount" type="number" min="0.01" step="0.01" value="${esc(record.amount)}" required></label><label>Date<input name="date" type="date" value="${esc(record.date)}" required></label></div><div class="form-row"><label>Category<input name="category" value="${esc(record.category || "")}"></label><label>Paid by<select name="paidBy" required>${expensePayerOptions(record.paidBy)}</select></label></div><label>Notes<textarea name="notes" rows="3">${esc(record.notes || "")}</textarea></label>`;
    if (sheet === "Expenses") fields = postSettlementExpenseHelp() + fields;
    showModal(sheet === "ExperienceNotes" ? "Edit experience note" : `Edit ${sheet === "Itinerary" ? "plan" : sheet.slice(0, -1).toLowerCase()}`, `<form class="modal-form" id="editRecordForm">${fields}<div class="form-actions"><button type="button" data-cancel>Cancel</button><button type="submit">Save changes</button></div></form>`);
    if (sheet === "Expenses") { const form = $("#editRecordForm"); form.dataset.expenseEdit = "1"; prepareExpenseSharing(form, record); watchExpenseDraft(form); }
    $("#editRecordForm").addEventListener("submit", async (event) => {
      event.preventDefault(); const update = Object.fromEntries(new FormData(event.currentTarget).entries()); if (sheet === "Expenses") update.amount = Number(update.amount);
      const editForm = event.currentTarget;
      if (sheet === "Expenses") { try { const sharedBy = expenseSharedByFromForm(editForm); if (sharedBy !== null) update.sharedBy = sharedBy; delete update.sharedUnit; applyFamilyExpense(editForm, update); } catch (error) { return toast(error.message, true); } }
      if (editForm.dataset.saving === "1") return;
      editForm.dataset.saving = "1"; const submit = editForm.querySelector('button[type="submit"]'); if (submit) { submit.disabled = true; submit.textContent = "Saving…"; }
      try {
        if (!state.demoMode) { const result = await api("updateRecord", authPayload({ sheet, id, record: update })); if (sheet === "Expenses" && journeyExpenseWaiting(result, editForm)) return; }
        const scannedReceipt = sheet === "Expenses" && receiptFileByForm.get(editForm);
        let receiptWarning = "";
        if (scannedReceipt) {
          try { const prepared = await prepareReceiptPhoto(scannedReceipt); if (state.demoMode) update.receiptUrl = URL.createObjectURL(prepared); else { const result = await api("uploadExpenseReceipt", authPayload({ id, file: await readPhotoFile(prepared) })); update.receiptUrl = result.receiptUrl; } }
          catch (error) { receiptWarning = error.message; }
        }
        if (sheet === "Expenses") { financialMutationRevision++; state.mtSettleOpen = true; } Object.assign(record, update); closeModal(); render(); updatePrintArea(); toast(sheet === "Expenses" && (state.data.settlements || []).length ? "Expense corrected · balances recalculated · earlier repayments kept" : "Changes saved for everyone");
        if (receiptWarning) toast(`Expense saved, but receipt failed: ${receiptWarning}`, true);
      } catch (error) { toast(error.message, true); }
      finally { if (editForm.isConnected) { delete editForm.dataset.saving; if (submit) { submit.disabled = false; submit.textContent = "Save changes"; } } }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  async function deleteItem(sheet, id) {
    if (!isAdmin()) return toast("Global Administrator access required to delete records", true);
    const collection = { Itinerary: "itinerary", ExperienceNotes: "experiences", Places: "places", Expenses: "expenses", Members: "members" }[sheet];
    if (sheet !== "Members") { if (sheet === "Expenses" && String(state.expenseRowEditId) === String(id)) state.expenseRowEditId = ""; return undoableDelete(sheet, collection, id, { Itinerary: "Itinerary row deleted", ExperienceNotes: "Note deleted", Places: "Place deleted", Expenses: "Expense deleted" }[sheet] || "Deleted"); }
    try {
      if (!state.demoMode) await api("deleteRecord", authPayload({ sheet, id }));
      state.data[collection] = state.data[collection].filter((item) => String(item.id) !== String(id));
      if (sheet === "Expenses" && String(state.expenseRowEditId) === String(id)) state.expenseRowEditId = "";
      hydrateShell(); render(); updatePrintArea(); toast("Record deleted by administrator");
    } catch (error) { toast(error.message, true); }
  }

  function renderSettlementPrint() {
    if (!canPrintReports() || !canViewExpenses() || (!isAdmin() && !settleShown())) return "";
    if (state.settlementDataFresh === false) return `<section class="print-settlements"><h2>Settlement verification needed</h2><p>Saved repayments are still being refreshed. Reload the trip before printing current balances.</p></section>`;
    const plan = settleUpPlan();
    const settlements = (state.data.settlements || []).slice().sort((a, b) => `${a.paidOn || a.createdAt || ""}`.localeCompare(`${b.paidOn || b.createdAt || ""}`));
    const cents = (value) => Math.round((Number(value) || 0) * 100);
    const settledTotal = settlements.reduce((sum, payment) => sum + cents(payment.amount), 0) / 100;
    const pendingTotal = plan.transfers.reduce((sum, transfer) => sum + cents(transfer.amount), 0) / 100;
    const pendingRows = plan.transfers.map((transfer) => `<tr><td>${esc(transfer.from)}</td><td>${esc(transfer.to)}</td><td>${money.format(transfer.amount)}</td><td><b>PENDING</b></td></tr>`).join("");
    const balanceRows = plan.people.map((person) => `<tr><td><b>${esc(person.name)}</b>${person.members.length > 1 ? `<span class="print-tag">${person.members.map(esc).join(" + ")}</span>` : ""}</td><td>${money.format(person.paid)}</td><td>${money.format(person.owed)}</td><td>${Math.abs(person.net) < 0.005 ? "Settled" : `${person.net < 0 ? "Still owes" : "Still receives"} ${money.format(Math.abs(person.net))}`}</td></tr>`).join("");
    const settledRows = settlements.map((payment) => {
      const date = String(payment.paidOn || payment.createdAt || "").slice(0, 10);
      const details = [payment.method ? esc(payment.method) : "", payment.reference ? `Ref / UTR: ${esc(payment.reference)}` : ""].filter(Boolean).join("<br>") || "—";
      const confirmation = ["<b>SETTLED</b>", payment.settledBy ? `Confirmed by ${esc(payment.settledBy)}` : "", payment.note ? esc(payment.note) : ""].filter(Boolean).join("<br>");
      return `<tr><td>${date ? displayDate(date) : "—"}</td><td><b>${esc(payment.fromPerson)}</b><br>paid ${esc(payment.toPerson)}</td><td>${money.format(Number(payment.amount) || 0)}</td><td>${details}</td><td>${confirmation}</td></tr>`;
    }).join("");
    const status = !plan.total && !settlements.length ? "No expenses or settlements recorded." : plan.transfers.length ? "Payments are still pending." : "ALL SETTLED — no payment remains due.";
    return `<section class="print-settlements"><h2>Final settlement · Who owes whom</h2><p class="print-settlement-scope"><b>Entire trip · after recorded settlements</b> · Printed ${esc(new Date().toLocaleString("en-IN"))}</p><p>Trip expenses are counted once. Repayments below reduce the balance owed; they are not additional trip expenses. This whole-trip summary is included even when the expense list is printed for one traveller.</p><div class="print-totals"><span><small>Trip expenses</small><b>${money.format(plan.total)}</b></span><span><small>Repayments recorded</small><b>${money.format(settledTotal)}</b></span><span><small>Remaining payments</small><b>${money.format(pendingTotal)}</b></span></div><p class="print-settlement-status"><b>${status}</b></p><h3>Pending · who pays whom now</h3><table class="print-expense-table"><thead><tr><th>Who pays</th><th>Who receives</th><th>Amount due</th><th>Status</th></tr></thead><tbody>${pendingRows || `<tr><td colspan="4">No pending payments.</td></tr>`}</tbody></table><h3>Family / traveller balances after settlements</h3><table class="print-expense-table"><thead><tr><th>Family / traveller</th><th>Paid for trip expenses</th><th>Expense share</th><th>Remaining balance</th></tr></thead><tbody>${balanceRows || `<tr><td colspan="4">No expense balances available.</td></tr>`}</tbody></table><h3>Settled · payments recorded</h3><table class="print-expense-table"><thead><tr><th>Date paid</th><th>Paid by → Paid to</th><th>Amount paid</th><th>Method / reference</th><th>Confirmation / note</th></tr></thead><tbody>${settledRows || `<tr><td colspan="5">No settlement payments have been recorded yet.</td></tr>`}</tbody><tfoot><tr><td colspan="2"><b>Total repayments recorded</b></td><td><b>${money.format(settledTotal)}</b></td><td colspan="2">${settlements.length} payment${settlements.length === 1 ? "" : "s"}</td></tr></tfoot></table><p>Balances recalculate after later expense additions or corrections; earlier repayments stay recorded. Only payments saved through Mark settled appear as recorded. A partial payment is listed above; its unpaid balance remains in Pending.</p></section>`;
  }

  function buildPrintArea() {
    if (!state.data) return; const budget = Number(state.data.trip.budget || 0), members = visibleTripMembers();
    const printedExperiences = [...state.data.experiences].sort((a,b)=>`${a.date}${a.createdAt || ""}`.localeCompare(`${b.date}${b.createdAt || ""}`)).map((item) => `<article><time>${displayDate(item.date, { weekday:"short", day:"2-digit", month:"short" })}</time><div><h3>${esc(item.place || "Trip experience")}</h3><p>${formatNote(item.note)}</p><strong>Written by ${esc(item.writer || "Trip member")}</strong></div></article>`).join("");
    const printedTravellerTotals = expenseTotalsByTraveller().map((row) => `<tr><td>${esc(row.name)}</td><td>${row.count}</td><td>${money.format(row.total)}</td></tr>`).join("");
    const photo = tripPhotoUrl(state.data.trip.photoUrl);
    const memberText = canViewTravellers() ? ` · ${members.length} trip members` : "";
    const printPlans = sortedPlans().filter((item) => !state.printDay || item.date === state.printDay);
    const printDays = [...new Set(printPlans.map((item) => item.date))];
    const printWidths = planColumnWidths();
    const printTotal = printWidths.reduce((sum, width) => sum + width, 0);
    const printCols = printWidths.map((width) => `<col style="width:${Math.round(width / printTotal * 100)}%">`).join("") + '<col style="width:24px">';
    const printedPlans = printDays.map((date) => {
      const dayRows = printPlans.filter((item) => item.date === date);
      const dayCost = dayRows.reduce((sum, item) => sum + planCost(item), 0);
      const header = "";
      const body = dayRows.map((item, rowIndex) => {
        const tags = [item.category, item.status].filter(Boolean).join(" · ");
        const paidExpense = expenseForPlan(item);
        const extra = [item.bookingRef ? `Ref ${item.bookingRef}` : "", paidExpense ? `${money.format(Number(paidExpense.amount || 0))} paid by ${paidExpense.paidBy || "—"}` : (planCost(item) ? `Est ${money.format(planCost(item))}` : "")].filter(Boolean).join(" · ");
        return `<tr class="${rowIndex === 0 ? "print-day-start" : ""}"><td>${rowIndex === 0 ? `<b>${displayDate(item.date, { weekday: "short", day: "2-digit", month: "short" })}</b>${dayCost ? `<span class="print-tag">${money.format(dayCost)}</span>` : ""}` : ""}</td><td>${item.time ? displayTime(item.time) : "Any time"}</td><td><b>${esc(item.title)}</b>${tags ? `<span class="print-tag">${esc(tags)}</span>` : ""}</td><td>${esc(item.place || "—")}${extra ? `<span class="print-tag">${esc(extra)}</span>` : ""}</td><td>${esc(item.notes || "—")}</td><td class="print-tick">${String(item.status || "") === "Done" ? "☑" : ""}</td></tr>`;
      }).join("");
      const lines = "";
      return header + body + lines;
    }).join("");
    const planTitle = state.printDay ? `Itinerary · ${displayDate(state.printDay, { weekday: "long", day: "numeric", month: "long" })}` : "Itinerary";
    const planSection = canViewItinerary() ? `<section class="print-plan"><h2>${esc(planTitle)}</h2><table class="print-plan-table"><colgroup>${printCols}</colgroup><thead><tr><th>Day</th><th>Time</th><th>Itinerary</th><th>Place</th><th>Remark</th><th class="print-tick">✓</th></tr></thead><tbody>${printedPlans || `<tr><td colspan="6">No itinerary items were added.</td></tr>`}</tbody></table></section>` : "";
    const experienceSection = canViewExperiences() ? `<section class="print-experiences"><h2>Trip experience notes</h2>${printedExperiences || `<p>No experience notes were added.</p>`}</section>` : "";
    const xpWho = state.printPerson || "";
    const xpSorted = [...state.data.expenses].sort((x, y) => `${x.date || ""}`.localeCompare(`${y.date || ""}`));
    const xpTable = (rows, showPayer = true) => `<table class="print-expense-table"><thead><tr><th>Date</th><th>Expense</th><th>Category</th>${showPayer ? "<th>Paid by</th>" : ""}<th>Amount</th></tr></thead><tbody>${rows.map((expense) => `<tr><td>${displayDate(expense.date)}</td><td>${esc(expense.label || expense.category || "")}${expenseShareSummary(expense).kind === "all" ? "" : `<span class="print-tag">${esc(expenseShareSummary(expense).label)} · ${esc(expenseShareSummary(expense).detail)}</span>`}</td><td>${esc(expense.category || "")}</td>${showPayer ? `<td>${esc(expense.paidBy || "")}</td>` : ""}<td>${money.format(expense.amount)}</td></tr>`).join("") || `<tr><td colspan="${showPayer ? 5 : 4}">No expenses recorded.</td></tr>`}</tbody><tfoot><tr><td colspan="${showPayer ? 4 : 3}"><b>Total</b></td><td><b>${money.format(rows.reduce((s, e) => s + Number(e.amount || 0), 0))}</b></td></tr></tfoot></table>`;
    const xpPeople = () => [...new Set([...visibleTripMembers().map((m) => m.name), ...xpSorted.map((e) => e.paidBy || "Not specified")])].filter((n) => xpSorted.some((e) => (e.paidBy || "Not specified") === n));
    const xpDetail = () => xpWho === "__each" ? xpPeople().map((n) => `<div class="print-person-block"><h3>${esc(n)} · paid ${money.format(xpSorted.filter((e) => (e.paidBy || "Not specified") === n).reduce((s, e) => s + Number(e.amount || 0), 0))}</h3>${xpTable(xpSorted.filter((e) => (e.paidBy || "Not specified") === n), false)}</div>`).join("") : xpWho ? `<h3>Expenses paid by ${esc(xpWho)}</h3>${xpTable(xpSorted.filter((e) => (e.paidBy || "Not specified") === xpWho), false)}` : `<h3>Detailed expense statement</h3>${xpTable(xpSorted)}`;
    const expenseSection = canViewExpenses() ? `<section class="print-expenses${xpWho ? " print-xp-person" : ""}"><h2>${xpWho && xpWho !== "__each" ? `Expense statement · ${esc(xpWho)}` : xpWho === "__each" ? "Expense statement · person-wise" : "Expense statement"}</h2><div class="print-totals"><span><small>Budget</small><b>${money.format(budget)}</b></span><span><small>Spent</small><b>${money.format(spent())}</b></span><span><small>Balance</small><b>${money.format(remaining())}</b></span></div>${renderExpenseSharingSummary(false)}<div class="print-traveller-totals"><h3>Traveller-wise expense totals</h3><table class="print-expense-table"><thead><tr><th>Traveller</th><th>Payments</th><th>Total paid</th></tr></thead><tbody>${printedTravellerTotals || `<tr><td colspan="3">No traveller expenses recorded.</td></tr>`}</tbody></table></div>${xpDetail()}</section>` : "";
    $("#printArea").innerHTML = `${document.body.dataset.print === "expenses" ? renderExpensePrintCollage() : document.body.dataset.print === "full" && tripSettingOn(state.data.trip.headerCollagePrintDefault) ? renderTripPhotoPrintCollage(tripHeaderCollagePhotos()) : ""}${photo ? `<img loading="lazy" decoding="async" class="print-cover-photo" src="${esc(photo)}" alt="Trip cover photo">` : ""}<header><div><span class="kicker">MYTRIP · TRIP BOOK · FRONTEND v${frontendVersion}</span><h1>${esc(state.data.trip.name)}</h1><p>${displayDate(state.data.trip.startDate)}–${displayDate(state.data.trip.endDate)}${memberText}</p></div><b>${esc(state.data.trip.tripId)}</b></header>${planSection}${experienceSection}${expenseSection}${renderSettlementPrint()}${renderCashLoanPrint()}`;
    printAreaDirty = false;
  }

  function updatePrintArea(force = false) { printAreaDirty = true; if (force) buildPrintArea(); }

  function printReport(target, day = "") { if (!canPrintReports()) return toast("Print & Export is hidden for your Traveller ID", true); if ((target === "itinerary" || target === "plan") && !canViewItinerary()) return toast("Itinerary access is hidden for your Traveller ID", true); if ((["expenses", "settlements", "cash"].includes(target)) && !canViewExpenses()) return toast("Expense access is hidden for your Traveller ID", true); if (target === "settlements" && !isAdmin() && !settleShown()) return toast("Settle up is hidden until the trip ends or the Administrator shows it", true); if (["expenses", "settlements", "cash", "full"].includes(target) && canViewExpenses() && state.settlementDataFresh === false) return toast("Saved repayments are still being checked. Refresh repayments before printing current balances.", true); state.printDay = day; document.body.dataset.print = target; buildPrintArea(); const clear = () => { delete document.body.dataset.print; state.printDay = ""; printAreaDirty = true; removeEventListener("afterprint", clear); }; const run = () => { if (document.body.dataset.print !== target) return; addEventListener("afterprint", clear); print(); setTimeout(clear, 1200); };
    const images = ["expenses", "full"].includes(target) ? [...document.querySelectorAll("#printArea .print-photo-collage img")] : [];
    if (images.length) { toast("Preparing photo thumbnails…"); return prepareExpensePrintPhotos(images, { header: target === "full", printing: true }).then(run); }
    run(); }

  let fullTripRefreshRunning = false;
  async function refreshTrip() {
    if (state.demoMode) { toast("Demo data is already up to date"); return false; }
    if (!state.authenticated || !state.data || !apiUrlReady()) return false;
    if (fullTripRefreshRunning) { toast("Trip refresh already in progress"); return false; }
    if (navigator.onLine === false) { toast("You're offline. Reconnect to sync your trip.", true); return false; }
    fullTripRefreshRunning = true;
    const refreshRevision = financialMutationRevision, refreshTripId = state.data.trip.tripId;
    const refreshPrincipal = `${state.accessRole}:${state.accountUsername}:${state.travellerId}`, refreshSecret = state.pin;
    try {
      const data = await api("getTrip", authPayload());
      if (!state.authenticated || !state.data || state.pin !== refreshSecret || state.data.trip.tripId !== refreshTripId || refreshPrincipal !== `${state.accessRole}:${state.accountUsername}:${state.travellerId}`) return false;
      if (financialMutationRevision !== refreshRevision) { toast("A recent change was saved. Refresh once more to load its current balance."); return false; }
      if (!data?.trip || String(data.trip.tripId) !== String(refreshTripId)) throw new Error("The server returned a different trip. Refresh again.");
      state.settlementDataFresh = true; state.data = normalize(data); state.accessRole = data.accessRole; state.permissions = data.permissions || {};
      state.plan = data.plan === "pro" ? "pro" : "free"; state.planSource = data.planSource || "free"; state.ratingStatus = data.ratingStatus || {}; state.proEnforced = data.proEnforced === true;
      renderPlanPill();
      cacheTripBundle(data, { name: state.currentUser, role: state.accessRole, travellerId: state.travellerId, loginMode: state.loginMode });
      saveOfflineTripCache({ data, name: state.currentUser, roleOverride: state.accessRole, travellerId: state.travellerId, loginMode: state.loginMode });
      loadStickyNotes(); hydrateShell(); render(); renderStickyNotes(); updatePrintArea(); migrateCompletedStickyNotes(); setOfflineState(false);
      toast(`Latest trip data loaded · ${(state.data.settlements || []).length} recorded repayment${(state.data.settlements || []).length === 1 ? "" : "s"}`);
      return true;
    } catch (error) { toast(error.message, true); return false; }
    finally { fullTripRefreshRunning = false; }
  }

  async function syncCurrentTrip() {
    if (!state.authenticated || !state.data || state.demoMode) return;
    if (navigator.onLine === false) return toast("You're offline. Reconnect to sync your trip.", true);
    if (state.planRowEditId || state.expenseRowEditId || state.planRowDeleteId || pendingDeletes.size) return toast("Finish or cancel your current edit before syncing.", true);
    if (activeRequests || flushingQueue || fullTripRefreshRunning) return toast("Another operation is in progress. Try sync again shortly.");
    if (readOfflineQueue().some(queueEntryForCurrentAccess)) {
      await flushOfflineQueue();
      if (readOfflineQueue().some(queueEntryForCurrentAccess)) {
        renderOfflineBanner();
        return toast("Some changes still need attention. Open Offline changes to review.", true);
      }
      return; // A completed queue flush already refreshes the trip.
    }
    await refreshTrip();
  }

  function showCreateTrip(closedTest = false) {
    if (closedTest && (!state.authenticated || !isAdmin() || state.demoMode)) return toast("Sign in as Administrator first.", true);
    showModal("Create a new trip", `<form class="modal-form" id="createTripForm"><label>Trip name<input name="name" placeholder="e.g. Kerala family holiday" required></label><label>Destination<input name="destination" placeholder="e.g. Kochi, Kerala" required></label><div class="form-row"><label>Start date<input name="startDate" type="date" required></label><label>End date<input name="endDate" type="date" required></label></div><div class="form-row"><label>Total budget (₹)<input name="budget" type="number" min="0" value="50000" required></label><label>Your name<input name="createdBy" required></label></div><label>Administrator username<input name="adminUsername" minlength="3" maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9._-]{2,39}" value="${esc(state.accountUsername || "administrator")}" autocomplete="username" required></label><label>Administrator password<input name="adminPin" type="password" minlength="6" maxlength="64" autocomplete="current-password" placeholder="Same Administrator password for every trip" required></label><label>Shared password for this trip<input name="travellerPin" type="password" minlength="4" maxlength="64" autocomplete="new-password" placeholder="Optional shared one-trip access" required></label><p class="form-help">The Administrator account opens every trip. Named travellers use their Traveller ID as username and their own personal password.</p>${actions}</form>`);
    const createForm = $("#createTripForm");
    if (closedTest) {
      const start = new Date(), end = new Date(start); end.setDate(end.getDate() + 45);
      createForm.elements.name.value = "MyTrip – Closed Testing 2026";
      createForm.elements.destination.value = "Sample trip — fictional test data only";
      createForm.elements.startDate.value = localDateKey(start);
      createForm.elements.endDate.value = localDateKey(end);
      createForm.elements.budget.value = "50000";
      createForm.elements.createdBy.value = "MyTrip Test Organiser";
      createForm.insertAdjacentHTML("afterbegin", '<p class="form-help">Create a separate test trip. Choose a unique shared password and keep it private; use Invite → Create link for testers to set their own passwords. Dates and sample budget are editable.</p>');
    }
    createForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const values = Object.fromEntries(new FormData(event.currentTarget).entries());
      if (values.adminPin === values.travellerPin) return toast("The Administrator password and shared trip password must be different", true);
      if (createForm.dataset.submitting === "true") return;
      const submit = createForm.querySelector("button[type=submit]"); createForm.dataset.submitting = "true"; if (submit) submit.disabled = true;
      try {
        await ensureCurrentBackend();
        const result = await api("createTrip", { username: values.adminUsername, trip: { ...values, budget: Number(values.budget) }, adminUsername: values.adminUsername, adminPin: values.adminPin, travellerPin: values.travellerPin });
        state.accountUsername = String(values.adminUsername).trim().toLowerCase(); closeModal(); await openTrip(result, values.adminPin, false, values.createdBy, "administrator"); toast(`Trip created. Code: ${result.trip.tripId}`);
        if (closedTest) showInvite();
      } catch (error) { toast(error.message, true); } finally { createForm.dataset.submitting = "false"; if (submit) submit.disabled = false; }
    });
    $('[data-cancel]').addEventListener("click", closeModal);
  }

  let loginOtpChallengeId = "", loginOtpIdentifier = "";
  let loginOtpRequestPending = false, loginOtpVerifyPending = false, loginOtpRevision = 0;
  let loginOtpResendAt = 0, loginOtpResendTimer = 0;

  function updateLoginOtpResend() {
    clearTimeout(loginOtpResendTimer); loginOtpResendTimer = 0;
    const button = $("#resendLoginOtp"), form = $("#otpLoginForm");
    if (!button || !form) return;
    const remaining = Math.max(0, Math.ceil((loginOtpResendAt - Date.now()) / 1000));
    button.disabled = loginOtpRequestPending || loginOtpVerifyPending || remaining > 0;
    button.textContent = loginOtpRequestPending ? "Sending…" : remaining ? `Resend in ${remaining}s` : "Resend OTP";
    form.querySelector('[type="submit"]').disabled = loginOtpRequestPending || loginOtpVerifyPending;
    if (remaining && !form.classList.contains("hidden")) loginOtpResendTimer = setTimeout(updateLoginOtpResend, 1000);
  }

  function setLoginOtpError(message = "", invalidCode = true) {
    const error = $("#otpLoginError"), input = $("#loginOtp");
    if (error) { error.textContent = String(message); error.hidden = !message; }
    if (input) { if (message && invalidCode) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid"); }
  }

  function resetOtpLogin(restoreFocus = false) {
    loginOtpRevision++; loginOtpRequestPending = false; loginOtpVerifyPending = false; loginOtpResendAt = 0;
    clearTimeout(loginOtpResendTimer); loginOtpResendTimer = 0;
    loginOtpChallengeId = ""; loginOtpIdentifier = "";
    const form = $("#otpLoginForm");
    if (form) { form.reset(); form.classList.add("hidden"); const submit = form.querySelector('[type="submit"]'); submit.disabled = false; submit.textContent = "Verify & sign in"; }
    $("#accountLoginForm")?.classList.remove("hidden");
    const send = $("#sendLoginOtp"); if (send) { send.disabled = false; send.textContent = "Send OTP instead"; }
    const passwordSubmit = $("#accountLoginForm [type=submit]"); if (passwordSubmit) passwordSubmit.disabled = false;
    const password = $("#loginPassword");
    if (password) password.required = true;
    if ($("#loginTitle")) $("#loginTitle").textContent = "Welcome";
    if ($("#loginHelp")) $("#loginHelp").textContent = "Sign in with your password or an email OTP.";
    setLoginOtpError(); updateLoginOtpResend();
    if (restoreFocus === true && !state.authenticated) $("#loginUsername")?.focus();
  }

  async function completeAccountLogin(result, rememberedIdentifier, stillCurrent = null) {
    await window.ensureMyTripStyles?.();
    if (stillCurrent && !stillCurrent()) return;
    const sessionSecret = String(result.sessionSecret || "");
    if (!sessionSecret) throw new Error("The backend did not create a secure login session. Deploy the latest Code.gs.");
    if ($("#rememberLogin").checked) saveAccountLogin(rememberedIdentifier); else clearSavedAccountLogin();
    state.accountProfile = result.account || {};
    state.accountUsername = String(result.account && result.account.username || rememberedIdentifier);
    state.pin = sessionSecret; state.authenticated = true; state.demoMode = false; state.accessRole = result.accessRole;
    if (result.accessRole === "administrator") {
      state.travellerId = ""; state.currentUser = "Administrator";
      renderAllTrips(result.trips || [], sessionSecret, false);
    } else {
      const traveller = result.traveller || { travellerId: state.accountUsername, name: "Traveller" };
      state.travellerId = traveller.travellerId; state.currentUser = traveller.name || "Traveller";
      renderMyTrips(result.trips || [], sessionSecret, traveller, false);
    }
    resetOtpLogin();
    toast("Signed in successfully");
  }

  async function loginAccount(event) {
    event.preventDefault();
    if (loginOtpRequestPending || loginOtpVerifyPending) return;
    cancelSharedTripOpen();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form).entries());
    const identifier = String(values.username || "").trim();
    const password = String(values.password || "");
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true; submit.textContent = "Signing in…";
    try {
      /* The authenticated login response already contains the complete trip
         list and backend version. Waiting for a second simultaneous ping made
         Apps Script cold starts visibly slower without adding security. */
      const result = await api("login", { identifier, password });
      await completeAccountLogin(result, identifier);
      $("#loginPassword").value = "";
    } catch (error) {
      state.pin = ""; state.accountUsername = ""; state.accountProfile = {}; state.authenticated = false;
      setLoginPasswordVisible(false);
      toast(error.message, true);
    } finally {
      submit.disabled = false; submit.textContent = "Sign in";
    }
  }

  async function requestAccountOtp(resend = false) {
    if (loginOtpRequestPending || loginOtpVerifyPending) return;
    const passwordSubmit = $("#accountLoginForm [type=submit]");
    if (resend !== true && passwordSubmit.disabled) return;
    if (resend === true && Date.now() < loginOtpResendAt) return;
    const identifier = resend === true ? loginOtpIdentifier : String($("#loginUsername").value || "").trim();
    if (!identifier) { $("#loginUsername").focus(); return toast("Enter your username, mobile number or email first", true); }
    cancelSharedTripOpen();
    const revision = ++loginOtpRevision;
    loginOtpRequestPending = true; passwordSubmit.disabled = true; updateLoginOtpResend();
    const button = $("#sendLoginOtp"); button.disabled = true; button.textContent = "Sending OTP…";
    try {
      const result = await api("requestLoginOtp", { identifier, channel: "auto" });
      if (revision !== loginOtpRevision || state.authenticated || $("#accessScreen").classList.contains("hidden")) return;
      const challenge = String(result.challengeId || "").trim();
      if (!challenge) throw new Error("The OTP request was incomplete. Please try again.");
      loginOtpChallengeId = challenge; loginOtpIdentifier = identifier; loginOtpResendAt = Date.now() + 60000;
      $("#otpDeliveryStatus").innerHTML = `<i>✦</i><p>OTP sent by email to <b>${esc(result.maskedDestination || "your registered email")}</b>. It expires in ${Number(result.expiresMinutes || 10)} minutes.</p>`;
      $("#accountLoginForm").classList.add("hidden");
      $("#otpLoginForm").classList.remove("hidden");
      $("#loginTitle").textContent = "Check your email";
      $("#loginHelp").textContent = "Enter the code below to open your trips.";
      $("#loginPassword").required = false; $("#loginPassword").value = ""; setLoginPasswordVisible(false);
      $("#loginOtp").value = ""; setLoginOtpError();
      $("#loginOtp").focus();
      toast(resend === true ? "New OTP sent. Use the code from the latest email." : "OTP sent securely");
    } catch (error) { if (revision === loginOtpRevision) { if (resend === true) setLoginOtpError(error.message, false); toast(error.message, true); } }
    finally { if (revision === loginOtpRevision) { loginOtpRequestPending = false; passwordSubmit.disabled = false; button.disabled = false; button.textContent = "Send OTP instead"; updateLoginOtpResend(); } }
  }

  async function loginAccountWithOtp(event) {
    event.preventDefault();
    if (loginOtpRequestPending || loginOtpVerifyPending) return;
    const form = event.currentTarget;
    const otp = String(new FormData(form).get("otp") || "").trim();
    if (!loginOtpChallengeId || !loginOtpIdentifier) return toast("Request a new OTP first", true);
    if (!/^\d{6}$/.test(otp)) { setLoginOtpError("Enter the 6-digit code from your email."); $("#loginOtp").focus(); return; }
    const revision = loginOtpRevision;
    loginOtpVerifyPending = true; setLoginOtpError(); updateLoginOtpResend();
    const submit = form.querySelector('button[type="submit"]'); submit.disabled = true; submit.textContent = "Verifying…";
    try {
      const result = await api("loginWithOtp", { identifier: loginOtpIdentifier, challengeId: loginOtpChallengeId, otp });
      if (revision !== loginOtpRevision || state.authenticated || $("#accessScreen").classList.contains("hidden")) return;
      await completeAccountLogin(result, loginOtpIdentifier, () => revision === loginOtpRevision && !state.authenticated && !$("#accessScreen").classList.contains("hidden"));
    } catch (error) { if (revision === loginOtpRevision) { setLoginOtpError(error.message); $("#loginOtp").focus(); } }
    finally { if (revision === loginOtpRevision) { loginOtpVerifyPending = false; submit.disabled = false; submit.textContent = "Verify & sign in"; updateLoginOtpResend(); } }
  }

  let passwordRecoveryRequestPending = false;
  async function startPasswordRecovery() {
    if (passwordRecoveryRequestPending || loginOtpRequestPending || loginOtpVerifyPending || $("#accountLoginForm [type=submit]").disabled) return;
    const identifier = String($("#loginUsername").value || "").trim();
    if (!identifier) { $("#loginUsername").focus(); return toast("Enter your username, mobile number or email first", true); }
    cancelSharedTripOpen();
    const revision = loginOtpRevision;
    const button = $("#forgotPassword"); passwordRecoveryRequestPending = true; button.disabled = true; button.textContent = "Sending recovery OTP…";
    try {
      const result = await api("requestPasswordResetOtp", { identifier, channel: "auto" });
      if (revision !== loginOtpRevision || state.authenticated || $("#accessScreen").classList.contains("hidden") || !$("#otpLoginForm").classList.contains("hidden") || !$("#modal").classList.contains("hidden") || $("#accountLoginForm [type=submit]").disabled || sharedTripOpenForm || $("#loginUsername").value.trim() !== identifier) return;
      if (!String(result.challengeId || "").trim()) throw new Error("The recovery request was incomplete. Please request a new code.");
      showModal("Reset password", `<form class="modal-form password-recovery-form" id="passwordRecoveryForm"><div class="otp-delivery-status" role="status"><i>✓</i><p>Code sent to <b>${esc(result.maskedDestination || "your verified email")}</b> · expires in ${Number(result.expiresMinutes || 10)} minutes.</p></div><label for="recoveryOtp">6-digit email code<input id="recoveryOtp" name="otp" type="text" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" minlength="6" maxlength="6" placeholder="Enter 6-digit code" aria-describedby="passwordRecoveryError" required></label><label for="recoveryNewPassword">New password<span class="password-input-wrap"><input id="recoveryNewPassword" name="newPassword" type="password" minlength="6" maxlength="64" autocomplete="new-password" placeholder="6–64 characters" aria-describedby="passwordRecoveryHelp passwordRecoveryError" required><button type="button" data-show-reset-password aria-pressed="false" aria-label="Show both new password fields">Show</button></span></label><label for="recoveryConfirmPassword">Confirm new password<input id="recoveryConfirmPassword" name="confirmPassword" type="password" minlength="6" maxlength="64" autocomplete="new-password" placeholder="Enter the same password again" aria-describedby="passwordRecoveryError" required></label><p class="access-form-error" id="passwordRecoveryError" role="alert" tabindex="-1" hidden></p><p class="form-help" id="passwordRecoveryHelp">Choose a different password. Resetting signs out older sessions.</p><div class="form-actions"><button type="button" data-cancel>Cancel</button><button class="primary" type="submit">Reset &amp; sign in</button></div></form>`);
      const form = $("#passwordRecoveryForm"), errorBox = form.querySelector("#passwordRecoveryError");
      const showError = (message = "", field = null) => {
        errorBox.textContent = String(message); errorBox.hidden = !message;
        form.querySelectorAll("[aria-invalid]").forEach(input => input.removeAttribute("aria-invalid"));
        if (field) { field.setAttribute("aria-invalid", "true"); field.focus(); }
        else if (message) errorBox.focus();
      };
      form.addEventListener("input", () => showError());
      form.querySelector("[data-show-reset-password]").addEventListener("click", event => {
        const show = form.elements.newPassword.type === "password";
        for (const name of ["newPassword", "confirmPassword"]) form.elements[name].type = show ? "text" : "password";
        event.currentTarget.textContent = show ? "Hide" : "Show"; event.currentTarget.setAttribute("aria-pressed", String(show));
        event.currentTarget.setAttribute("aria-label", `${show ? "Hide" : "Show"} both new password fields`);
      });
      form.addEventListener("submit", async event => {
        event.preventDefault();
        if (form.dataset.saving === "1") return;
        const values = Object.fromEntries(new FormData(form).entries()), otp = String(values.otp || "").trim(), nextPassword = String(values.newPassword || "");
        if (!/^\d{6}$/.test(otp)) return showError("Enter the 6-digit code from your email.", form.elements.otp);
        if (nextPassword.length < 6 || nextPassword.length > 64) return showError("Use 6–64 characters for your new password.", form.elements.newPassword);
        if (nextPassword !== String(values.confirmPassword || "")) return showError("Passwords do not match. Enter the same password again.", form.elements.confirmPassword);
        showError(); form.dataset.saving = "1"; form.setAttribute("aria-busy", "true");
        const controls = [...form.querySelectorAll("input,button")], submit = form.querySelector('[type="submit"]');
        controls.forEach(control => { control.disabled = true; }); submit.textContent = "Resetting securely…";
        const current = () => form.isConnected && !state.authenticated && !$("#accessScreen").classList.contains("hidden");
        try {
          const account = await api("resetPasswordWithOtp", { identifier, challengeId: result.challengeId, otp, newPassword: nextPassword });
          if (!current()) return;
          $("#loginPassword").value = "";
          await completeAccountLogin(account, identifier, current);
          if (state.authenticated) { form.reset(); toast("Password reset. You are signed in securely."); }
        } catch (error) {
          if (form.isConnected) { controls.forEach(control => { control.disabled = false; }); showError(error.message, /OTP|code/i.test(error.message) ? form.elements.otp : /password/i.test(error.message) ? form.elements.newPassword : null); }
        } finally {
          if (form.isConnected) { form.dataset.saving = "0"; form.setAttribute("aria-busy", "false"); controls.forEach(control => { control.disabled = false; }); submit.textContent = "Reset & sign in"; }
        }
      });
      form.querySelector("[data-cancel]").addEventListener("click", requestModalClose);
      form.elements.otp.focus();
    } catch (error) { if (revision === loginOtpRevision && !state.authenticated) toast(error.message, true); }
    finally { passwordRecoveryRequestPending = false; button.disabled = false; button.textContent = "Forgot password?"; }
  }

  let sharedTripOpenRevision = 0, sharedTripOpenForm = null;
  function cancelSharedTripOpen() {
    sharedTripOpenRevision++;
    const form = sharedTripOpenForm; sharedTripOpenForm = null;
    if (!form) return;
    form.dataset.opening = "0"; form.setAttribute("aria-busy", "false");
    form.querySelectorAll("input").forEach(input => { input.readOnly = false; });
    const button = form.querySelector('[type="submit"]'); button.disabled = false; button.textContent = "Open this trip →";
  }
  async function joinSharedTrip(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (form.dataset.opening === "1") return;
    const tripId = String(form.elements.tripId.value || "").trim().toUpperCase(), pin = String(form.elements.pin.value || ""), errorBox = $("#sharedAccessError");
    if (!tripId || !pin) { (tripId ? form.elements.pin : form.elements.tripId).focus(); return; }
    const revision = ++sharedTripOpenRevision;
    sharedTripOpenForm = form; form.elements.tripId.value = tripId; errorBox.hidden = true; errorBox.textContent = "";
    form.dataset.opening = "1"; form.setAttribute("aria-busy", "true");
    form.querySelectorAll("input").forEach(input => { input.readOnly = true; });
    const button = form.querySelector('[type="submit"]'); button.disabled = true; button.textContent = "Opening trip…";
    const current = () => revision === sharedTripOpenRevision && !state.authenticated && !$("#accessScreen").classList.contains("hidden");
    try {
      const trip = await api("getTrip", { tripId, pin });
      if (!current()) return;
      await openTrip(trip, pin, false, "Shared traveller", "traveller", "", "shared", current);
      if (state.authenticated && state.loginMode === "shared" && !state.demoMode) form.elements.pin.value = "";
    } catch (error) { if (current()) { errorBox.textContent = error.message; errorBox.hidden = false; } }
    finally { if (revision === sharedTripOpenRevision) cancelSharedTripOpen(); }
  }


  $("#joinForm").addEventListener("submit", (event) => { if (!apiUrlReady()) { event.preventDefault(); event.stopImmediatePropagation(); showBackendSetup(() => $("#joinForm").requestSubmit()); } }, true);
  $("#joinForm").addEventListener("submit", joinSharedTrip);
  $("#joinForm").addEventListener("input", () => { $("#sharedAccessError").hidden = true; $("#sharedAccessError").textContent = ""; });
  $("#sharedTripAccess").addEventListener("toggle", event => { if (!event.currentTarget.open) cancelSharedTripOpen(); });
  $("#accountLoginForm").addEventListener("submit", loginAccount);
  $("#sendLoginOtp").addEventListener("click", requestAccountOtp);
  $("#forgotPassword").addEventListener("click", startPasswordRecovery);
  $("#otpLoginForm").addEventListener("submit", loginAccountWithOtp);
  $("#cancelLoginOtp").addEventListener("click", () => resetOtpLogin(true));
  $("#resendLoginOtp").addEventListener("click", () => requestAccountOtp(true));
  $("#loginOtp").addEventListener("input", () => setLoginOtpError());
  window.addEventListener("focus", updateLoginOtpResend);
  $("#toggleLoginPassword").addEventListener("click", () => setLoginPasswordVisible($("#loginPassword").type === "password"));
  $("#rememberLogin").addEventListener("change", (event) => { if (!event.currentTarget.checked) clearSavedAccountLogin(); });
  $("#joinTesterButton")?.addEventListener("click", openTesterInvitation);
  $("#testerFeedbackButton")?.addEventListener("click", () => openTesterFeedback());
  document.addEventListener("click", event => {
    if (event.target.closest("[data-play-feedback]")) return openTesterFeedback();
    if (!event.target.closest("[data-demo-feedback]")) return;
    if (!state.demoMode) return;
    openTesterFeedback();
  });

  $("#previewDemoButton").addEventListener("click", async () => { cancelSharedTripOpen(); await window.ensureMyTripStyles?.(); state.accountUsername = "administrator"; state.pin = "654321"; state.demoMode = true; state.authenticated = true; state.accessRole = "administrator"; renderAllTrips(demoTrips, state.pin, true); });
  $("#showCreateButton").addEventListener("click", async () => {
    if (!apiUrlReady()) return showBackendSetup(() => $("#showCreateButton").click());
    try { await ensureCurrentBackend(); showCreateTrip(); }
    catch (error) { toast(error.message, true); showBackendSetup(() => $("#showCreateButton").click()); }
  });
  $("#closeModal").addEventListener("click", requestModalClose); $("#modal").addEventListener("mousedown", (event) => { if (event.target === event.currentTarget) requestModalClose(); });

  const mtIcons = {
    planOpen: '<circle cx="12" cy="12" r="9"/>',
    planChecked: '<circle cx="12" cy="12" r="9"/><path d="m8 12 2.6 2.6L16 9"/>',
    planRupee: '<circle cx="12" cy="12" r="10"/><path d="M8.5 7h7m-7 3h7m-3.9-3a3 3 0 0 1 0 6H9l5 5"/>',
    planInline: '<path d="M3 6h18M3 12h8M3 18h5m4 2 3-.6 6.5-6.5-2.6-2.6-6.5 6.5z"/>',
    planCopy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v9a1 1 0 0 0 1 1h1"/>',
    planEdit: '<path d="m4 16-.7 4.7L8 20 20.3 7.7a2 2 0 0 0 0-2.8l-1.2-1.2a2 2 0 0 0-2.8 0zM14 6l4 4"/>',
    planDelete: '<path d="M3.5 6h17M9 6V3h6v3M6 6l1 14a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1l1-14M10 10v7m4-7v7"/>',
    documents: '<path d="M5 3h9l5 5v13H5zM14 3v6h5M9 13h6M9 17h4"/>',
    checklist: '<rect x="4" y="4" width="16" height="16" rx="4"></rect><path d="M8.5 12.2l2.4 2.4 4.6-5"></path>', help: '<circle cx="12" cy="12" r="9"></circle><path d="M9.5 9.5a2.5 2.5 0 1 1 3.3 2.4c-.5.2-.8.7-.8 1.2V14"></path><path d="M12 17.2v.1"></path>', feedback: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8L12 16.8l-5.2 2.7 1-5.8-4.2-4.1 5.8-.8z"></path>',
    overview: '<path d="M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z"/>',
    itinerary: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
    experiences: '<path d="M4 20h4l10-10-4-4L4 16z"/><path d="M13 7l4 4"/>',
    photos: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 8"/>',
    places: '<path d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12z"/><circle cx="12" cy="9" r="2.5"/>',
    expenses: '<rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18M16 15h2"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3.3 2.7-6 6-6s6 2.7 6 6"/><path d="M16 5a3 3 0 0 1 0 6M21 20c0-2.6-1.6-4.8-4-5.6"/>',
    print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="8" rx="2"/><path d="M7 14h10v6H7z"/>',
    more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
    logout: '<path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3"/><path d="M10 16l-4-4 4-4M6 12h10"/>',
    trips: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2z"/><path d="M9 4v14M15 6v14"/>'
  };
  function mtIcon(name) { return `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${mtIcons[name] || ""}</svg>`; }
  function applyLineIcons() {
    $$("#mainNav [data-tab]").forEach((button) => { const i = button.querySelector("i"); if (i && !i.dataset.lined) { i.innerHTML = mtIcon(button.dataset.tab); i.dataset.lined = "1"; i.classList.add("mt-line-icon"); } });
    $$("#mtTabbar [data-icon]").forEach((i) => { if (!i.dataset.lined) { i.innerHTML = mtIcon(i.dataset.icon); i.dataset.lined = "1"; } });
  }
  const mtAllowed = () => ({ itinerary: canViewItinerary(), experiences: canViewExperiences(), photos: true, places: canViewPlaces(), expenses: canViewExpenses(), people: canViewTravellers(), print: canPrintReports() });
  function hideTabbar() { const bar = $("#mtTabbar"), fab = $("#mtFab"), quick = $("#globalQuickAdd"); if (bar) bar.hidden = true; if (fab) fab.hidden = true; if (quick) quick.classList.add("hidden"); document.body.classList.remove("mt-has-tabbar"); }
  function updateTabbar() {
    const bar = $("#mtTabbar"), fab = $("#mtFab"); if (!bar) return;
    if (!state.data) { hideTabbar(); return; }
    const allowed = mtAllowed();
    bar.querySelector('[data-tab="itinerary"]').hidden = !allowed.itinerary;
    bar.querySelector('[data-tab="expenses"]').hidden = !allowed.expenses;
    const sidePhotos = $('#mainNav [data-tab="photos"]'); if (sidePhotos) allowed.photos = !sidePhotos.hidden && sidePhotos.style.display !== "none";
    const addType = state.tab === "expenses" ? (allowed.expenses ? "expense" : "") : state.tab === "places" ? (allowed.places ? "place" : "") : state.tab === "experiences" ? (allowed.experiences ? "experience" : "") : (state.tab === "overview" || state.tab === "itinerary") && allowed.itinerary ? "plan" : "";
    fab.dataset.add = addType; fab.hidden = !addType || !state.data;
    const plus = bar.querySelector("[data-mt-plus]"); if (plus) { const canExpense = allowed.expenses && canAdd("expense"), canPlan = allowed.itinerary && canAdd("plan"); const hasActions = canExpense || canPlan || canAdd("place") || canAdd("experience") || allowed.expenses || (photoUploadsEnabled() && (isAdmin() || state.permissions.addPhotos)); plus.hidden = !hasActions; plus.title = canExpense ? "Add expense" : "Open add menu"; plus.setAttribute("aria-label", plus.title); }
    bar.hidden = !state.data;
    const quick = $("#globalQuickAdd"); if (quick) quick.classList.toggle("hidden", !state.data || !(["plan", "expense", "place", "experience"].some(canAdd) || canViewExpenses() || (photoUploadsEnabled() && (isAdmin() || state.permissions.addPhotos))));
    document.body.classList.toggle("mt-has-tabbar", Boolean(state.data));
    const inMore = ["experiences", "photos", "places", "people", "checklist", "documents", "print", "help"].includes(state.tab); const desktopMore = $("[data-sp-more]"); if (desktopMore) { const selected = ["experiences", "photos", "checklist", "documents", "print", "help"].includes(state.tab); desktopMore.classList.toggle("active", selected); if (selected) desktopMore.setAttribute("aria-current","page"); else desktopMore.removeAttribute("aria-current"); }
    bar.querySelectorAll("[data-tab]").forEach(button => {
      const current = !button.hidden && button.dataset.tab === state.tab;
      button.classList.toggle("active", current);
      if (current) button.setAttribute("aria-current", "page"); else button.removeAttribute("aria-current");
    });
    const more = bar.querySelector("[data-mt-more]");
    more.classList.toggle("active", inMore);
    if (inMore) more.setAttribute("aria-current", "page"); else more.removeAttribute("aria-current");
  }
  function tripSummaryText() {
    const trip = state.data.trip;
    const lines = ["MyTrip · " + trip.name, displayDate(trip.startDate) + " – " + displayDate(trip.endDate), visibleTripMembers().length + " travellers"];
    if (canViewItinerary()) lines.push(state.data.itinerary.length + " itinerary plans");
    if (canViewExpenses()) {
      lines.push("Saved trip expenses: " + money.format(spent()));
      if (Number(trip.budget)>0) lines.push("Trip budget: " + money.format(trip.budget));
      if (settleShown() && state.settlementDataFresh !== false) {
        const plan = settleUpPlan();
        lines.push("", "Settlement after recorded repayments");
        if (plan.transfers.length) plan.transfers.forEach(payment=>lines.push(payment.from+" → "+payment.to+": "+money.format(payment.amount)));
        else lines.push(plan.total ? "All current balances are clear." : "No trip expenses recorded.");
      }
    }
    lines.push("", "Saved trip snapshot · " + new Date().toLocaleString("en-IN"));
    return lines.join("\n");
  }
  function openTripSummary() {
    if (!state.data) return;
    const text = tripSummaryText();
    showModal("Share trip summary", `<div class="trip-summary-preview"><p>Review the saved trip summary before sharing. Settlement is included only when it is available for this trip.</p><label>Summary<textarea rows="12" readonly>${esc(text)}</textarea></label><div class="form-actions"><button type="button" data-copy-trip-summary>Copy summary</button><a class="primary" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener noreferrer">Share WhatsApp</a></div></div>`);
    document.querySelector('[data-copy-trip-summary]').addEventListener('click',async()=>{
      try { await navigator.clipboard.writeText(text); toast("Trip summary copied"); }
      catch { const field=document.querySelector('.trip-summary-preview textarea');field.focus();field.select();toast("Select and copy the summary from the text box."); }
    });
  }
  document.addEventListener('click',event=>{if(event.target.closest('[data-share-trip-summary]'))openTripSummary();});

  function openMoreSheet() {
    const allowed = mtAllowed(); const photoNav = $('#mainNav [data-tab="photos"]'); if (photoNav) allowed.photos = !photoNav.hidden && photoNav.style.display !== "none";
    const items = [["experiences", "Experiences"], ["photos", "Trip photos"], ["places", "Places & map"], ["people", "Travellers"], ["checklist", "Checklist"], ...(allowed.itinerary ? [["documents", "Document vault"]] : []), ["print", "Print & export"], ["help", "Help & feedback"]]
      .filter(([tab]) => allowed[tab] !== false).map(([tab, label]) => `<button type="button" class="mt-more-row" data-mt-go="${tab}">${mtIcon(tab)}<span>${label}</span><em>›</em></button>`).join("");
    const trips = state.travellerId && !isAdmin() ? `<button type="button" class="mt-more-row" data-mt-action="mytrips">${mtIcon("trips")}<span>My trips</span><em>›</em></button>` : (isAdmin() ? `<button type="button" class="mt-more-row" data-mt-action="alltrips">${mtIcon("trips")}<span>All trips</span><em>›</em></button>` : "");
    const size = $("#textSizeValue") ? $("#textSizeValue").textContent : "100%";
    showModal("More", `<div class="mt-more"><div class="mt-more-group">${items}</div><div class="mt-more-group"><button type="button" class="mt-more-row" data-share-trip-summary><span>↗</span><span>Share trip summary</span><em>›</em></button></div><div class="mt-more-group"><button type="button" class="mt-more-row" data-mt-action="tester-feedback"><span>★</span><span>Feedback on Google Play</span><em>›</em></button></div><details class="mt-settings"><summary>Settings</summary><div class="mt-more-group">${desktopShortcutSettings()}${trips}${!state.demoMode ? '<button type="button" class="mt-more-row" data-mt-action="sync"><span class="mt-update-ico" aria-hidden="true">↻</span><span>Sync trip now</span><em>›</em></button>' : ""}${nightModeRow()}<a class="mt-more-row" href="./privacy.html" target="_blank" rel="noopener"><span>Privacy policy</span><em>›</em></a><a class="mt-more-row" href="./account-deletion.html" target="_blank" rel="noopener"><span>Request account deletion</span><em>›</em></a><button type="button" class="mt-more-row" data-mt-action="safety"><span>Report a safety concern</span><em>›</em></button><a class="mt-more-row" href="./community-guidelines.html" target="_blank" rel="noopener"><span>Community guidelines</span><em>›</em></a><div class="mt-more-row mt-more-size"><span>Text size</span><div><button type="button" data-mt-action="size-down">A−</button><b>${esc(size)}</b><button type="button" data-mt-action="size-up">A+</button></div></div><button type="button" class="mt-more-row" data-mt-action="update"><span class="mt-update-ico">↻</span><span>Clear cache &amp; update</span><em>›</em></button><button type="button" class="mt-more-row mt-more-danger" data-mt-action="logout">${mtIcon("logout")}<span>Sign out</span></button></div></details><p class="mt-more-meta">Trip ID ${esc((state.data && state.data.trip && state.data.trip.tripId) || "")} · FE v${frontendVersion}${typeof backendVersion !== "undefined" && backendVersion ? ` · BE v${esc(backendVersion)}` : ""}</p></div>`);
    $("#modalBody").querySelectorAll("[data-mt-go]").forEach((b) => b.addEventListener("click", () => { closeModal(); setTab(b.dataset.mtGo); }));
    $("#modalBody").querySelectorAll("[data-mt-action]").forEach((b) => b.addEventListener("click", () => {
      const a = b.dataset.mtAction;
      if (a === "size-down" || a === "size-up") { const t = $(a === "size-down" ? "#textSizeDown" : "#textSizeUp"); if (t) t.click(); const v = b.parentElement.querySelector("b"); if (v && $("#textSizeValue")) v.textContent = $("#textSizeValue").textContent; return; }
      closeModal();
      if (a === "tester-feedback") { openTesterFeedback(); return; }
      if (a === "safety") { openSafetyReport(); return; }
      if (a === "sync") { syncCurrentTrip(); return; }
      if (a === "update") { clearAppCacheAndReload(); return; }
      if (a === "logout") performLogout();
      if (a === "mytrips") showMyTrips();
      if (a === "alltrips") showAllTrips();
    }));
  }
  function openQuickAddSheet() {
    if (!state.data) return;
    const actions = [
      ["expense", "₹", "Expense", "Amount, payer and receipt", canAdd("expense")],
      ["cash", "⇄", "Borrowed & returned", "Cash borrowed or returned · separate ledger", canViewExpenses()],
      ["plan", "▦", "Plan", "Itinerary date and place", canAdd("plan")],
      ["place", "⌖", "Place", "Save to Places & Map", canAdd("place")],
      ["experience", "✍", "Experience", "Daily memory or reflection", canAdd("experience")],
      ["photo", "▣", "Trip photo", "Camera or photo library", photoUploadsEnabled() && (isAdmin() || state.permissions.addPhotos)],
      ["import", "▤", "Paste & import", "Read itinerary or expenses from text", canAdd("plan") || canAdd("expense")]
    ].filter((item) => item[4]);
    showModal("Quick Add", `<div class="quick-add-sheet"><p>Add to <b>${esc(state.data.trip.name)}</b> without hunting through menus.</p><div>${actions.map(([type, icon, label, help]) => `<button type="button" data-quick-add="${type}"><i>${icon}</i><span><b>${label}</b><small>${help}</small></span><em>›</em></button>`).join("")}</div></div>`);
    $$("[data-quick-add]", $("#modalBody")).forEach((button) => button.addEventListener("click", () => {
      const type = button.dataset.quickAdd; closeModal();
      if (type === "cash") return showCashLedger();
      if (type === "photo") return showTripGalleryPhotoEditor();
      if (type === "import") return openTextImport("auto");
      showAddModal(type);
    }));
  }
  if ($("#mtTabbar")) {
    $("#mtTabbar").addEventListener("click", (event) => {
      const tab = event.target.closest("[data-tab]"); if (tab) { setTab(tab.dataset.tab); return; }
      if (event.target.closest("[data-mt-plus]")) {
        if (!state.data) return;
        if (!canAdd("expense")) return openQuickAddSheet();
        showAddModal("expense");
        // Focus during the tap so mobile browsers can open the decimal keypad.
        $('#modalBody [data-form="expense"] input[name="amount"]')?.focus();
        return;
      }
      if (event.target.closest("[data-mt-more]")) openMoreSheet();
    });
    $("#mtFab").addEventListener("click", () => { if ($("#mtFab").dataset.add) showAddModal($("#mtFab").dataset.add); });
  }
  if ($("#globalQuickAdd")) $("#globalQuickAdd").addEventListener("click", openQuickAddSheet);
  $("#mainNav").addEventListener("click", (event) => { if (event.target.closest("[data-sp-more]")) return openMoreSheet(); const button = event.target.closest("[data-tab]"); if (button) setTab(button.dataset.tab); });
  $("#view").addEventListener("click", handleViewClick);
  $("#view").addEventListener("submit", handleViewSubmit);
  // Create the host even on an older cached Android entry page.
  const tripBar = $("#dashboard .workspace > .topbar");
  const noticeBoard = document.createElement("div");
  noticeBoard.id = "tripNoticeBoard";
  noticeBoard.hidden = true;
  noticeBoard.addEventListener("click", handleNoticeClick);
  tripBar.appendChild(noticeBoard);
  // Anchor links and keyboard focus should land below the actual header,
  // including wrapped titles and expanded notices, at any supported zoom.
  if (window.ResizeObserver) {
    const measureTripBar = new ResizeObserver(() => {
      const height = tripBar.offsetHeight;
      document.documentElement.style.scrollPaddingTop = height ? `${height + 8}px` : "";
    });
    measureTripBar.observe(tripBar);
  }
  $("#stickyEdgeTab").addEventListener("click", openStickyPanel);
  $("#closeStickyPanel").addEventListener("click", closeStickyPanel);
  $("#stickyPanelBackdrop").addEventListener("click", closeStickyPanel);
  addEventListener("resize", () => { if (state.data) reflowStickyNotes(); }, { passive: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshStickyNotes(); });
  $("#addStickyNote").addEventListener("click", () => showStickyEditor());
  if ($("#stickyAccessButton")) $("#stickyAccessButton").addEventListener("click", showStickyBoardAccess);
  if ($("#stickyHideToggle")) $("#stickyHideToggle").addEventListener("click", toggleStickyHidden);
  if ($("#stickyRecallButton")) $("#stickyRecallButton").addEventListener("click", recallPinnedStickyNotes);
  if ($("#stickyScreenToggle")) $("#stickyScreenToggle").addEventListener("click", () => setPinnedOnScreen(!pinnedOnScreen()));
  if ($("#stickyRefreshButton")) $("#stickyRefreshButton").addEventListener("click", () => refreshStickyNotes(true));
  if ($("#textSizeDown")) $("#textSizeDown").addEventListener("click", () => stepTextScale(-1));
  if ($("#textSizeUp")) $("#textSizeUp").addEventListener("click", () => stepTextScale(1));
  applyTextScale();
  $("#closeQuickFind").addEventListener("click", closeQuickFind);
  $("#quickFindLayer").addEventListener("mousedown", (event) => { if (event.target === event.currentTarget) closeQuickFind(); });
  $("#quickFindInput").addEventListener("input", renderQuickFindResults);
  $("#quickFindInput").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && quickFindVisibleResults.length) { event.preventDefault(); openQuickFindResult(0); }
    if (event.key === "ArrowDown") { const first = $("#quickFindResults button"); if (first) { event.preventDefault(); first.focus(); } }
  });
  $("#quickFindResults").addEventListener("click", (event) => { const button = event.target.closest("[data-quick-find-index]"); if (button) openQuickFindResult(button.dataset.quickFindIndex); });
  $("#quickFindResults").addEventListener("keydown", (event) => {
    if (!["ArrowDown", "ArrowUp"].includes(event.key)) return;
    const buttons = $$("#quickFindResults button");
    const current = buttons.indexOf(document.activeElement);
    if (current < 0 || !buttons.length) return;
    event.preventDefault();
    buttons[(current + (event.key === "ArrowDown" ? 1 : -1) + buttons.length) % buttons.length].focus();
  });
  $("#backToTop").addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));
  $("#hubSignOut").addEventListener("click", () => performLogout());
  $("#inviteButton").addEventListener("click", showInvite); $("#allTripsButton").addEventListener("click", () => isAdmin() ? showAllTrips() : showMyTrips()); $("#connectBackendButton").addEventListener("click", () => showBackendSetup()); $("#editTripButton").addEventListener("click", showEditTrip); $("#tripPhotoButton").addEventListener("click", showTripPhotoSettings); $("#tripStatusButton").addEventListener("click", toggleCurrentTripStatus); $("#deleteTripButton").addEventListener("click", () => showDeleteTripConfirmation(state.data.trip.tripId)); $("#syncButton").addEventListener("click", refreshTrip); $("#leaveTrip").addEventListener("click", () => performLogout());
  $$('[data-add]').forEach((button) => button.addEventListener("click", () => showAddModal(button.dataset.add)));

  ["pointerdown", "keydown", "touchstart", "scroll"].forEach((eventName) => addEventListener(eventName, recordActivity, { passive: true }));
  addEventListener("scroll", updateBackToTop, { passive: true });
  addEventListener("online", () => updateConnectionStatus(true));
  addEventListener("offline", () => updateConnectionStatus(true));
  addEventListener("keydown", (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") { event.preventDefault(); openQuickFind(); return; }
    if (event.key !== "Escape") return;
    if (!$("#quickFindLayer").classList.contains("hidden")) closeQuickFind();
    else if (!$("#modal").classList.contains("hidden")) requestModalClose();
    else if ($("#stickyPanel").classList.contains("open")) closeStickyPanel();
    else { const openMenu = $(".trip-tools[open]"); if (openMenu) openMenu.removeAttribute("open"); }
  });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) checkIdleTimeout(); });
  addEventListener("pagehide", () => persistSession(true));
  document.addEventListener("visibilitychange", () => { if (document.hidden) persistSession(true); });
  addEventListener("pageshow", (event) => { if (event.persisted && state.authenticated) checkIdleTimeout(); });

  function quickExpenseDateDefault(info = quickExpenseInfo) {
    const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const start = String(info?.trip?.startDate || ""), end = String(info?.trip?.endDate || "");
    return (!start || today >= start) && (!end || today <= end) ? today : (start || today);
  }

  function quickExpenseShareGroups(info = quickExpenseInfo) {
    const members = info?.members || [], lookup = new Map(members.map((name) => [String(name).toLowerCase(), name]));
    const raw = String(info?.trip?.splitMembers || "");
    if (!raw) return members.map((name) => [name]);
    const used = new Set();
    const groups = raw.split("|").map((part) => part.split("+").map((name) => lookup.get(name.trim().toLowerCase())).filter((name) => {
      if (!name || used.has(name.toLowerCase())) return false;
      used.add(name.toLowerCase()); return true;
    })).filter((group) => group.length);
    return groups.length ? groups : members.map((name) => [name]);
  }

  function quickExpenseShareFields(row, groups = quickExpenseShareGroups()) {
    const selected = String(row?.sharedBy || "").split("|").map((name) => name.trim().toLowerCase());
    const all = !selected.filter(Boolean).length, familyMode = groups.some((group) => group.length > 1);
    if (!groups.length) return "";
    return `<details class="quick-expense-share-disclosure"><summary><b>Who shares this expense?</b><small>${esc(quickExpenseShareLabel(row, groups))}</small></summary><fieldset class="quick-expense-share"><legend class="sr-only">Who shares this expense?</legend><p class="quick-expense-share-help">Tick who shares the cost. ${familyMode ? "A family counts as one share." : "Each person counts as one share."} The payer can be left unticked.</p><div class="quick-expense-share-options">${groups.map((group, index) => `<label><input type="checkbox" name="sharedUnit" value="${index}" ${all || group.some((name) => selected.includes(name.toLowerCase())) ? "checked" : ""}><span>${avatarSlot({ name: group[0] })}<b>${esc(group.length > 1 ? `${group[0]} family` : group[0])}</b>${group.length > 1 ? `<small>${group.map(esc).join(" + ")}</small>` : ""}</span></label>`).join("")}</div><div class="quick-expense-share-preview" role="status" aria-live="polite"></div></fieldset></details>`;
  }

  function quickExpenseShareLabel(row, groups = quickExpenseShareGroups()) {
    const selected = String(row?.sharedBy || "").split("|").map(name => name.trim().toLowerCase()).filter(Boolean);
    const chosen = selected.length ? groups.filter(group => group.some(name => selected.includes(name.toLowerCase()))) : groups;
    if (chosen.length === groups.length) return `All shares (${groups.length})`;
    if (!chosen.length) return "Review shares";
    const names = chosen.map(group => group[0]);
    return names.join(" + ") + (chosen.length === 1 ? " only" : "");
  }

  function updateQuickExpenseSharePreview(form) {
    prepareFamilyExpense(form, quickExpenseEditId ? quickExpenseInfo.recent?.find(row => String(row.id) === String(quickExpenseEditId)) || {} : {}, {trip:quickExpenseInfo?.trip,groups:quickExpenseShareGroups(),settings:familyRules(quickExpenseInfo?.trip)});
    return updateExpenseSharePreview(form, quickExpenseShareGroups(), Object.prototype.hasOwnProperty.call(quickExpenseInfo?.trip || {}, "splitMembers"));
  }

  function updateExpenseSharePreview(form, groups = shareUnits(), familyKnown = true) {
    const split = form.dataset.familyPrepared ? updateFamilyExpensePreview(form, groups) : null;
    const field = form.elements.amount;
    const amount = Number(field?.value || 0);
    const valid = amount > 0 && Number.isFinite(amount) && field.validity.valid;
    displayExpenseTotal(form,valid,amount);
    showBillShares(form,groups,split);
    const preview = form.querySelector(".quick-expense-share-preview"); if (!preview) return;
    const picked = new Set(new FormData(form).getAll("sharedUnit").map(Number));
    const shareLabel = form.querySelector(".quick-expense-share-disclosure>summary small");
    if (shareLabel && !form.dataset.familyPrepared) shareLabel.textContent = picked.size ? quickExpenseShareLabel({ sharedBy: groups.filter((_, index) => picked.has(index)).flat().join("|") }, groups) : "No shares selected";
    const chosen = groups.filter((_, index) => picked.has(index));
    const disclosure = form.querySelector(".quick-expense-share-disclosure");
    if (disclosure) {
      disclosure.dataset.sharingKind = chosen.length === groups.length ? "all" : chosen.length === 1 ? "one" : "some";
      disclosure.dataset.sharingKey = chosen.length === groups.length ? "all" : "set:" + groups.map((_, index) => index).filter(index => picked.has(index)).map(index => index < 26 ? String.fromCharCode(65 + index) : String(index + 1)).join("_");
    }
    if (!chosen.length) { preview.textContent = "Select at least one share before saving."; return; }
    const payer = String(form.elements.paidBy?.value || "").trim();
    const payerGroup = groups.find(g => g.some(name => name.toLowerCase() === payer.toLowerCase()));
    const credit = !payer || !familyKnown ? "" : `${esc(payer)} pays this bill. ${chosen.includes(payerGroup) ? (payerGroup.length > 1 ? "Their family shares the cost." : "They also share the cost.") : "They have no share of this bill."}`;
    const excluded = groups.filter((_, index) => !picked.has(index)).map((group) => group.length > 1 ? `${group[0]} family` : group[0]);
    preview.innerHTML = `<b>${chosen.length} of ${groups.length} shares selected</b>${credit ? `<small>${credit}</small>` : ""}${excluded.length ? `<small>Excluded from this bill · ${excluded.map(esc).join(", ")}</small>` : ""}${familyKnown ? "" : "<small>Family selections are checked when the bill is saved.</small>"}`;

  }

  function prepareExpenseSharing(form, record = {}) {
    if (!form || form.dataset.sharingPrepared === "true") return;
    enhanceExpenseEntry(form);
    const groups = shareUnits();
    if (!groups.length) {
      form.elements.amount?.addEventListener("input", () => updateExpenseSharePreview(form, groups));
      return;
    }
    if (!form.querySelector(".quick-expense-share-disclosure")) {
      const payer = form.elements.paidBy?.closest("label");
      const anchor = form.querySelector("[data-receipt-capture], .form-actions, .mt-x-actions, .quick-expense-save");
      if (payer) (payer.closest(".form-row") || payer).insertAdjacentHTML("afterend", quickExpenseShareFields(record, groups));
      else if (anchor) anchor.insertAdjacentHTML("beforebegin", quickExpenseShareFields(record, groups));
      else form.insertAdjacentHTML("beforeend", quickExpenseShareFields(record, groups));
    }
    form.dataset.sharingPrepared = "true";
    form.dataset.shareGroups = JSON.stringify(groups);
    form.classList.add("expense-entry-form");
    const actions = form.querySelector(".form-actions, .mt-x-actions");
    if (actions && !form.querySelector(".entry-paid-view")) actions.insertAdjacentHTML("beforebegin", renderExpensePaidView(state.data.expenses));
    form.addEventListener("change", () => updateExpenseSharePreview(form, groups));
    form.addEventListener("input", event => {
      if (["amount","foreignAmount","fxRate","label"].includes(event.target.name) || /^family(Exact|Extra)_/.test(event.target.name)) updateExpenseSharePreview(form, groups);
    });
    prepareFamilyExpense(form, record);
    updateExpenseSharePreview(form, groups);
  }

  function expenseSharedByFromForm(form, groups = shareUnits()) {
    if (!form.querySelector('[name="sharedUnit"]')) return null;
    const chosen = new Set(new FormData(form).getAll("sharedUnit").map(Number).filter(index => Number.isInteger(index) && index >= 0 && index < groups.length));
    if (form.dataset?.shareGroups && form.dataset.shareGroups !== JSON.stringify(groups)) throw new Error("Family settings changed. Reopen this bill and check the shares.");
    if (!chosen.size) {
      const section = form.querySelector(".quick-expense-share-disclosure");
      if (section?.tagName === "DETAILS") { section.open = true; section.querySelector("input")?.focus(); }
      throw new Error("Choose at least one family or traveller to share the expense.");
    }
    return chosen.size === groups.length ? "" : groups.filter((_, index) => chosen.has(index)).flat().join("|");
  }

  function quickExpensePayerField(row) {
    if (!quickExpenseInfo?.pass?.allowAnyPayer && !quickExpenseInfo?.pass?.tripWide) return "";
    const payers = [...new Set((quickExpenseInfo.members || []).filter(Boolean))];
    const selected = row?.paidBy || (quickExpenseInfo?.pass?.tripWide ? "" : quickExpenseInfo.traveller?.name) || payers[0] || "";
    return `<label class="quick-expense-payer">Paid by<select name="paidBy" required>${payers.map((name) => `<option value="${esc(name)}" ${name === selected ? "selected" : ""}>${esc(name)}</option>`).join("")}</select><small>Choose the traveller who actually made this payment.</small></label>`;
  }

  function quickExpenseEnteredByField(row) {
    if (!quickExpenseInfo?.pass?.tripWide) return "";
    const members = [...new Set((quickExpenseInfo.members || []).filter(Boolean))], selected = row?.enteredBy || "";
    return `<label class="quick-expense-entered-by">Entered by <small>(optional audit name)</small><select name="enteredBy"><option value="">Not specified</option>${members.map((name) => `<option value="${esc(name)}" ${name === selected ? "selected" : ""}>${esc(name)}</option>`).join("")}</select><small>This name is declared by the link user and is not login-verified.</small></label>`;
  }

  function quickExpenseInstallCard(info) {
    if (quickExpenseStandalone) {
      if (standaloneDisplayMode()) return "";
      return `<section class="quick-expense-install-card ready"><i><img src="quick-expense-icon.svg" alt="MyTrip icon with a rupee badge" width="52" height="52"></i><div><small>SEPARATE QUICK EXPENSE APP</small><h2>Install the ₹ Quick Expense app</h2><p>Keep MyTrip for the full dashboard. This separate app opens <b>${esc(info.trip.name)}</b> without account sign-in.</p></div><span class="quick-expense-install-actions"><button type="button" data-quick-install>Install Quick Expense app</button><button type="button" class="secondary" data-quick-forget>Forget this app’s trip link</button></span>${quickExpenseInstallHelp ? `<div class="quick-expense-install-help"><b>Install from the separate app address</b><span>In Chrome, tap <b>⋮ → Install and create shortcut / Add to Home screen → Install</b>. Confirm the name <b>Quick Expense</b> and its small <b>₹ badge</b>.</span><span>Do not install from the nested MyTrip/quick-expense page. Android must confirm installation. A Create shortcut option creates a shortcut, not a second installed app.</span></div>` : ""}</section>`;
    }
    const saved = readQuickExpenseShortcut(), current = Boolean(saved && saved.token === quickExpenseToken);
    const help = quickExpenseInstallHelp || new URLSearchParams(location.search).get("icon-help") === "1" ? `<div class="quick-expense-install-help"><b>Add your second icon from Chrome</b><span>Tap Chrome <b>⋮ → Install and create shortcut / Add to Home screen → Create shortcut</b>. Name it <b>Quick Expense</b> and tap <b>Add</b>.</span><span>Keep your existing <b>MyTrip</b> app. The new <b>₹ Quick Expense</b> icon opens this form without account login.</span><small>A saved trip link or an app-style window does not confirm that Android added an icon. The website cannot inspect your Home screen. On iPhone, use Safari → Share → Add to Home Screen.</small></div>` : "";
    return `<section class="quick-expense-install-card${current ? " ready" : ""}"><i><img src="quick-expense-icon.svg" alt="" width="52" height="52"></i><div><small>SECOND HOME-SCREEN ICON · NO LOGIN</small><h2>Install the separate Quick Expense app</h2><p>${current ? `Trip link saved for <b>${esc(info.trip.name)}</b>. Saving the link does not add an Android icon.` : "Keep MyTrip for account sign-in. Add a separate ₹ icon for this expense form."}</p></div><span class="quick-expense-install-actions"><button type="button" data-quick-install>Install Quick Expense</button>${current ? `<button type="button" class="secondary" data-quick-forget>Forget saved trip link</button>` : ""}</span>${help}</section>`;
  }

  function useQuickExpenseBranding(tripName) {
    const icon = document.querySelector('link[rel="icon"]');
    const touch = document.querySelector('link[rel="apple-touch-icon"]');
    if (icon) { icon.href = "quick-expense-icon.svg"; icon.type = "image/svg+xml"; }
    if (touch) touch.href = "quick-expense-icon-192.png";
    document.title = `${String(tripName || "Trip")} · Quick Expense · MyTrip`;
  }

  async function installQuickExpenseOnPhone() {
    if (!saveQuickExpenseShortcut()) return toast("This secure link could not be saved on this phone", true);
    if (quickExpenseStandalone) {
      const prompt = deferredQuickExpenseInstallPrompt;
      if (!prompt) { quickExpenseInstallHelp = true; renderQuickExpensePublic(); return toast("Use Chrome’s menu to install Quick Expense from this separate app address."); }
      deferredQuickExpenseInstallPrompt = null;
      try {
        await prompt.prompt(); const choice = await prompt.userChoice;
        quickExpenseInstallHelp = choice.outcome !== "accepted"; renderQuickExpensePublic();
        return toast(choice.outcome === "accepted" ? "Installation requested. Wait for Android to confirm the ₹ Quick Expense app." : "Installation cancelled. You can try again from Chrome’s menu.");
      } catch { quickExpenseInstallHelp = true; renderQuickExpensePublic(); return toast("Use Chrome’s menu to install Quick Expense."); }
    }
    /* Quick Expense is a separate installable PWA with its own manifest id and
       start URL. Using the main MyTrip manifest here made Android reopen the
       account-login page instead of the saved no-login expense form. */
    const installer = new URL(quickExpensePublicLink(quickExpenseToken));
    installer.searchParams.set("icon-help", "1");
    if (apiUrlReady()) installer.searchParams.set("api", apiUrl);
    installer.hash = "qe=" + encodeURIComponent(quickExpenseToken);
    location.href = installer.href;
  }

  addEventListener("appinstalled", () => {
    deferredQuickExpenseInstallPrompt = null;
    if (!quickExpenseToken) return;
    saveQuickExpenseShortcut(); quickExpenseInstallHelp = false;
    if (quickExpenseInfo) renderQuickExpensePublic();
    toast("Quick Expense installed · future openings require no login");
  });
  addEventListener("mytrip-install-ready", () => { if (quickExpenseInfo) renderQuickExpensePublic(); });

  function renderQuickExpensePublic() {
    const slot = $("#quickExpenseContent"); if (!slot || !quickExpenseInfo) return;
    const info = quickExpenseInfo, tripWide = Boolean(info.pass?.tripWide), current = quickExpenseEditId ? (info.recent || []).find((item) => String(item.id) === String(quickExpenseEditId)) : null;
    const categories = [...new Set([...(info.categories || []), "Food", "Stay", "Cab / fuel / toll", "Train", "Flight", "Train / flight", "Travel", "Local travel", "Activities", "Shopping", "Other"])];
    const historyLabel = Number(info.pass?.recentLimit) === 0 ? "All entries from this link" : `Latest ${Number(info.pass?.recentLimit || 5)} entries from this link`;
    const editPolicy = info.pass?.allowEdit ? `Correction allowed for ${Number(info.pass.editMinutes || 0)} minutes after saving` : "Past entries are view only";
    const recent = (info.recent || []).map((item) => {
      const enteredBy = tripWide ? ` · Entered by ${item.enteredBy && item.enteredBy !== "Trip-wide quick link" ? `${esc(item.enteredBy)} (declared)` : "not specified"}` : "";
      return `<article class="quick-expense-recent-row expense-compact-card${item.queued ? " queued" : ""}">${renderCompactExpenseContent(item, { quick: true, payer: info.traveller.name, enteredBy })}<span class="expense-card-actions">${item.canEdit && !item.queued ? `<button type="button" data-quick-edit="${esc(item.id)}">Edit</button><button type="button" class="delete" data-quick-delete="${esc(item.id)}">Delete</button>` : `<em>${item.queued ? "Waiting to sync" : "Saved"}</em>`}</span></article>`;
    }).join("");
    const linkIdentity = tripWide ? `<div><small>TRIP-WIDE SHARED LINK</small><b>Any trip member may enter</b><em>Choose Paid by for every expense</em></div>` : `<div><small>LINK OWNER / AUDIT TRAIL</small><b>${esc(info.traveller.name)}</b><em>${esc(info.traveller.travellerId)}</em></div>`;
    const formStatus = current ? `<button type="button" data-quick-cancel-edit>Cancel edit</button>` : tripWide ? `<em>No login · choose <b>Paid by</b></em>` : info.pass.allowAnyPayer ? `<em>Choose <b>Paid by</b> below</em>` : `<em>Paid by <b>${esc(info.traveller.name)}</b></em>`;
    const securityText = tripWide ? "This trip-wide link can record an expense paid by any assigned traveller. Entered by is optional and self-declared, not login-verified." : info.pass.allowAnyPayer ? "Anyone holding this link can choose any assigned traveller as Paid by." : `This link records expenses only for ${esc(info.traveller.name)}.`;
    slot.innerHTML = `<section class="quick-expense-shell"><div class="quick-expense-hero"><span>⚡ TRAVEL MODE · NO SIGN-IN</span><h1>${esc(info.trip.name)}</h1><p>${esc(info.trip.destination || "")}${info.trip.startDate ? ` · ${displayDate(info.trip.startDate, { day: "numeric", month: "short" })}–${displayDate(info.trip.endDate, { day: "numeric", month: "short", year: "numeric" })}` : ""}</p></div><form class="quick-expense-form expense-entry-form" id="quickExpenseForm"><header><span><small>${current ? "CORRECT RECENT ENTRY" : "ADD TO TRIP REGISTER"}</small><h2>${current ? "Edit expense" : "Quick expense"}</h2></span>${formStatus}</header><label class="quick-expense-amount"><span>${esc(info.trip.currency === "INR" ? "₹" : info.trip.currency || "₹")}</span><input name="amount" type="number" inputmode="decimal" min="0.01" step="0.01" value="${esc(current?.amount || "")}" placeholder="0" aria-label="Expense amount" required autofocus></label><label>What was it for?<input name="label" maxlength="180" value="${esc(current?.label || "")}" placeholder="e.g. Lunch, taxi, tickets" required></label>${quickExpensePayerField(current)}${quickExpenseEnteredByField(current)}<div class="quick-expense-two"><label>Category<select name="category">${categories.map((category) => `<option ${category === current?.category ? "selected" : ""}>${esc(category)}</option>`).join("")}</select></label><label>Date<input name="date" type="date" value="${esc(current?.date || quickExpenseDateDefault(info))}" required></label></div><label>Note <small>(optional)</small><textarea name="notes" rows="2" maxlength="1000" placeholder="Any useful detail">${esc(current?.notes || "")}</textarea></label>${quickExpenseShareFields(current)}${renderSharingGuide(quickExpenseShareGroups())}${receiptCaptureField(current?.receiptUrl || "")}<div class="quick-public-actions"><button class="quick-expense-save" type="submit">${current ? "Save correction" : "Save expense"}</button><button class="quick-expense-save-again" name="saveAgain" value="1" type="submit">${current ? "Save and finish" : "Save & add another"}</button></div><p class="quick-expense-security">🔒 ${securityText} It cannot open the trip dashboard or reveal passwords. Keep it within the trip group.</p></form>${expenseViewShortcuts(true)}<aside class="quick-expense-side">${renderQuickExpensePaidView(info)}<section class="quick-expense-recent"><header><div><span>${esc(historyLabel.toUpperCase())}</span><h2>Past recorded expenses</h2></div><button type="button" data-quick-refresh>↻ Refresh</button></header><div>${recent || `<p class="quick-expense-empty">No expense has been added through this link yet.</p>`}</div><small class="quick-expense-window">${esc(editPolicy)} · ${info.pass.expiresAt ? `Link expires ${displayDate(info.pass.expiresAt)}` : "Link remains valid until the Administrator disables it"}</small></section></aside><details class="quick-expense-link-info"><summary>Link details${quickExpenseStandalone ? "" : " & home-screen help"}</summary>${linkIdentity}${quickExpenseStandalone ? '<button type="button" data-quick-forget>Forget saved trip link</button>' : quickExpenseInstallCard(info)}</details></section>`;
    const dateInput = slot.querySelector('input[name="date"]');
    if (dateInput) { dateInput.min = String(info.trip.startDate || "").slice(0, 10); dateInput.max = String(info.trip.endDate || "").slice(0, 10); }
    const quickForm = slot.querySelector("#quickExpenseForm");
    if (quickForm) {
      enhanceExpenseEntry(quickForm);
      quickForm.addEventListener("change", updateQuickExpenseSharePreview.bind(null, quickForm));
      quickForm.elements.amount?.addEventListener("input", () => updateQuickExpenseSharePreview(quickForm));
      updateQuickExpenseSharePreview(quickForm);
      setupBillChoices(quickForm,true);
      watchExpenseDraft(quickForm);
    }
    slot.querySelectorAll(".quick-expense-recent-row").forEach((element, index) => {
      const item = (info.recent || [])[index]; if (!item?.receiptUrl) return;
      const actions = document.createElement("span"); actions.className = "quick-receipt-tools";
      const link = document.createElement("a"); link.href = item.receiptUrl; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "View bill";
      const scan = document.createElement("button"); scan.type = "button"; scan.dataset.quickReceiptScan = item.id; scan.textContent = "Scan text";
      actions.append(link, scan); element.appendChild(actions);
    });
  }

  async function refreshQuickExpensePublic(showNotice = false) {
    if (!quickExpenseToken) return;
    const hasDraft = () => expenseDraftActive(document.getElementById("quickExpenseForm"));
    if (hasDraft()) { if (showNotice) toast("Save or finish your expense before refreshing."); return; }
    const token = quickExpenseToken;
    try {
      const refreshed = await api("getQuickExpenseInfo", { quickToken: token });
      if (token !== quickExpenseToken || hasDraft()) return;
      quickExpenseInfo = refreshed;
      const pending = readOfflineQueue().filter(item => item.action === "quickAddExpense" && item.payload.quickToken === quickExpenseToken).map(item => ({ ...item.payload.record, queued: true, canEdit: false, createdAt: new Date(item.at).toISOString() }));
      const ids = new Set((quickExpenseInfo.recent || []).map(item => item.id)); quickExpenseInfo.recent = pending.filter(item => !ids.has(item.id)).concat(quickExpenseInfo.recent || []);
      quickExpenseEditId = ""; renderQuickExpensePublic(); if (showNotice) toast("Expense list refreshed");
    }
    catch (error) { if (token !== quickExpenseToken || hasDraft()) return; quickExpenseInfo = null; const slot = $("#quickExpenseContent"); if (slot) slot.innerHTML = `<div class="quick-expense-error"><i>!</i><h1>This quick link cannot be used</h1><p>${esc(error.message)}</p><span><a href="./?account=1">Open MyTrip sign in</a>${readQuickExpenseShortcut()?.token === quickExpenseToken ? `<button type="button" data-quick-forget>Forget this shortcut</button>` : ""}</span></div>`; }
  }

  async function openQuickExpenseMode(token) {
    quickExpenseToken = String(token || "").trim();
    $("#accessScreen").classList.add("hidden"); $("#accountHub").classList.add("hidden"); $("#dashboard").classList.add("hidden");
    $("#quickExpenseScreen").classList.remove("hidden"); document.body.classList.add("quick-expense-mode");
    if (!/^[A-Za-z0-9_-]{32,180}$/.test(quickExpenseToken)) {
      $("#quickExpenseContent").innerHTML = `<div class="quick-expense-error"><i>⚡</i><h1>Link your Quick Expense icon</h1><p>No trip link is saved in this browser profile. Paste the no-login expense link supplied by your Administrator.</p><form id="restoreQuickExpenseLink" class="modal-form"><label>Quick Expense link<input name="link" type="url" required placeholder="Paste your secure trip link"></label><button type="submit">Open expense form · no login</button></form><a href="./?account=1">Account sign in</a></div>`;
      $("#restoreQuickExpenseLink").addEventListener("submit", event => { event.preventDefault(); try { const link = new URL(new FormData(event.currentTarget).get("link")); const savedToken = new URLSearchParams(link.hash.replace(/^#/, "")).get("qe") || ""; if (!/^[A-Za-z0-9_-]{32,180}$/.test(savedToken)) throw new Error("Paste the complete Quick Expense link, including its secure ending."); quickExpenseToken = savedToken; saveQuickExpenseShortcut(); openQuickExpenseMode(savedToken); } catch (error) { toast(error.message, true); } });
      return;
    }
    try { await ensureCurrentBackend(); await refreshQuickExpensePublic(); if (quickExpenseInfo) { useQuickExpenseBranding(quickExpenseInfo.trip?.name); if (quickExpenseStandalone) saveQuickExpenseShortcut(); } }
    catch (error) { const slot = $("#quickExpenseContent"); slot.innerHTML = `<div class="quick-expense-error"><i>!</i><h1>Quick expense is unavailable</h1><p>${esc(error.message)}</p><a href="./">Open MyTrip sign in</a></div>`; }
  }

  $("#quickExpenseScreen").addEventListener("click", async (event) => {
    if (event.target.closest("[data-quick-install]")) return installQuickExpenseOnPhone();
    if (event.target.closest("[data-quick-forget]")) {
      if (!confirm("Forget the trip link saved in this browser? Home-screen icons are not removed and the Administrator's shared link remains active.")) return;
      clearQuickExpenseShortcut(); quickExpenseInstallHelp = false;
      if (!quickExpenseInfo) { location.href = "./?account=1"; return; }
      renderQuickExpensePublic();
      return toast("Saved trip link forgotten in this browser");
    }
    const edit = event.target.closest("[data-quick-edit]");
    if (edit) { quickExpenseEditId = edit.dataset.quickEdit; renderQuickExpensePublic(); scrollTo({ top: 0, behavior: "smooth" }); return; }
    if (event.target.closest("[data-quick-cancel-edit]")) { quickExpenseEditId = ""; renderQuickExpensePublic(); return; }
    if (event.target.closest("[data-quick-refresh]")) return refreshQuickExpensePublic(true);
    const del = event.target.closest("[data-quick-delete]");
    if (del) {
      const item = (quickExpenseInfo.recent || []).find((row) => String(row.id) === String(del.dataset.quickDelete));
      if (!item || !confirm(`Delete ${item.label} for ${money.format(item.amount)}?`)) return;
      try { del.disabled = true; await api("quickDeleteExpense", { quickToken: quickExpenseToken, id: item.id }); quickExpenseInfo.recent = quickExpenseInfo.recent.filter((row) => String(row.id) !== String(item.id)); renderQuickExpensePublic(); toast("Expense deleted from the trip register"); } catch (error) { del.disabled = false; toast(error.message, true); }
    }
  });

  $("#quickExpenseScreen").addEventListener("submit", async (event) => {
    if (event.target.id !== "quickExpenseForm") return;
    event.preventDefault(); const form = event.target, submitter = event.submitter, buttons = $$('button[type="submit"]', form);
    if (form.dataset.saving === "1") return;
    const values = new FormData(form), groups = quickExpenseShareGroups(), picked = new Set(values.getAll("sharedUnit").map(Number));
    const selected = groups.filter((_, index) => picked.has(index)).flat();
    if (groups.length && !picked.size) { buttons.forEach((button) => button.disabled = false); return toast("Choose at least one family or traveller to share this expense", true); }
    const record = { id: quickExpenseEditId || uid(), amount: Number(values.get("amount")), label: String(values.get("label") || "").trim(), category: String(values.get("category") || "Other"), date: String(values.get("date") || ""), notes: String(values.get("notes") || "").trim(), paidBy: String(values.get("paidBy") || (quickExpenseInfo.pass?.tripWide ? "" : quickExpenseInfo.traveller.name) || "").trim(), enteredBy: String(values.get("enteredBy") || "").trim(), sharedBy: picked.size === groups.length ? "" : selected.join("|") };
    try { applyFamilyExpense(form, record, groups); } catch (error) { return toast(error.message, true); }
    if (!quickExpenseEditId) record.id = expenseAttemptId(form, record);
    const receipt = receiptFileByForm.get(form) || null;
    form.dataset.saving = "1"; buttons.forEach(button => button.disabled = true);
    try {
      const result = await api(quickExpenseEditId ? "quickUpdateExpense" : "quickAddExpense", { quickToken: quickExpenseToken, ...(quickExpenseEditId ? { id: quickExpenseEditId } : {}), record });
      let saved = result.expense || { ...record, createdAt: new Date().toISOString(), canEdit: true, queued: Boolean(result.queued) };
      if (receipt && !result.queued) {
        try { const prepared = await prepareReceiptPhoto(receipt); const upload = await api("quickUploadExpenseReceipt", { quickToken: quickExpenseToken, id: saved.id, file: await readPhotoFile(prepared) }); saved.receiptUrl = upload.receiptUrl || ""; }
        catch (photoError) { toast(`Expense saved, but receipt failed: ${photoError.message}`, true); }
      }
      const existing = (quickExpenseInfo.recent || []).findIndex((item) => String(item.id) === String(saved.id));
      if (existing >= 0) quickExpenseInfo.recent[existing] = saved; else quickExpenseInfo.recent.unshift(saved);
      const historyLimit = Number(quickExpenseInfo.pass?.recentLimit || 0);
      if (historyLimit > 0) quickExpenseInfo.recent = quickExpenseInfo.recent.slice(0, historyLimit);
      clearReceiptSelection(form); quickExpenseEditId = ""; renderQuickExpensePublic();
      toast(result.queued ? "Saved on this phone · will sync when online" : "Expense saved in the trip register");
      if (submitter && submitter.name === "saveAgain") setTimeout(() => $("#quickExpenseForm input[name=amount]")?.focus(), 50);
    } catch (error) { toast(error.message, true); }
    finally { if (form.isConnected) { delete form.dataset.saving; buttons.forEach((button) => button.disabled = false); } }
  });

  const inviteQuery = new URLSearchParams(location.search);
  const invitedApi = inviteQuery.get("api"), savedQuickExpenseShortcut = readQuickExpenseShortcut();
  const accountLoginRequested = inviteQuery.get("account") === "1";
  const quickExpenseHomeLaunch = quickExpenseStandalone || inviteQuery.get("quick-expense-home") === "1";
  if (!validApiUrl(config.API_URL) && validApiUrl(invitedApi)) { apiUrl = invitedApi; saveStoredApiUrl(apiUrl); }
  else if (!validApiUrl(config.API_URL) && !validApiUrl(apiUrl) && savedQuickExpenseShortcut && validApiUrl(savedQuickExpenseShortcut.apiUrl)) { apiUrl = savedQuickExpenseShortcut.apiUrl; saveStoredApiUrl(apiUrl); }
  updateBackendStatus();
  updateConnectionStatus();
  updateHeaderDateTime();
  setInterval(() => { if (!document.hidden) updateHeaderDateTime(); }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) updateHeaderDateTime(); });
  restoreSavedAccountLogin();
  const quickExpenseMode = quickExpenseStandalone || inviteQuery.get("quick-expense") === "1" || (!accountLoginRequested && quickExpenseHomeLaunch);
  const quickExpenseHashToken = new URLSearchParams(location.hash.replace(/^#/, "")).get("qe") || (quickExpenseMode && savedQuickExpenseShortcut ? savedQuickExpenseShortcut.token : "");
  if (quickExpenseMode && !quickExpenseStandalone && !/\/quick-expense\/(?:index\.html)?$/.test(location.pathname)) {
    // Legacy links used the main MyTrip page/manifest. Move only no-login
    // expense launches to their dedicated page, preserving the private hash.
    const direct = new URL(quickExpensePublicLink(quickExpenseHashToken));
    if (inviteQuery.get("icon-help") === "1") direct.searchParams.set("icon-help", "1");
    location.replace(direct.href);
  } else if (quickExpenseMode) setTimeout(() => openQuickExpenseMode(quickExpenseHashToken), 0);
  else if (!inviteQuery.get("join") && !inviteQuery.get("trip")) setTimeout(() => { resumeSession(); }, 0);
  if (!quickExpenseMode && inviteQuery.get("join")) setTimeout(() => showJoinByInvite(inviteQuery.get("join")), 700);
  const scheduleBackgroundTask = (task) => {
    const run = () => "requestIdleCallback" in window ? requestIdleCallback(task, { timeout: 1500 }) : setTimeout(task, 40);
    if (document.readyState === "complete") run();
    else window.addEventListener("load", run, {once:true});
  };
  // Login/trip responses report the backend version. Do not cold-start Apps Script with an extra ping before sign-in.
  /* Self-healing update: registers the worker, forces an update check, and
     reloads once when a newer build takes control — so a phone can never keep
     running an old cached app.js. */
  if ("serviceWorker" in navigator && location.protocol === "https:") scheduleBackgroundTask(async () => {
    try {
      const alreadyControlled = Boolean(navigator.serviceWorker.controller);
      const registration = await navigator.serviceWorker.register("./sw.js", { scope: "./", updateViaCache: "none" });
      registration.update().catch(() => {});
      const reloadKey = "mytrip_sw_reloaded_" + frontendVersion;
      navigator.serviceWorker.addEventListener("controllerchange", async () => {
        // First installation already displays this release; claiming it must not restart the app.
        if (!alreadyControlled) return;
        const controller = navigator.serviceWorker.controller;
        if (controller && typeof MessageChannel !== "undefined") {
          const version = await new Promise(resolve => {
            const channel = new MessageChannel();
            const timeout = setTimeout(() => { channel.port1.close(); resolve(""); }, 1500);
            channel.port1.onmessage = event => { clearTimeout(timeout); channel.port1.close(); resolve(event.data?.version || ""); };
            controller.postMessage({ type: "MYTRIP_RELEASE" }, [channel.port2]);
          });
          if (version === frontendVersion) return;
        }
        // Never replace an open editor or an unfinished quick-expense form.
        if (!$("#modal").classList.contains("hidden") || document.querySelector("[data-expense-row-form], [data-plan-row-form]") || expenseDraftActive(document.getElementById("quickExpenseForm")) || activeRequests > 0) {
          toast("Update ready · finish your entry, then reopen MyTrip."); return;
        }
        try { if (sessionStorage.getItem(reloadKey)) return; sessionStorage.setItem(reloadKey, "1"); } catch {}
        location.reload();
      });
      setInterval(() => registration.update().catch(() => {}), 15 * 60 * 1000);
    } catch {}
  });
  const invitedTrip = inviteQuery.get("trip"); if (invitedTrip) { $("#joinTripId").value = invitedTrip.toUpperCase(); const sharedAccess = $("#sharedTripAccess"); if (sharedAccess) sharedAccess.open = true; }
  /** Print size, wrap, page layout and alignment — shared by every printable view. */
  function printOptionsMenu(extra = "", summary = "▤ Print options", primary = "") {
    return `<details class="plan-print-menu"${state.printMenuOpen ? " open" : ""}><summary class="plan-tool">${summary}</summary><div class="plan-print-panel">${primary}<label class="plan-print-line"><span>Text size</span><span class="plan-width-control"><button type="button" data-print-width="-1" aria-label="Smaller">−</button><b>${printPlanScale()}pt</b><button type="button" data-print-width="1" aria-label="Larger">＋</button></span></label><label class="plan-print-line"><span>Wrap long text</span><button type="button" class="plan-switch${printPlanWrap() ? " on" : ""}" data-print-wrap aria-pressed="${printPlanWrap()}">${printPlanWrap() ? "On" : "Off"}</button></label><label class="plan-print-line"><span>Page layout</span><span class="plan-seg">${[["portrait", "▯ Portrait"], ["landscape", "▭ Landscape"]].map(([value, label]) => `<button type="button" data-print-layout="${value}" class="${printPlanLayout() === value ? "on" : ""}">${label}</button>`).join("")}</span></label><label class="plan-print-line"><span>Alignment</span><span class="plan-seg">${[["left", "⇤ Left"], ["center", "⇔ Centre"], ["right", "⇥ Right"]].map(([value, label]) => `<button type="button" data-print-align="${value}" class="${printPlanAlign() === value ? "on" : ""}" title="Align ${value}">${label}</button>`).join("")}</span></label>${extra}<button type="button" class="plan-tool" data-close-print-menu>Done</button></div></details>`;
  }

  /* Itinerary opens in the full table by default. Users can switch to
     compact cards; that explicit preference is remembered per browser. */
  const planViewKey = "mytrip_plan_view_v1";
  function planWideView() { try { return localStorage.getItem(planViewKey) === "table"; } catch { return false; } }
  function togglePlanView() {
    try { localStorage.setItem(planViewKey, planWideView() ? "cards" : "table"); } catch {}
    render();
  }

  function renderPlanRowEditor(item, isNew = false) {
    const category = planCategories.includes(item.category) ? item.category : "";
    const status = planStatuses.includes(item.status) ? item.status : (isNew ? "To book" : "");
    return `<form class="plan-row plan-row-editing${isNew ? " plan-row-new" : ""}" data-plan-row-form="${esc(item.id)}"${isNew ? ' data-plan-row-new="true"' : ""}>${isNew ? `<span class="plan-new-flag">NEW ROW</span>` : ""}<label><small>DAY</small><input name="date" type="date" value="${esc(item.date)}" required></label><label><small>TIME</small><input name="time" type="time" value="${esc(item.time || "")}"></label><label><small>ITINERARY</small><input name="title" maxlength="180" value="${esc(item.title)}" placeholder="What happens" required></label><label><small>PLACE</small><input name="place" maxlength="180" value="${esc(item.place || "")}" placeholder="Where"></label><label><small>REMARK</small><input name="notes" maxlength="500" value="${esc(item.notes || "")}" placeholder="Booking detail, who arranges, what to carry"></label><input type="hidden" name="category" value="${esc(category)}"><input type="hidden" name="status" value="${esc(status)}"><input type="hidden" name="bookingRef" value="${esc(item.bookingRef || "")}"><input type="hidden" name="cost" value="${esc(item.cost || "")}"><span class="plan-row-actions editing"><button class="save" type="submit">Save row</button><button type="button" data-cancel-plan-row>Cancel</button>${!isNew && isAdmin() ? `<button type="button" class="delete" data-row-delete-plan="${esc(item.id)}">Delete</button>` : ""}</span></form>`;
  }

  async function savePlanRow(event) {
    event.preventDefault();
    const form = event.target.closest("[data-plan-row-form]");
    if (!form) return;
    const id = form.dataset.planRowForm;
    const update = Object.fromEntries(new FormData(form).entries());
    update.cost = Number(update.cost) > 0 ? Number(update.cost) : "";
    const submit = form.querySelector('button[type="submit"]');
    const isNew = form.dataset.planRowNew === "true";

    if (isNew) {
      if (!canAdd("plan")) return toast("Adding itinerary rows is not allowed for this account", true);
      const record = { id: uid(), ...update, sortOrder: nextPlanSortOrder(update.date), createdBy: state.currentUser };
      submit.disabled = true; submit.textContent = "Saving…";
      try {
        if (!state.demoMode) await api("addPlan", authPayload({ record }));
        state.data.itinerary.push(record);
        state.planAddDate = record.date;
        render(); hydrateShell(); updatePrintArea(); toast("Itinerary row added for everyone");
      } catch (error) { submit.disabled = false; submit.textContent = "Save row"; toast(error.message, true); }
      return;
    }

    const item = state.data.itinerary.find((row) => String(row.id) === String(id));
    if (!item || !canEditRecords("Itinerary")) return toast("Itinerary editing is not allowed for this account", true);
    submit.disabled = true; submit.textContent = "Saving…";
    try {
      if (!state.demoMode) await api("updateRecord", authPayload({ sheet: "Itinerary", id, record: update }));
      Object.assign(item, update); state.planRowEditId = ""; render(); hydrateShell(); updatePrintArea(); toast("Itinerary row saved to Google Sheet");
    } catch (error) { submit.disabled = false; submit.textContent = "Save row"; toast(error.message, true); }
  }

  /** New rows land at the end of their day; duplicates sit right after their source. */
  function nextPlanSortOrder(date) {
    const dayRows = state.data.itinerary.filter((row) => row.date === date);
    return dayRows.length ? Math.max(...dayRows.map((row) => Number(row.sortOrder || 0))) + 10 : 10;
  }

  /** The tick in the ACTIONS column is the same "Done" status the printed box shows. */
  /** Swaps one row's markup in place — no full redraw, no scroll jump. */
  function patchPlanRow(id) {
    const element = $(`[data-plan-row="${CSS.escape(String(id))}"]`);
    if (!element) { render(); return; }
    const all = sortedPlans();
    const item = all.find((row) => String(row.id) === String(id));
    if (!item) { render(); return; }
    const index = all.findIndex((row) => String(row.id) === String(id));
    const wrapper = document.createElement("div");
    wrapper.innerHTML = planRowMarkup(item, all[index - 1], all);
    const fresh = wrapper.firstElementChild;
    if (fresh) element.replaceWith(fresh);
    else render();
  }

  async function togglePlanDone(id) {
    const item = state.data.itinerary.find((row) => String(row.id) === String(id));
    if (!item || !canEditRecords("Itinerary")) return toast("Itinerary editing is not allowed for this account", true);
    const status = String(item.status || "") === "Done" ? "" : "Done";
    const previous = item.status || "";
    item.status = status;
    patchPlanRow(id);
    try { if (!state.demoMode) await api("updateRecord", authPayload({ sheet: "Itinerary", id, record: { status } })); updatePrintArea(); }
    catch (error) { item.status = previous; patchPlanRow(id); toast(error.message, true); }
  }

  /** Moves a row one step up or down inside its own day and saves the order. */
  async function movePlanRow(id, direction) {
    if (!canEditRecords("Itinerary")) return toast("Itinerary editing is not allowed for this account", true);
    const item = state.data.itinerary.find((row) => String(row.id) === String(id));
    if (!item) return;
    const dayRows = sortedPlans().filter((row) => row.date === item.date);
    const index = dayRows.findIndex((row) => String(row.id) === String(id));
    const target = index + direction;
    if (target < 0 || target >= dayRows.length) return;
    dayRows.splice(target, 0, dayRows.splice(index, 1)[0]);
    const changed = dayRows.map((row, position) => { row.sortOrder = (position + 1) * 10; return row; });
    render();
    if (await persistPlanOrder(changed)) { updatePrintArea(); toast("Row moved"); }
    else render();
  }

  async function duplicatePlanRow(id) {
    if (!canAdd("plan")) return toast("Adding itinerary rows is not allowed for this account", true);
    const source = state.data.itinerary.find((row) => String(row.id) === String(id));
    if (!source) return toast("Itinerary row not found", true);
    const record = { ...source, id: uid(), sortOrder: Number(source.sortOrder || 0) + 5, createdBy: state.currentUser };
    try {
      if (!state.demoMode) await api("addPlan", authPayload({ record }));
      state.data.itinerary.push(record); render(); hydrateShell(); updatePrintArea(); toast("Row duplicated");
    } catch (error) { toast(error.message, true); }
  }

  /** Saves the new running order after a drag, one row at a time. */
  async function persistPlanOrder(rows) {
    if (state.demoMode || !rows.length) return true;
    try {
      await Promise.all(rows.map((row) => api("updateRecord", authPayload({ sheet: "Itinerary", id: row.id, record: { sortOrder: row.sortOrder } }))));
      return true;
    } catch (error) { toast(error.message, true); return false; }
  }

  /** Drag a row by its grip. Listeners live on the document so the pointer can
      leave the small grip without the drag dying. */
  function bindPlanRowDragging() {
    const table = $(".plan-table");
    if (!table || table.dataset.dragBound === "true") return;
    table.dataset.dragBound = "true";
    table.addEventListener("pointerdown", (event) => {
      const handle = event.target.closest("[data-plan-drag]");
      if (!handle) return;
      event.preventDefault();
      const row = handle.closest("[data-plan-row]");
      const date = row.dataset.planDate;
      const siblings = () => [...table.querySelectorAll(`[data-plan-row][data-plan-date="${date}"]`)];
      if (siblings().length < 2) return;
      row.classList.add("dragging");
      document.body.classList.add("plan-dragging");
      const move = (moveEvent) => {
        const target = siblings().find((candidate) => {
          if (candidate === row) return false;
          const box = candidate.getBoundingClientRect();
          return moveEvent.clientY >= box.top && moveEvent.clientY <= box.bottom;
        });
        if (!target) return;
        const box = target.getBoundingClientRect();
        const after = moveEvent.clientY > box.top + box.height / 2;
        target.parentNode.insertBefore(row, after ? target.nextSibling : target);
      };
      const finish = async () => {
        document.removeEventListener("pointermove", move);
        document.removeEventListener("pointerup", finish);
        document.removeEventListener("pointercancel", finish);
        row.classList.remove("dragging");
        document.body.classList.remove("plan-dragging");
        const changed = siblings().map((element, index) => {
          const record = state.data.itinerary.find((candidate) => String(candidate.id) === element.dataset.planRow);
          if (record) record.sortOrder = (index + 1) * 10;
          return record;
        }).filter(Boolean);
        render();
        if (await persistPlanOrder(changed)) { updatePrintArea(); toast("Day order saved"); }
      };
      document.addEventListener("pointermove", move);
      document.addEventListener("pointerup", finish);
      document.addEventListener("pointercancel", finish);
    });
  }
})();

;(()=>{const kill=()=>setTimeout(()=>{const i=document.getElementById("pullIndicator");if(i)i.remove();},350);document.addEventListener("touchend",kill,{passive:true});document.addEventListener("touchcancel",kill,{passive:true});window.addEventListener("pageshow",kill);})();

;(()=>{const sync=()=>{const d=document.documentElement.getAttribute("data-theme")==="dark";const m=document.querySelector('meta[name="color-scheme"]');if(m)m.content="only light";document.documentElement.style.colorScheme="only light";};sync();new MutationObserver(sync).observe(document.documentElement,{attributes:true,attributeFilter:["data-theme"]});})();

;(()=>{const MEDIA="img,video,canvas,iframe,picture,svg image";let q=0;
const scan=()=>{q=0;const dark=document.documentElement.getAttribute("data-theme")==="dark";
document.querySelectorAll("[data-mt-media]").forEach(e=>{if(!dark)e.removeAttribute("data-mt-media")});if(!dark)return;
const all=document.body.querySelectorAll("*");for(const e of all){if(e.closest(".leaflet-container")&&!e.classList.contains("leaflet-container"))continue;
let m=e.matches(MEDIA)||e.classList.contains("leaflet-container");
if(!m){const bg=getComputedStyle(e).backgroundImage;m=!!bg&&bg.includes("url(")&&!e.querySelector("h1,h2,h3,h4,p,button,a,input,textarea,select,label")&&(e.textContent||"").trim().length<30;}
if(m){if(e.parentElement&&e.parentElement.closest("[data-mt-media]"))e.removeAttribute("data-mt-media");else e.setAttribute("data-mt-media","");}
else if(e.hasAttribute("data-mt-media"))e.removeAttribute("data-mt-media");}};
const later=()=>{if(!q)q=requestAnimationFrame(()=>setTimeout(scan,60))};
new MutationObserver(ms=>{if(ms.every(m=>m.type==="attributes"&&m.attributeName==="data-mt-media"))return;later()}).observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:["style","class","src","data-theme"]});
document.addEventListener("DOMContentLoaded",scan);window.addEventListener("load",scan);later();})();

;(()=>{const idOf=(u)=>{u=String(u||"");const m=u.match(/[?&]id=([A-Za-z0-9_-]{10,})/)||u.match(/\/file\/d\/([A-Za-z0-9_-]{10,})/)||u.match(/googleusercontent\.com\/d\/([A-Za-z0-9_-]{10,})/);return m?m[1]:"";};
const chain=(id)=>["https://lh3.googleusercontent.com/d/"+id+"=w1600","https://drive.google.com/thumbnail?id="+id+"&sz=w1000","https://drive.usercontent.google.com/download?id="+id+"&export=view"];
document.addEventListener("error",(e)=>{const img=e.target;if(!img||img.tagName!=="IMG"||(img.hasAttribute("data-print-thumbnail")||img.hasAttribute("data-trip-header-thumbnail")))return;const id=idOf(img.dataset.mtOrig||img.src);const step=Number(img.dataset.mtTry||0);
if(id&&step<3){if(!img.dataset.mtOrig)img.dataset.mtOrig=img.src;img.dataset.mtTry=String(step+1);img.src=chain(id)[step];return;}
const box=img.closest(".library-cover");if(box&&!box.querySelector(".library-cover-letter")){const s=document.createElement("span");s.className="library-cover-letter";s.textContent=img.dataset.letter||"";box.classList.remove("has-photo");box.prepend(s);}
img.style.display="none";},true);})();


