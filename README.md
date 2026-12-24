# ecommerce-admin-panel

Admin panel for the shop: React, TypeScript, Vite. In the project documentation it is called
**ecommerce-admin**. The API is `ecommerce-api`; the shop front is `ecommerce-frontend`.

Phase 6 of the project. The work is split into milestones AD-1 to AD-8
(`project-documentation/10-project-management/IMPLEMENTATION_ROADMAP.md`). This repository has
the first slice of AD-1 so far.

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

Not built yet: staff users, roles, audit log, settings and every shop module (AD-1 rest to
AD-8).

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

Last run (2026-12-24): formatting clean, no type errors, no lint warnings, 55 tests in 8 files
pass, build passes.

The tests use the real routes and providers with a mock API (MSW). The mock answers follow the
shapes of the `admin-auth` module in `ecommerce-api`.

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

## Not checked yet

- Re-authentication and revoking another device against the real API (only one device was
  signed in; no screen yet asks for re-authentication).
- Staff with a role other than Superadmin.
- Other browsers, accessibility and performance.
