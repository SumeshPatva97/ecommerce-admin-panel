# ecommerce-admin-panel

Admin panel for the shop: React, TypeScript, Vite. In the project documentation it is called
**ecommerce-admin**. The API is `ecommerce-api`; the shop front is `ecommerce-frontend`.

Phase 6 of the project. The work is split into milestones AD-1 to AD-8
(`project-documentation/10-project-management/IMPLEMENTATION_ROADMAP.md`). This repository has
milestone AD-1 (sign-in and shell, then staff, roles and audit logs), AD-2 (settings, GST and
tax, catalog masters), AD-3 (products), AD-4 (inventory and barcodes), AD-5 (coupons and
promotions), AD-6 (orders, customers, shipments, refunds and payments), AD-7 (notifications,
reviews, banners and CMS) and AD-8 (dashboard and reports): every milestone has screens. None of them has been accepted yet.

## What works now (AD-1, first slice)

- **Staff sign-in** at `/login`, with two-step verification:
  - an account with two-step verification asks for the authenticator code;
  - a Superadmin or ADMIN account without it must set it up first (the secret is shown, then a
    code turns it on and signs in).
- **Forgot password** (`/forgot-password`), **reset password** (`/reset-password?token=`) and
  **accept invitation** (`/accept-invite?token=`). Accepting an invitation signs the new staff
  member in, or first takes a Superadmin/ADMIN through setting up two-step verification.
- **Session**: the access token is kept in memory only. The refresh cookie (`adm_rt`) restores
  the session after a reload. Refresh runs once at a time, even across tabs. Signing out in one
  tab signs out the others.
- **Permissions**: after sign-in the panel loads `/admin/auth/me`. The menu shows only the items
  the role allows. A page without permission shows "You do not have access". Staff without
  `dashboard.view` go to the first page they may open, or to their profile.
- **Re-authentication**: when the API answers `REAUTH_REQUIRED`, the panel asks for the password
  (and code) and repeats the action once.
- **Shell**: sidebar, top bar with the staff member's name, Sign out, and a phone menu.
- **Profile** (`/profile`): account details, change password (signs out other devices),
  signed-in devices with "Sign out" for each.
- **Dashboard** (`/`): a welcome page for now. Figures and reports come with AD-8.
- Search engines are told not to index the panel (`robots.txt` and a `noindex` meta tag).

## Staff, roles and audit logs (AD-1, second slice)

Menu group **Administration**. Each page needs its permission; every change asks for the
password again when the API says so (`REAUTH_REQUIRED`) and is kept in the audit log by the API.

- **Staff** (`/admin-users`, `admin_users.view`): list with search, status and role filters (kept
  in the address), pages of 25.
- **Invite staff** (`/admin-users/new`, `admin_users.create`): email, name, mobile, roles (with
  `roles.view`); a Superadmin may also invite a Superadmin. The API emails the invitation.
- **Staff member** (`/admin-users/:userId`): edit name and mobile; change roles; block single
  permissions for this person (DENY only, with a reason); suspend, disable or reactivate (reason
  required); sign out everywhere; delete. The screen says when the API signed the person out.
  Nobody is offered changes to their own access.
- **Roles** (`/roles`, `roles.view`) and **role** (`/roles/new`, `/roles/:roleId`): details and
  the module × action permission matrix; critical permissions are marked. System roles are
  read-only except for a Superadmin; nobody may change a role they hold; permissions one does
  not hold cannot be ticked. A note for the audit log goes with a permission change.
- **Audit logs** (`/audit-logs`, `audit_logs.view`): read-only list with filters (dates, staff
  email, action, module, record type and id, outcome) kept in the address; an entry opens in
  place with before/after values, reason, IP address, device and request id. The API has no
  endpoint for a single entry, so there is no `/audit-logs/:id` page. **Export CSV**
  (`audit_logs.export`) downloads the filtered entries.

## Settings, GST and tax (AD-2)

