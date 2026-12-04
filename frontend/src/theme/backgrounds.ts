import type { CSSProperties } from "react";
import type { BackgroundPresetId } from "./themeTypes";

export interface BackgroundPreset {
  id: Exclude<BackgroundPresetId, "custom">;
  name: string;
  description: string;
  style: CSSProperties;
}

const CYBER_GRID_SVG = encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 44 44">
    <path d="M 44 0 L 0 0 0 44" fill="none" stroke="rgba(148,163,184,0.11)" stroke-width="1"/>
    <circle cx="0" cy="0" r="1.2" fill="rgba(56,189,248,0.28)"/>
  </svg>`
);

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  {
    id: "obsidian-mesh",
    name: "Obsidian Mesh",
    description: "Dégradé radial bleu nuit & anthracite",
    style: {
      backgroundColor: "#060911",
      backgroundImage: [
        "radial-gradient(ellipse 80% 60% at 15% 10%, rgba(30, 64, 175, 0.34), transparent 60%)",
        "radial-gradient(ellipse 70% 55% at 88% 18%, rgba(14, 165, 233, 0.22), transparent 55%)",
        "radial-gradient(ellipse 65% 60% at 52% 95%, rgba(30, 41, 59, 0.55), transparent 65%)",
      ].join(", "),
    },
  },
  {
    id: "emerald-terminal",
    name: "Emerald Terminal",
    description: "Halo émeraude sombre haute précision",
    style: {
      backgroundColor: "#040b09",
      backgroundImage: [
        "radial-gradient(ellipse 75% 55% at 20% 8%, rgba(16, 185, 129, 0.24), transparent 60%)",
        "radial-gradient(ellipse 65% 50% at 85% 85%, rgba(6, 95, 70, 0.30), transparent 60%)",
        "radial-gradient(circle at 50% 45%, rgba(15, 23, 42, 0.5), transparent 75%)",
      ].join(", "),
    },
  },
  {
    id: "cyber-grid",
    name: "Cyber Grid",
    description: "Grille architecturale fine sur carbone",
    style: {
      backgroundColor: "#080b10",
      backgroundImage: [
        `url("data:image/svg+xml,${CYBER_GRID_SVG}")`,
        "radial-gradient(ellipse 70% 50% at 50% 0%, rgba(56, 189, 248, 0.16), transparent 65%)",
        "radial-gradient(ellipse 60% 50% at 85% 95%, rgba(99, 102, 241, 0.14), transparent 60%)",
      ].join(", "),
      backgroundSize: "44px 44px, 100% 100%, 100% 100%",
    },
  },
  {
    id: "midnight-gold",
    name: "Midnight Gold",
    description: "Reflets ambrés discrets sur noir mat",
    style: {
      backgroundColor: "#090807",
      backgroundImage: [
        "radial-gradient(ellipse 70% 50% at 82% 12%, rgba(245, 158, 11, 0.20), transparent 58%)",
        "radial-gradient(ellipse 65% 55% at 14% 88%, rgba(180, 83, 9, 0.18), transparent 60%)",
        "linear-gradient(160deg, rgba(24, 24, 27, 0.45) 0%, rgba(9, 8, 7, 0.95) 100%)",
      ].join(", "),
    },
  },
  {
    id: "aurora-slate",
    name: "Aurora Slate",
    description: "Dégradé organique indigo & cyan",
    style: {
      backgroundColor: "#070b14",
      backgroundImage: [
        "radial-gradient(ellipse 85% 55% at 12% 20%, rgba(99, 102, 241, 0.30), transparent 60%)",
        "radial-gradient(ellipse 75% 55% at 86% 24%, rgba(34, 211, 238, 0.22), transparent 58%)",
        "radial-gradient(ellipse 70% 50% at 50% 92%, rgba(139, 92, 246, 0.20), transparent 62%)",
      ].join(", "),
    },
  },
  {
    id: "pure-carbon",
    name: "Pure Carbon",
    description: "Noir minimaliste sans distraction",
    style: {
      backgroundColor: "#07090d",
      backgroundImage:
        "radial-gradient(ellipse 80% 60% at 50% 0%, rgba(30, 41, 59, 0.22), transparent 65%)",
    },
  },
];

export function getPresetStyle(id: BackgroundPresetId): CSSProperties {
  const found = BACKGROUND_PRESETS.find((p) => p.id === id);
  return found ? found.style : BACKGROUND_PRESETS[0].style;
}
