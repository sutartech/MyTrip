"use strict";
// Optional DOM integration tests. Install jsdom@26 in the QA environment.
const { test } = require("node:test"), assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const { JSDOM, VirtualConsole } = process.env.MYTRIP_TEST_DEPENDENCIES ? require(path.join(process.env.MYTRIP_TEST_DEPENDENCIES, "jsdom")) : require("jsdom");
const root = path.resolve(__dirname, "..");
const tick = () => new Promise(resolve => setTimeout(resolve, 15));
function setup(url = "https://example.test/MyTrip/", viewport = null, emptyExpenseHistory = false) {
  const errors = [], requests = [];
  const vc = new VirtualConsole(); vc.on("jsdomError", error => { if (!/navigation|scrollTo/.test(error.message)) errors.push(error); });
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  const dom = new JSDOM(html, { url, runScripts: "outside-only", pretendToBeVisual: true, virtualConsole: vc });
  const win = dom.window;
  if (viewport) Object.defineProperty(win,"visualViewport",{value:Object.assign(new win.EventTarget(),viewport)});
  const observers = [], Observer = win.MutationObserver;
  win.MutationObserver = class extends Observer { constructor(callback) { super(callback); observers.push(this); } };
  win.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {} });
  win.scrollTo = () => {}; win.confirm = () => true; win.MYTRIP_CONFIG = { API_URL: "" };
  win.fetch = async url => { requests.push(String(url)); return { ok: false, json: async () => ({}) }; };
  win.URL.createObjectURL = () => "blob:receipt-test"; win.URL.revokeObjectURL = () => {};
  let appSource = fs.readFileSync(path.join(root, "app.js"), "utf8");
  if (emptyExpenseHistory) appSource = appSource.replace('  function openSplitMembers() {', '  window.__clearFixtureExpenses = () => { state.data.expenses = []; };\n  function openSplitMembers() {');
  win.eval(appSource);
  return { dom, win, document: win.document, errors, requests, dispose() { win.MyTripReceiptScanner?.cancel(); observers.forEach(observer => observer.disconnect()); win.close(); } };
}
function loadScanner(win) {
  win.eval(fs.readFileSync(path.join(root, "receipt-parser.js"), "utf8"));
  Object.defineProperty(win.document, "currentScript", { configurable: true, value: { src: "https://example.test/MyTrip/receipt-scan.js?v=4.67.14" } });
  win.eval(fs.readFileSync(path.join(root, "receipt-scan.js"), "utf8"));
}
test('Shared trip access stays discoverable, opens for invitation links and keeps account credentials independent',async()=>{
 const app=setup('https://example.test/MyTrip/?trip=goa26');
 try {
  await tick();const d=app.document,shared=d.querySelector('#sharedTripAccess');
  assert.equal(shared.tagName,'DETAILS');assert.equal(shared.open,true);assert.equal(d.querySelector('#joinTripId').value,'GOA26');
  assert.ok(shared.querySelector('summary').textContent.includes('Open one trip with shared access'));
  assert.equal(shared.querySelector('#joinForm input[name=pin]').type,'password');assert.equal(d.querySelector('#loginPassword').type,'password');
  d.querySelector('#loginUsername').value='account-only';shared.open=false;shared.open=true;
  assert.equal(d.querySelector('#loginUsername').value,'account-only');assert.equal(d.querySelector('#joinTripId').value,'GOA26');assert.equal(app.errors.length,0);
 }finally{app.dispose();}
 const normal=setup();try{await tick();assert.equal(normal.document.querySelector('#sharedTripAccess').open,false);assert.ok(normal.document.querySelector('#accountLoginForm'));assert.ok(normal.document.querySelector('#previewDemoButton'));}finally{normal.dispose();}
});
const billText = "SEA VIEW CAFE\nInvoice No: A-129\nDate 25/10/2026\nSubtotal 1000\nGST 50\nGrand Total INR 1050.00";
test("Administrator selects up to five available shared header photos and optionally prints the same header in expenses and Trip Book", async () => {
  const app = setup(), printed = []; let photoNumber = 0;
  try {
    app.win.URL.createObjectURL = () => "blob:trip-photo-" + (++photoNumber);
    app.win.print = () => printed.push({ target: app.document.body.dataset.print, photos: [...app.document.querySelectorAll("#printArea .print-photo-collage img")].map(img => img.getAttribute("src")) });
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    app.document.querySelector('#mainNav [data-tab="photos"]').click(); await tick();
    for (let n = 0; n < 4; n++) {
      app.document.querySelector("[data-add-trip-photo]").click(); await tick();
      const form = app.document.querySelector("#tripGalleryPhotoForm"); Object.defineProperty(form.elements.photoFile, "files", { value: [new app.win.File(["photo"], "memory.jpg", { type: "image/jpeg" })] });
      form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    }
    app.document.querySelector("#view [data-trip-header-settings]").click(); await tick();
    const form = app.document.querySelector("#tripHeaderPhotoForm"); assert.ok(form); const choices = [...form.querySelectorAll("[data-trip-header-choice]")]; const expectedPhotoCount = Math.min(5, choices.length); assert.ok(expectedPhotoCount > 0);
    assert.equal(choices.filter(input => input.checked).length, expectedPhotoCount);
    if (choices[5]) { choices[5].checked = true; choices[5].dispatchEvent(new app.win.Event("change", { bubbles: true })); assert.equal(choices[5].checked, false); }
    form.elements.enabled.checked = true; form.elements.printDefault.checked = true; form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    const header = app.document.querySelector("#tripHeaderCollage"), headerImages = [...header.querySelectorAll("img")]; assert.equal(header.hidden, false); assert.equal(headerImages.length, expectedPhotoCount);
    const urls = headerImages.map(img => img.getAttribute("src")); headerImages.forEach(img => img.dispatchEvent(new app.win.Event("load")));
    app.document.querySelector('#mainNav [data-tab="expenses"]').click(); await tick(); assert.equal(app.document.querySelector("#tripHeaderCollage"), header); assert.deepEqual([...header.querySelectorAll("img")].map(img => img.getAttribute("src")), urls);
    app.document.querySelector('#view [data-print="expenses"]').click(); await tick(); assert.ok(app.document.querySelector('[data-xp-photo-source="header"]').classList.contains("on"));
    app.document.querySelector("[data-xp-go]").click(); await new Promise(resolve => setTimeout(resolve, 100));
    app.document.querySelectorAll("#printArea .print-photo-collage img").forEach(img => img.dispatchEvent(new app.win.Event("load"))); await tick();
    assert.equal(printed.length, 1); assert.deepEqual(printed[0].photos, urls); app.win.dispatchEvent(new app.win.Event("afterprint"));
    app.document.querySelector('#mainNav [data-tab="print"]').click(); await tick(); app.document.querySelector('#view [data-print="full"]').click(); await tick();
    app.document.querySelectorAll("#printArea .print-photo-collage img").forEach(img => img.dispatchEvent(new app.win.Event("load"))); await tick();
    assert.equal(printed.length, 2); assert.equal(printed[1].target, "full"); assert.deepEqual(printed[1].photos, urls); app.win.dispatchEvent(new app.win.Event("afterprint"));
    app.document.querySelector("#tripHeaderCollage [data-trip-header-settings]").click(); await tick(); const off = app.document.querySelector("#tripHeaderPhotoForm"); off.elements.enabled.checked = false;
    off.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick(); assert.equal(header.hidden, true);
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
  } finally { app.dispose(); }
});
test("Expense photo picker controls one first-page collage and waits for its thumbnails", async () => {
  const app = setup(), printed = [];
  try {
    app.win.print = () => printed.push({ photos: app.document.querySelectorAll("#printArea .print-photo-collage img").length, collages: app.document.querySelectorAll("#printArea .print-photo-collage").length });
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    app.document.querySelector('#mainNav [data-tab="expenses"]').click(); await tick();
    app.document.querySelector('#view [data-print="expenses"]').click(); await tick();
    let choices = [...app.document.querySelectorAll("[data-xp-photo]")]; assert.ok(choices.length > 0 && choices.length <= 5);
    const count = choices.length; choices[0].checked = false; choices[0].dispatchEvent(new app.win.Event("change", { bubbles: true }));
    assert.equal(app.document.querySelector("#xpPhotoSelectedCount").textContent, `${count - 1} selected`);
    app.document.querySelector("[data-xp-photo-toggle]").click(); await tick(); assert.ok([...app.document.querySelectorAll("[data-xp-photo]")].every(input => input.disabled));
    app.document.querySelector("[data-xp-photo-toggle]").click(); await tick();
    choices = [...app.document.querySelectorAll("[data-xp-photo]")]; choices[0].checked = true; choices[0].dispatchEvent(new app.win.Event("change", { bubbles: true }));
    app.document.querySelector("[data-xp-go]").click(); await new Promise(resolve => setTimeout(resolve, 100));
    assert.equal(printed.length, 0, "Printing must wait for the image readiness events");
    const images = [...app.document.querySelectorAll("#printArea .print-photo-collage img")]; assert.equal(images.length, count);
    images.forEach(image => image.dispatchEvent(new app.win.Event("load"))); await tick();
    assert.equal(printed.length, 1); assert.equal(printed[0].collages, 1); assert.equal(printed[0].photos, count);
    assert.ok(app.document.querySelector("#printArea").firstElementChild.classList.contains("print-photo-collage"));
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
  } finally { app.dispose(); }
});
test("Cash borrowing supports quick entry, partial returns, corrections, final return and print without changing spending", async () => {
  const app = setup(), printed = [];
  try {
    app.win.print = () => printed.push({ target: app.document.body.dataset.print, text: app.document.querySelector(".print-cash-borrowing")?.textContent });
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    app.document.querySelector('#mainNav [data-tab="expenses"]').click(); await tick();
    app.document.querySelector('[data-expense-jump="paid"]').click(); await tick();
    const spending = app.document.querySelector(".spent-card strong").textContent;
    app.document.querySelector("#globalQuickAdd").click(); await tick();
    app.document.querySelector('[data-quick-add="cash"]').click(); await tick(); app.document.querySelector("#modalBody [data-cash-add]").click(); await tick();
    let form = app.document.querySelector('[data-cash-form="loan"]'); assert.ok(form);
    form.elements.lender.value = "Ravi"; form.elements.borrower.value = "Sarada"; form.elements.amount.value = "2000";
    form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    assert.equal(app.document.querySelector(".spent-card strong").textContent, spending);
    assert.match(app.document.querySelector(".cash-loan-card").textContent, /Still to return ₹2,000/);
    app.document.querySelector("[data-cash-return]").click(); await tick();
    form = app.document.querySelector('[data-cash-form="return"]'); form.elements.amount.value = "500"; form.elements.reference.value = "CASH-RETURN-1";
    form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    assert.match(app.document.querySelector(".cash-loan-card").textContent, /Still to return ₹1,500/);
    app.document.querySelector("[data-cash-edit-loan]").click(); await tick();
    form = app.document.querySelector('[data-cash-form="loan"]'); form.elements.amount.value = "499";
    form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    assert.ok(app.document.querySelector("#toast").textContent.includes("Correct the existing returns"));
    app.document.querySelector("[data-cash-cancel]").click(); await tick();
    app.document.querySelector("#modalBody [data-cash-edit-return]").click(); await tick();
    form = app.document.querySelector('[data-cash-form="return"]'); form.elements.amount.value = "300";
    form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    assert.match(app.document.querySelector(".cash-loan-card").textContent, /Still to return ₹1,700/);
    app.document.querySelector("[data-cash-return]").click(); await tick();
    form = app.document.querySelector('[data-cash-form="return"]'); assert.equal(form.elements.amount.value, "1700");
    form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    assert.ok(app.document.querySelector(".cash-loan-card.closed")); assert.match(app.document.querySelector(".cash-loan-card").textContent, /Returned fully/);
    app.document.querySelector("[data-cash-print]").click();
    assert.equal(printed.at(-1).target, "cash"); assert.ok(printed.at(-1).text.includes("RETURNED FULLY")); assert.ok(printed.at(-1).text.includes("CASH-RETURN-1"));
    assert.equal(app.document.querySelector(".spent-card strong").textContent, spending);
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
  } finally { app.dispose(); }
});
test("Overview opens the actual Settle Up view rather than the expense register", async () => {
  const app=setup();try{
    app.document.querySelector('#previewDemoButton').click();await tick();
    app.document.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();
    app.document.querySelector('[data-money-view="settle"]').click();await tick();
    assert.equal(app.document.querySelector('[data-expense-view]').dataset.expenseView,'settle');
    assert.equal(app.document.querySelector('.expense-record-panel'),null);
    assert.ok(app.document.querySelector('.journey-repayment-history'));
  }finally{app.dispose();}
});
test("A fully settled trip accepts a missed expense and a searched correction without losing repayments", async () => {
  const app = setup();
  try {
    app.win.print = () => {};
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    app.document.querySelector('#mainNav [data-tab="expenses"]').click(); await tick();
    app.document.querySelector('[data-expense-jump="settle"]').click(); await tick();
    const show = app.document.querySelector('[data-settle-toggle="show"]'); if (show) { show.click(); await tick(); }
    for (let index = 0; index < 12; index++) {
      const payment = app.document.querySelector("[data-settle-amount]"); if (!payment) break;
      payment.click(); await tick();
      app.document.querySelector('[data-form="settlement"]').dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    }
    assert.ok(app.document.querySelector(".settle-allclear"));
    const paidCount = app.document.querySelectorAll(".settle-settled").length; assert.ok(paidCount > 0);
    app.document.querySelector("[data-post-settlement-add]").click(); await tick();
    let form = app.document.querySelector('[data-form="expense"]'); assert.ok(form.querySelector(".post-settlement-help"));
    form.elements.amount.value = "90"; form.elements.label.value = "Forgotten coffee";
    form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    assert.equal(app.document.querySelector('[data-expense-view]').dataset.expenseView,"expenses");
    app.document.querySelector('[data-expense-jump="settle"]').click(); await tick();
    assert.ok(app.document.querySelector(".settle-pending")); assert.equal(app.document.querySelectorAll(".settle-settled").length, paidCount);
    app.document.querySelector("[data-post-settlement-edit]").click(); await tick();
    const search = app.document.querySelector("#postSettlementSearch"); search.value = "Forgotten coffee";
    search.dispatchEvent(new app.win.Event("input", { bubbles: true }));
    assert.equal(app.document.querySelectorAll("[data-post-settlement-expense]").length, 1);
    app.document.querySelector("[data-post-settlement-expense]").click(); await tick();
    form = app.document.querySelector("#editRecordForm"); assert.ok(form.querySelector(".post-settlement-help"));
    form.elements.amount.value = "60"; form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    assert.equal(app.document.querySelectorAll(".settle-settled").length, paidCount);
    app.document.querySelector('#view [data-print="settlements"]').click();
    assert.ok(app.document.querySelector(".print-settlements").textContent.includes("PENDING"));
    assert.equal(app.document.querySelectorAll(".print-settlements table")[2].querySelectorAll("tbody tr").length, paidCount);
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
  } finally { app.dispose(); }
});
test("Settlement print button, recorded partial payments and expense/full reports work together", async () => {
  const app = setup(), printed = [];
  try {
    app.win.print = () => printed.push({ target: app.document.body.dataset.print, text: app.document.querySelector("#printArea").textContent });
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    app.document.querySelector('#mainNav [data-tab="expenses"]').click(); await tick();
    app.document.querySelector('[data-expense-jump="settle"]').click(); await tick();
    const show = app.document.querySelector('[data-settle-toggle="show"]'); if (show) { show.click(); await tick(); }
    const payment = app.document.querySelector('[data-settle-amount]'); assert.ok(payment);
    payment.click(); await tick();
    const form = app.document.querySelector('[data-form="settlement"]'); assert.ok(form);
    form.elements.amount.value = "1"; form.elements.reference.value = "PRINT-QA-UTR"; form.elements.note.value = "Partial repayment QA";
    form.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true })); await tick();
    app.document.querySelector('#view [data-print="settlements"]').click();
    assert.equal(printed.length, 1); assert.equal(printed[0].target, "settlements");
    for (const text of ["Who owes whom", "PRINT-QA-UTR", "Partial repayment QA", "PENDING", "SETTLED"]) assert.ok(printed[0].text.includes(text));
    const report = app.document.querySelector(".print-settlements"); assert.ok(report);
    assert.equal(report.querySelectorAll("table").length, 3);
    app.document.querySelector('[data-expense-jump="expenses"]').click(); await tick();
    app.document.querySelector('#view [data-print="expenses"]').click(); await tick();
    app.document.querySelector("[data-xp-go]").click(); await new Promise(resolve => setTimeout(resolve, 120));
    app.document.querySelectorAll("#printArea .print-photo-collage img").forEach(image => image.dispatchEvent(new app.win.Event("load"))); await tick();
    assert.equal(printed.at(-1).target, "expenses"); assert.ok(printed.at(-1).text.includes("PRINT-QA-UTR"));
    app.document.querySelector('#mainNav [data-tab="print"]').click(); await tick();
    assert.ok(app.document.querySelector('#view [data-print="settlements"]'));
    app.document.querySelector('#view [data-print="full"]').click();
    assert.equal(printed.at(-1).target, "full"); assert.ok(printed.at(-1).text.includes("PRINT-QA-UTR"));
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
  } finally { app.dispose(); }
});
test("Full dashboard starts without loading OCR, Control Centre and Health render", async () => {
  const app = setup();
  try {
    assert.equal(app.win.MyTripReceiptScanner, undefined);
    assert.ok(![...app.document.scripts].some(script => /receipt-scan|tesseract/.test(script.src)));
    app.document.querySelector("#previewDemoButton").click(); await tick();
    assert.ok(app.document.querySelector(".admin-command-center"));
    assert.ok(app.document.querySelector("#systemHealthButton"));
    app.document.querySelector("#systemHealthButton").click(); await tick();
    assert.equal(app.document.querySelectorAll(".health-grid article").length, 8);
    assert.ok(app.document.querySelector("#healthNightly"));
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
  } finally { app.dispose(); }
});
test("Quick Add → expense → parse → review applies only to draft, not backend", async () => {
  const app = setup();
  try {
    app.document.querySelector("#previewDemoButton").click(); await tick();
    const trip = app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]");
    trip.click(); await tick();
    app.document.querySelector("#globalQuickAdd").click(); await tick();
    assert.ok(app.document.querySelector('[data-quick-add="import"]'));
    app.document.querySelector('[data-quick-add="expense"]').click(); await tick();
    const form = app.document.querySelector('[data-form="expense"]'); assert.ok(form);
    const payer = form.elements.paidBy.value;
    loadScanner(app.win);
    form.querySelector("[data-scan-bill]").click(); await tick();
    const text = app.document.querySelector("[data-scan-text]"); assert.ok(text);
    text.value = billText;
    app.document.querySelector("[data-scan-parse]").click();
    assert.equal(form.elements.amount.value, "", "No automatic field write before review");
    assert.equal(app.document.querySelector('.bill-scan-review [name="amount"]').value, "1050");
    const review = app.document.querySelector(".bill-scan-review");
    review.dispatchEvent(new app.win.Event("submit", { bubbles: true, cancelable: true }));
    assert.equal(form.elements.amount.value, "1050"); assert.equal(form.elements.label.value, "SEA VIEW CAFE"); assert.equal(form.elements.date.value, "2026-10-25"); assert.equal(form.elements.paidBy.value, payer);
    assert.equal(form.querySelector(".quick-expense-save").textContent,"Save expense · ₹1,050");
    assert.equal(form.querySelector(".expense-each"),null);
    assert.equal(app.document.querySelector(".bill-scan-layer"), null);
    assert.equal(app.requests.filter(url => /script\.google/.test(url)).length, 0);
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
    await tick(); await tick();
  } finally { app.dispose(); }
});
test("Every main MyTrip dashboard tab renders without a crash", async () => {
  const app = setup();
  try {
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    for (const tab of ["overview", "itinerary", "experiences", "photos", "places", "expenses", "people", "checklist", "print", "help"]) {
      app.document.querySelector(`#mainNav [data-tab="${tab}"]`).click(); await tick();
      assert.equal(app.document.querySelector("#view .crash-card"), null, `Crash on ${tab}`);
      assert.ok(app.document.querySelector("#view").textContent.trim().length > 20, `Empty ${tab}`);
    }
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join("\n"));
  } finally { app.dispose(); }
});
test("Cancel and view-only scanning never apply fields; foreign amount is unticked", () => {
  const app = setup(); loadScanner(app.win); let applied = 0;
  try {
    app.win.MyTripReceiptScanner.open({ onApply() { applied++; } });
    app.document.querySelector("[data-scan-text]").value = "CAFE\nTOTAL USD 60";
    app.document.querySelector("[data-scan-parse]").click();
    assert.equal(app.document.querySelector('[data-use="amount"]').checked, false);
    app.document.querySelector("[data-scan-close]").click(); assert.equal(applied, 0);
    app.win.MyTripReceiptScanner.open({ canApply: false, onApply() { applied++; } });
    assert.equal(app.document.querySelector("[data-scan-apply]").hidden, true);
    app.win.MyTripReceiptScanner.cancel(); assert.equal(applied, 0);
    assert.equal(app.document.querySelector("#modal").inert, undefined);
  } finally { app.dispose(); }
});
test("Raw OCR text is not interpreted as HTML", () => {
  const app = setup(); loadScanner(app.win);
  try {
    app.win.MyTripReceiptScanner.open({});
    app.document.querySelector("[data-scan-text]").value = '<img src=x onerror="window.pwned=1">CAFE\nTOTAL 90';
    app.document.querySelector("[data-scan-parse]").click();
    assert.equal(app.win.pwned, undefined); assert.equal(app.document.querySelectorAll(".bill-scan-review img").length, 0);
  } finally { app.dispose(); }
});
test("Quick Expense icon with no saved trip shows no-login link recovery, not account sign-in", async () => {
  const app = setup("https://example.test/MyTrip/quick-expense/index.html?quick-expense-home=1");
  try {
    await tick(); assert.ok(app.document.querySelector("#restoreQuickExpenseLink"));
    assert.equal(app.document.querySelector("#accessScreen").classList.contains("hidden"), true);
    assert.equal(app.document.querySelector("#quickExpenseScreen").classList.contains("hidden"), false);
  } finally { app.dispose(); }
});
test("Dedicated Android installer keeps trip link and distinguishes installation request from completion", async () => {
  const html = fs.readFileSync(path.join(root, "quick-expense/install.html"), "utf8");
  const token = "a".repeat(43);
  const dom = new JSDOM(html, { url: `https://example.test/MyTrip/quick-expense/install.html#qe=${token}`, runScripts: "outside-only" });
  try {
    const win = dom.window; [...win.document.scripts].forEach(script => { if (!script.src) win.eval(script.textContent); });
    assert.equal(JSON.parse(win.localStorage.getItem("mytrip_quick_expense_shortcut_v1")).token, token);
    assert.equal(win.document.querySelectorAll(".two-icons article").length, 2);
    assert.ok(!win.document.querySelector("#status").textContent.includes("Installed successfully"));
    const manifest = win.document.querySelector('link[rel="manifest"]').href;
    assert.equal(manifest, "https://example.test/MyTrip/quick-expense/manifest.webmanifest");
    const event = new win.Event("beforeinstallprompt", { cancelable: true }); event.prompt = async () => {}; event.userChoice = Promise.resolve({ outcome: "accepted" });
    win.dispatchEvent(event); win.document.querySelector("#install").click(); await tick();
    assert.match(win.document.querySelector("#status").textContent, /separate Quick Expense app/);
    assert.ok(!win.document.querySelector("#status").textContent.includes("Installed successfully"));
  } finally { dom.window.close(); }
});
test("Second-icon shortcut flow retains MyTrip and copies the exact no-login expense link", async () => {
  const html = fs.readFileSync(path.join(root, "quick-expense/install.html"), "utf8"), token = "q".repeat(43), api = "https://script.google.com/macros/s/TEST/exec";
  const dom = new JSDOM(html, { url: `https://example.test/MyTrip/quick-expense/install.html?api=${encodeURIComponent(api)}#qe=${token}`, runScripts: "outside-only" });
  try {
    const win = dom.window; let copied = "";
    Object.defineProperty(win.navigator, "userAgent", { value: "Mozilla/5.0 (Linux; Android 14) Chrome/140" });
    Object.defineProperty(win.navigator, "clipboard", { value: { async writeText(text) { copied = text; } } });
    win.localStorage.setItem("mytrip_saved_username_v2", "family-user");
    [...win.document.scripts].forEach(script => { if (!script.src) win.eval(script.textContent); });
    const launch = new URL(win.document.querySelector("#openExpense").href);
    assert.equal(launch.pathname, "/QuickExpense/index.html");
    assert.equal(launch.searchParams.get("quick-expense"), "1");
    assert.equal(launch.searchParams.get("api"), api);
    assert.equal(new URLSearchParams(launch.hash.slice(1)).get("qe"), token);
    const chrome = win.document.querySelector("#openChrome");
    assert.ok(!chrome.classList.contains("hidden"));
    const intentData = chrome.getAttribute("href").slice("intent://".length).split("#Intent;")[0];
    assert.equal("https://" + intentData, launch.href, "Chrome intent preserves URL fragment");
    assert.match(chrome.href, /package=com\.android\.chrome/);
    win.document.querySelector("#install").click();
    assert.match(win.document.querySelector("#status").textContent, /Keep MyTrip/);
    assert.ok(!win.document.querySelector("#steps").classList.contains("hidden"));
    win.document.querySelector("#copyLink").click(); await tick();
    assert.equal(copied, launch.href);
    assert.equal(win.localStorage.getItem("mytrip_saved_username_v2"), "family-user");
    assert.equal(JSON.parse(win.localStorage.getItem("mytrip_quick_expense_shortcut_v1")).apiUrl, api);
  } finally { dom.window.close(); }
});
test("Installer does not claim ready when the private link is absent or invalid", () => {
  const html = fs.readFileSync(path.join(root, "quick-expense/install.html"), "utf8");
  const dom = new JSDOM(html, { url: "https://example.test/MyTrip/quick-expense/install.html?api=https://evil.test/#qe=bad", runScripts: "outside-only" });
  try {
    const win = dom.window; [...win.document.scripts].forEach(script => { if (!script.src) win.eval(script.textContent); });
    assert.equal(win.document.querySelector("#install").disabled, true);
    assert.equal(win.document.querySelector("#copyLink").disabled, true);
    assert.equal(new URL(win.document.querySelector("#openExpense").href).searchParams.has("api"), false);
    assert.match(win.document.querySelector("#status").textContent, /No trip link saved/);
  } finally { dom.window.close(); }
});
test("Storage-blocked installer retains a direct private shortcut but does not request a broken native install", async () => {
  const html = fs.readFileSync(path.join(root, "quick-expense/install.html"), "utf8"), token = "z".repeat(43);
  const dom = new JSDOM(html, { url: `https://example.test/MyTrip/quick-expense/install.html#qe=${token}`, runScripts: "outside-only" });
  try {
    const win = dom.window; let prompts = 0;
    Object.defineProperty(win, "localStorage", { get() { throw new Error("Blocked"); } });
    [...win.document.scripts].forEach(script => { if (!script.src) win.eval(script.textContent); });
    assert.equal(new URL(win.document.querySelector("#openExpense").href).hash, "#qe=" + token);
    assert.match(win.document.querySelector("#status").textContent, /storage is unavailable/);
    const event = new win.Event("beforeinstallprompt", { cancelable: true }); event.prompt = async () => { prompts++; }; event.userChoice = Promise.resolve({ outcome: "accepted" });
    win.dispatchEvent(event); win.document.querySelector("#install").click(); await tick();
    assert.equal(prompts, 0);
    win.document.querySelector("#copyLink").click(); await tick();
    assert.equal(win.document.querySelector("#privateLink").value.includes("#qe=" + token), true);
    assert.equal(win.document.querySelector("#privateLink").classList.contains("hidden"), false);
  } finally { dom.window.close(); }
});
test("Sharing filters select bills on desktop and phone while whole-trip totals remain fixed", async () => {
 for(const phone of [false,true]){
  const app=setup();try{
   app.win.matchMedia=query=>({matches:phone&&query==='(max-width: 760px)',addEventListener(){},removeEventListener(){},addListener(){}});
   app.document.querySelector('#previewDemoButton').click();await tick();
   app.document.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();
   app.document.querySelector('#mainNav [data-tab="expenses"]').click();await tick();
   const sharingColumn=app.document.querySelector('[data-expense-column-choice=sharing]');sharingColumn.checked=true;sharingColumn.dispatchEvent(new app.win.Event('change',{bubbles:true}));
   const before=app.document.querySelector('.spent-card strong').textContent;
   assert.equal(app.document.querySelectorAll('[data-expense-view]').length,1);
   assert.equal(app.document.querySelector('.settle-panel'),null);
   app.document.querySelector('[data-expense-jump="division"]').click();await tick();
   assert.equal(app.document.querySelector('[data-sharing-panel]').open,false);
   assert.equal(app.document.querySelector('.family-division').open,false);
   const select=app.document.querySelector('[data-expense-sharing-select]');select.value='set:A';select.dispatchEvent(new app.win.Event('change',{bubbles:true}));await tick();
   assert.equal(app.document.querySelector('[data-expense-view]').dataset.expenseView,'expenses');
   assert.equal(app.document.querySelector('[name="sharing"]').value,'set:A');
   for(const badge of app.document.querySelectorAll('.expense-share-badge'))assert.ok(badge.classList.contains('one'));
   assert.equal(app.document.querySelector('.spent-card strong').textContent,before);
   app.document.querySelector('[data-journey-clear]').click();await tick();
   assert.ok(app.document.querySelector('.expense-share-badge.all'));
   assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join('\n'));
  }finally{app.dispose();}
 }
});

