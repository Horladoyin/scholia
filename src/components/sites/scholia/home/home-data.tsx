import type { ReactNode } from "react";
import type { ToolMode } from "@/types";

/** Home page content: per-tool composer options, headlines and the "Try an example" cards. */

export interface ToolOption {
  key: string;
  label: string;
  values: string[];
  value: string;
}

// Gemini Nano (Chrome's built-in model) writes these languages; others go to the cloud
export const DEVICE_LANGS = ["Auto", "English", "Spanish", "Japanese"];
const LANGS = ["Auto", "English", "Spanish", "Japanese", "French", "German", "Portuguese", "Arabic", "Hindi", "Chinese", "Yoruba"];
const lang: ToolOption = { key: "language", label: "Language", values: LANGS, value: "Auto" };

export const TOOLS: Record<ToolMode, { options: ToolOption[] }> = {
  learn: {
    options: [{ key: "level", label: "Level", values: ["All Levels", "Beginner", "Intermediate", "Advanced"], value: "All Levels" }, lang],
  },
  summary: {
    options: [{ key: "length", label: "Length", values: ["Short", "Medium", "Detailed"], value: "Medium" }, { key: "format", label: "Format", values: ["Paragraph", "Bullet points"], value: "Bullet points" }, lang],
  },
  quiz: {
    options: [{ key: "count", label: "Questions", values: ["5", "10", "15", "20"], value: "10" }, { key: "difficulty", label: "Difficulty", values: ["Easy", "Medium", "Hard"], value: "Medium" }, lang],
  },
  flashcards: {
    options: [{ key: "count", label: "Cards", values: ["10", "20", "30"], value: "10" }, { key: "difficulty", label: "Difficulty", values: ["Easy", "Medium", "Hard"], value: "Medium" }, lang],
  },
};

// Files every tool takes from the + button: documents (PDF, Word, TXT, Markdown) and images (PNG, JPG, WebP)
export const ACCEPT = ".pdf,.doc,.docx,.txt,.md,application/pdf,text/plain,text/markdown,image/png,image/jpeg,image/webp";

export const PLACEHOLDERS: Record<ToolMode, string> = {
  learn: "Ask anything you want to learn, step by step…",
  summary: "Paste the text you want summarized…",
  quiz: "Paste your notes to make a quiz…",
  flashcards: "Paste your notes to turn into flashcards…",
};

export const TITLES: Record<ToolMode, string> = {
  learn: "What do you want to learn today?",
  summary: "What should I summarize for you?",
  quiz: "What do you want to be quizzed on?",
  flashcards: "What do you want to memorize?",
};

export interface Example {
  icon: string;
  title: string;
  text: string;
}

export const EXAMPLE_ICONS: Record<string, ReactNode> = {
  leaf: (
    <>
      <path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z" />
      <path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12" />
    </>
  ),
  sigma: (
    <>
      <path d="M18 7V5a1 1 0 0 0-1-1H6.5a.5.5 0 0 0-.4.8l4.5 6a2 2 0 0 1 0 2.4l-4.5 6a.5.5 0 0 0 .4.8H17a1 1 0 0 0 1-1v-2" />
    </>
  ),
  globe: (
    <>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
      <path d="M2 12h20" />
    </>
  ),
  scroll: (
    <>
      <path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4" />
      <path d="M19 17V5a2 2 0 0 0-2-2H4" />
    </>
  ),
  flask: (
    <>
      <path d="M10 2v7.527a2 2 0 0 1-.211.896L4.72 20.55a1 1 0 0 0 .9 1.45h12.76a1 1 0 0 0 .9-1.45l-5.069-10.127A2 2 0 0 1 14 9.527V2" />
      <path d="M8.5 2h7" />
      <path d="M7 16h10" />
    </>
  ),
  news: (
    <>
      <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
      <path d="M18 14h-8" />
      <path d="M15 18h-5" />
      <path d="M10 6h8v4h-8V6Z" />
    </>
  ),
  atom: (
    <>
      <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
      <ellipse cx="12" cy="12" rx="10" ry="4" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(60 12 12)" />
      <ellipse cx="12" cy="12" rx="10" ry="4" transform="rotate(120 12 12)" />
    </>
  ),
  drop: (
    <>
      <path d="M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5C6 11.1 5 13 5 15a7 7 0 0 0 7 7z" />
    </>
  ),
  lang: (
    <>
      <path d="m5 8 6 6" />
      <path d="m4 14 6-6 2-3" />
      <path d="M2 5h12" />
      <path d="M7 2h1" />
      <path d="m22 22-5-10-5 10" />
      <path d="M14 18h6" />
    </>
  ),
  cell: (
    <>
      <circle cx="12" cy="12" r="10" />
      <circle cx="12" cy="12" r="3" />
      <path d="M7 7h.01" />
      <path d="M17 8h.01" />
      <path d="M8 17h.01" />
    </>
  ),
  code: (
    <>
      <polyline points="16 18 22 12 16 6" />
      <polyline points="8 6 2 12 8 18" />
    </>
  ),
};

