# MyTrip Journey · FE 4.100.2

Expenses previously displayed the register below several full financial panels;
its four navigation buttons only scrolled down the page. Expenses, Who Paid,
Family Division and Settle Up now render as separate views on desktop and phone.
The register has combined description, date-range, payer, category, sharing and
receipt filters, with filtered and whole-trip totals explicitly separated.

The overview uses one cover or the configured shared header collage, compact
stage content and folded trip facts. Account tools retain search, trip access,
announcements, security and version information. Trip date status is separate
from access status. Saved places and spending-day averages use precise labels.

Settle Up separates outstanding transfers from saved repayment history, retaining
partial repayments, undo, corrections and refunds. Cash borrowing and returns
remain a separate ledger under Who Paid and Settle Up, also reachable from the
register. Expense and settlement print flows, header/print photo selection,
Drive originals, document vault, bill OCR, import, currencies and permissions use
their existing implementations. No spreadsheet schema or Apps Script update is
required for this frontend release.

Offline expense additions and corrections remain in the device queue until
Google confirms them. They no longer update confirmed amounts while waiting.
Queued optimistic deletions restore the saved record; successful queue flushes
refresh the register. Receipt files are explicitly reported as not uploaded when
their expense is queued. Review/retry remains available.

The presentation layer lives in `journey.css`, loaded after the existing CSS and
included in versioned caches and the separate Quick Expense shell generator.
It retains theme, text-size, reduced-motion, print and phone navigation support.

Validation: release verifier; receipt scanner and dashboard DOM workflows;
separate Quick Expense package; family allocation/entry transparency; financial
settlement print/reopen regression tests; combined-filter and offline-confirmation
checks. Tests that require the external `backend/Code.gs` cannot run from this
frontend repository and are not claimed as backend verification.
