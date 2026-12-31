import Link from "next/link";

import { WRAP_PHOTO, ghostBtn, keyBtn } from "@/components/home-v2/ui";

const SERVICES = ["Full wraps and color changes", "Business and fleet graphics", "Window tint and film", "Wall wraps and storefront glass"];

/** Vehicle wraps: the shop's own wrapped Tesla on the left, services and quote on the right. */
export function WrapsBand() {
  return (
    <section id="vehicle-wraps" className="relative scroll-mt-20 overflow-hidden bg-zinc-900 text-white">
      <div className="grid items-center lg:grid-cols-2">
        <div className="relative min-h-[clamp(280px,40vw,560px)] self-stretch">
          {/* eslint-disable-next-line @next/next/no-img-element -- remote site photo, same as the current homepage */}
          <img src={WRAP_PHOTO} alt="Tesla Model X in a full black, lime and white CTRL+P wrap" loading="lazy" className="absolute inset-0 h-full w-full object-cover" />
        </div>
        <div className="min-w-0 max-w-[740px] px-[clamp(20px,5vw,80px)] py-[clamp(40px,4.6vw,66px)]">
          <h2 className="m-0 text-[clamp(34px,4vw,56px)] font-extrabold leading-[1.03] tracking-[-0.035em]">Wrapped, tinted and installed by us.</h2>
          <p className="mb-0 mt-5 text-lg text-zinc-300">Every make and model, with extra experience on Tesla. Premium 3M and Avery films, installed in Arizona.</p>
          <ul className="m-0 mt-7 list-none p-0 text-lg font-semibold">
            {SERVICES.map((s) => (
              <li key={s} className="border-t border-zinc-700 py-3.5 last:border-b">{s}</li>
            ))}
          </ul>
          <div className="mt-8 flex flex-wrap gap-x-4 gap-y-3.5">
            <Link href="/contact" className={keyBtn(true)}>Get my wrap quote</Link>
            <Link href="/book" className={ghostBtn(true)}>Book an install</Link>
          </div>
        </div>
      </div>
    </section>
  );
}
