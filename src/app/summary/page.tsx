import type { Metadata } from "next";
import { SummaryView } from "@/components/sites/scholia/summary/summary-view";

export const metadata: Metadata = { title: "Summary · Scholia" };

export default function SummaryPage() {
  return <SummaryView />;
}