- **Settings** (`/settings`, `settings.view`; changes need `settings.update`): the API's setting
  groups as tabs. Each save sends only the changed keys with the version they were read at; if
  someone else saved in between, the API refuses (409) and the screen offers to reload. Secret values are
  shown as "Hidden" and cannot be changed here. Tax settings are not shown here; a link leads to
  GST & tax. For a start with cash on delivery: **Checkout** has the switches for cash on delivery
  and online payment and the largest cash-on-delivery order; **Shipping** has the pincodes without
  delivery and without cash on delivery, typed one per line (6 digits, or the first 2 or 3 digits
  for a whole area). They appear once the API's seed has been run again.
- **GST & tax** (menu group **Finance**, `tax.view`; changes need `tax.create`, `tax.update` or
  `tax.delete`), four tabs: **Rates** (`/tax/rates`), **HSN codes** (`/tax/hsn-codes`),
  **Assignments** (`/tax/assignments`, rate by category, product or HSN) and **GST settings**
  (`/tax/settings`, seller state, shipping tax, invoice and rounding rules). Every tax change
  asks for the password again.

Found in the API, not fixed here (the API was not changed): the settings seed stores
`tax.shipping_tax_treatment`, an invoice trigger `SHIPPED` and a rounding rule
`LINE_HALF_UP_INVOICE_ROUND_RUPEE`, while the API code reads `tax.shipping_tax_mode`,
`ON_SHIPPED` and `PER_LINE_HALF_UP`. Until that is settled the API uses its defaults.

## Catalog masters (AD-2)

Menu group **Catalog** › **Categories & brands** (tabs Categories, Brands, Collections) and
**Attributes**. Each list has search and a status filter (including deleted records) kept in the
address; `…/new` needs the module's `create` permission. Delete asks for confirmation; deleted
records can be restored.

- **Categories** (`/categories`): tree up to the API's depth limit, order changed with Up/Down
  buttons; name, slug, parent, image, SEO; attribute rules per category (inherited rules shown
  read-only). Search or the Deleted filter shows a flat list.
- **Brands** (`/brands`) and **Collections** (`/collections`): details, image (logo or hero), SEO;
  a collection's products can be picked with `products.view`.
- **Attributes** (`/attributes`): details (the code is set only when creating), display type,
  variant/filter flags, and its values (add, edit, delete).

## Products (AD-3)

- **Products** (`/products`, `products.view`): list with search, status, category and brand
  filters and sort, kept in the address.
- **New product** (`/products/new`, `products.create`): saved as a draft (the API refuses an
  active product without an image); a duplicate name or SKU is pointed out.
- **Product** (`/products/:productId`), seven tabs: basics; category and its attributes;
  variants (generator with preview, then price, MRP, SKU and status per variant); images (signed
  upload, alt text, primary, order); pricing and tax (HSN, the GST rate that applies, price
  range); SEO and legal details; status and delete. A save sends the time the product was read;
  if it changed in between, the screen reloads it and says why.

Not built yet (AD-2/AD-3): bulk actions and export (the API has none); a collections picker on
products; the unsaved-changes warning and autosave; "View on storefront" links; drag and drop
(Up/Down buttons instead). Brands, attributes and values offer the first 100 each. Product
screens load their own category, brand and attribute options; they are not yet shared with the
catalog screens.

Images: with no image service set up on the API (its mock mode), catalog screens ask for an
image address instead; the product screen adds a record with the issued id and says that the file
was not uploaded. A real upload has not been tried.

## Inventory and barcodes (AD-4)

Menu group **Catalog** › **Inventory** and **Barcodes & labels** (ADMIN_SITEMAP A-18 … A-21).

- **Inventory** (`/inventory`, `inventory.view`) and **Low stock** (`/inventory/low-stock`): stock
  per variant with search, category, brand and stock filters and sort, kept in the address; scanner
  lookup (type or scan a SKU, then Enter) shows the variant with its recent changes. Stock value
  shows only with `reports.view`. The low-stock level of a variant can be changed
  (`inventory.update`).
- **Record movement** (`/inventory/movements/new`, `inventory.create`): stock in, out or
  adjustment for one or many variants (up to 500, or a pasted `SKU, quantity` list), with reason
  and reference. Each attempt sends a new idempotency key; not enough stock is shown on its line.
