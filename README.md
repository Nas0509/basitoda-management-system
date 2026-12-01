# BASITODA Management System — starter

Mobile-first BASITODA sign-in page. There is one login entry point. The same page offers sign-in and registration. New accounts stay pending until an approved Admin reviews them; after approval, the app reads the assigned role from `public.profiles`. Supabase credentials are placeholders until you configure your project.

## Included

- One responsive login/register page, pending access requests, and an Admin approval inbox.
- Database-driven role lookup; registrants cannot choose their role.
- PWA manifest, service worker, and install prompt.
- Supabase PostgreSQL migrations with Auth-linked roles, member masterlist fields, approval state, and RLS.
- `.env.example` with placeholders; no credentials or real member records.

## Run locally

Serve this directory with any static web server (for example, `npx serve .`). PWA installation and service worker behavior require localhost or HTTPS. Configure `src/supabase-config.js` and use localhost or HTTPS for Supabase authentication. The local `dashboard.html` verifies the session and reads the database role again.

## Configure Supabase

Follow [SETUP.md](SETUP.md) to create a project, apply the migration, configure credentials, and deploy to Cloudflare Pages. No cloud project is connected by this package.

## Data safety

Member identifiers are text to preserve leading zeros. Only synthetic examples are included. RLS helps enforce access, but review it against actual operational workflows before loading any real data. Do not deploy this starter as a production membership or collections system without further implementation and security review.