test("Who paid opens its saved bills and sharing rules remain collapsed", async () => {
  const app = setup();
  try {
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]') || app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    app.document.querySelector('#mainNav [data-tab="expenses"]').click(); await tick();
    app.document.querySelector('[data-expense-jump="division"]').click(); await tick();
    const guide = app.document.querySelector('.expense-sharing-guide');
    assert.ok(guide && !guide.open);
    app.document.querySelector('[data-expense-jump="paid"]').click(); await tick();
    const payer = app.document.querySelector('.expense-payer-breakdown');
    assert.ok(payer && payer.querySelectorAll('li').length > 0);
    assert.equal(payer.open, false);
    payer.querySelector('summary').click();
    assert.equal(payer.open, true);
    assert.equal(app.errors.length, 0, app.errors.map(error => error.message).join('\n'));
  } finally { app.dispose(); }
});

test("Account mobile expenses use native table rows with separate amount, payer and date columns", async () => {
 const app=setup();try{
  app.win.matchMedia=query=>({matches:query==='(max-width: 760px)',addEventListener(){},removeEventListener(){},addListener(){}});
  app.document.querySelector('#previewDemoButton').click();await tick();app.document.querySelector('[data-open-admin-trip="GOA26"]').click();await tick();
  app.document.querySelector('#mainNav [data-tab="expenses"]').click();await tick();
  const table=app.document.querySelector('table.expense-register-grid');assert.ok(table);assert.equal(table.querySelectorAll('thead th').length,5);
  const rows=[...table.querySelectorAll('tbody>tr')];assert.equal(rows.length,5);
  for(const row of rows){const cells=row.querySelectorAll(':scope>td');assert.equal(cells.length,5);assert.ok(cells[0].textContent.trim());assert.match(cells[1].textContent,/₹/);assert.ok(cells[2].querySelector('[data-view-expense]'));assert.ok(cells[3].textContent.trim());}
  assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join('\n'));
 }finally{app.dispose();}
});

