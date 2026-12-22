# Auth email templates

Supabase sends these emails, not the app. Paste each file into **Supabase → Authentication → Emails → Templates**, with the subject below, and save.

| Supabase template | File | Subject |
|---|---|---|
| Confirm sign up | `confirm-signup.html` | Confirm your email for Dinacharya |
| Magic link | `magic-link.html` | Your sign-in link for Dinacharya |
| Reset password | `reset-password.html` | Reset your Dinacharya password |
| Change email address | `change-email.html` | Confirm your new email for Dinacharya |

- **Custom SMTP comes first.** On the free plan, a project created after 3 June 2026 can't edit templates with Supabase's built-in sender, and that sender only delivers to members of your Supabase team. Set up SMTP under **Authentication → Emails → SMTP Settings**.
- **Site URL must be the live app** (Authentication → URL Configuration). The header picture loads from `{{ .SiteURL }}/email/hero.png`, and the footer links there.
- The templates use Supabase's variables: `{{ .ConfirmationURL }}`, `{{ .SiteURL }}`, `{{ .Email }}`, `{{ .NewEmail }}` and `{{ .Data.display_name }}` (the name given at sign-up).
- Emails can't use the app's CSS variables, so colours are written out from SPEC section 5. Keep them in step if the palette changes.
- "Expires in 1 hour" matches Supabase's default email OTP expiry (Authentication → Providers → Email). Change the text if you change that setting.
- To change the header picture, edit `apps/web/public/email/hero.svg` and re-render `hero.png` at 1200 × 440.
