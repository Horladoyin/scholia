import type { Metadata } from "next";
import { LibraryView } from "@/components/sites/scholia/library/library-view";

export const metadata: Metadata = { title: "Library · Scholia" };

export default function LibraryPage() {
  return <LibraryView />;
}
