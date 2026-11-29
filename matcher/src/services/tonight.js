/** Tonight is a sitting, separate from the saved quiz. */

import { isPositiveAnchor } from "./quizDeck.js";

export const TIME_OPTIONS = [
  { id: "short", label: "Under 45 minutes" },
  { id: "hour", label: "About an hour" },
  { id: "evening", label: "The rest of the evening" },
];

export const EFFORT_OPTIONS = [
  { id: "easy", label: "Easy teach" },
  { id: "learn", label: "Happy to learn" },
  { id: "heavy", label: "Bring the heavy one" },
];

export function usualTonight(anchors) {
  const loves = (anchors || []).filter((anchor) => isPositiveAnchor(anchor));
  const weights = loves
    .map((anchor) => Number(anchor.averageWeight))
    .filter((weight) => Number.isFinite(weight));
  if (!weights.length) return { time: null, effort: null };
  const avg = weights.reduce((sum, weight) => sum + weight, 0) / weights.length;
  return {
    time: avg < 2.2 ? "short" : avg > 3.2 ? "evening" : "hour",
    effort: avg < 2.2 ? "easy" : avg > 3.2 ? "heavy" : "learn",
  };
}

export function tonightSummary(tonight) {
  if (!tonight) return "";
  const time = TIME_OPTIONS.find((option) => option.id === tonight.time)?.label;
  const effort = EFFORT_OPTIONS.find((option) => option.id === tonight.effort)?.label;
  return [time, effort].filter(Boolean).join(" · ");
}

export function tonightNote(game, tonight) {
  if (!tonight?.time && !tonight?.effort) return "";
  const minutes = Number(game?.playingTime);
  const weight = Number(game?.averageWeight ?? game?.complexity);
  const bits = [];

  if (tonight.time === "short" && Number.isFinite(minutes) && minutes > 0) {
    bits.push(minutes <= 45 ? "Fits a short slot" : "Longer than tonight");
  } else if (tonight.time === "hour" && Number.isFinite(minutes) && minutes > 0) {
    if (minutes < 30) bits.push("Shorter than an hour");
    else if (minutes > 100) bits.push("Runs long");
    else bits.push("About an hour");
  } else if (tonight.time === "evening" && Number.isFinite(minutes) && minutes > 0) {
    bits.push(minutes >= 90 ? "Fills the evening" : "Shorter than an evening");
  }

  if (tonight.effort === "easy" && Number.isFinite(weight)) {
    bits.push(weight < 2.2 ? "Easy teach" : "Heavier teach");
  } else if (tonight.effort === "learn" && Number.isFinite(weight)) {
    bits.push(weight > 3.4 ? "Heavy rules" : "Learnable tonight");
  } else if (tonight.effort === "heavy" && Number.isFinite(weight)) {
    bits.push(weight >= 3.2 ? "Heavy, as asked" : "Lighter than you asked");
  }

  return bits.join(" · ");
}
