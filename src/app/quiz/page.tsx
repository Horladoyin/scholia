import type { Metadata } from "next";
import { QuizView } from "@/components/sites/scholia/quiz/quiz-view";

export const metadata: Metadata = { title: "Quiz · Scholia" };

export default function QuizPage() {
  return <QuizView />;
}
