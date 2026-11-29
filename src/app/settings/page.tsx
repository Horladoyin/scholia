import type { Metadata } from "next";
import { SettingsView } from "@/components/sites/scholia/settings/settings-view";

export const metadata: Metadata = { title: "Settings · Scholia" };

export default function SettingsPage() {
  return <SettingsView />;
}
