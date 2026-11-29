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
}

export type Decision =
  | { kind: "confident"; category: Category; confidence: number }
  | { kind: "unsure" };

const CATEGORIES: Category[] = ["pothole", "waterlogging", "open-manhole", "other"];
/** Labels the trained model uses that are not spelled like a category. */
const ALIASES: Record<string, Category> = {
  normal: "other",
  "no-problem": "other",
};

/**
 * Turns a model label into a category: "Open Manhole", "open_manhole" and "open-manhole"
 * all become "open-manhole". Throws, naming the label, when the model says something the
 * app has no category for — better a clear failure than a wrong ticket.
 */
export function normaliseLabel(raw: string): Category {
  const slug = raw
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const found = CATEGORIES.find((c) => c === slug) ?? ALIASES[slug];
  if (!found) {
    throw new Error(`The AI model has a label Shebagrid does not know: "${raw}".`);
  }
  return found;
}

/** Only a confident result may pre-select a radio button. "Other" is allowed. */
export function decide(result: ClassificationResult): Decision {
  return result.confidence >= CONFIDENCE_THRESHOLD
    ? { kind: "confident", category: result.category, confidence: result.confidence }
    : { kind: "unsure" };
}
