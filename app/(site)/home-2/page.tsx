import { permanentRedirect } from "next/navigation";

// Home 2 is now the homepage (/). Old links to /home-2 land there.
export default function Page() {
  permanentRedirect("/");
}
