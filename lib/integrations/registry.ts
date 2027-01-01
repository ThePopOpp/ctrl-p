// Every outside service Ctrl+P uses (or is ready to use), for Admin -> Settings
// -> Integrations. Each field's key is the same name as its Coolify variable,
// so a value saved in the dashboard replaces the Coolify one (within a minute,
// no redeploy) and clearing it falls back to Coolify.
//
// This file is safe to import from client components: it holds names and
// descriptions only, never values. Values live in lib/integrations/runtime.ts
// (server) and the provider checks in lib/integrations/tests.ts.
//
// envOnly fields are shown with their Coolify status but can't be saved here:
// either the app needs them before it can read the database (Supabase, the
// encryption key), the browser bundle inlines them (NEXT_PUBLIC_*), or the
// code that reads them still uses process.env directly (see `envOnlyReason`).

export type IntegrationField = {
  key: string;
  label: string;
  /** Masked in the UI; only the last 4 characters are ever shown back. */
  secret?: boolean;
  required?: boolean;
  placeholder?: string;
  help?: string;
  /** Read from Coolify only; shown with its status, not editable here. */
  envOnly?: boolean;
  /** Checked before saving (non-secret IDs such as tracking tags). */
  pattern?: RegExp;
};

export type IntegrationStatus = "live" | "planned";

export type IntegrationService = {
  id: string;
  name: string;
  /** What it powers in Ctrl+P. */
  description: string;
  fields: IntegrationField[];
  /** "planned": Ctrl+P doesn't call this service yet; keys can be stored ahead of time. */
  status?: IntegrationStatus;
  /** Why the envOnly fields can't be saved here (shown under the card). */
  envOnlyReason?: string;
  /** Has a read-only connection check in lib/integrations/tests.ts. */
  testable?: boolean;
  /** Offers "Connect <provider>" (OAuth) under the card. */
  oauth?: OAuthProviderId;
};

export type OAuthProviderId = "google" | "microsoft";

export type IntegrationCategory = {
  id: string;
  title: string;
  description: string;
  /** Service ids. A service may sit in more than one category. */
  ids: string[];
};

const ENV_ONLY_CODE = "Ctrl+P reads these from Coolify directly today, so they're shown here for status only.";

export const ENCRYPTION_ENV = "INTEGRATIONS_ENCRYPTION_KEY";

