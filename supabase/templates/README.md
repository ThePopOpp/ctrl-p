# Ctrl+P Supabase Auth emails

Branded versions of every email Supabase Auth sends. The file names and order match
**Supabase → Authentication → Emails → Templates**, so each one is a straight copy and paste.

## How to use

1. Open the template in Supabase (e.g. *Confirm sign up*).
2. Paste the **Subject** from the table below into *Subject*.
3. Open the matching `.html` file, copy all of it, and paste it into *Body → Source*.
4. Check *Preview*, then **Save changes**.
5. For the Security templates, also switch the notification **on** in the list.

> Supabase only sends these from your own SMTP (*SMTP Settings* tab). The built-in sender is rate-limited
> and, on newer Free-plan projects, doesn't allow custom templates.

## Authentication

| # | Supabase name | File | Subject | Variables |
|---|---|---|---|---|
| 1 | **Confirm sign up** | [01-confirm-sign-up.html](authentication/01-confirm-sign-up.html) | Confirm your Ctrl+P account | `.Data` `.Email` `.ConfirmationURL` `.SiteURL` |
| 2 | **Invite user** | [02-invite-user.html](authentication/02-invite-user.html) | You're invited to Ctrl+P | `.Data` `.Email` `.ConfirmationURL` `.SiteURL` |
| 3 | **Magic link or OTP** | [03-magic-link-or-otp.html](authentication/03-magic-link-or-otp.html) | Your Ctrl+P sign-in link | `.Data` `.Email` `.ConfirmationURL` `.SiteURL` |
| 4 | **Change email address** | [04-change-email-address.html](authentication/04-change-email-address.html) | Confirm your new email address | `.Data` `.Email` `.NewEmail` `.ConfirmationURL` `.SiteURL` |
| 5 | **Reset password** | [05-reset-password.html](authentication/05-reset-password.html) | Reset your Ctrl+P password | `.Data` `.Email` `.ConfirmationURL` `.SiteURL` |
| 6 | **Reauthentication** | [06-reauthentication.html](authentication/06-reauthentication.html) | {{ .Token }} is your Ctrl+P verification code | `.Data` `.Token` `.Email` `.SiteURL` |

## Security

Turn each one on in the Security list; Supabase only sends a notice when it's on.

| # | Supabase name | File | Subject | Variables |
|---|---|---|---|---|
| 1 | **Password changed** | [01-password-changed.html](security/01-password-changed.html) | Your Ctrl+P password was changed | `.Data` `.Email` `.SiteURL` |
| 2 | **Email address changed** | [02-email-address-changed.html](security/02-email-address-changed.html) | Your Ctrl+P email address was changed | `.Data` `.OldEmail` `.Email` `.SiteURL` |
| 3 | **Phone number changed** | [03-phone-number-changed.html](security/03-phone-number-changed.html) | Your Ctrl+P phone number was changed | `.Data` `.Email` `.Phone` `.OldPhone` `.SiteURL` |
| 4 | **Sign-in method linked** | [04-sign-in-method-linked.html](security/04-sign-in-method-linked.html) | A sign-in method was added to your Ctrl+P account | `.Data` `.Email` `.Provider` `.SiteURL` |
| 5 | **Sign-in method removed** | [05-sign-in-method-removed.html](security/05-sign-in-method-removed.html) | A sign-in method was removed from your Ctrl+P account | `.Data` `.Email` `.Provider` `.SiteURL` |
| 6 | **MFA method added** | [06-mfa-method-added.html](security/06-mfa-method-added.html) | A two-step verification method was added to your Ctrl+P account | `.Data` `.Email` `.FactorType` `.SiteURL` |
| 7 | **MFA method removed** | [07-mfa-method-removed.html](security/07-mfa-method-removed.html) | A two-step verification method was removed from your Ctrl+P account | `.Data` `.Email` `.FactorType` `.SiteURL` |

## Editing

Don't edit the `.html` files by hand. Change the copy in `src/authentication.mjs` or `src/security.mjs`
(the shared header, footer and styles are in `src/layout.mjs`), then rebuild:

```bash
node supabase/templates/build.mjs                  # rewrite the .html files and this README
node supabase/templates/build.mjs --preview <dir>  # also write copies filled with sample data
```

The build fails if a template uses a variable Supabase doesn't offer for it.
The links use `{{ .ConfirmationURL }}`, which sends people back to the redirect the app asked for
(`/login`, `/register`, `/reset-password`), where the app finishes signing them in.