test("Login Quick Add expense pairs sharing with date and updates selection", async () => {
 const app=setup();try{app.win.matchMedia=query=>({matches:query==='(max-width: 760px)',addEventListener(){},removeEventListener(){},addListener(){}});app.document.querySelector('#previewDemoButton').click();await tick();(app.document.querySelector('[data-open-admin-trip="GOA26"]')||app.document.querySelector('[data-open-admin-trip]')).click();await tick();app.document.querySelector('#globalQuickAdd').click();await tick();app.document.querySelector('[data-quick-add="expense"]').click();await tick();const form=app.document.querySelector('#modalBody [data-form="expense"]');assert.ok(form);const picker=form.querySelector('.quick-expense-share-disclosure');assert.ok(picker);assert.equal(picker.open,false);assert.ok(form.querySelector('.bill-date-single').contains(form.elements.date));assert.ok(form.querySelector('.bill-optional-row').contains(picker));assert.ok(form.querySelector('.bill-optional-row .plan-extra-fields'));assert.equal(form.querySelector('.bill-categories').nextElementSibling,form.elements.paidBy.closest('.entry-payer-choices'));const choices=[...picker.querySelectorAll('[name="sharedUnit"]')];assert.ok(choices.length>1);assert.ok(choices.every(c=>c.checked));choices.forEach((c,i)=>c.checked=i===0);choices[0].dispatchEvent(new app.win.Event('change',{bubbles:true}));assert.match(picker.querySelector('summary small').textContent,/only$/);assert.equal(picker.dataset.sharingKind,'one');assert.equal(form.querySelectorAll('.quick-expense-share-disclosure').length,1);assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join('\n'));}finally{app.dispose();}
});

