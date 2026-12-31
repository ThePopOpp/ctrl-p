import type { Metadata } from "next";

import { DesignerApplication } from "@/components/designers/designer-application";

export const metadata: Metadata = {
  title: "Become a designer | controlp.io",
  description: "Join the controlp.io designer roster. Set your rate and availability, and get booked for paid design sessions by local businesses.",
};

export default function DesignerApplyPage() {
  return <DesignerApplication />;
}
