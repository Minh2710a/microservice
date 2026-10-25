# Temporary frontend — Amazon Clone

Replace your existing `frontend` folder with the folder in this archive. Keep `services/auth-service` and the root package.json as they are.

## Run

1. In `frontend`, run `npm install` (or `npm ci` using the included lockfile).
2. Copy `.env.local.example` to `.env.local`. Set `NEXT_PUBLIC_AUTH_API_URL=http://localhost:4001`.
3. Keep the auth-service `CLIENT_URL=http://localhost:3000` and start your existing backend.
4. In `frontend`, run `npm run dev` and visit http://localhost:3000.

## Scope

- Account overview using the existing AuthContext.
- Existing sign-in, sign-up, automatic sign-in after registration, sign-out, session restoration and Axios refresh handling.
- Existing current-user and session-check controls under Session tools.
- `/orders` and `/checkout` remain placeholders with no ordering or payment functionality.
- No products, search, cart management, new API endpoints, or new dependencies.

The supplied AuthContext, Axios client, middleware, dependency versions and backend contract are preserved. Forms send email/password and full_name/email/password respectively. Redirect destinations are restricted to the three existing internal destinations.

## Validation

`npm run build` passed for all five pages. Authentication requires your configured backend, PostgreSQL and Redis; live database/session flows were not tested here. Visual browser verification was unavailable because the preview launcher supplies flags unsupported by Next.js. The supplied middleware produces a Next.js deprecation notice; it was retained for compatibility with your code. This frontend does not change the authentication/security limitations of the original backend or middleware.
