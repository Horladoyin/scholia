import type { Metadata } from "next";
import { GuideView } from "@/components/sites/scholia/guide/guide-view";

export const metadata: Metadata = { title: "Study guide · Scholia" };

export default function GuidePage() {
  return <GuideView />;
}
