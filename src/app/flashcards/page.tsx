import type { Metadata } from "next";
import { FlashcardsView } from "@/components/sites/scholia/flashcards/flashcards-view";

export const metadata: Metadata = { title: "Flashcards · Scholia" };

export default function FlashcardsPage() {
  return <FlashcardsView />;
}
