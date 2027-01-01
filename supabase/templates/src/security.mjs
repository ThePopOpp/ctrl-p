// Copy for the seven Supabase "Security" notification emails. See layout.mjs for the fields.
// name must match the Supabase dashboard exactly. key is Supabase's internal template id.
// These notices have no ConfirmationURL or Token. Each one can use {{ .Email }}, {{ .SiteURL }} and {{ .Data.* }},
// plus the extra variables build.mjs allows for its key (OldEmail, Phone/OldPhone, Provider, FactorType).

const LINK = "color:#7f1d1d;font-weight:700;";
const CALL = `<a href="tel:+14809999906" style="${LINK}">(480) 999-9906</a>`;
const MAIL = `<a href="mailto:hello@controlp.io" style="${LINK}">hello@controlp.io</a>`;
const RESET_URL = "{{ .SiteURL }}/forgot-password";
const SETTINGS_URL = "{{ .SiteURL }}/dashboard/customer/settings";
const RESET_LINK = `<a href="${RESET_URL}" style="${LINK}">reset your password</a>`;

const RESET_BUTTON = { label: "Reset password", url: RESET_URL };
const SETTINGS_BUTTON = { label: "Review account settings", url: SETTINGS_URL };

// Shared "Wasn't you?" box for every notice except Password changed and Email address changed.
const ALERT_RESET_AND_CONTACT = `<strong>Wasn't you?</strong> Please ${RESET_LINK} now, then call us at ${CALL} or email ${MAIL} right away so we can help secure your account.`;

// Friendly names for Supabase's raw ids (Go template conditionals; unknown ids show as-is).
const PROVIDER =
  '{{ if eq .Provider "google" }}Google{{ else if eq .Provider "apple" }}Apple{{ else if eq .Provider "email" }}Email and password{{ else if eq .Provider "phone" }}Phone number{{ else }}{{ .Provider }}{{ end }}';
const FACTOR =
  '{{ if eq .FactorType "totp" }}Authenticator app{{ else if eq .FactorType "phone" }}Text message code{{ else if eq .FactorType "webauthn" }}Security key or passkey{{ else }}{{ .FactorType }}{{ end }}';

const footnote = (what) =>
  `This security notice was sent to {{ .Email }} because ${what} on your Ctrl+P account. We send these for every change, so you'll always know.`;

