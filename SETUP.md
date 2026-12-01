# Setup and connection guide

## 1. Local preview

For a one-click local preview, double-click `START-BASITODA.bat` in this folder and leave its window open. It opens `http://127.0.0.1:8765/`. Do not open `index.html` directly as `file://`; Supabase authentication and PWA features require localhost or HTTPS.

## 2. Create Supabase project

1. Create a project in your Supabase account and save its database password securely.
2. In **Project Settings → API**, copy the Project URL and publishable key (or legacy anon key).
3. Open `src/supabase-config.js` and replace the two placeholders with the Project URL and publishable/anon key. That file is used by this static app; `.env.example` is reference-only. Never put a service-role key in browser code.

## 3. Apply the schema

Apply all fourteen migrations in order: `202611250001_initial_schema.sql`, `202611290002_account_registration_approval.sql`, `202611290003_task_force_limited_member_view.sql`, `202611290004_registration_information_sheet.sql`, `202611290005_membership_payments.sql`, `202611300006_annual_butaw.sql`, `202612010007_registration_decision_emails.sql`, `202612010008_sync_approved_members.sql`, `202612010009_task_force_qr_lookup.sql`, `202612010010_member_requests_history_photos.sql`, `202612010011_daily_butaw_no_annual_cap.sql`, `202612010012_admin_export_body_position.sql`, then `202612010013_task_force_registration_category.sql` and `202612010014_auto_sequential_member_ids.sql`. Migration 14 assigns the next zero-padded numeric Member ID (starting at 0001) when an Admin approves a new Member; existing unlinked legacy records still link by their existing ID. Migration 13 permits Task Force as an applicant category and stores it for Admin review; Admin still explicitly chooses the account role when approving. Migration 10 adds approved Member change requests, Admin-only record history, private profile photos, Member payment history, Task Force butaw collection, and Admin analytics. Migration 11 removes the mistaken PHP 150 yearly collection cap. Migration 12 adds body number and position fields for the Admin spreadsheet and preserves the registration's West/Central/East terminal selection. Member pictures should be clear portraits against a white background. Admin delete is disabled; changes are retained in history. Migration 9 expands the approved Task Force read-only view for QR lookups; the QR should contain the member ID number as digits or a URL/JSON field named `id`, `member_id`, or `id_number`. Migration 8 automatically creates or links a masterlist row when an Admin approves a Member registration, and backfills already approved Member requests. Migration 7 adds secure decision-email tracking and the Admin-only notification claim. Migration 6 corrects the annual butaw rule: PHP 5 per day, with Active status after PHP 150 total is recorded in the current calendar year. Collections are PHP 5 per day. Active status begins when at least PHP 150 has been paid within the current calendar year; daily collections continue after that threshold. The annual counter resets with the calendar year, and Admin/Task Force record the actual amount and optional receipt reference.

Run the SQL files in `supabase/migrations/` in listed order using Supabase SQL Editor or CLI. The third migration limits Task Force to ID, first name, last name, and area. The fourth migration stores the submitted Drivers/Operators Information Sheet for Admin review. Migration 13 allows Task Force in the registration category and saves that request for Admin review; it does not grant the role automatically. Migration 14 automatically assigns the next sequential Member ID at approval. The fifth migration is superseded for the annual butaw rule by migration 6. Migration 6 tracks PHP 5 increments; PHP 150 paid in the current year activates the member for that year. Migration 11 permits ongoing daily collection beyond the active threshold. Optional synthetic fixture only: `supabase/seed.example.sql`.

### Roles and account provisioning

New auth users default to role `member` and status `pending`. The trigger reads role from trusted `auth.users.raw_app_meta_data`; users cannot set `app_metadata` themselves. Do not put role in user-editable `user_metadata`. Provision `admin` and `task_force` accounts only through a trusted owner/admin workflow (for example, a reviewed SQL operation in the Supabase dashboard or a server-side function using a secret key). Never ship a service-role key in browser code. Avoid relying on client-side role checks as security.

The Admin dashboard supports searching, adding, and editing masterlist rows; edits are logged in a read-only history using the approved Admin RLS policies. An approved member can read only the row linked by `auth_user_id`. After the third migration, Task Force can read only the ID number, first name, last name, and area via `task_force_member_directory`; it cannot read the full `members` table. The approved Member portal shows its linked record, annual butaw status, QR code, profile picture, payment history, and lets the member submit profile change requests for Admin review. Task Force can scan member QR codes, view field records, and record PHP 5 increments toward the annual PHP 150 butaw. The Admin dashboard provides analytics, Excel-compatible export, and an immutable record history; member rows cannot be deleted by the client.

## 4. Cloudflare Pages