test("Traveller directory lists profiles below collapsed help and supports search and clear", async () => {
 const app=setup();try{app.win.matchMedia=query=>({matches:query==='(max-width: 760px)',addEventListener(){},removeEventListener(){},addListener(){}});app.document.querySelector('#previewDemoButton').click();await tick();app.document.querySelector('#manageTravellerAccounts').click();await tick();const manager=app.document.querySelector('.traveller-manager');assert.ok(manager);const help=manager.querySelector('details.directory-note');assert.ok(help&&!help.open);const cards=[...manager.querySelectorAll('[data-directory-card]')];assert.ok(cards.length>0);assert.ok(cards.every(c=>!c.classList.contains('hidden')));const search=manager.querySelector('#travellerDirectorySearch');search.value='no-such-traveller-xyz';search.dispatchEvent(new app.win.Event('input',{bubbles:true}));assert.ok(cards.every(c=>c.classList.contains('hidden')));assert.equal(manager.querySelector('#travellerDirectoryEmpty').classList.contains('hidden'),false);search.value='';search.dispatchEvent(new app.win.Event('input',{bubbles:true}));assert.ok(cards.every(c=>!c.classList.contains('hidden')));cards[0].querySelector('[data-view-account]').click();await tick();assert.ok(app.document.querySelector('#modalBody .traveller-profile-view'));assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join('\n'));}finally{app.dispose();}
});


// The installer must resolve its own manifest on the custom origin while the
// separate app continues to receive existing private expense tokens.
test("Custom-domain Quick Expense installer preserves separate app link and token", () => {
  const html = fs.readFileSync(path.join(root, "quick-expense/install.html"), "utf8");
  const token = "a".repeat(43);
  const dom = new JSDOM(html, { url: "https://mytrip.sutartech.com/quick-expense/install.html#qe=" + token, runScripts: "outside-only" });
  try {
    const win = dom.window;
    [...win.document.scripts].forEach(script => { if (!script.src) win.eval(script.textContent); });
    assert.equal(win.document.querySelector('link[rel="manifest"]').href, "https://mytrip.sutartech.com/quick-expense/manifest.webmanifest");
    const launch = new URL(win.document.querySelector("#openExpense").href);
    assert.equal(launch.origin + launch.pathname, "https://sutartech.github.io/QuickExpense/index.html");
    assert.equal(launch.searchParams.get("quick-expense"), "1");
    assert.equal(launch.hash, "#qe=" + token);
  } finally { dom.window.close(); }
});

test("Mobile expense sheet keeps essential fields in one form, save actions separate and recent presets collapsed", async () => {
  const app=setup();
  try {
    app.win.matchMedia=query=>({matches:/max-width:\s*760px/.test(query),addEventListener(){},removeEventListener(){},addListener(){}});
    app.document.querySelector("#previewDemoButton").click(); await tick();
    (app.document.querySelector('[data-open-admin-trip="GOA26"]')||app.document.querySelector("[data-open-admin-trip]")).click(); await tick();
    const add=app.document.querySelector('#view [data-add="expense"]'); assert.ok(add); add.click(); await tick();
    const form=app.document.querySelector('#modalBody form[data-form="expense"].mobile-expense-entry'); assert.ok(form);
    const scroll=form.querySelector(".expense-entry-scroll"), actions=form.querySelector(".expense-entry-actions");
    assert.ok(scroll&&actions); assert.equal(scroll.parentElement,form); assert.equal(actions.parentElement,form); assert.ok(!scroll.contains(actions));
    for (const name of ["amount","label","paidBy","category","date","notes"]) { assert.ok(form.elements[name],name); assert.ok(scroll.contains(form.elements[name]),name); }
    assert.equal(scroll.querySelectorAll('.expense-preset-strip[aria-label="Common expenses"] button').length,4);
    const recent=scroll.querySelector(".expense-recent-presets"); if(recent) assert.equal(recent.open,false);
    assert.ok(scroll.querySelector(".quick-expense-share-disclosure")); assert.ok(scroll.querySelector(".entry-paid-view"));
    assert.equal(actions.querySelectorAll('button[type="submit"]').length,2);
    form.elements.amount.value="123.45";
    form.elements.label.value="Android regression coffee";
    form.dispatchEvent(new app.win.Event("submit",{bubbles:true,cancelable:true})); await tick();
    assert.equal(app.document.querySelector("#modal").classList.contains("hidden"),true);
    app.document.querySelector('#mainNav [data-tab="expenses"]').click(); await tick();
    assert.ok(app.document.querySelector("#view").textContent.includes("Android regression coffee"));
    assert.equal(app.requests.filter(url=>/script\.google/.test(url)).length,0);
    assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join("\n"));
  } finally {app.dispose();}
});

test("Final Testing Edition protects unsaved modal entries and keeps successful saves unblocked", async () => {
 const app=setup();
 try {
  app.document.querySelector("#previewDemoButton").click();await tick();
  (app.document.querySelector('[data-open-admin-trip="GOA26"]')||app.document.querySelector("[data-open-admin-trip]")).click();await tick();
  app.document.querySelector('#view [data-add="expense"]').click();await tick();
  const form=app.document.querySelector('#modalBody form[data-form="expense"]');assert.ok(form);
  form.elements.amount.value="25";form.elements.label.value="Final testing sample";
  form.elements.label.dispatchEvent(new app.win.Event("input",{bubbles:true}));
  let prompts=0;app.win.confirm=()=>{prompts++;return false;};
  app.document.querySelector("#closeModal").click();
  assert.equal(prompts,1);assert.equal(app.document.querySelector("#modal").classList.contains("hidden"),false);
  assert.equal(form.elements.label.value,"Final testing sample");
  form.dataset.saving="1";
  app.document.querySelector("#closeModal").click();
  assert.equal(prompts,1);assert.equal(app.document.querySelector("#modal").classList.contains("hidden"),false);
  delete form.dataset.saving;
  form.dispatchEvent(new app.win.Event("submit",{bubbles:true,cancelable:true}));await tick();
  assert.equal(app.document.querySelector("#modal").classList.contains("hidden"),true);
  assert.equal(prompts,1);
  app.document.querySelector('#mainNav [data-tab="expenses"]').click();await tick();
  assert.ok(app.document.querySelector("#view").textContent.includes("Final testing sample"));
  app.win.matchMedia=query=>({matches:/max-width:\s*760px/.test(query),addEventListener(){},removeEventListener(){},addListener(){}});
  app.win.dispatchEvent(new app.win.Event("resize"));await tick();
  assert.ok(app.document.querySelector("#view .journey-mobile-bill"));
  app.win.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){}});
  app.win.dispatchEvent(new app.win.Event("resize"));await tick();
  assert.ok(app.document.querySelector("#view .expense-action-table"));
  assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join("\n"));
 } finally {app.dispose();}
});

test("legacy daily tester link records only intentional feedback",async()=>{
 const dom=new JSDOM('<body></body>',{url:'https://example.test/MyTrip/#st-test='+'a'.repeat(64),runScripts:'outside-only'});
 const w=dom.window;
 try{
 // Legacy check-in client remains supported independently of the new usage bootstrap.
 const script=w.document.createElement('script');script.dataset.app='mytrip';
 script.dataset.endpoint='https://script.google.com/macros/s/TEST/exec';
 w.document.head.append(script);
 Object.defineProperty(w.document,'currentScript',{value:script});
 let shadow;const attach=w.Element.prototype.attachShadow;
 w.Element.prototype.attachShadow=function(opts){return shadow=attach.call(this,opts)};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true};
 w.HTMLDialogElement.prototype.close=function(){this.open=false};
 const requests=[];
 w.fetch=async(url,opts)=>{requests.push(JSON.parse(opts.body));return {ok:true,json:async()=>({ok:true,service:'daily',open:true,date:'2026-12-13',features:['Navigation'],campaign:'MyTrip',name:'Test',assignment:'Day 1'})}};
 w.eval(fs.readFileSync(path.join(root,'SutarTech-Daily.js'),'utf8'));
 assert.equal(w.location.hash,'');
 const q=s=>shadow.querySelector(s);
 await q('#open').onclick();assert.equal(requests.length,1);assert.equal(requests[0].action,'dailyStatus');
 assert.equal(q('form').hidden,false,q('#status').textContent);
 q('#area').value='Navigation';q('#result').value='Yes';q('input').checked=true;
 await q('form').onsubmit({preventDefault(){}});
 assert.equal(requests[1].action,'dailySubmit');assert.equal(requests[1].app,'mytrip');assert.equal(requests[1].token,'a'.repeat(64));
 assert.match(q('#status').textContent,/Recorded/);
 q('#exit').click();assert.equal(w.sessionStorage.getItem('st.daily.mytrip'),null);
 }finally{dom.window.close()}
});

test("Private invitation guides Play testers into demo without requesting trip access",async()=>{
  const a=setup(), q=s=>a.document.querySelector(s);
  try {
    q("#joinTesterButton").click(); await tick(); await tick();
    assert.equal(q("#modalTitle").textContent,"Join a private trip");
    assert.equal(q("#modal .modal-text-size"),null);
    const input=q("#testerLinkForm input");
    input.value="https://play.google.com/apps/testing/com.sutartech.mytrip";
    input.dispatchEvent(new a.win.Event("input"));
    assert.match(q("#joinHint").textContent,/Google Play link/);
    q("#testerLinkForm button[type=submit]").click();
    assert.equal(input.getAttribute("aria-invalid"),"true");
    q("#joinStartDemo").click(); await tick();
    assert.ok(q("[data-open-admin-trip]"));
    assert.equal(q("#testerLinkForm"),null);
    assert.deepEqual(a.errors,[]);
  } finally {a.dispose()}
});

test("The pinned demo notice survives tab changes and remains specific to each trip",async()=>{
  const a=setup(), q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="KER27"]').click(); await tick();
    const host=q("#dashboard .workspace > .topbar > #tripNoticeBoard");
    assert.ok(host && !host.hidden);
    const message=q("#tripNoticeText");
    assert.match(message.textContent,/Alappuzha boat jetty/);
    assert.equal(q("#view .ex-notice"),null);
    q("[data-notice-toggle]").click();
    for (const tab of ["itinerary","expenses","overview"]) {
      q('#mainNav [data-tab="'+tab+'"]').click(); await tick();
      assert.equal(q("#tripNoticeText"),message);
      assert.ok(q("#tripNoticeBoard .reading"));
      assert.equal(q("[data-notice-toggle]").getAttribute("aria-label"),"Resume scrolling");
    }
    q("[data-notice-toggle]").click();
    q("#tripNoticeBoard [data-announcement]").click();
    q("#announcementForm [name=announcementEnabled]").checked=false;
    q("#announcementForm").requestSubmit(); await tick();
    assert.ok(host.hidden && !host.children.length);
    assert.ok(q("#view [data-announcement]"));
    q("#allTripsButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    assert.match(host.textContent,/Old Goa/);
    assert.doesNotMatch(host.textContent,/Alappuzha/);
    assert.equal(a.document.querySelectorAll(".ex-notice").length,1);
    q("#allTripsButton").click(); await tick();
    q('[data-open-admin-trip="KER27"]').click(); await tick();
    assert.ok(host.hidden && !host.children.length);
    assert.deepEqual(a.errors,[]);
  } finally { a.dispose(); }
});

