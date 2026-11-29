import type { Metadata } from "next";
import { LearnView } from "@/components/sites/scholia/learn/learn-view";

export const metadata: Metadata = { title: "Learn · Scholia" };

/** Learn: a lesson written part by part, with diagrams and quick checks (on-device when it can) */
export default function LearnPage() {
  return <LearnView />;
}