- **History** (`/inventory/:variantId/history`): movements of one variant with type, date and
  "changed by" filters.
- **Barcodes & labels** (`/barcodes`, `barcodes.view`): barcode image (Code 128 of the barcode
  value, SKU by default), label preview and a PDF (`barcodes.create`) for 50×25 mm thermal or an
  A4 sheet of 65 labels.

Not built (API has no endpoint): CSV upload, label templates. The movement and history screens
are pages, not drawers.

## Orders (AD-6)

Menu group **Sales** › **Orders** (`/orders`, `orders.view`).

- **List**: search (order number, email, phone, AWB, SKU), status, payment, date and total filters
  and sort, kept in the address; quick views "To process" and "Payment issues"; cards on phones.
- **Order** (`/orders/:orderId`): items, totals, customer (linked to the customer with
  `customers.view`), addresses, dates, read-only payments, shipments (linked with
  `shipping.view`; "Create shipment" with `shipping.create` for a PROCESSING or PACKED order) and
  refunds, invoices (PDF download) and the timeline; internal notes.
- **Actions**: only the status changes the API allows from the current status (`orders.update`);
  "Mark shipped" waits for a shipment with an AWB; cancel with reason (CONFIRMED, PROCESSING or
  PACKED; `orders.update` and `orders.approve`); approve or reject a cancellation request
  (`orders.approve`). If the order changed meanwhile, the screen reloads it and says so. A
  status-change note is shown to the customer; the dialog says so.

Found in the API, not changed here: `POST /admin/orders/:id/status` moves a cancellation request
to PROCESSING with only `orders.update`, skipping the reject flow (no `orders.approve` check, no
message to the customer). The panel never offers it. Fixed in the API on 2026-12-25 (AF-01): the
route now refuses a pending cancellation request with 409.

Split orders (API change 2026-12-25, AF-02, rule chosen by the owner): an order becomes SHIPPED only
when all its items have shipped, so after the first parcel it stays PROCESSING or PACKED and the
remaining items can still get a shipment. "Mark shipped" is refused (409, the API's message is
shown) while an item is in no shipment, and cancelling the whole order is refused once a parcel has
shipped. The invoice is issued with the last parcel.

Not built: bulk status, export, packing slips, "notifications sent" (no API endpoints).

## Customers (AD-6)

Menu group **Sales** › **Customers** (`/customers`, `customers.view`).

- **List**: search, status, joined-between and minimum-orders filters and sort, kept in the
  address.
