# MyTrip family sharing — frontend 4.101.0 / backend 4.35.0

In a trip, open **Money → Family division → Set up or edit families**. The same controls work in the Android web app and desktop dashboard.

1. Keep one family member on **Own share**, and choose **Same family as** that person for their spouse and children. A solo traveller can keep their own share.
2. Use **Add a child / traveller without a login** for children or relatives who do not need an account. Enter a distinct name and select their family.
3. Choose the default for new expenses:

| Setting | Result |
| --- | --- |
| Equal per family — ignore family size | Each participating family counts as one share, regardless of adults or children. Ages are optional. |
| By expense type | Shared food uses age shares. Stay/cab costs divide equally between families. Train/flight expenses use actual family amounts. |

For shared food, age is measured at the start of the trip: **0–6 inclusive: 0%; 7–11 inclusive: 40%; 12 and above: 100% of an adult share**. These are the trip's agreed sharing rules, not restaurant or transport pricing rules.

## Adding expenses

Enter amount, reason, category and payer. A visible preview shows each family's amount. Open **Who shares this expense? → Change split** to choose another method, exclude a family, enter actual amounts, exclude someone who skipped a shared meal, or add family-specific charges included within the bill total. **See calculation** explains the result. Who paid is independent of who bears the cost.

- Two adults in Family A and two adults plus children aged 6 and 13 in Family B: a ₹2,000 shared meal divides **₹800 / ₹1,200**.
- The same bill in equal-family mode divides **₹1,000 / ₹1,000**.
- A ₹6,500 room bill containing ₹6,000 shared accommodation plus a ₹500 extra bed for Family B divides **₹3,000 / ₹3,500**.
- Buffets, individually priced meals, train/flight tickets and child-specific purchases can use actual family amounts, including charges for a child with a zero shared-food weight.

The number 40% is a weight compared with an adult share. It is not 40% of the total bill. Rounding is reconciled so every bill's allocated amounts equal its total exactly.

## One-time Google backend update

The full replacement **MyTrip-Code-4.35.0.gs** is delivered privately with this update, rather than committed to this public frontend repository.

1. Open the existing MyTrip Apps Script project linked to your current spreadsheet.
2. Replace the contents of **Code.gs** with the supplied complete file. Save it.
3. Run **runAll** once. Existing data and credentials are retained; the upgrade adds **Trips.sharingRules** and **Expenses.sharingSnapshot**.
4. Choose **Deploy → Manage deployments → Edit → New version → Deploy**. Keep the same deployment URL.
5. Reopen MyTrip and refresh. Use Help → Clear cache & update if the old interface remains. Then save the family's sharing arrangement.

The frontend checks backend support before enabling these settings or saving a bill with a family calculation. Replacing frontend files alone does not activate backend persistence.

## Existing bills and repayments

When saving the new family settings, existing bills retain their previously calculated amounts. Each bill stores its own sharing calculation. Changing food ages or trip defaults applies to future bills. If families are regrouped, earlier family allocations follow their recorded family lead; the setup preview shows the resulting totals. Leads used in repayments are protected.

To intentionally change an earlier bill, open it, choose **Edit expense**, review **Change split**, and save. Description-only edits retain the original split. The older bulk equal re-split tool is blocked once saved family calculations exist; edit those bills individually. Repayments remain separate and continue to reduce balances. Settlements, family division, reports and the Android quick-expense form use the same saved allocations.

## Validation

The update includes calculation tests, backend validation/migration checks using the private script, phone and desktop form tests, quick-link preview checks, settlement and print regressions, runtime checks and Chromium layout inspection at 390px and 1440px. Real-device Android/PWA offline and reconnect checks remain part of release verification.
