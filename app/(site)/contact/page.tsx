import { ContactPage, type ContactInfo } from "@/components/contact/contact-page";
import { SOCIAL_NETWORKS } from "@/lib/org/fields";
import { loadOrgSettings } from "@/lib/org/settings";

export const metadata = {
  title: "Contact Us | Ctrl+P",
  description:
    "Get a quote, check on an order, join our affiliate list or design with us. Visit the Ctrl+P shops in Chandler and Scottsdale, or send a message.",
};

export const revalidate = 300;

// Used until Admin -> Settings -> Organization has them filled in.
const FALLBACK = {
  phone: "(480) 999-9906",
  email: "hello@controlp.io",
  hours: ["Mon – Fri 8:00 am – 6:00 pm", "Sat 9:00 am – 2:00 pm"],
  socials: [{ id: "facebook", label: "Facebook", url: "https://www.facebook.com/controlp.io" }],
};

async function contactInfo(): Promise<ContactInfo> {
  const org = await loadOrgSettings().catch(() => null);
  const phone = org?.phone?.trim() || FALLBACK.phone;
  const digits = phone.replace(/[^\d+]/g, "");
  const hours = org?.business_hours?.trim()
    ? org.business_hours.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, 4)
    : FALLBACK.hours;
  const socials = SOCIAL_NETWORKS.flatMap((n) => {
    const url = org?.social_links?.[n.id]?.trim();
    return url && /^https:\/\//i.test(url) ? [{ id: n.id as string, label: n.label, url }] : [];
  });
  return {
    phone,
    phoneHref: `tel:${digits.startsWith("+") ? digits : `+1${digits.replace(/^1/, "")}`}`,
    email: org?.contact_email?.trim() || FALLBACK.email,
    hours,
    socials: socials.length ? socials : FALLBACK.socials,
  };
}

export default async function Page() {
  return <ContactPage contact={await contactInfo()} />;
}
