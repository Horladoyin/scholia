"use client";

import { useEffect, useState } from "react";
import type { Diagram } from "@/types";
import { DiagramFigure } from "./diagram";

interface Sample {
  subject: string;
  title: string;
  covered: string;
  key: string;
  diagram: Diagram;
  more: string;
}

const sketch = (title: string, caption: string, shapes: NonNullable<Diagram["shapes"]>): Diagram => ({ type: "sketch", title, caption, items: [], shapes });

/** What a Scholia lesson looks like: one of these is shown on the empty Learn page, a different one each visit */
const SAMPLES: Sample[] = [
  {
    subject: "Biology",
    title: "Food chains",
    covered: "How energy moves from the sun through plants to the animals that eat them.",
    key: "Each step up the chain keeps only about a tenth of the energy.",
    diagram: sketch("A grassland food chain", "Arrows point the way the energy goes", [
      { kind: "rect", x: 14, y: 70, w: 74, h: 40, text: "Grass" },
      { kind: "rect", x: 123, y: 70, w: 74, h: 40, text: "Rabbit" },
      { kind: "rect", x: 232, y: 70, w: 74, h: 40, text: "Fox" },
      { kind: "arrow", x: 88, y: 90, x2: 121, y2: 90 },
      { kind: "arrow", x: 197, y: 90, x2: 230, y2: 90 },
      { kind: "arrow", x: 51, y: 22, x2: 51, y2: 66, text: "sunlight" },
      { kind: "text", x: 51, y: 136, text: "1000 units" },
      { kind: "text", x: 160, y: 136, text: "100" },
      { kind: "text", x: 269, y: 136, text: "10" },
    ]),
    more: "The rabbit uses most of what it eats just to move and keep warm, so only a little is passed on to the fox. That’s why there are far fewer foxes than rabbits.",
  },
  {
    subject: "Physics",
    title: "Current in a simple circuit",
    covered: "How the push of a battery and the resistance of a bulb set the current.",
    key: "More push, more current. More resistance, less current.",
    diagram: sketch("A 6 V battery and a 3 Ω bulb", "I = V ÷ R = 6 ÷ 3 = 2 A", [
      { kind: "line", x: 60, y: 40, x2: 260, y2: 40 },
      { kind: "line", x: 260, y: 40, x2: 260, y2: 140 },
      { kind: "line", x: 60, y: 140, x2: 260, y2: 140 },
      { kind: "line", x: 60, y: 40, x2: 60, y2: 140 },
      { kind: "rect", x: 36, y: 72, w: 48, h: 36, text: "6 V" },
      { kind: "circle", x: 260, y: 90, r: 20, text: "3 Ω" },
      { kind: "arrow", x: 130, y: 26, x2: 190, y2: 26, text: "current 2 A" },
    ]),
    more: "Divide the voltage by the resistance. Swap in a 6 Ω bulb and the same battery pushes only 1 A, so the bulb glows dimmer.",
  },
  {
    subject: "Maths",
    title: "Pythagoras’ theorem",
    covered: "Finding the long side of a right-angled triangle from the other two.",
    key: "The two short sides squared add up to the long side squared.",
    diagram: sketch("A 3-4-5 right triangle", "3² + 4² = 9 + 16 = 25 = 5²", [
      { kind: "line", x: 70, y: 130, x2: 230, y2: 130 },
      { kind: "line", x: 230, y: 130, x2: 230, y2: 40 },
      { kind: "line", x: 70, y: 130, x2: 230, y2: 40 },
      { kind: "rect", x: 216, y: 116, w: 14, h: 14 },
      { kind: "text", x: 150, y: 152, text: "4" },
      { kind: "text", x: 246, y: 90, text: "3" },
      { kind: "text", x: 138, y: 76, text: "5" },
    ]),
    more: "Square the two shorter sides and add them: 9 + 16 = 25. The square root of 25 is 5, the length of the longest side.",
  },
  {
    subject: "Chemistry",
    title: "The water molecule",
    covered: "How one oxygen atom and two hydrogen atoms bond to make water.",
    key: "Water is bent, so one end is slightly negative.",
    diagram: sketch("A water molecule, H₂O", "Two H atoms share electrons with one O", [
      { kind: "circle", x: 160, y: 70, r: 26, text: "O" },
      { kind: "circle", x: 100, y: 122, r: 16, text: "H" },
      { kind: "circle", x: 220, y: 122, r: 16, text: "H" },
      { kind: "line", x: 140, y: 87, x2: 112, y2: 111 },
      { kind: "line", x: 180, y: 87, x2: 208, y2: 111 },
      { kind: "text", x: 160, y: 128, text: "104.5°" },
      { kind: "text", x: 160, y: 30, text: "slightly negative" },
    ]),
    more: "Oxygen pulls the shared electrons closer, and the bent shape means that pull doesn’t cancel out. That’s why water sticks to itself.",
  },
  {
    subject: "Economics",
    title: "Supply and demand",
    covered: "Why a market settles on one price.",
    key: "The price settles where supply meets demand.",
    diagram: sketch("Supply and demand curves", "Where the lines cross: the market price", [
      { kind: "line", x: 50, y: 18, x2: 50, y2: 150 },
      { kind: "line", x: 50, y: 150, x2: 300, y2: 150 },
      { kind: "line", x: 70, y: 30, x2: 270, y2: 136 },
      { kind: "line", x: 70, y: 136, x2: 270, y2: 30 },
      { kind: "line", x: 50, y: 83, x2: 170, y2: 83, dashed: true },
      { kind: "line", x: 170, y: 83, x2: 170, y2: 150, dashed: true },
      { kind: "text", x: 286, y: 30, text: "S" },
      { kind: "text", x: 286, y: 140, text: "D" },
      { kind: "text", x: 30, y: 88, text: "Price" },
      { kind: "text", x: 252, y: 170, text: "Quantity" },
    ]),
    more: "Above that price, sellers offer more than people want and prices fall. Below it, buyers want more than there is and prices rise.",
  },
];

/** A sample lesson card for the empty page. It's picked after loading, so the page renders the same on the server and in the browser */
export function LessonSample() {
  const [sample, setSample] = useState<Sample | null>(null);
  useEffect(() => {
    const id = requestAnimationFrame(() => setSample(SAMPLES[Math.floor(Math.random() * SAMPLES.length)]));
    return () => cancelAnimationFrame(id);
  }, []);
  if (!sample) return null;
  return (
    <article className="ln-sample" aria-label="Sample lesson">
      <p className="ln-sample-k">{sample.subject}, sample lesson</p>
      <h2 className="ln-sample-h">{sample.title}</h2>
      <p className="ln-sample-p">
        <b>In this lesson</b>
        {sample.covered}
      </p>
      <div className="ln-note ln-remember">
        <b className="ln-note-k">Hold on to this</b>
        <p className="ln-note-t">{sample.key}</p>
        <DiagramFigure diagram={sample.diagram} />
        <p className="ln-sample-p">{sample.more}</p>
      </div>
      <p className="ln-sample-foot">Your lessons look like this: short parts, a drawing where it helps, and a question to check yourself.</p>
    </article>
  );
}