- **Customer** (`/customers/:customerId`): profile, latest 10 orders (with `orders.view`; "all
  orders" searches orders by the email), addresses, preferences, review count; link to the audit
  log. **Status** (`customers.update`): suspend, disable or reactivate with a reason; the API ends
  the customer's sessions on any status change and does not notify the customer.

Not built (no API endpoints): export, "reveal contact", send reset link, notes, reviews and
activity tabs, editing profile or addresses. Found in the API, not changed: a full-name search
finds nothing (first or last name only); an unverified account can be suspended and then
reactivated, skipping email verification; anonymised accounts accept status changes;
`totalSpent` ignores partial refunds; the API masks no contact details.

## Shipments (AD-6)

Menu group **Sales** › **Shipments** (`/shipments`, `shipping.view`).

- **List**: search, status, courier, order and date filters, kept in the address.
- **Create** (`/shipments/new?orderId=`, `shipping.create`, needs `orders.view`): all items or a
  split shipment; courier and AWB, or booking with the shipping partner (only the API's mock
  partner exists, OQ-07).
- **Shipment** (`/shipments/:shipmentId`, changes need `shipping.update`): tracking timeline,
  status changes, courier/AWB edit while pending, manual tracking events, cancel.
- **Shipping methods** (tab of Shipments, `/shipping/methods`, `shipping.view`;
  `/shipping/methods/new` with `shipping.create`; edit `shipping.update`; delete
  `shipping.delete`): list with search and status (active, inactive, deleted); form with name,
  code, description, type, charge, free-above amount (empty on a "free above" method uses the
  shop-wide amount from Settings), delivery days, COD allowed and COD fee, sort order, active.
  Delete is confirmed; the API refuses it while orders use the method (make it inactive instead)
  and a deleted method cannot be restored.

Not built: export (no endpoint); a pincode rule per shipping method (the API has none, OQ-07).
Found in the API, not changed: the weight-based and zone-based types are accepted but charged
like a flat method (the form says so); shipping method changes ask for no re-authentication.
Found in the API, not changed: a tracking event can cancel a shipment without cancelling the
partner booking; `POST /admin/shipments` has no idempotency key, so a repeated split shipment
can be created twice; editing the courier of a partner-booked shipment loses the booking link;
the same AWB can exist once manual and once partner-booked; the first shipment SHIPPED moves the
whole order to SHIPPED.

## Refunds and payments (AD-6)

Menu group **Sales** › **Refunds & payments** (tabs Refunds and Payments, ADMIN_SITEMAP A-07/A-08).

- **Refunds** (`/refunds`, `refunds.view`): list with search, status, method, order and date
  filters. **Refund** (`/refunds/:refundId`): amounts, tax split, status history; approve, retry
  and "mark completed" (bank transfer UTR) ask for the password again; reject needs a reason.
  Someone who requested a refund cannot approve it unless they are a Superadmin, who must give a
  justification. Credit-note PDF from the refund.
- **Create refund** (`/refunds/new?orderId=`, `refunds.create`, needs `orders.view`; "Create
  refund" on a paid order with something left to refund): full or by items; the confirm dialog
  shows the amount, and the amount is sent with the request. If the API computes a different
  amount, the dialog shows it and asks again.
- **Payments** (`/payments`, `payments.view`) and **payment** (`/payments/:paymentId`): read-only
  list and detail with transactions and a paid-vs-order-total check.

Every money action sends a new idempotency key per attempt (the same key only for the
re-authentication repeat) and cannot be sent twice while it runs. On the order page, refund
numbers and payment attempts link to these pages with the matching permission.

Not built: invoices/credit-notes list and payment re-sync (no API endpoints), export, bank
details (OQ-63). Found in the API, not changed: gateway payment and order ids are returned
unmasked to anyone with `payments.view`; `POST /admin/refunds` without `amount` refunds
whatever the server computes; approve and retry call the gateway after the change is committed,
so a gateway error can return 5xx after the state changed; reject has no idempotency key or
re-authentication; "mark completed" trusts the typed UTR.

## Marketing: coupons and promotions (AD-5), banners and CMS (AD-7)

Menu group **Marketing**: **Coupons**, **Promotions**, **Banners & CMS** (tabs Banners, Homepage
blocks, Pages).

- **Coupons** (`/coupons`, `coupons.view`; `/coupons/new` with `coupons.create`): list with
  filters; form with discount, minimum order, dates, applicability (products, categories, brands,
  collections, include/exclude), per-customer limit and usage limit (when on: a whole number of at
  least 1, never below the uses so far); usage tab (`?tab=usage`) with order and customer links.
  The code is read-only once used; delete only without uses.
- **Promotions** (`/promotions`, `/promotions/new`): schedule, targets; publish, move to draft,
  pause, resume and delete only where the API allows; dates read-only once ended.
- **Banners** (`/banners`, `banners.view`): placement, images (Cloudinary upload), link (http(s)
  or a site path), category, schedule, order (Up/Down); a warning when more than three home hero
  slides are live. **Homepage blocks** (`/cms/blocks`) and **pages** (`/cms/pages`, `cms.view`):
  a block editor for rich text (paragraphs, headings, lists, quote, image) that writes only what
  the API and the shop accept; HTML it cannot keep as blocks opens as plain HTML text. Previews are
  rebuilt from allowed tags only; stored HTML is never put into the panel's page.

Found in the API, not changed: no re-authentication on coupon, promotion, banner or page delete
(the sitemap asks for it); no version check on CMS pages; block images may come from any https
host; the shop does not yet show homepage blocks or banners other than the home hero; a coupon
edit can set a past expiry.

## Reviews and notifications (AD-7)

- **Reviews** (Catalog menu, `/reviews`, `reviews.view`): moderation list with status, rating,
  product and date filters; approve (`reviews.approve`), reject with a reason, delete
  (`reviews.delete`). The API has no reply or hide action.
- **Notification templates and delivery log** (tabs of **Settings**, `notifications.view`;
  `/notifications/templates`, `/notifications/logs`): edit templates (`notifications.update`)
  with a preview in a sandboxed frame without scripts; log with filters and details; resend with a
  reason (at most 3 per day; never for one-time links and codes).

Found in the API, not changed: template saves have no version check (the form re-reads before
saving); staff can mark a WhatsApp template approved themselves; the log's recipient filter
matches the full address; reviews return the customer's full email; a reject reason is never
shown to the customer. Since the API change of 2026-12-25 (AF-03), reviews show the email
masked (`r***@example.com`) to staff without `customers.view`.

## Dashboard and reports (AD-8)

- **Dashboard** (`/`, `dashboard.view`): period presets and custom dates in the address;
  sales with comparison, orders by status, average order value, orders awaiting action,
  cancellation requests, payment success, low and out-of-stock counts, sales trend, top products,
  failed notifications. Bars are plain CSS with the figures as text. Staff without
  `dashboard.view` still go to their first page.
- **Reports** (Finance menu, `/reports`, `reports.view` plus each report's own permission): the
  API's 20 reports with their filters in the address, table, totals and chart; print (browser,
  print layout); export CSV/Excel/PDF (`reports.export`, re-authentication when asked). Large
  exports are queued; `/reports/exports/:exportId` shows their status.

Found in the API, not changed: queued exports never finish (the export worker is not scheduled and
there is no file storage), so only direct downloads work; the orders report's email search
confirms an exact email even for staff who see masked emails; the dashboard shows two different
order counts (placed vs confirmed); low stock includes inactive variants.

Since the API change of 2026-12-25 (AF-04, interim), exports above 10,000 rows (2,000 for PDF) are
refused with a clear message instead of being queued, so the export status page is not reached for
now. The panel shows the API's message as is.

## Run it

Needs Node 24 and the API running on `http://localhost:4000`.

```sh
npm ci
npm run dev        # http://localhost:5174
```

The API accepts the admin's refresh, logout and other cookie calls only from its `ADMIN_URL`
origin. For local work that origin must be `http://localhost:5174`.

`.env.example` lists the public build settings, with their defaults. No setting is needed for
local work.

## Checks

```sh
npm run format:check
npm run typecheck
npm run lint
npm test
npm run build
```

Last run (2026-12-25, after the fourth live check's fixes): formatting clean, no type errors, no
lint warnings, 383 tests in 44 files pass, build passes. Run the tests with `--maxWorkers=4` on this
machine.

The tests use the real routes and providers with a mock API (MSW). The mock answers follow the
shapes of the matching modules in `ecommerce-api` (auth, staff, audit, settings, tax, catalog,
products, inventory, barcodes, orders, customers, shipping, payments, refunds, coupons,
promotions, CMS, notifications, reviews, dashboard, reports).

## Live check against the real API (2026-12-24)

On the project owner's go-ahead, one test Superadmin (`admin-live-…@example.com`, "Live Check")
was created in `ecommerce_dev` with the API's own `createSuperadmin`, run from a launcher outside
this repository. A headless Chrome run on `http://localhost:5174` then passed 23 of 23 checks:

- the API accepts this panel's origin for its cookie calls;
- a guest is sent to sign in; the sign-in page is marked `noindex`;
- accepting the invitation, setting a password, setting up two-step verification (secret and
  authenticator link shown, code accepted) and landing on the dashboard;
- menu, Superadmin badge, profile (email, role, two-step on, this device);
- a reload keeps the session; an unknown address shows "Page not found";
- no sideways scroll at 390 px; the phone menu opens;
- sign out, and a reload after it does not restore the session;
- a wrong password and a wrong code are refused; signing in again with password and code works;
- no unexpected console errors.

The password and the two-step secret stayed inside the check script. The test account stays in
`ecommerce_dev` and takes one of the Superadmin places (`SUPERADMIN_MAX`); it should be disabled
once the staff users screen exists.

### Second run: staff, roles and audit logs (2026-12-24)

On the owner's go-ahead, a second test Superadmin was created the same way and signed in. The
run passed 19 of 20 checks against the real API:

- the menu shows Staff & roles and Audit logs;
- the staff list loads both test accounts;
- the first test account (which can no longer sign in) was **disabled** from its staff page with
  a reason; the API asked for re-authentication and the dialog handled it; the Disabled filter
  lists it. A disabled account no longer takes a Superadmin place;
- the roles list shows the system roles; the Superadmin role is locked; a role page shows the
  permission matrix (nothing was saved);
- the audit log lists the status change with its reason, before/after values and request id;
  the CSV export downloaded the filtered entries.

The one failed check was the script's own: the browser logs the API's 403 `REAUTH_REQUIRED`
answer as a console error before the re-authentication dialog opens. That is the expected flow.
The second test account stays active in `ecommerce_dev`; its sign-in details were not kept.

### Third run: settings, GST and tax, catalog and products (2026-12-24)

On the owner's go-ahead, a third test Superadmin was created the same way and signed in. The run
passed 23 of 27 checks against the real API:

- the menu shows Products, Categories & brands, Attributes, GST & tax and Settings;
- Settings lists the API's setting groups; tax rates, HSN codes, assignments and GST settings load
  (seller state 27, set earlier);
- a test category and a test brand were created; collections and attributes load (`ecommerce_dev`
  has no attributes yet, so no attribute page was opened);
- a test product was saved as a draft and the editor opened; all seven tabs open without errors;
  search by SKU finds it; no sideways scroll on the product list at 390 px;
- the test product, brand and category were deleted again from their pages; the audit log lists
  the create and delete entries; sign out.

Three failed checks were the script's own: it looked for "Draft" while the badge shows "DRAFT" in
capitals, and for a Restore button after a delete, while the panel goes back to the list. The
public API no longer lists the test category or brand. The fourth: after deleting the product the
browser logged a 404 for it — the editor fetched the deleted product once more. The delete now
leaves the page before the product is dropped from the cache; the mock tests could not reproduce
the 404, so this fix is not yet confirmed live.

The third test account stays active in `ecommerce_dev`; its sign-in details were not kept. With
the second one, both Superadmin places (`SUPERADMIN_MAX` 2) were taken.

Afterwards, on the owner's go-ahead, the second test account was disabled through the API's own
staff service (acting as the third account, with a reason; the audit log records it), from a
script outside this repository. The third could not be disabled too: the API refuses to disable
the last active Superadmin, and `ecommerce_dev` has no other. It should be disabled from the
staff page by the next test account. One Superadmin place is free again.

### The owner's own Superadmin (2026-12-24)

At the owner's request, the owner's own Superadmin account was created in `ecommerce_dev` with
the API's `create-superadmin` script, run in a window on the owner's desktop that showed the
invitation link only there and opened it in the browser. A first account made with a mistyped
address was removed through the API's staff service. The owner accepted the invitation, set up
two-step verification and signed in. With the third test account, both Superadmin places are
taken; the test account can be disabled from its staff page.

### Fourth run: every screen, with an Admin (not Superadmin) account (2026-12-25)

At the owner's request, run against the real API and `ecommerce_dev` in headless Chrome. Each
run invited one test staff user `admin-live-adm-…@example.com` with the system **Admin** role
(all permissions; it does not take a Superadmin place) through the API's own staff service,
acting as the "Live Check" test Superadmin; the invitation link was read from the API's fake
email outbox. Four test accounts were used (the first runs found the problems below); all four
are now disabled. Passwords and two-step secrets existed only in the script's memory.

Last run: **49 of 49 steps passed**: invitation, password, two-step enrolment, dashboard on real
figures, a reload keeping the session, 33 screens (orders, shipments, shipping methods, refunds,
payments, customers, products, inventory, low stock, barcodes, categories, brands, collections,
attributes, coupons, promotions, banners, homepage blocks, CMS pages, reviews, reports and three
report pages, notification templates and log, settings, tax rates and settings, staff, roles,
audit log, profile), an order and a customer detail page, a shipping method created inactive,
edited, listed and deleted, a coupon (2030 dates, inactive) created and deleted, a sales report
CSV export downloaded, and sign out. The only failed request was the expected 401 of the
start-up refresh before the invitation was accepted. Test data left behind: the deleted
shipping methods and coupons stay as soft-deleted rows (their codes stay taken), and the audit
log records every step.

Found and fixed in the panel:

- After deleting a coupon (the same for promotions, banners, homepage blocks, CMS pages,
  shipping methods and products), the open detail page fetched the deleted record again (404).
  Deletes now go to the list first and drop the record's cache only once no page shows it
  (`src/lib/queryCache.ts`).
- A page load whose session refresh met a busy server (429), a server error or a network failure
  showed the sign-in page although the session was still valid. The start-up refresh is now
  repeated after 1, 3 and 6 seconds; only "no session" (401/403) shows the sign-in page. Found
  because the API allows 30 refreshes a minute per address and the first script reloaded the
  page for every screen.

Not covered by this run: saving settings, tax, roles or catalog changes; banners and CMS pages
being created; refunds, shipments and order status changes (no order in `ecommerce_dev` can be
shipped); a staff role with limited permissions.

### Fifth run: saving changes, and a limited role (2026-12-29)

At the owner's request, run in headless Chrome against the real API and `ecommerce_dev`, on the
development server. One test Admin and one test staff user with a small custom role were used;
both are disabled now. Test records were named `Live check …` and deleted afterwards.

Checked and working:

- Product: create, edit details, SEO and HSN, variant price (a price above the MRP is refused),
  image upload (the API's mock storage), publish (refused without an image), a duplicate SKU
  refused, an old edit from a second tab refused, delete.
- Stock: stock in, stock out, a removal above the free stock refused, history.
- Orders: note, processing, packed, two part shipments, tracking event, shipped, delivered,
  invoice download, staff cancel with the stock put back, a customer's cancellation request
  rejected and another approved.
- Category, brand, attribute with a value, promotion (draft), banner, homepage block and CMS page:
  create, edit, delete. A review approved and deleted. One setting changed and put back.
- Tax assignment created after the password check, report CSV export, barcode label preview.
- Staff: a new role, an invitation, a permission added to the role, one permission blocked for one
  person, disable (the API refuses the person at once), another device signed out.
- Limited role: the menu shows only its screens, 34 other addresses are refused, order and
  product pages have no change buttons, and the API answers 403 by itself.

Found and fixed in the panel:

- When the API refused an order change although the order had not moved (an item in no shipment, a
  parcel already sent), the page said "This order changed meanwhile … try again". It now shows
  the API's reason (`conflictText` in `src/features/orders/actions.ts`).
- The tax assignment filter said "Categorys".

Found in the API in this run, and fixed there since (`ecommerce-api`, 2026-12-29):

- A product with only an HSN code could be published but not bought. Checkout now falls back to the
  default rate of the HSN code (`7e08b62`).
- Staff without `customers.view` got the customer's full email and phone on orders. Both are now
  masked for them; the phone in the shipping address stays visible for the courier label
  (`bca65a8`). For these staff the order search matches only a complete email or phone.

The second fix was checked on 2027-01-01 with this panel, the real API and `ecommerce_dev`: a test
Admin saw the full contact details, and a test user with the STAFF role saw them masked on the
order list and the order page. The panel needed no change. Both test accounts are disabled.

## Not checked yet

- A real image upload (the API has only mock storage; banners, categories and CMS pages ask for a
  pasted image address with it).
- Payments and refunds against the real API. Online payments through a real gateway cannot be
  checked yet (gateway OQ-06 undecided; only the API's mock provider exists).
- Editing notification templates (`ecommerce_dev` has none), printing barcode labels, rejecting a
  review, and queued report exports.
- Changing tax rates, HSN codes and GST settings.
- Other browsers, accessibility and performance.
