import type { Category } from "./types";

/**
 * The rules around the AI photo check, kept free of TensorFlow so they are cheap to test
 * and easy to change. The model itself lives in `classifier.ts`.
 */

/** Below this the AI is treated as guessing, and the resident is asked to choose. */
export const CONFIDENCE_THRESHOLD = 0.6;

/** What the model thinks a photo shows, in the app's own vocabulary. */
export interface ClassificationResult {
  category: Category;
  /** How sure the model is about `category`, from 0 to 1. */
  confidence: number;
  /** Every category's probability, so a later screen can show more than the winner. */
  scores: Record<Category, number>;
  /** True when the model's top answer was "no road problem" (its "normal" label). */
  noProblem?: boolean;
}

export type Decision =
  | { kind: "confident"; category: Category; confidence: number }
  | { kind: "no-problem"; confidence: number }
  | { kind: "unsure" };

const CATEGORIES: Category[] = ["pothole", "waterlogging", "open-manhole", "other"];
/** Labels the model uses for a photo with no road problem in it. */
const NO_PROBLEM_LABELS = ["normal", "no-problem"];
/** Labels the trained model uses that are not spelled like a category. */
const ALIASES: Record<string, Category> = Object.fromEntries(
  NO_PROBLEM_LABELS.map((label) => [label, "other" as Category]),
);

function slugOf(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

/** True for the model's "no road problem" label, such as "normal". */
export function isNoProblemLabel(raw: string): boolean {
  return NO_PROBLEM_LABELS.includes(slugOf(raw));
}

/**
 * Turns a model label into a category: "Open Manhole", "open_manhole" and "open-manhole"
 * all become "open-manhole". Throws, naming the label, when the model says something the
 * app has no category for — better a clear failure than a wrong ticket.
 */
export function normaliseLabel(raw: string): Category {
  const slug = slugOf(raw);
  const found = CATEGORIES.find((c) => c === slug) ?? ALIASES[slug];
  if (!found) {
    throw new Error(`The AI model has a label Shebagrid does not know: "${raw}".`);
  }
  return found;
}

/**
 * Only a confident result may pre-select a radio button. "Other" is allowed. A confident
 * "no road problem" pre-selects nothing, so a photo with no hazard is never called one.
 */
export function decide(result: ClassificationResult): Decision {
  if (result.confidence < CONFIDENCE_THRESHOLD) return { kind: "unsure" };
  if (result.noProblem) return { kind: "no-problem", confidence: result.confidence };
  return { kind: "confident", category: result.category, confidence: result.confidence };
}
