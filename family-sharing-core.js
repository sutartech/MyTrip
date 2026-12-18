/* MYTRIP FAMILY SHARING CORE START — shared unchanged by browser and Apps Script. */
var MyTripFamilySharing = (function () {
  'use strict';
  function key(value) { return String(value || '').trim().toLowerCase(); }
  function parse(value) { if (!value) return null; if (typeof value === 'object') return value; try { return JSON.parse(value); } catch (_) { throw new Error('Saved sharing data is invalid. Review this expense.'); } }
  function cents(value) { var n = Number(value); if (!Number.isFinite(n) || n < 0 || !Number.isSafeInteger(Math.round(n * 100))) throw new Error('Enter a valid amount.'); return Math.round(n * 100); }
  function rules(value) {
    var r = parse(value) || {}, profiles = {};
    Object.keys(r.profiles || {}).forEach(function (name) {
      var p = r.profiles[name] || {}, age = p.age === '' || p.age == null ? null : Number(p.age);
      if (p.kind === 'child' && age !== null && (!Number.isInteger(age) || age < 0 || age > 17)) throw new Error('Child age must be a whole number from 0 to 17 at trip start.');
      profiles[key(name)] = { kind: p.kind === 'child' ? 'child' : 'adult', age: p.kind === 'child' ? age : null };
    });
    if (r.mode && ['equal-family', 'category'].indexOf(r.mode) < 0) throw new Error('Choose a supported trip sharing option.');
    return { version: 1, mode: r.mode || 'equal-family', profiles: profiles };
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
    var total = cents(input.amount), groups = input.groups || [], rule = input.rule || 'equal', profiles = rules({ profiles: input.profiles || {} }).profiles;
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
        return sum + (p.age <= 6 ? 0 : p.age <= 11 ? 4 : 10);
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
    return { version: 1, rule: rule, amountCents: total, profiles: profiles, excluded: excluded, allocations: rows };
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
    return s;
  }
  return { key: key, parse: parse, cents: cents, rules: rules, suggested: suggested, distribute: distribute, build: build, validate: validate };
})();
if (typeof module === 'object' && module.exports) module.exports = MyTripFamilySharing;
/* MYTRIP FAMILY SHARING CORE END */
