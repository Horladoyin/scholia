import type { Metadata } from "next";
import { HomeView } from "@/components/sites/scholia/home/home-view";

export const metadata: Metadata = { title: "Scholia" };

export default function HomePage() {
  return <HomeView />;
}