export const EXAMPLES: Record<ToolMode, Example[]> = {
  learn: [
    { icon: "leaf", title: "Photosynthesis", text: "Explain photosynthesis step by step, like I'm in high school. Start with what goes in and what comes out." },
    { icon: "sigma", title: "Quadratic equations", text: "Walk me through solving x² − 5x + 6 = 0 step by step, and tell me why each step works." },
    { icon: "globe", title: "How the internet works", text: "How does a web page get from a server to my browser? Break it down into simple steps." },
  ],
  summary: [
    {
      icon: "scroll",
      title: "History lecture notes",
      text: "The French Revolution began in 1789, driven by debt from foreign wars, food shortages and anger at the privileges of the nobility and clergy. The Estates-General met for the first time since 1614, and the Third Estate declared itself the National Assembly. The storming of the Bastille on 14 July became a symbol of the revolt. Over the next decade France abolished feudal rights, wrote the Declaration of the Rights of Man, executed Louis XVI and went through the Reign of Terror before Napoleon took power in 1799.",
    },
    {
      icon: "flask",
      title: "Biology textbook page",
      text: "Cellular respiration is how cells turn glucose into usable energy (ATP). It happens in three stages. Glycolysis takes place in the cytoplasm and splits glucose into two pyruvate molecules, making a small amount of ATP. The Krebs cycle runs in the mitochondria and releases carbon dioxide while loading electron carriers (NADH and FADH2). The electron transport chain, on the inner mitochondrial membrane, uses those carriers to pump protons and produce most of the ATP, with oxygen as the final electron acceptor that forms water.",
    },
    {
      icon: "news",
      title: "News article",
      text: "Cities around the world are planting more trees to fight extreme heat. Studies show that streets with dense tree cover can be several degrees cooler in summer than nearby streets without shade. Trees also absorb rainwater, which reduces flooding, and improve air quality. Critics point out that new trees take years to grow and need water and care, so planners are pairing tree planting with lighter-coloured roofs and pavements that reflect sunlight.",
    },
  ],
  quiz: [
    {
      icon: "atom",
      title: "Physics: Newton's laws",
      text: "Newton's first law: an object stays at rest or keeps moving at a constant velocity unless a net force acts on it (inertia). Second law: force equals mass times acceleration (F = ma). Third law: for every action there is an equal and opposite reaction. Weight is the force of gravity on a mass (W = mg, with g ≈ 9.8 m/s²). Friction acts opposite to the direction of motion.",
    },
    {
      icon: "scroll",
      title: "History: causes of WWI",
      text: "The main causes of World War I are often remembered as MAIN: Militarism (an arms race, especially between Britain and Germany), Alliances (Triple Entente vs Triple Alliance), Imperialism (competition for colonies) and Nationalism. The trigger was the assassination of Archduke Franz Ferdinand in Sarajevo on 28 June 1914 by Gavrilo Princip. Austria-Hungary declared war on Serbia, and the alliance system pulled the other powers in.",
    },
    {
      icon: "drop",
      title: "Geography: water cycle",
      text: "The water cycle moves water between the land, oceans and atmosphere. Evaporation turns surface water into vapour using heat from the sun; plants add vapour through transpiration. Condensation forms clouds as the vapour cools. Precipitation returns water as rain, snow or hail. Water then collects in rivers, lakes and oceans, or soaks into the ground as groundwater (infiltration), and runoff carries it back to the sea.",
    },
  ],
  flashcards: [
    {
      icon: "lang",
      title: "Spanish vocabulary",
      text: "la biblioteca = the library\nel cuaderno = the notebook\naprender = to learn\nla pregunta = the question\nla respuesta = the answer\nel examen = the exam\nescribir = to write\nleer = to read\nla tarea = the homework\nentender = to understand",
    },
    {
      icon: "cell",
      title: "Parts of a cell",
      text: "Nucleus: holds the cell's DNA and controls its activities. Mitochondria: produce energy (ATP) through respiration. Ribosomes: build proteins. Cell membrane: controls what enters and leaves the cell. Cytoplasm: jelly-like fluid where reactions happen. Chloroplasts (plants only): carry out photosynthesis. Cell wall (plants only): gives the cell structure and support. Vacuole: stores water and nutrients.",
    },
    {
      icon: "code",
      title: "JavaScript basics",
      text: "Variable: a named place to store a value (let, const). Function: a reusable block of code that runs when called. Array: an ordered list of values, e.g. [1, 2, 3]. Object: a collection of key-value pairs. Loop: repeats code (for, while). Conditional: runs code only if something is true (if/else). Promise: represents a value that will be available later. Event listener: runs code when something happens, like a click.",
    },
  ],
};
