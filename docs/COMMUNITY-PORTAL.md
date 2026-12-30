# GDG QU community portal

## Setup

1. Apply the existing certificate SQL setup if it has not already been applied.
2. Run `supabase/community-portal.sql` in the Supabase SQL Editor for the same project used by the website.
3. Enable Google and GitHub in Supabase Auth Providers and configure their OAuth credentials. Use the Supabase callback URL shown in each provider's settings as the authorized callback URL at that provider. In Supabase Auth URL settings, allow the deployed website's `/dashboard` and `/reset-password` URLs and their localhost equivalents. Set the site URL to the deployed website origin. Enable email authentication for password accounts.
4. Deploy the frontend and API from the repository root. The existing Supabase environment variables are sufficient.
5. Sign in at `/admin/login` and open `/admin/certificates` for the GDG QU admin portal. Students use Sign in / Sign up in the website navigation and continue with Google to `/dashboard`.

## Workflow

- Add student profiles using the email each student uses to sign in.
- Link official GDG event pages under Event Records. Registration and event management remain on GDG Community Dev.
- Import authorized CSV exports or add participation manually. Event CSV columns are `title,gdg_url` with optional `event_date,description,highlight_url`. Participation CSV columns are `name,email` with optional `status`. Select the event before importing. Status may be registered, attended or verified. Only mark attendance verified when confirmed.
- Create badges with manual, verified-events or approved-projects eligibility. Check eligibility and award a badge. Awards are recorded manually.
- Review student project submissions and set approved, featured or rejected status. Featured projects appear in the student dashboard.
- Publish roadmaps, tutorials, workshop materials and announcements. Roadmap steps are entered one per line and students can track completion.
- Students can save published resources, view badge requirements and edit their name, bio and skills in My Profile.
- Link a student's GitHub profile in the member directory to show public commits in the GDG-QU-Website repository. GitHub contribution counts show up to 100 commits with a plus sign when more exist.
- Under Certificates → Certificate events, link certificate settings to an existing GDG event record. Issue certificates using the student's sign-in email for them to appear in the dashboard.
- Review analytics and administrative activity in the portal.

If you ran the community SQL before saved resources were added, run the updated `supabase/community-portal.sql` again. It adds the missing tables and columns without clearing existing records.

## Access

All community tables have RLS enabled and direct browser access revoked. Authenticated API routes enforce permissions. Super administrators manage all collections. Event managers can manage members, event records and participation. Certificate managers can manage badges and awards. Viewers have read-only access. Students can read their own linked records and submit projects or update roadmap progress. Student linkage requires a confirmed email matching the member record.

The setup SQL is additive. It has not been applied automatically to any hosted database.