test("More shortcuts and pausable trip notice",async()=>{
  const a=setup(), q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    (q('[data-open-admin-trip="GOA26"]')||q('[data-open-admin-trip]')).click(); await tick();
    q("[data-mt-more]").click(); await tick(); await tick();
    assert.ok(q('[data-mt-go="documents"] svg path'));
    const settings=q(".mt-settings");
    assert.equal(settings.open,false);
    assert.ok(q('.mt-more > .mt-more-group [data-mt-action="tester-feedback"]'));
    settings.querySelector("summary").click();
    assert.equal(settings.open,true);
    assert.ok(settings.querySelector(".mt-more-size"));
    assert.ok(settings.querySelector('[data-mt-action="logout"]'));
    settings.querySelector("summary").click();
    assert.equal(settings.open,false);
    assert.equal(q("#modal .modal-text-size"),null);
    q("#closeModal").click();
    q("#view [data-announcement]").click();
    q("#announcementForm [name=announcementEnabled]").checked=true;
    q("#announcementForm textarea").value="Meet at 7 <hotel>";
    q("#announcementForm [name=announcementSpeed]").value="fast";
    q("#announcementForm").requestSubmit(); await tick();
    assert.match(q(".notice-strip span").textContent,/Meet at 7 <hotel>/);
    assert.ok(q('.notice-strip [aria-hidden=true]'));
    q("[data-notice-toggle]").click();
    assert.ok(q(".ex-notice.reading"));
    q("[data-notice-toggle]").click();
    assert.equal(q(".ex-notice.reading"),null);
    assert.deepEqual(a.errors,[]);
  } finally { a.dispose(); }
});

test("Centre plus opens expense amount directly and keeps other actions available",async()=>{
  const a=setup(), q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    (q('[data-open-admin-trip="GOA26"]')||q('[data-open-admin-trip]')).click(); await tick();
    assert.equal(q("[data-mt-plus]").getAttribute("aria-label"),"Add expense");
    q("[data-mt-plus] b").click(); await tick(); await tick();
    const amount=q('#modalBody [data-form="expense"] input[name="amount"]');
    assert.ok(amount);
    assert.equal(a.document.activeElement,amount);
    assert.equal(q(".quick-add-sheet"),null);
    q("#closeModal").click();
    q("[data-ex-add-menu]").click();
    assert.ok(q('[data-quick-add="plan"]'));
    assert.deepEqual(a.errors,[]);
  } finally { a.dispose(); }
});

test("Money opens borrowing and tools without leaving the trip",async()=>{
  const a=setup(), q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    (q('[data-open-admin-trip="GOA26"]')||q('[data-open-admin-trip]')).click(); await tick();
    q('#mtTabbar [data-tab="expenses"]').click();
    const summary=q(".journey-money-summary").textContent;
    for (const view of ["cash","tools","paid","division","settle","expenses"]) {
      const card = '.expense-view-tabs [data-expense-jump="'+view+'"]';
      q(card+' svg[aria-hidden=true] path').dispatchEvent(new a.win.MouseEvent("click",{bubbles:true}));
      assert.equal(q(card).getAttribute("aria-pressed"),"true");
      assert.equal(a.document.querySelectorAll('.expense-view-tabs [aria-pressed=true]').length,1);
      assert.ok(q('[data-expense-view="'+view+'"]'),view);
      assert.equal(q(".journey-money-summary").textContent,summary);
      if(view==="cash") assert.ok(q(".cash-help"));
      if(view==="tools") assert.ok(q(".journey-expense-actions [data-print]"));
    }
    assert.deepEqual(a.errors,[]);
  } finally { a.dispose(); }
});

test("Travel entry keeps the payer and split, and releases amount focus after a valid amount",async()=>{
  const a=setup(), q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    a.win.Date=class extends Date {constructor(...args){super(...(args.length?args:[2026,10,21,12]));}};
    q("[data-mt-plus]").click(); await tick();
    const form=q(".mobile-expense-entry"), fields=form.elements;
    assert.equal(fields.date.value,"2026-11-21");
    const split=()=>[...form.querySelectorAll(".quick-expense-share-disclosure input")].map(i=>i.checked);
    const before=split();
    form.querySelector('[data-bill-category="Cab / fuel / toll"]').click();const taxi=q('[data-expense-preset="3"]');
    taxi.click(); assert.equal(a.document.activeElement,fields.amount);
    fields.amount.value="125";
    fields.paidBy.selectedIndex=1;
    const payer=fields.paidBy.value;
    taxi.click();
    assert.equal(a.document.activeElement,taxi);
    assert.equal(fields.category.value,"Local travel");
    assert.equal(fields.label.value,"Taxi");
    assert.deepEqual(split(),before);
    q(".quick-expense-save").click(); await tick();
    q("[data-mt-plus]").click(); await tick();
    assert.equal(q(".mobile-expense-entry").elements.paidBy.value,payer);
    assert.deepEqual(a.errors,[]);
  } finally {a.dispose();}
});

test("Completed demo has chronological plans without dashboard feedback prompts",async()=>{
  const a=setup(),q=s=>a.document.querySelector(s);
  try {
    a.win.Date=class extends Date {constructor(...args){super(...(args.length?args:[2026,11,14,12]));}};
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    assert.deepEqual(Array.from(a.document.querySelectorAll(".sp-itinerary .timeline-row h3"),h=>h.textContent),
      ["Old Goa churches","Divar Island ferry","South Goa beach day"]);
    assert.equal(a.document.querySelectorAll("#view [data-play-feedback], #view [data-demo-feedback]").length,0);
    assert.equal(q(".demo-feedback-end [data-demo-feedback]"),null);
    assert.equal(q(".rate-reminder"),null);
    for (const selector of [".trip-spending",".trip-memories"]) {
      const details=q(selector);
      assert.ok(details.querySelector("summary small").textContent);
      details.querySelector("summary").click();
      assert.equal(details.open,true);
      details.querySelector("summary").click();
      assert.equal(details.open,false);
    }
    assert.deepEqual(a.errors,[]);
  } finally {a.dispose();}
});

test("Expense shortcuts stay usable through keyboard resize without resetting the bill",async()=>{
  const a=setup(undefined,{height:740,offsetTop:0,scale:1}),q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    q("[data-mt-plus]").click(); await tick();
    const modal=q("#modal"), v=a.win.visualViewport, form=q(".mobile-expense-entry");
    assert.equal(modal.style.getPropertyValue("--expense-height"),"740px");
    form.elements.amount.value="130.50";
    v.height=431.6;
    v.dispatchEvent(new a.win.Event("resize"));
    v.offsetTop=32;
    v.dispatchEvent(new a.win.Event("scroll"));
    assert.equal(modal.style.getPropertyValue("--expense-height"),"431px");
    assert.equal(modal.style.getPropertyValue("--expense-top"),"32px");
    const strip=q(".compact-reason-presets");
    form.querySelector('[data-bill-category=Food]').click();const expected=["Breakfast","Lunch","Dinner","Snacks"];
    assert.equal(strip.children.length,expected.length);
    expected.forEach((name,i)=>{
      strip.children[i].click();
      assert.equal(form.elements.label.value,name);
      assert.equal(strip.querySelectorAll('[aria-pressed="true"]').length,1);
      assert.equal(strip.children[i].getAttribute("aria-pressed"),"true");
    });
    v.scale=1.5;
    v.dispatchEvent(new a.win.Event("resize"));
    assert.equal(modal.style.getPropertyValue("--expense-height"),"");
    assert.equal(form.elements.amount.value,"130.50");
    assert.deepEqual(a.errors,[]);
  } finally {a.dispose();}
});

test("Add to itinerary keeps the selected day, custom title, booking and manual category",async()=>{
  const a=setup(undefined,{height:720,scale:1,offsetTop:0}), q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    q('#mainNav [data-tab="itinerary"]').click();
    q('[data-plan-day="2026-11-20"]').click();
    q('#view [data-add="plan"]').click(); await tick(); await tick();
    const form=q(".plan-entry-form"), fields=form.elements;
    assert.equal(q("#modal .modal-text-size"),null);
    assert.equal(form.querySelectorAll("[data-quick-plan]").length,12);
    assert.equal(fields.date.value,"2026-11-20");
    assert.equal(fields.date.min,"2026-11-19");
    assert.equal(fields.date.max,"2026-11-23");
    assert.ok(q("#planSavedPlaces option"));
    assert.equal(q(".plan-entry-scroll .form-actions"),null);
    assert.ok(q(".plan-entry-form>.form-actions button[type=submit]"));
    fields.title.value="Airport transfer";
    q('[data-quick-plan="Train"]').click();
    assert.equal(fields.category.value,"Travel");
    q('[data-quick-plan="Check-in"]').click();
    assert.equal(fields.title.value,"Check-in · Airport transfer");
    assert.equal(fields.category.value,"Stay");
    fields.category.value="Other";
    fields.category.dispatchEvent(new a.win.Event("change",{bubbles:true}));
    q('[data-quick-plan="Cab"]').click();
    assert.equal(fields.title.value,"Cab · Airport transfer");
    assert.equal(fields.category.value,"Other");
    assert.equal(q('[data-quick-plan][aria-pressed="true"]').dataset.quickPlan,"Cab");
    assert.equal(form.querySelectorAll('[aria-pressed="true"]').length,1);
    assert.equal(q("[data-plan-category]").textContent,"Other");
    fields.date.value="2026-11-21";
    fields.date.dispatchEvent(new a.win.Event("input",{bubbles:true}));
    assert.match(q("[data-plan-date-label]").textContent,/21/);
    fields.time.value="08:45"; fields.place.value="Dabolim";
    fields.notes.value="Arrive early";
    fields.bookingRef.value="DEMO123"; fields.cost.value="850";
    fields.photoUrl.value="invalid";
    form.requestSubmit();
    assert.equal(q(".plan-booking-fields").closest("details").open,true);
    fields.photoUrl.value="";
    const v=a.win.visualViewport;
    v.height=418; v.dispatchEvent(new a.win.Event("resize"));
    assert.equal(q("#modal").style.getPropertyValue("--plan-height"),"418px");
    form.requestSubmit(); await tick();
    assert.ok(q("#modal.hidden"));
    assert.equal(q(".plan-filter-row .active").dataset.planDay,"2026-11-21");
    const row=[...a.document.querySelectorAll("#view [data-plan-row]")].find(r=>r.textContent.includes("Cab · Airport transfer"));
    assert.ok(row);
    assert.match(row.textContent,/Dabolim/);
    assert.match(row.textContent,/DEMO123/);
    assert.deepEqual(a.errors,[]);
  } finally { a.dispose(); }
});

test("A shortcut-only plan is protected on cancel and dates default to today during a trip",async()=>{
  const a=setup(),q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    a.win.Date=class extends Date {constructor(...args){super(...(args.length?args:[2026,10,21,12]));}};
    q('#view [data-add="plan"]').click();
    const form=q(".plan-entry-form");
    assert.equal(form.elements.date.value,"2026-11-21");
    q('[data-quick-plan="Lunch"]').click();
    assert.equal(form.elements.title.value,"Lunch");
    assert.equal(form.elements.category.value,"Food");
    a.win.confirm=()=>false;
    q("#closeModal").click();
    assert.ok(form.isConnected);
    assert.equal(form.elements.title.value,"Lunch");
    form.elements.title.value="Concert";
    form.elements.title.dispatchEvent(new a.win.Event("input",{bubbles:true}));
    assert.equal(q('[data-quick-plan][aria-pressed="true"]'),null);
    assert.equal(form.elements.category.value,"");
    a.win.confirm=()=>true;
    q(".plan-entry-form [data-cancel]").click();
    assert.ok(!form.isConnected);
    assert.deepEqual(a.errors,[]);
  } finally { a.dispose(); }
});

