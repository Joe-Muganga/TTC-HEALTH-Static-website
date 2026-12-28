# TTC Health

    index.html  services.html  health-library.html  partnerships.html  giving.html
    ecosystem.html  utility-legal.html  feedback.html  admin.html
    appointments/book.html
    js/        config.js  supabase.js  main.js  admin.js
    supabase/  schema.sql
    assets/    images/  videos/  docs/

## Setup
1. Open this folder itself in VS Code and install the Live Server extension.
2. Create a Supabase project. In SQL Editor, run supabase/schema.sql once.
3. Paste the project URL and anon key into js/config.js.
4. Authentication > Sign In / Providers: turn OFF new user sign-ups.
5. Authentication > Users > Add user. Then run, with your email:
   insert into public.staff_profiles select id, 'admin' from auth.users where email = 'YOU@example.com';
6. Right-click index.html > Open with Live Server. Send a test form, then check it in admin.html.

## Security
- RLS and grants in the database protect the data. Hiding things in admin.html does not.
- Never put the service_role key in this folder.
- The flood limit is 30 per table per 10 minutes. It can be abused to block real users; add a CAPTCHA
  (e.g. Cloudflare Turnstile checked in an Edge Function) before launch. The honeypot only stops simple bots.

## Before launch (Uganda Data Protection and Privacy Act)
- Register with the Personal Data Protection Office.
- Update the privacy page: what you collect, why, retention, rights, and storage outside Uganda.
- Have someone qualified review this. It is not legal advice.

## Replace
Phone numbers, emails and addresses in the pages; .webp and .webm files in assets/.

## Not wired yet
Admin content, links, media and roles editing; showing database content on public pages;
shared css/styles.css and one common header/footer.
