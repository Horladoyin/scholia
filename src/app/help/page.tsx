import type { Metadata } from "next";
import { HelpView } from "@/components/sites/scholia/help/help-view";

export const metadata: Metadata = { title: "Help & FAQ · Scholia" };

export default function HelpPage() {
  return <HelpView />;
}
