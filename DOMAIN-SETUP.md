# MyTrip custom domain

Canonical app address: https://mytrip.sutartech.com/

The domain is registered with Cloudflare. Configure the MyTrip GitHub Pages
custom domain before adding its DNS record, then create this one record:

| Type | Name | Target | Proxy | TTL |
| --- | --- | --- | --- | --- |
| CNAME | mytrip | sutartech.github.io | DNS only | Auto |

After the GitHub Pages DNS check and certificate provisioning succeed, enable
Enforce HTTPS. Keep the apex domain, www, email and other app records unchanged.
The CNAME file applies to the current branch-based Pages publishing source.

The app uses relative asset paths and keeps its existing Google Apps Script,
Sheets and Drive configuration. Saved cloud data stays in that backend. Browser
sessions, cached data, permissions and offline queues are origin-specific:
sync waiting changes at the old address before switching. Log in at the new
address and recreate main-app shortcuts as needed. Existing independently
installed Quick Expense links keep their own origin and are not redirected by
the main-app source code.

`quickExpensePublicLink` and the Quick Expense installer use the independent
QuickExpense address rather than assuming MyTrip lives below `/MyTrip/`.
The separate-package builder reads CNAME for its shared asset base, with the
existing preview override retained. Its worker uses the same base.

Release checks cover both GitHub project-path and custom-domain-root entry,
all dashboard tabs, no-login link routing and receipt assets. Public activation
still requires an authenticated Cloudflare session and live DNS/HTTPS checks.

Play Store verification at `/.well-known/assetlinks.json` must be added after
the permanent Android package ID and Play app-signing fingerprint are available;
do not publish a placeholder fingerprint.
