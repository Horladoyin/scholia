import type { Metadata } from "next";
import { PrivacyView } from "@/components/sites/scholia/privacy/privacy-view";

export const metadata: Metadata = { title: "Privacy policy · Scholia", description: "What Scholia keeps, where its AI runs, and how to remove your data." };

export default function PrivacyPage() {
  return <PrivacyView />;
}