test("A plan card keeps six named actions, inline edits and delete confirmation separate", async () => {
  const a = setup(), q = selector => a.document.querySelector(selector);
  try {
    // jsdom has no CSS.escape. The demo uses simple alphanumeric plan IDs.
    a.win.CSS ??= {};
    a.win.CSS.escape ??= value => String(value);
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    q('#mainNav [data-tab="itinerary"]').click();
    const rows = () => a.document.querySelectorAll("#view [data-plan-row]");
    const count = rows().length, first = rows()[0], id = first.dataset.planRow;
    const card = () => q(`#view [data-plan-row="${id}"]`);
    const action = name => card().querySelector(`.plan-card-actions [data-${name}]`);
    const clickIcon = name => action(name).querySelector("svg").dispatchEvent(new a.win.MouseEvent("click", { bubbles: true }));
    const bar = first.querySelector(".plan-card-actions");
    assert.ok(bar.getAttribute("aria-label").includes(first.querySelector(".plan-cell-title b").textContent));
    assert.deepEqual(Array.from(bar.children, b => b.textContent), ["Done", "Payment", "Row edit", "Copy", "Edit", "Delete"]);
    for (const button of bar.children) {
      assert.ok(button.getAttribute("aria-label").startsWith(button.textContent));
      assert.ok(button.querySelector('svg[aria-hidden="true"]'));
    }
    clickIcon("toggle-plan-done"); await tick();
    assert.equal(action("toggle-plan-done").getAttribute("aria-pressed"), "true");
    clickIcon("toggle-plan-done"); await tick();
    assert.equal(action("toggle-plan-done").getAttribute("aria-pressed"), "false");
    clickIcon("row-edit-plan");
    assert.ok(q("[data-plan-row-form] [data-cancel-plan-row]"));
    assert.equal(q("[data-plan-row-form] .plan-card-actions"), null);
    q("[data-cancel-plan-row]").click();
    clickIcon("edit"); await tick();
    assert.equal(q("#editRecordForm").elements.title.value, first.querySelector(".plan-cell-title b").textContent);
    q("#closeModal").click();
    clickIcon("row-delete-plan");
    assert.equal(q(".plan-row-deleting .plan-card-actions"), null);
    assert.equal(q("[data-confirm-plan-delete]").dataset.confirmPlanDelete, id);
    q("[data-cancel-plan-delete]").click();
    assert.equal(rows().length, count);
    clickIcon("duplicate-plan"); await tick();
    assert.equal(rows().length, count + 1);
    clickIcon("plan-pay"); await tick();
    const payment = q("#planPaymentForm");
    payment.elements.amount.value = "420";
    payment.requestSubmit(); await tick();
    assert.equal(action("plan-pay").textContent, "Paid");
    assert.ok(action("plan-pay").classList.contains("on"));
    assert.ok(card().querySelector(".plan-paid-tag").textContent.includes("420"));
    assert.deepEqual(a.errors, []);
  } finally { a.dispose(); }
});

test("Family division previews three couples, separates the taxi payer and reconciles every paise", async () => {
  const app = setup(), q = selector => app.document.querySelector(selector);
  const change = (node, value) => {
    if (value !== undefined) node.value = value;
    node.dispatchEvent(new app.win.Event("change", {bubbles:true}));
  };
  const choose = (name, value) => change(q('#splitForm [data-name="' + name + '"]'), value);
  const save = async form => { form.dispatchEvent(new app.win.Event("submit", {bubbles:true, cancelable:true})); await tick(); };
  const rows = parent => [...q(parent + " .family-totals tbody").rows].filter(row => row.cells.length === 3)
    .map(row => [...row.cells].map(cell => cell.textContent));
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    q('#mainNav [data-tab="expenses"]').click(); await tick();
    q('[data-expense-jump="division"]').click(); await tick();
    assert.equal(rows("#view").length, 6);
    q(".family-setup").click(); await tick();
    choose("Anita","with:Sarada"); choose("Meera","with:Rohan"); choose("Neha","with:Vikram");
    // Earlier per-person paise allocations stay fixed when couples are grouped.
    const preview = [["Sarada family","₹29,340","₹10,816.7"],["Rohan family","₹3,110","₹10,816.66"],["Vikram family","₹0","₹10,816.64"]];
    assert.deepEqual(rows("#splitPreview"), preview);
    assert.equal(rows("#view").length,6);
    q("#splitForm [data-cancel]").click(); await tick();
    assert.equal(rows("#view").length,6);
    q(".family-setup").click(); await tick();
    choose("Anita","with:Sarada"); choose("Meera","with:Rohan"); choose("Neha","with:Vikram");
    await save(q("#splitForm"));
    assert.deepEqual(rows("#view"), preview);
    assert.match(q(".family-contributions").textContent,/Sarada paid ₹19,700 · Anita paid ₹9,640/);
    const openTaxi = async () => { q(".family-bills").open = true; q('[data-edit-shares][data-id="e4"]').click(); await tick(); return q("#editRecordForm"); };
    const edit = await openTaxi();
    assert.ok(edit.querySelector(".quick-expense-share-disclosure").open);
    assert.equal(edit.elements.paidBy.tagName,"SELECT");
    assert.equal(edit.elements.paidBy.value,"Sarada");
    change(edit.elements.paidBy, "Neha");
    const picks = [...edit.querySelectorAll('[name="sharedUnit"]')];
    assert.equal(picks.length,3);
    picks[2].click();
    assert.match(edit.querySelector(".quick-expense-share-preview").textContent,/Neha pays this bill.*no share/);
    assert.equal(edit.querySelector(".quick-exact-shares"),null);
    await save(edit);
    assert.deepEqual(rows("#view"), [["Sarada family","₹28,140","₹11,016.7"],["Rohan family","₹3,110","₹11,016.66"],["Vikram family","₹1,200","₹10,416.64"]]);
    const again = await openTaxi();
    assert.equal(again.elements.paidBy.value,"Neha");
    assert.deepEqual([...again.querySelectorAll('[name="sharedUnit"]')].map(el => el.checked),[true,true,false]);
    q("#editRecordForm [data-cancel]").click(); await tick();
    q('[data-expense-jump="paid"]').click(); await tick();
    assert.match(q(".expense-payer-breakdowns").textContent,/Neha.*₹1,200/);
    const balanceRows=[...q(".money-balance-cards").children];
    assert.equal(balanceRows.length,3);
    assert.deepEqual(balanceRows.map(card=>[card.querySelector(".money-balance-name").textContent,
      ...[...card.querySelectorAll(".money-balance-values dd")].map(el=>el.textContent)]),
      [["Sarada family","₹28,140","₹11,016.7"],["Rohan family","₹3,110","₹11,016.66"],["Vikram family","₹1,200","₹10,416.64"]]);
    assert.match(balanceRows[2].querySelector(".money-contributions").textContent,/Neha₹1,200/);
    assert.equal(balanceRows[2].querySelector(".money-net strong").textContent,"₹9,216.64");
    q('[data-expense-jump="settle"]').click(); await tick();
    assert.deepEqual([...app.document.querySelectorAll("[data-settle-amount]")].map(n => [n.dataset.settleFrom,n.dataset.settleTo,n.dataset.settleAmount]),
      [["Vikram family","Sarada family","9216.64"],["Rohan family","Sarada family","7906.66"]]);
    assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join("\n"));
  } finally { app.dispose(); }
});

test("Family setup blocks circular choices, absent leads, empty and orphaned bill selections", async () => {
  const app=setup(), q=s=>app.document.querySelector(s);
  const choose=(name,value)=>{const s=q('#splitForm [data-name="'+name+'"]');s.value=value;s.dispatchEvent(new app.win.Event("change",{bubbles:true}));};
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    q('#mainNav [data-tab="expenses"]').click(); await tick();
    q('[data-expense-jump="division"]').click(); await tick();
    q(".family-bills").open=true;
    q('[data-edit-shares][data-id="e4"]').click(); await tick();
    const edit=q("#editRecordForm");
    for(const input of edit.querySelectorAll('[name="sharedUnit"]')) input.click();
    edit.querySelector("details.quick-expense-share-disclosure").open=false;
    edit.dispatchEvent(new app.win.Event("submit",{bubbles:true,cancelable:true})); await tick();
    assert.equal(q("#editRecordForm"),edit);
    assert.ok(edit.querySelector("details.quick-expense-share-disclosure").open);
    edit.querySelector('[name="sharedUnit"][value="0"]').click();
    edit.dispatchEvent(new app.win.Event("submit",{bubbles:true,cancelable:true})); await tick();
    q(".family-setup").click(); await tick();
    const blocked=pattern=>{assert.ok(q('#splitForm [type="submit"]').disabled);assert.match(q("#splitError").textContent,pattern);};
    choose("Sarada","with:Anita"); choose("Anita","with:Sarada"); blocked(/circle/);
    choose("Anita","none"); blocked(/Anita is not sharing/);
    choose("Sarada","none"); blocked(/Airport taxi/);
    for(const name of ["Rohan","Meera","Vikram","Neha"]) choose(name,"none");
    blocked(/At least one/);
    choose("Sarada","own");
    blocked(/responsible for an existing expense/);
    for(const name of ["Anita","Rohan","Meera","Vikram","Neha"]) choose(name,"own");
    assert.ok(!q('#splitForm [type="submit"]').disabled);
    assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join("\n"));
  } finally { app.dispose(); }
});

test("Phone Add expense keeps an excluded payer separate from a family and a solo traveller", async () => {
  const app=setup("https://example.test/MyTrip/?source=android",{width:320,height:640},true),q=s=>app.document.querySelector(s);
  try {
    app.win.matchMedia=query=>({matches:query==="(max-width: 760px)",addEventListener(){},removeEventListener(){},addListener(){}});
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    app.win.__clearFixtureExpenses();
    q('#mainNav [data-tab="expenses"]').click(); await tick();
    q('[data-expense-jump="division"]').click(); await tick();
    q(".family-setup").click(); await tick();
    q('#splitForm [data-name="Anita"]').value="with:Sarada";
    q('#splitForm [data-name="Neha"]').value="none";
    q("#splitForm").dispatchEvent(new app.win.Event("submit",{bubbles:true,cancelable:true})); await tick();
    q('#view [data-add="expense"]').click(); await tick();
    const form=q('#modalBody [data-form="expense"]');
    form.elements.amount.value="100.01"; form.elements.label.value="Ferry test"; form.elements.paidBy.value="Neha";
    const shares=[...form.querySelectorAll('[name="sharedUnit"]')];
    assert.equal(shares.length,4);
    shares[2].click(); shares[3].click();
    assert.equal(form.querySelector(".quick-exact-shares"),null);
    assert.match(form.querySelector(".quick-expense-share-preview").textContent,/Neha pays this bill.*no share/);
    form.dispatchEvent(new app.win.Event("submit",{bubbles:true,cancelable:true})); await tick();
    assert.equal(q('[data-expense-view]').dataset.expenseView,"expenses");
    q('[data-expense-jump="division"]').click(); await tick();
    assert.match(q(".family-totals").textContent,/NehaNot sharing₹100.01₹0/);
    assert.deepEqual([...q(".family-totals tfoot").querySelectorAll("td")].map(n=>n.textContent),["₹100.01","₹100.01"]);
    assert.equal(app.errors.length,0,app.errors.map(e=>e.message).join("\n"));
  } finally { app.dispose(); }
});

