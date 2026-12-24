# ecommerce-admin-panel

Admin panel for the shop: React, TypeScript, Vite. In the project documentation it is called
**ecommerce-admin**. The API is `ecommerce-api`; the shop front is `ecommerce-frontend`.

Phase 6 of the project. The work is split into milestones AD-1 to AD-8
(`project-documentation/10-project-management/IMPLEMENTATION_ROADMAP.md`). This repository has
milestone AD-1 (sign-in and shell, then staff, roles and audit logs), AD-2 (settings, GST and
tax, catalog masters) and AD-3 (products). None of them has been accepted yet.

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
  GST & tax.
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

Last run (2026-12-24, after AD-2 and AD-3): formatting clean, no type errors, no lint warnings,
155 tests in 16 files pass, build passes.

The tests use the real routes and providers with a mock API (MSW). The mock answers follow the
shapes of the matching modules in `ecommerce-api` (auth, staff, audit, settings, tax, catalog,
products).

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

## Not checked yet

- Inviting staff, changing roles or overrides, and saving a role against the real API (the
  second run changed only the status of the first test account).
- Settings, GST and tax, catalog masters and products against the real API (built and tested
  with the mock API only).
- A real image upload.
- Re-authentication and revoking another device against the real API (only one device was
  signed in; no screen yet asks for re-authentication).
- Staff with a role other than Superadmin.
- Other browsers, accessibility and performance.