export const SECURITY = [
  {
    name: "Password changed",
    description: "Notify users when their password has changed",
    key: "password_changed",
    subject: "Your Ctrl+P password was changed",
    title: "Your password was changed",
    preheader: "The password for your Ctrl+P account was just changed.",
    heading: "Your password was changed",
    greeting: true,
    intro: [
      "The password for your Ctrl+P account was changed. If this was you, there's nothing else to do.",
    ],
    details: [
      ["Account", "{{ .Email }}"],
      ["What changed", "Password"],
    ],
    button: RESET_BUTTON,
    alert: `<strong>Wasn't you?</strong> Reset your password now with the button above. Then call us at ${CALL} or email ${MAIL} so we can check your account.`,
    footnote: footnote("the password was changed"),
  },
  {
    name: "Email address changed",
    description: "Notify users when their email address has changed",
    key: "email_changed",
    subject: "Your Ctrl+P email address was changed",
    title: "Your email address was changed",
    preheader: "Your Ctrl+P account now uses a different email address.",
    heading: "Your email address was changed",
    greeting: true,
    intro: [
      "The email address on your Ctrl+P account was changed. Use the new address to sign in from now on. If this was you, there's nothing else to do.",
    ],
    details: [
      ["Previous email", "{{ .OldEmail }}"],
      ["New email", "{{ .Email }}"],
    ],
    button: SETTINGS_BUTTON,
    // A password reset would go to the new address, so if someone else made this change, calling us comes first.
    alert: `<strong>Wasn't you?</strong> Call us at ${CALL} or email ${MAIL} right away. We'll help you get back into your account and switch the email address back.`,
    // Not "sent to {{ .Email }}": Supabase may send this to the old or the new address.
    footnote: "This security notice was sent because the email address on your Ctrl+P account was changed. We send these for every change, so you'll always know.",
  },
  {
    name: "Phone number changed",
    description: "Notify users when their phone number has changed",
    key: "phone_changed",
    subject: "Your Ctrl+P phone number was changed",
    title: "Your phone number was changed",
    preheader: "The phone number on your Ctrl+P account was just changed.",
    heading: "Your phone number was changed",
    greeting: true,
    intro: [
      "The phone number on your Ctrl+P account was changed. If this was you, there's nothing else to do.",
    ],
    details: [
      ["Account", "{{ .Email }}"],
      ["New phone", "{{ .Phone }}"],
      // OldPhone is blank when no number was set before.
      ["Previous phone", "{{ if .OldPhone }}{{ .OldPhone }}{{ else }}None{{ end }}"],
    ],
    button: SETTINGS_BUTTON,
    alert: ALERT_RESET_AND_CONTACT,
    footnote: footnote("the phone number was changed"),
  },
  {
    name: "Sign-in method linked",
    description: "Notify users when a sign-in method has been linked to their account",
    key: "identity_linked",
    subject: "A sign-in method was added to your Ctrl+P account",
    title: "A sign-in method was added",
    preheader: "You can now sign in to Ctrl+P another way.",
    heading: "A sign-in method was added",
    greeting: true,
    intro: [
      "A new way to sign in was added to your Ctrl+P account. You can now use it as well as your other sign-in methods. If this was you, there's nothing else to do.",
    ],
    details: [
      ["Account", "{{ .Email }}"],
      ["Sign-in method", PROVIDER],
    ],
    button: SETTINGS_BUTTON,
    alert: ALERT_RESET_AND_CONTACT,
    footnote: footnote("a sign-in method was added"),
  },
  {
    name: "Sign-in method removed",
    description: "Notify users when a sign-in method has been removed from their account",
    key: "identity_unlinked",
    subject: "A sign-in method was removed from your Ctrl+P account",
    title: "A sign-in method was removed",
    preheader: "One way of signing in to Ctrl+P was removed from your account.",
    heading: "A sign-in method was removed",
    greeting: true,
    intro: [
      "A way to sign in was removed from your Ctrl+P account. You can't use it to sign in anymore, but your other sign-in methods still work. If this was you, there's nothing else to do.",
    ],
    details: [
      ["Account", "{{ .Email }}"],
      ["Sign-in method", PROVIDER],
    ],
    button: SETTINGS_BUTTON,
    alert: ALERT_RESET_AND_CONTACT,
    footnote: footnote("a sign-in method was removed"),
  },
  {
    name: "MFA method added",
    description: "Notify users when an MFA method has been added to their account",
    key: "mfa_factor_enrolled",
    subject: "A two-step verification method was added to your Ctrl+P account",
    title: "A two-step verification method was added",
    preheader: "Your Ctrl+P account now has an extra step when you sign in.",
    heading: "A two-step verification method was added",
    greeting: true,
    intro: [
      "A two-step verification method was added to your Ctrl+P account. When you sign in, you may now be asked for a code from it. If this was you, there's nothing else to do.",
    ],
    details: [
      ["Account", "{{ .Email }}"],
      ["Method", FACTOR],
    ],
    button: SETTINGS_BUTTON,
    alert: ALERT_RESET_AND_CONTACT,
    footnote: footnote("a two-step verification method was added"),
  },
  {
    name: "MFA method removed",
    description: "Notify users when an MFA method has been removed from their account",
    key: "mfa_factor_unenrolled",
    subject: "A two-step verification method was removed from your Ctrl+P account",
    title: "A two-step verification method was removed",
    preheader: "A two-step verification method was removed from your Ctrl+P account.",
    heading: "A two-step verification method was removed",
    greeting: true,
    intro: [
      "A two-step verification method was removed from your Ctrl+P account. You won't be asked for a code from it when you sign in. If this was you, there's nothing else to do.",
    ],
    details: [
      ["Account", "{{ .Email }}"],
      ["Method", FACTOR],
    ],
    button: SETTINGS_BUTTON,
    alert: ALERT_RESET_AND_CONTACT,
    footnote: footnote("a two-step verification method was removed"),
  },
];