1. Push the project to a private or public Git repository according to your organization's choice.
2. Create a Cloudflare Pages project connected to the repository.
3. Use the repository root as the build directory; no build command is required. The output directory is `.`.
4. The static app reads `src/supabase-config.js`; set its Project URL and publishable/anon key. Never expose service-role or database secrets.
5. Deploy and verify HTTPS, portal links, and PWA installation.

## 5. Member masterlist fields

`member_date` is a PostgreSQL `date`; `id_number` and `body_number` are text fields; the download includes date, body number, ID number, last name, first name, middle initial, license number, address, position, and contact number. Position can be completed by Admin. Existing body numbers are locked in the editor after entry.

## Before real member data or collections

- Agree on each role's minimum necessary fields and revise RLS accordingly.
- Add audit logging, vetted import/export, account recovery and offboarding, backups, and operational monitoring.
- Test policies using separate accounts for each role.
- Obtain association approval for handling members' personal information and set a retention process.
- Build and review collection, offline synchronization, duplicate prevention, and reconciliation workflows separately; they are not implemented in this shell.



## Registration and Admin approval

The login page Register link opens a separate four-step Drivers/Operators Information Sheet. Applicants provide their personal, address/contact, operator/vehicle, and driver/license information, then email and password. Supabase Auth creates a pending profile and an Admin-only access-request record through a database trigger. The user cannot access the system until an approved Admin reviews the request. The Admin opens **Review registration requests** from their account page and approves as Member or Task Force, or rejects the request. No role is selected by the registrant. Admin approval is an in-app inbox; email/push alerts need a separately configured server-side email or notification provider.

### First Admin account

Before public registrations can be approved, create the first trusted Admin user from Supabase Dashboard → Authentication → Users. After both migrations are applied, use the SQL Editor to assign that known user's UUID/email as the first Admin and approve it. Example (replace the address with the actual owner account):

```sql
update public.profiles p
set role = 'admin', account_status = 'approved', updated_at = now()
from auth.users u
where p.user_id = u.id and u.email = 'owner@example.com';

update public.access_requests r
set status = 'approved', reviewed_at = now()
from auth.users u
where r.user_id = u.id and u.email = 'owner@example.com';
```

Run this only for the designated association administrator. A registration's optional member ID and name are review details and do not automatically link the account to a member masterlist row.





## Registration decision emails

The Admin inbox invokes the `send-registration-decision-email` Supabase Edge Function after an approval or rejection. The function checks the signed-in approved Admin, records email delivery state, and sends the applicant a confirmation through Resend. Failed or unconfigured sends appear in the Admin inbox for retry. The service-role key and Resend API key stay in Supabase Function secrets and are never placed in frontend files.

To enable sending, verify a sender domain in Resend, then set these Supabase Function secrets: `RESEND_API_KEY`, `EMAIL_FROM` (for example `BASITODA <no-reply@your-verified-domain>`), and optionally `APP_BASE_URL` (your deployed HTTPS BASITODA URL). Deploy `supabase/functions/send-registration-decision-email` with Supabase CLI using `supabase functions deploy send-registration-decision-email`. Until the Resend sender and function are configured/deployed, decisions still save, but confirmation email delivery will show as failed and can be retried after setup.

### Role workflows (Migrations 10–11)

Apply supabase/migrations/202612010010_member_requests_history_photos.sql after Migrations 1–9, then apply 202612010011_daily_butaw_no_annual_cap.sql. The Admin masterlist links to **Member change requests** for review. Approved changes update the source record and create an audit-history entry. Members can upload a white-background portrait (JPG, PNG, or WEBP; up to 5 MB); the app asks for a white background but does not edit the photo. Task Force scans the QR printed on the member ID and can record butaw in PHP 5 increments, with no yearly cap for the current year. The masterlist export downloads an Excel-compatible .xls file. Hard refresh the browser after deploying the updated static files.

The Admin masterlist includes **Print ID** on each member row. It produces a standard 85.6 × 54 mm wallet-size card with the member photo (if uploaded), Member ID, date issued, an expiration exactly one year after issue, and QR code. Active/inactive status stays in the portal and masterlist, not on the card. Body number, area, signatures, thumbprint, emergency contact, and physical-description fields are omitted from the printed ID. Print at 100% scale; use a card printer or print on card stock and trim to the page size.

Each role now has a separate page: `dashboard.html` for Admin, `member-portal.html` for Members, and `task-force-portal.html` for Task Force. Sign-in routes approved accounts to the page for their assigned role; opening another role page directly redirects the account to its correct portal.

The Member portal shows a preview of the printable membership ID. Personal registration details remain in the member record; the ID only displays the details needed for membership identification and QR verification.