test("Quick entry keeps share amounts out of the form and opens the next bill with a fresh split",async()=>{
  const a=setup(undefined,{height:432,offsetTop:0,scale:1}), q=s=>a.document.querySelector(s);
  try {
    a.win.matchMedia=query=>({matches:query==="(max-width: 760px)",addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    q("[data-mt-plus] b").click(); await tick();
    const form=q(".mobile-expense-entry"), {amount,label,paidBy}=form.elements;
    const set=value=>{amount.value=value;amount.dispatchEvent(new a.win.Event("input",{bubbles:true}));};
    assert.equal(q(".expense-trip-name").textContent,"Goa Escape");
    assert.equal(a.document.activeElement,amount);
    assert.equal(amount.getAttribute("enterkeyhint"),"next");
    assert.equal(q("#modal").style.getPropertyValue("--expense-height"),"432px");
    set("100");
    assert.equal(q(".expense-each"),null);
    set("0");
    assert.equal(q(".expense-each"),null);
    assert.equal(q(".quick-expense-save").textContent,"Save expense");
    set("1200");
    assert.equal(q(".expense-each"),null);
    assert.equal(q(".quick-expense-save").textContent,"Save expense · ₹1,200");
    const enter=new a.win.KeyboardEvent("keydown",{key:"Enter",bubbles:true,cancelable:true});
    amount.dispatchEvent(enter);
    assert.ok(enter.defaultPrevented);
    assert.equal(a.document.activeElement,label);
    form.querySelector('[data-bill-category="Cab / fuel / toll"]').click();q('[data-expense-preset="3"]').click();
    paidBy.selectedIndex=1;
    const payer=paidBy.value;
    form.querySelector('[name="sharedUnit"]').click();
    assert.equal(q(".expense-each"),null);
    q("[data-again]").click(); await tick();
    const next=q(".mobile-expense-entry");
    assert.notEqual(form,next);
    assert.equal(next.elements.amount.value,"");
    assert.equal(next.elements.label.value,"");
    assert.equal(next.elements.paidBy.value,payer);
    assert.equal(next.querySelectorAll('[name="sharedUnit"]:checked').length,6);
    assert.match(q(".expense-trip-name").textContent,/₹1,200 saved/);
    assert.equal(a.document.activeElement,next.elements.amount);
    assert.equal(q(".quick-expense-save").textContent,"Save expense");
    next.elements.amount.value="15";
    next.elements.amount.dispatchEvent(new a.win.Event("input",{bubbles:true}));
    assert.equal(q(".expense-trip-name").textContent,"Goa Escape");
    assert.equal(q(".quick-expense-save").textContent,"Save expense · ₹15");
    assert.deepEqual(a.errors,[]);
  }finally{a.dispose();}
});

test("Choosing a recent item closes the picker and keeps the new amount and payer",async()=>{
  const a=setup(),q=s=>a.document.querySelector(s);
  try {
    q("#previewDemoButton").click(); await tick();
    q('[data-open-admin-trip="GOA26"]').click(); await tick();
    q("[data-mt-plus]").click(); await tick();
    const form=q(".mobile-expense-entry"), recent=q(".expense-recent-presets");
    const {amount,paidBy,label}=form.elements;
    amount.value="99.99";
    amount.dispatchEvent(new a.win.Event("input",{bubbles:true}));
    const payer=paidBy.value;
    form.querySelector('[data-bill-category="Cab / fuel / toll"]').click();q('[data-expense-preset="3"]').click();
    recent.querySelector("summary").click();
    assert.ok(recent.open);
    const item=recent.querySelector(".recent-expense-preset");
    item.click();
    assert.ok(!recent.open);
    assert.equal(item.getAttribute("aria-pressed"),"true");
    assert.equal(form.querySelectorAll('.expense-preset-strip[aria-label] [aria-pressed=true]').length,0);
    assert.equal(label.value,item.textContent);
    assert.equal(amount.value,"99.99");
    assert.equal(paidBy.value,payer);
    assert.equal(q(".quick-expense-save").textContent,"Save expense · ₹99.99");
    q(".quick-expense-save").click(); await tick();
    assert.ok(q("#modal").classList.contains("hidden"));
    assert.ok(q("#toast").textContent.includes("₹99.99 expense saved · Paid by "+payer));
    assert.deepEqual(a.errors,[]);
  }finally{a.dispose();}
});


test("Whole-trip Money overview stays independent of bill filters and its links switch views",async()=>{
  const a=setup(),q=s=>a.document.querySelector(s);
  try {
    a.win.HTMLElement.prototype.scrollIntoView=()=>{};
    q("#previewDemoButton").click();await tick();
    q('[data-open-admin-trip="GOA26"]').click();await tick();
    q('#mainNav [data-tab="expenses"]').click();await tick();
    const overview=q(".money-overview").textContent;
    assert.match(overview,/All 5 saved bills/);
    const filters=q("[data-journey-filters]");
    filters.querySelector("input[type=search]").value="NO-BILL-MATCHES-THIS";
    filters.dispatchEvent(new a.win.Event("submit",{bubbles:true,cancelable:true}));await tick();
    assert.match(q(".expense-filter-result").textContent,/0 of 5 expenses/);
    assert.equal(q(".money-overview").textContent,overview);
    q('.money-overview [data-expense-jump="settle"]').click();await tick();
    assert.equal(q("[data-expense-view]").dataset.expenseView,"settle");
    const payment=q(".money-transfer-card");
    assert.ok(payment.querySelector("[data-settle-amount]"));
    assert.match(payment.querySelector(".money-transfer-route").textContent,/From.*To/s);
    q('[data-expense-jump="paid"]').click();await tick();
    assert.equal(q(".money-balance-cards").children.length,6);
    assert.equal(q(".money-paid-bills").open,false);
    assert.deepEqual(a.errors,[]);
  }finally{a.dispose();}
});

test("Payer buttons, reviewed calculation and relative dates save the real selected bill fields",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try{
  a.win.Date=class extends Date{constructor(...args){super(...(args.length?args:[2026,10,21,12]));}};
  q("#previewDemoButton").click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  q('[data-mt-plus]').click();await tick();
  const form=q(".mobile-expense-entry"), initialShares=[...form.querySelectorAll('[name="sharedUnit"]')].map(e=>e.checked);
  assert.equal(form.querySelectorAll('[data-entry-payer]').length,6);
  form.querySelector('[data-entry-payer="Neha"]').click();
  assert.equal(form.elements.paidBy.value,"Neha");
  assert.equal(form.querySelector('[data-entry-payer="Neha"]').getAttribute("aria-pressed"),"true");
  assert.equal(form.querySelectorAll('[data-entry-payer][aria-pressed=true]').length,1);
  const calc=form.querySelector(".entry-calculator");calc.open=true;
  calc.querySelector("input").value="250 + 180 + 70";
  assert.equal(form.elements.amount.value,"");
  calc.querySelector("[data-use-calculation]").click();
  assert.equal(form.elements.amount.value,"500");assert.equal(calc.open,false);
  calc.open=true;calc.querySelector("input").value="2/0";
  calc.querySelector("[data-use-calculation]").click();
  assert.equal(form.elements.amount.value,"500");
  assert.match(calc.querySelector("[role=status]").textContent,/divide by zero/);
  calc.open=false;
  form.querySelector('[data-bill-category="Cab / fuel / toll"]').click();form.querySelector('[data-expense-preset="3"]').click();
  assert.equal(form.elements.category.value,"Local travel");
  assert.ok(form.elements.category.selectedOptions[0].textContent.includes("Local travel"));
  form.querySelector('[data-entry-date="2026-11-20"]').click();
  assert.equal(form.elements.date.value,"2026-11-20");
  assert.deepEqual([...form.querySelectorAll('[name="sharedUnit"]')].map(e=>e.checked),initialShares);
  assert.equal(form.querySelector(".expense-each"),null);
  q(".quick-expense-save").click();await tick();
  q('[data-mt-plus]').click();await tick();
  assert.equal(q(".mobile-expense-entry").elements.paidBy.value,"Neha");
  assert.deepEqual(a.errors,[]);
 }finally{a.dispose();}
});

test("Quick Find reveals plans and places, clears hiding day filters and includes checklist and vault",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try{
  a.win.HTMLElement.prototype.scrollIntoView=()=>{};
  q("#previewDemoButton").click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  q('#mainNav [data-tab="itinerary"]').click();await tick();
  const day=q('[data-plan-day="2026-11-19"]');assert.ok(day);day.click();await tick();assert.equal(q('[data-plan-row="i5"]'),null);
  const search=async text=>{q('[data-open-quick-find]').click();await tick();q("#quickFindInput").value=text;q("#quickFindInput").dispatchEvent(new a.win.Event("input",{bubbles:true}));};
  await search("South Goa beach day");
  q("#quickFindResults button").click();await tick();await tick();
  assert.equal(q(".quick-find-hit .plan-cell-title>b").textContent,"South Goa beach day");
  await search("Fontainhas");
  const place=[...a.document.querySelectorAll("#quickFindResults button")].find(e=>e.querySelector("small")?.textContent==="PLACE");
  assert.ok(place);place.click();await tick();await tick();
  assert.equal(q(".quick-find-hit h3").textContent,"Fontainhas");
  await search("Checklist");assert.ok(q("#quickFindResults").textContent.includes("Checklist"));
  q("#quickFindResults button").click();await tick();
  assert.ok(q(".ck-wrap"));
  await search("Document vault");assert.ok(q("#quickFindResults").textContent.includes("Document vault"));
  q("#quickFindResults button").click();await tick();
  assert.ok(q(".doc-vault"));
  assert.deepEqual(a.errors,[]);
 }finally{a.dispose();}
});

test("Optional sorting keeps the Money totals unchanged and compact navigation retains accessible labels",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try {
  const oldBrand=q(".sidebar-brand-row .brand"), oldRow=q(".sidebar-brand-row");
  oldRow.before(oldBrand);oldRow.remove();
  assert.equal(q("#sidebarCompactToggle"),null);
  q("#previewDemoButton").click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  q('#mainNav [data-tab="expenses"]').click();await tick();
  const before=q(".spent-card").textContent;
  const select=q("[data-expense-sort]");assert.equal(select.value,"newest");
  select.value="amount-desc";select.dispatchEvent(new a.win.Event("change",{bubbles:true}));await tick();
  assert.equal(q(".spent-card").textContent,before);
  assert.match(q(".expense-record-panel .expense-description").textContent,/Casa Sol/);
  q("#sidebarCompactToggle").click();
  assert.ok(a.document.body.classList.contains("mt-sidebar-collapsed"));
  assert.equal(q("#sidebarCompactToggle").getAttribute("aria-expanded"),"false");
  assert.equal(q('#mainNav [data-tab="expenses"]').getAttribute("aria-label"),"Money");
  assert.equal(a.win.localStorage.getItem("mytrip_compact_navigation_v1"),"true");
  q("#sidebarCompactToggle").click();assert.ok(!a.document.body.classList.contains("mt-sidebar-collapsed"));
  assert.deepEqual(a.errors,[]);
 } finally {a.dispose();}
});