export const SERVICES: IntegrationService[] = [
  // ── Communications ────────────────────────────────────────────────────────
  {
    id: "twilio",
    name: "Twilio",
    description: "Customer texts and calls: the Communications inbox, the browser phone, call recordings, booking and order notification texts.",
    testable: true,
    envOnlyReason: `${ENV_ONLY_CODE} The Twilio code and webhooks verify signatures with these values.`,
    fields: [
      { key: "TWILIO_ACCOUNT_SID", label: "Account SID", placeholder: "AC…", required: true, envOnly: true },
      { key: "TWILIO_AUTH_TOKEN", label: "Auth token", secret: true, required: true, envOnly: true },
      { key: "TWILIO_PHONE_NUMBER", label: "Main phone number", placeholder: "+14805550100", required: true, envOnly: true },
      { key: "TWILIO_PHONE_NUMBERS", label: "All owned numbers (comma separated)", placeholder: "+14805550100,+14805550111", envOnly: true },
      { key: "TWILIO_SMS_NUMBERS", label: "Numbers that can text (comma separated)", envOnly: true },
      { key: "TWILIO_API_KEY_SID", label: "API key SID (browser phone)", placeholder: "SK…", envOnly: true },
      { key: "TWILIO_API_KEY_SECRET", label: "API key secret (browser phone)", secret: true, envOnly: true },
      { key: "TWILIO_TWIML_APP_SID", label: "TwiML App SID (browser phone)", placeholder: "AP…", envOnly: true },
      { key: "TWILIO_VALIDATE_WEBHOOK", label: "Validate webhook signatures", placeholder: "true", envOnly: true },
      { key: "NEXT_PUBLIC_TWILIO_PHONE", label: "Phone number shown on the site", envOnly: true },
    ],
  },
  {
    id: "resend",
    name: "Resend",
    description: "Every email Ctrl+P sends: order and payment documents, booking confirmations, invites, pipeline emails. The Resend webhook records delivery events.",
    testable: true,
    envOnlyReason: "The webhook signing secret is checked by the Resend webhook route, which reads Coolify directly.",
    fields: [
      { key: "RESEND_API_KEY", label: "API key", secret: true, placeholder: "re_…", required: true },
      { key: "RESEND_FROM_EMAIL", label: "From address", placeholder: "Ctrl+P <hello@controlp.io>" },
      { key: "RESEND_REPLY_TO", label: "Reply-to address", placeholder: "hello@controlp.io" },
      { key: "RESEND_WEBHOOK_SECRET", label: "Webhook signing secret", secret: true, placeholder: "whsec_…", envOnly: true },
    ],
  },
  {
    id: "smtp",
    name: "Email addresses and SMTP fallback",
    description: "The default From and Reply-to addresses, and the SMTP server used when Resend isn't set up or is down (Hostinger mail).",
    fields: [
      { key: "EMAIL_FROM", label: "From address", placeholder: "Ctrl+P <hello@controlp.io>", required: true },
      { key: "EMAIL_REPLY_TO", label: "Reply-to address", placeholder: "hello@controlp.io" },
      { key: "ADMIN_NOTIFICATION_EMAIL", label: "Staff notification address (new bookings)", placeholder: "jw@controlp.io", envOnly: true },
      { key: "SMTP_HOST", label: "SMTP host", placeholder: "smtp.hostinger.com" },
      { key: "SMTP_PORT", label: "SMTP port", placeholder: "465" },
      { key: "SMTP_SECURE", label: "Use TLS (true/false)", placeholder: "true" },
      { key: "SMTP_USER", label: "SMTP username", placeholder: "hello@controlp.io" },
      { key: "SMTP_PASSWORD", label: "SMTP password", secret: true },
      { key: "SMTP_FROM", label: "SMTP From (last fallback)", placeholder: "hello@controlp.io" },
    ],
  },
  {
    id: "imap",
    name: "Email inbox (IMAP / POP)",
    description: "Pulls customer email replies into Admin -> Messages (Sync email).",
    envOnlyReason: ENV_ONLY_CODE,
    fields: [
      { key: "IMAP_HOST", label: "IMAP host", placeholder: "imap.hostinger.com", required: true, envOnly: true },
      { key: "IMAP_PORT", label: "IMAP port", placeholder: "993", envOnly: true },
      { key: "IMAP_SECURE", label: "IMAP TLS (true/false)", placeholder: "true", envOnly: true },
      { key: "IMAP_USER", label: "IMAP username", required: true, envOnly: true },
      { key: "IMAP_PASSWORD", label: "IMAP password", secret: true, required: true, envOnly: true },
      { key: "IMAP_MAILBOX", label: "Mailbox", placeholder: "INBOX", envOnly: true },
      { key: "POP_HOST", label: "POP host (alternative)", envOnly: true },
      { key: "POP_PORT", label: "POP port", envOnly: true },
      { key: "POP_SECURE", label: "POP TLS (true/false)", envOnly: true },
      { key: "POP_USER", label: "POP username", envOnly: true },
      { key: "POP_PASSWORD", label: "POP password", secret: true, envOnly: true },
    ],
  },

  // ── Payments ──────────────────────────────────────────────────────────────
  {
    id: "square",
    name: "Square",
    description: "Checkout, pay links, card payments, refunds and invoices. Square webhooks confirm payments.",
    testable: true,
    envOnlyReason: `${ENV_ONLY_CODE} Payment and webhook-signature code is deliberately left on Coolify.`,
    fields: [
      { key: "SQUARE_ENVIRONMENT", label: "Environment (production or sandbox)", placeholder: "production", required: true, envOnly: true },
      { key: "SQUARE_PRODUCTION_ACCESS_TOKEN", label: "Production access token", secret: true, required: true, envOnly: true },
      { key: "SQUARE_PRODUCTION_APPLICATION_ID", label: "Production application ID", placeholder: "sq0idp-…", envOnly: true },
      { key: "SQUARE_PRODUCTION_LOCATION_ID", label: "Production location ID", envOnly: true },
      { key: "SQUARE_PRODUCTION_WEBHOOK_SIGNATURE_KEY", label: "Production webhook signature key", secret: true, envOnly: true },
      { key: "SQUARE_PRODUCTION_WEBHOOK_URL", label: "Production webhook URL", envOnly: true },
      { key: "SQUARE_SANDBOX_ACCESS_TOKEN", label: "Sandbox access token", secret: true, envOnly: true },
      { key: "SQUARE_SANDBOX_APPLICATION_ID", label: "Sandbox application ID", envOnly: true },
      { key: "SQUARE_SANDBOX_LOCATION_ID", label: "Sandbox location ID", envOnly: true },
      { key: "SQUARE_SANDBOX_WEBHOOK_SIGNATURE_KEY", label: "Sandbox webhook signature key", secret: true, envOnly: true },
      { key: "SQUARE_SANDBOX_WEBHOOK_URL", label: "Sandbox webhook URL", envOnly: true },
      { key: "SQUARE_LOCATION_ID", label: "Location ID (legacy)", envOnly: true },
      { key: "SQUARE_API_VERSION", label: "API version", placeholder: "2025-01-23", envOnly: true },
      { key: "SQUARE_CURRENCY", label: "Currency", placeholder: "USD", envOnly: true },
    ],
  },

  // ── AI providers ──────────────────────────────────────────────────────────
  {
    id: "anthropic",
    name: "Anthropic (Claude)",
    description: "The admin AI agent, AI product import, browser-extension capture (vision) and pipeline email drafts.",
    testable: true,
    fields: [{ key: "ANTHROPIC_API_KEY", label: "API key", secret: true, placeholder: "sk-ant-…", required: true }],
  },
  {
    id: "openai",
    name: "OpenAI",
    description: "Call transcription (Whisper), the admin AI agent's GPT models, and backup pipeline drafts.",
    testable: true,
    fields: [{ key: "OPENAI_API_KEY", label: "API key", secret: true, placeholder: "sk-…", required: true }],
  },
  {
    id: "gemini",
    name: "Google Gemini",
    description: "AI Design and mockups for customers, AI product photos and design-style previews (Nano Banana images and Gemini text).",
    testable: true,
    fields: [
      { key: "GEMINI_API_KEY", label: "API key", secret: true, placeholder: "AIza…", required: true },
      { key: "GEMINI_IMAGE_MODEL", label: "Image model (optional)", placeholder: "gemini-3-pro-image", help: "Leave blank for the default." },
      { key: "GEMINI_TEXT_MODEL", label: "Text model (optional)", placeholder: "gemini-3.5-flash", help: "Leave blank for the default." },
      { key: "AI_MOCKUP_DAILY_LIMIT", label: "Daily AI mockups per visitor", placeholder: "10", envOnly: true },
    ],
  },
  {
    id: "xai",
    name: "xAI (Grok)",
    status: "planned",
    description: "Not used by Ctrl+P yet. Store a key here to add Grok models to the admin agent later.",
    testable: true,
    fields: [{ key: "XAI_API_KEY", label: "API key", secret: true, placeholder: "xai-…", required: true }],
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    status: "planned",
    description: "Not used by Ctrl+P yet. Many models (and Perplexity web search) through one key.",
    testable: true,
    fields: [{ key: "OPENROUTER_API_KEY", label: "API key", secret: true, placeholder: "sk-or-…", required: true }],
  },

  // ── Google ────────────────────────────────────────────────────────────────
  {
    id: "google_oauth",
    name: "Google sign-in (Calendar, Gmail, Drive)",
    description:
      "The OAuth client behind Bookings -> Google Calendar sync and Connect Google below (Calendar events, Gmail send, Drive files Ctrl+P creates). Google Cloud console -> APIs & Services -> Credentials -> OAuth client (Web application).",
    oauth: "google",
    fields: [
      { key: "GOOGLE_CALENDAR_CLIENT_ID", label: "OAuth client ID", placeholder: "….apps.googleusercontent.com", required: true },
      { key: "GOOGLE_CALENDAR_CLIENT_SECRET", label: "OAuth client secret", secret: true, required: true },
    ],
  },
  {
    id: "google_maps",
    name: "Google Maps and Places",
    status: "planned",
    description: "Not used yet (addresses are geocoded with OpenStreetMap). For Google reviews and place lookups: enable Places API (New) and restrict the key to it.",
    fields: [
      { key: "GOOGLE_MAPS_API_KEY", label: "API key", secret: true, placeholder: "AIza…", required: true },
      { key: "GOOGLE_PLACE_ID", label: "Ctrl+P's Google Place ID (reviews)", placeholder: "ChIJ…" },
    ],
  },

  // ── Reviews ───────────────────────────────────────────────────────────────
  {
    id: "google_reviews",
    name: "Google Business Profile reviews",
    description:
      "Pulls the shop's Google reviews into Communications -> Reviews (Sync reviews) and posts replies back. Uses the Connect Google connection (Google group) with Business Profile access (business.manage) added. Google must also approve the Cloud project for the Business Profile APIs.",
    fields: [
      {
        key: "GOOGLE_BUSINESS_LOCATION",
        label: "Business Profile location",
        placeholder: "accounts/1234567890/locations/9876543210",
        pattern: /^accounts\/\d{1,30}\/locations\/\d{1,30}$/,
        help: "Only needed when the Google account manages more than one location. Leave empty to use the only one.",
      },
    ],
  },
  {
    id: "apple_reviews",
    name: "Apple App Store reviews",
    description:
      "Pulls the app's App Store ratings and reviews into Communications -> Reviews and posts replies back. Make a key in App Store Connect -> Users and Access -> Integrations -> App Store Connect API (Customer Support role or higher).",
    fields: [
      { key: "APP_STORE_CONNECT_ISSUER_ID", label: "Issuer ID", placeholder: "57246542-96fe-1a63-e053-0824d011072a", required: true, help: "Shown above the keys list in App Store Connect." },
      { key: "APP_STORE_CONNECT_KEY_ID", label: "Key ID", placeholder: "2X9R4HXF34", required: true },
      { key: "APP_STORE_CONNECT_PRIVATE_KEY", label: "Private key (.p8 contents)", secret: true, required: true, placeholder: "-----BEGIN PRIVATE KEY-----…", help: "Open the downloaded AuthKey_….p8 file and paste everything in it. Line breaks don't matter." },
      { key: "APP_STORE_APP_ID", label: "App ID", placeholder: "1234567890", pattern: /^\d{5,20}$/, required: true, help: "App Store Connect -> your app -> App Information -> Apple ID." },
    ],
  },

  // ── Web search ────────────────────────────────────────────────────────────
  {
    id: "google_search",
    name: "Google Programmable Search",
    status: "planned",
    description: "Not used yet. Web results for the admin AI agent: create an engine at programmablesearchengine.google.com and an API key restricted to the Custom Search API.",
    fields: [
      { key: "GOOGLE_SEARCH_API_KEY", label: "API key", secret: true, placeholder: "AIza…", required: true },
      { key: "GOOGLE_SEARCH_ENGINE_ID", label: "Search engine ID (cx)", required: true },
    ],
  },
  {
    id: "tavily",
    name: "Tavily",
    status: "planned",
    description: "Not used yet. Web search built for AI agents (app.tavily.com).",
    fields: [{ key: "TAVILY_API_KEY", label: "API key", secret: true, placeholder: "tvly-…", required: true }],
  },

  // ── Microsoft ─────────────────────────────────────────────────────────────
  {
    id: "microsoft",
    name: "Microsoft (Outlook, OneDrive)",
    description:
      "Connect Microsoft below (Outlook calendar, mail send, OneDrive files). From a Microsoft Entra app registration (accounts in any organization and personal accounts), Web platform.",
    oauth: "microsoft",
    fields: [
      { key: "MICROSOFT_CLIENT_ID", label: "Application (client) ID", placeholder: "00000000-0000-0000-0000-000000000000", required: true },
      { key: "MICROSOFT_CLIENT_SECRET", label: "Client secret (Value)", secret: true, required: true },
    ],
  },

  // ── Shipping ──────────────────────────────────────────────────────────────
  {
    id: "ups",
    name: "UPS",
    description: "Live UPS rates in Admin -> Shipping.",
    envOnlyReason: ENV_ONLY_CODE,
    fields: [
      { key: "UPS_CLIENT_ID", label: "Client ID", required: true, envOnly: true },
      { key: "UPS_CLIENT_SECRET", label: "Client secret", secret: true, required: true, envOnly: true },
      { key: "UPS_ACCOUNT_NUMBER", label: "Account number", required: true, envOnly: true },
    ],
  },
  {
    id: "usps",
    name: "USPS",
    description: "Live USPS rates in Admin -> Shipping.",
    envOnlyReason: ENV_ONLY_CODE,
    fields: [
      { key: "USPS_CLIENT_ID", label: "Consumer key", required: true, envOnly: true },
      { key: "USPS_CLIENT_SECRET", label: "Consumer secret", secret: true, required: true, envOnly: true },
    ],
  },

  // ── Print vendors ─────────────────────────────────────────────────────────
  {
    id: "fourover",
    name: "4over",
    status: "planned",
    description: "Not used yet (4over prices are imported from spreadsheets). For live pricing and order submission through the 4over API.",
    fields: [
      { key: "FOUROVER_PUBLIC_KEY", label: "API public key", required: true },
      { key: "FOUROVER_PRIVATE_KEY", label: "API private key", secret: true, required: true },
    ],
  },

  // ── Website and store ─────────────────────────────────────────────────────
  {
    id: "wordpress",
    name: "WordPress and WooCommerce",
    description: "Product sync with the WooCommerce store (Admin -> Products -> WooCommerce).",
    envOnlyReason: ENV_ONLY_CODE,
    fields: [
      { key: "WORDPRESS_SITE_URL", label: "Site URL", placeholder: "https://shop.example.com", required: true, envOnly: true },
      { key: "WORDPRESS_USERNAME", label: "Username", required: true, envOnly: true },
      { key: "WORDPRESS_APP_PASSWORD", label: "Application password", secret: true, required: true, envOnly: true },
      { key: "WOOCOMMERCE_CONSUMER_KEY", label: "WooCommerce consumer key", secret: true, envOnly: true },
      { key: "WOOCOMMERCE_CONSUMER_SECRET", label: "WooCommerce consumer secret", secret: true, envOnly: true },
      { key: "WOOCOMMERCE_SYNC_ENABLED", label: "Sync enabled (true/false)", envOnly: true },
    ],
  },

  // ── Social media ──────────────────────────────────────────────────────────
  {
    id: "meta",
    name: "Meta (Facebook and Instagram)",
    status: "planned",
    description: "Not used yet. For posting to the Ctrl+P Facebook Page and Instagram from Admin -> Marketing.",
    fields: [
      { key: "META_APP_ID", label: "App ID", required: true },
      { key: "META_APP_SECRET", label: "App secret", secret: true, required: true },
    ],
  },
  {
    id: "linkedin",
    name: "LinkedIn",
    status: "planned",
    description: "Not used yet. For posting to LinkedIn from Admin -> Marketing.",
    fields: [
      { key: "LINKEDIN_CLIENT_ID", label: "Client ID", required: true },
      { key: "LINKEDIN_CLIENT_SECRET", label: "Client secret", secret: true, required: true },
    ],
  },

  // ── Design ────────────────────────────────────────────────────────────────
  {
    id: "figma",
    name: "Figma",
    status: "planned",
    description: "Not used yet. A personal access token (File content read) to use Figma frames as design references.",
    testable: true,
    fields: [{ key: "FIGMA_ACCESS_TOKEN", label: "Personal access token", secret: true, placeholder: "figd_…", required: true }],
  },

  // ── Automation and platform ───────────────────────────────────────────────
  {
    id: "cron",
    name: "Scheduled jobs",
    description: "Protects /api/cron/process-automations (pipeline automations). The Coolify scheduled task sends it as a Bearer token.",
    envOnlyReason: ENV_ONLY_CODE,
    fields: [{ key: "CRON_SECRET", label: "Cron secret", secret: true, required: true, envOnly: true }],
  },
  {
    id: "web_push",
    name: "Browser push (VAPID)",
    description: "Push notifications to staff browsers and the installed app. The public and private halves must change together, so both stay in Coolify.",
    envOnlyReason: "The public key is built into the browser bundle, so the pair can only change in Coolify (and a redeploy).",
    fields: [
      { key: "NEXT_PUBLIC_VAPID_PUBLIC_KEY", label: "Public key", required: true, envOnly: true },
      { key: "VAPID_PRIVATE_KEY", label: "Private key", secret: true, required: true, envOnly: true },
      { key: "VAPID_SUBJECT", label: "Contact", placeholder: "mailto:jw@controlp.io", envOnly: true },
    ],
  },
  {
    id: "platform",
    name: "Supabase and app",
    description: "The database, the site address and the key that encrypts everything saved on this page. These are needed before the app can read this page's settings, so they live in Coolify only.",
    envOnlyReason: "Needed to start the app and read this page's settings, so Coolify only.",
    fields: [
      { key: "NEXT_PUBLIC_SUPABASE_URL", label: "Supabase URL", required: true, envOnly: true },
      { key: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", label: "Supabase publishable key", required: true, envOnly: true },
      { key: "SUPABASE_SERVICE_ROLE_KEY", label: "Supabase service role key", secret: true, required: true, envOnly: true },
      { key: "PUBLIC_APP_URL", label: "Public app URL (server)", placeholder: "https://controlp.io", envOnly: true },
      { key: "NEXT_PUBLIC_APP_URL", label: "Public app URL (browser)", placeholder: "https://controlp.io", envOnly: true },
      { key: ENCRYPTION_ENV, label: "Integrations encryption key (32 random bytes, base64)", secret: true, required: true, envOnly: true, help: "Make one with: openssl rand -base64 32. Changing it makes every key saved here unreadable (Ctrl+P then falls back to Coolify)." },
    ],
  },

  // ── Tracking tags (own tab) ───────────────────────────────────────────────
  {
    id: "tracking",
    name: "Tracking tags",
    description: "Analytics and ad network IDs for the public site. Saved here; not loaded on the site yet (that needs a cookie consent banner first).",
    fields: [
      { key: "GA4_MEASUREMENT_ID", label: "Google Analytics 4 measurement ID", placeholder: "G-AB12CD34EF", pattern: /^G-[A-Z0-9]{4,15}$/, help: "Google Analytics -> Admin -> Data streams -> your web stream." },
      { key: "GTM_CONTAINER_ID", label: "Google Tag Manager container ID", placeholder: "GTM-ABC1234", pattern: /^GTM-[A-Z0-9]{4,12}$/, help: "Tag Manager -> the container ID at the top." },
      { key: "GOOGLE_ADS_TAG_ID", label: "Google Ads tag ID", placeholder: "AW-123456789", pattern: /^AW-\d{6,15}$/, help: "Google Ads -> Goals -> Conversions -> Tag setup." },
      { key: "META_PIXEL_ID", label: "Meta (Facebook and Instagram) Pixel ID", placeholder: "123456789012345", pattern: /^\d{10,20}$/, help: "Meta Events Manager -> Data sources -> your pixel." },
      { key: "LINKEDIN_PARTNER_ID", label: "LinkedIn Insight Tag partner ID", placeholder: "1234567", pattern: /^\d{4,12}$/, help: "LinkedIn Campaign Manager -> Analyze -> Insight Tag." },
      { key: "TIKTOK_PIXEL_ID", label: "TikTok Pixel ID", placeholder: "C1AB2CD3EF4GH5IJ6KL7", pattern: /^[A-Z0-9]{10,30}$/, help: "TikTok Ads Manager -> Tools -> Events -> Web events." },
      { key: "PINTEREST_TAG_ID", label: "Pinterest Tag ID", placeholder: "2612345678901", pattern: /^\d{10,16}$/, help: "Pinterest Ads -> Conversions -> Tag manager." },
      { key: "MICROSOFT_UET_TAG_ID", label: "Microsoft Ads UET tag ID", placeholder: "12345678", pattern: /^\d{5,12}$/, help: "Microsoft Advertising -> Tools -> UET tag." },
    ],
  },
];

// Categories in the Integrations rail, in Redial's order. Gemini is an AI
// provider but also powers Design, so it's listed in both.
export const CATEGORIES: IntegrationCategory[] = [
  { id: "communications", title: "Communications", description: "Texts, calls and email.", ids: ["twilio", "resend", "smtp", "imap"] },
  { id: "payments", title: "Payments", description: "Checkout, pay links, refunds and invoices.", ids: ["square"] },
  { id: "ai", title: "AI providers", description: "Ctrl+P's own keys for the admin agent, AI import, AI Design and transcription.", ids: ["anthropic", "openai", "gemini", "xai", "openrouter"] },
  { id: "google", title: "Google", description: "Google sign-in for Calendar, Gmail and Drive, Maps, and Business Profile reviews.", ids: ["google_oauth", "google_maps", "google_reviews"] },
  { id: "reviews", title: "Reviews", description: "Google and App Store reviews in Communications -> Reviews.", ids: ["google_reviews", "apple_reviews"] },
  { id: "search", title: "Web search", description: "Searching the web for the admin AI agent.", ids: ["google_search", "tavily", "openrouter"] },
  { id: "microsoft", title: "Microsoft", description: "Connect Outlook and OneDrive.", ids: ["microsoft"] },
  { id: "shipping", title: "Shipping", description: "Carrier rates.", ids: ["ups", "usps"] },
  { id: "vendors", title: "Print vendors", description: "Trade printers Ctrl+P buys from.", ids: ["fourover"] },
  { id: "website", title: "Website and store", description: "The WooCommerce store.", ids: ["wordpress"] },
  { id: "social", title: "Social media", description: "Posting to Facebook, Instagram and LinkedIn.", ids: ["meta", "linkedin"] },
  { id: "design", title: "Design", description: "AI Design and mockups (through the Gemini key) and Figma references.", ids: ["gemini", "figma"] },
  { id: "automation", title: "Automation", description: "Scheduled jobs and browser push.", ids: ["cron", "web_push"] },
  { id: "platform", title: "Platform", description: "Supabase, the site address and the encryption key.", ids: ["platform"] },
];

/** Services shown on their own tab rather than in the Integrations rail. */
export const OWN_TAB_SERVICES = new Set(["tracking"]);

export const ALL_FIELDS: IntegrationField[] = SERVICES.flatMap((s) => s.fields);

/** Every key the registry knows about (for status). */
export const ALL_KEYS = new Set(ALL_FIELDS.map((f) => f.key));

/** Keys a value saved in the dashboard may replace (DB wins over process.env). */
export const OVERRIDABLE_KEYS = new Set(ALL_FIELDS.filter((f) => !f.envOnly).map((f) => f.key));

export const serviceById = (id: string) => SERVICES.find((s) => s.id === id);
export const fieldByKey = (key: string) => ALL_FIELDS.find((f) => f.key === key);
export const serviceOfKey = (key: string) => SERVICES.find((s) => s.fields.some((f) => f.key === key));

/** Categories plus "Other" for any service not placed in one (and not on its own tab). */
export function categoriesWithOther(): IntegrationCategory[] {
  const placed = new Set(CATEGORIES.flatMap((c) => c.ids));
  const rest = SERVICES.filter((s) => !placed.has(s.id) && !OWN_TAB_SERVICES.has(s.id)).map((s) => s.id);
  return rest.length ? [...CATEGORIES, { id: "other", title: "Other", description: "Services not in a category yet.", ids: rest }] : CATEGORIES;
}

export type KeySource = "dashboard" | "coolify" | null;

export type KeyState = {
  source: KeySource;
  /** "••••8pLu" for secrets, the value itself (≤200 chars) for non-secret fields. */
  hint: string | null;
  updatedAt: string | null;
  /** Saved here but couldn't be decrypted (the encryption key changed). */
  unreadable?: boolean;
};

/** A service is set up when every required field has a value from somewhere. */
export function serviceConfigured(service: IntegrationService, state: Record<string, KeyState | undefined>) {
  const required = service.fields.filter((f) => f.required);
  if (!required.length) return service.fields.some((f) => state[f.key]?.source);
  return required.every((f) => state[f.key]?.source);
}

export function serviceAnySet(service: IntegrationService, state: Record<string, KeyState | undefined>) {
  return service.fields.some((f) => state[f.key]?.source);
}