test("Desktop single-key shortcuts require opt-in and stay inactive in text fields and forms",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 const key=(text,target=a.document.body)=>target.dispatchEvent(new a.win.KeyboardEvent("keydown",{key:text,bubbles:true,cancelable:true}));
 try {
  q("#previewDemoButton").click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  key("n");assert.equal(q(".mobile-expense-entry"),null);
  q("[data-mt-more]").click();await tick();
  const toggle=q("[data-keyboard-toggle]");assert.ok(toggle);assert.equal(toggle.checked,false);
  toggle.click();assert.equal(a.win.localStorage.getItem("mytrip_keyboard_shortcuts_v1"),"on");
  q("#closeModal").click();await tick();
  key("3");await tick();assert.ok(q(".journey-expenses"));
  key("n",q('[name="query"]'));assert.equal(q(".mobile-expense-entry"),null);
  key("n");await tick();assert.ok(q(".mobile-expense-entry"));
  key("2");await tick();assert.ok(q(".mobile-expense-entry"));
  assert.deepEqual(a.errors,[]);
 } finally {a.dispose();}
});

test("Phone Money has three primary views and summary sharing opens a review without sending",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try {
  a.win.matchMedia=query=>({matches:query==='(max-width: 760px)',addEventListener(){},removeEventListener(){},addListener(){}});
  q('#previewDemoButton').click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  q('#mtTabbar [data-tab=expenses]').click();await tick();
  assert.equal(q('.compact-money-tabs').querySelectorAll('button').length,3);
  assert.ok(q('.money-secondary-views [data-expense-jump=division]'));
  q('.compact-money-tabs [data-expense-jump=settle]').click();await tick();
  q('[data-share-trip-summary]').click();await tick();
  const field=q('.trip-summary-preview textarea');assert.ok(field.readOnly);assert.match(field.value,/Goa Escape/);
  assert.match(q('.trip-summary-preview a').getAttribute('href'),/^https:\/\/wa.me\/\?text=/);
  assert.equal(a.requests.filter(url=>/wa.me/.test(url)).length,0);
  assert.deepEqual(a.errors,[]);
 }finally{a.dispose();}
});

test("Phone expense More exposes inline row editing and saves the existing entry",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try {
  a.win.matchMedia=query=>({matches:query==='(max-width: 760px)',addEventListener(){},removeEventListener(){},addListener(){}});
  q('#previewDemoButton').click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  q('#mtTabbar [data-tab=expenses]').click();await tick();
  const card=q('.journey-mobile-bill'),id=card.querySelector('[data-view-expense]').dataset.viewExpense;
  assert.ok(card.querySelector('[data-edit]'));
  assert.ok(card.querySelector('.expense-more-panel').hidden);
  const moreButton=card.querySelector('[data-expense-more]');moreButton.click();
  assert.equal(moreButton.getAttribute('aria-expanded'),'true');
  assert.equal(card.querySelector('.expense-more-panel').hidden,false);
  moreButton.click();assert.ok(card.querySelector('.expense-more-panel').hidden);
  moreButton.click();
  card.querySelector('[data-row-edit-expense]').click();await tick();
  const form=q('[data-expense-row-form]');assert.equal(form.dataset.expenseRowForm,id);
  form.elements.label.value='Updated walk tickets';form.elements.amount.value='801';
  form.requestSubmit();await tick();
  assert.equal(q('[data-expense-row-form]'),null);
  const updated=a.document.querySelector('[data-view-expense="'+id+'"]');
  assert.match(updated.textContent,/Updated walk tickets/);assert.match(updated.closest("tr").textContent,/801/);
  assert.equal(a.document.querySelectorAll('.journey-mobile-bill').length,5);
  assert.deepEqual(a.errors,[]);
 }finally{a.dispose();}
});

test("Plan toolbar has four controls and keeps printing inside its menu",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try {
  a.win.matchMedia=query=>({matches:query==='(max-width: 760px)',addEventListener(){},removeEventListener(){},addListener(){}});
  q('#previewDemoButton').click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  q('#mtTabbar [data-tab=itinerary]').click();await tick();
  const toolbar=q('.plan-toolbar-compact');
  assert.equal(toolbar.querySelectorAll(':scope>button,:scope>details').length,4);
  assert.equal(toolbar.querySelector(':scope>[data-print="itinerary"]'),null);
  const menu=toolbar.querySelector('details');assert.match(menu.querySelector('summary').textContent,/Print/);
  menu.querySelector('summary').click();assert.ok(menu.open);
  assert.ok(menu.querySelector('[data-print="itinerary"]'));
  assert.ok(menu.querySelector('[data-reset-plan-columns]'));
  menu.querySelector('[data-close-print-menu]').click();assert.equal(menu.open,false);
  assert.match(toolbar.querySelector('[data-plan-view]').getAttribute('aria-label'),/Switch to/);
  assert.deepEqual(a.errors,[]);
 }finally{a.dispose();}
});

// The public entry must remain usable even when the optional monitoring script loads.
test("Welcome keeps Demo and Google Play feedback before login without a monitoring gate",async()=>{
 const a=setup(),w=a.win,d=a.document;
 try{
  const original=w.Element.prototype.attachShadow;w.Element.prototype.attachShadow=function(options){return original.call(this,{...options,mode:'open'})};
  w.HTMLDialogElement.prototype.showModal=function(){this.open=true};w.HTMLDialogElement.prototype.close=function(){this.open=false};
  const script=d.createElement('script');script.dataset.app='mytrip';script.dataset.endpoint='https://usage.example.test/exec';Object.defineProperty(d,'currentScript',{value:script,configurable:true});
  w.eval(fs.readFileSync(path.join(root,'SutarTech-Usage.js'),'utf8'));
  const settings=[...d.querySelectorAll('body>div')].find(el=>el.shadowRoot)?.shadowRoot;assert.ok(settings);
  assert.equal(settings.querySelector('#open').hidden,true);assert.ok(d.getElementById('testerFeedbackButton'));assert.match(d.getElementById('previewDemoButton').textContent,/Try Demo.*No Login Required/);
  d.getElementById('previewDemoButton').click();await tick();
  assert.equal(d.getElementById('accountHub').classList.contains('hidden'),false);assert.equal(settings.querySelector('dialog').open,false);assert.equal(d.getElementById('demoHubFeedback').hidden,false);assert.ok(d.querySelector('#demoHubFeedback [data-demo-feedback]'));assert.equal(a.requests.filter(url=>url.includes('usage.example.test')).length,0);
  d.getElementById('hubSignOut').click();await tick();assert.equal(d.getElementById('accessScreen').classList.contains('hidden'),false);assert.equal(settings.querySelector('#open').hidden,true);assert.equal(settings.querySelector('dialog').open,false);assert.ok(!d.body.textContent.includes('Signed out. Login is required again.'));
  assert.equal(a.errors.length,0,a.errors.map(e=>e.message).join('\n'));
 }finally{a.dispose()}
});

test("Smart settlement shows totals, records a partial payment, shares only the current settlement and refreshes the balance",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try{
  q("#previewDemoButton").click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();
  q('#mainNav [data-tab="expenses"]').click();await tick();q('[data-expense-jump="settle"]').click();await tick();
  const show=q('[data-settle-toggle="show"]');if(show){show.click();await tick();}
  assert.ok(q(".smart-settlement-summary"));assert.match(q(".smart-settlement-summary").textContent,/Remaining to settle.*Trip expenses.*Repayments recorded/s);
  const initial=q("[data-settle-amount]"),amt=Number(initial.dataset.settleAmount);initial.click();await tick();
  const form=q('[data-form="settlement"]');assert.equal(Number(form.elements.amount.value),amt);
  q("[data-settle-partial]").click();assert.equal(form.elements.amount.value,"");
  form.elements.amount.value=String(Math.max(.01,Math.round(amt*50)/100));form.elements.amount.dispatchEvent(new a.win.Event("input",{bubbles:true}));
  assert.match(q(".settle-payment-preview").textContent,/Remaining on this suggested payment/);
  const part=Number(form.elements.amount.value);
  form.elements.reference.value="PRIVATE-REF-ABC";form.dispatchEvent(new a.win.Event("submit",{bubbles:true,cancelable:true}));await tick();
  assert.equal(a.document.querySelectorAll(".settle-settled").length,1);
  assert.ok(q(".smart-settlement-summary").textContent.includes(new Intl.NumberFormat("en-IN",{style:"currency",currency:"INR",minimumFractionDigits:0,maximumFractionDigits:2}).format(part))||q(".settle-settled").textContent.includes(String(part)));
  q("[data-share-settlement-summary]").click();await tick();
  const text=q(".settlement-summary-preview textarea").value;
  assert.match(text,/Recorded repayments:/);assert.match(text,/Remaining payments:/);assert.match(text,/WHO PAYS WHOM/);assert.ok(!text.includes("PRIVATE-REF-ABC"));assert.ok(!text.includes("itinerary plans"));
  assert.ok(q('.settlement-summary-preview a').href.startsWith("https://wa.me/"));
  assert.deepEqual(a.errors,[]);
 }finally{a.dispose();}
});

test("Spending insights drill into exact saved bills by category, bill date or payer without changing whole-trip totals",async()=>{
 const a=setup(),q=s=>a.document.querySelector(s);
 try{
  a.win.HTMLElement.prototype.scrollIntoView=()=>{};
  q("#previewDemoButton").click();await tick();q('[data-open-admin-trip="GOA26"]').click();await tick();q('#mainNav [data-tab="expenses"]').click();await tick();
  const total=q(".spent-card strong").textContent;
  const search=q('[data-journey-filters] input[name="query"]');search.value="This will not match";search.closest("form").dispatchEvent(new a.win.Event("submit",{bubbles:true,cancelable:true}));await tick();
  q('.money-overview [data-expense-jump="tools"]').click();await tick();
  for(const mode of ["category","day","payer"]){
   q('[data-insight-mode="'+mode+'"]').click();await tick();
   const group=q('[data-insight-filter="'+mode+'"]'),value=group.dataset.insightValue,match=group.getAttribute("aria-label").match(/View (\d+) bills/)[1];
   group.click();await tick();
   assert.equal(q("[data-expense-view]").dataset.expenseView,"expenses");
   assert.equal(q(".spent-card strong").textContent,total);
   assert.match(q(".expense-filter-result").textContent,new RegExp(match+" of 5 expenses"));
   assert.equal(q('[data-journey-filters] input[name="query"]').value,"");
   if(mode==="category")assert.equal(q('[data-journey-filters] select[name="category"]').value,value);
   if(mode==="payer")assert.equal(q('[data-journey-filters] select[name="payer"]').value,value);
   if(mode==="day"){assert.equal(q('[data-journey-filters] input[name="from"]').value,value);assert.equal(q('[data-journey-filters] input[name="to"]').value,value);}
   assert.ok(q(".expense-filter-labels i"));
   q(".expense-filter-labels [data-journey-clear]").click();await tick();assert.match(q(".expense-filter-result").textContent,/5 of 5 expenses/);
   q('.expense-view-tabs [data-expense-jump="tools"]').click();await tick();
  }
  assert.deepEqual(a.errors,[]);
 }finally{a.dispose();}
});
