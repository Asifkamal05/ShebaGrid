import { isNoProblemLabel, normaliseLabel, type ClassificationResult } from "./classifier-rules";
import type { Category } from "./types";

/**
 * The street-hazard classifier: a Teachable Machine image model exported as TensorFlow.js
 * and served from `public/models/hazard/`. It runs entirely in the browser, so the photo
 * never leaves the phone.
 *
 * TensorFlow.js is imported lazily inside the loader: it is large, it is only needed on the
 * report form, and importing it at the top would pull it into every page's bundle.
 */

const MODEL_URL = "/models/hazard/model.json";
const METADATA_URL = "/models/hazard/metadata.json";

/** Teachable Machine's default input size. */
const DEFAULT_IMAGE_SIZE = 224;

interface Metadata {
  labels: string[];
  imageSize?: number;
}

interface LoadedModel {
  model: import("@tensorflow/tfjs").LayersModel;
  /** Model output order, already mapped to the app's categories. */
  labels: Category[];
  /** Which outputs mean "no road problem" (the model's "normal" label). */
  noProblem: boolean[];
  imageSize: number;
}

/** One load for the whole page: the weights are several megabytes. */
let loading: Promise<LoadedModel> | null = null;

async function readMetadata(): Promise<Metadata> {
  const response = await fetch(METADATA_URL, { cache: "no-cache" });
  if (!response.ok) throw new Error("The AI model metadata is missing.");
  const data: unknown = await response.json();
  const labels = (data as { labels?: unknown }).labels;
  if (!Array.isArray(labels) || labels.some((l) => typeof l !== "string")) {
    throw new Error("The AI model metadata has no labels.");
  }
  const size = (data as { imageSize?: unknown }).imageSize;
  return {
    labels: labels as string[],
    ...(typeof size === "number" && size > 0 ? { imageSize: size } : {}),
  };
}

async function load(): Promise<LoadedModel> {
  // Metadata first: with no model files this fails at once, without fetching TensorFlow.js.
  const metadata = await readMetadata();
  const tf = await import("@tensorflow/tfjs");
  const model = await tf.loadLayersModel(MODEL_URL);
  return {
    model,
    labels: metadata.labels.map(normaliseLabel),
    noProblem: metadata.labels.map(isNoProblemLabel),
    imageSize: metadata.imageSize ?? DEFAULT_IMAGE_SIZE,
  };
}

/** Loads the model once. A failure clears the cache so the next photo can try again. */
function loaded(): Promise<LoadedModel> {
  if (!loading) {
    loading = load().catch((error: unknown) => {
      loading = null;
      throw error;
    });
  }
  return loading;
}

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("That photo could not be read."));
    image.src = dataUrl;
  });
}

/** Centre-crops to a square and resizes to the model's input, like Teachable Machine does. */
async function inputTensor(dataUrl: string, size: number): Promise<import("@tensorflow/tfjs").Tensor> {
  const tf = await import("@tensorflow/tfjs");
  const image = await loadImage(dataUrl);
  const side = Math.min(image.naturalWidth, image.naturalHeight);
  if (side === 0) throw new Error("That photo could not be read.");

  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is not available");
  context.drawImage(
    image,
    (image.naturalWidth - side) / 2,
    (image.naturalHeight - side) / 2,
    side,
    side,
    0,
    0,
    size,
    size,
  );

  // Teachable Machine scales pixels to [-1, 1]: (value - 127.5) / 127.5.
  return tf.tidy(() => {
    const pixels = tf.browser.fromPixels(canvas);
    const scaled = tf.cast(pixels, "float32").div(127.5).sub(1);
    return scaled.expandDims(0);
  });
}

/**
 * Classifies a photo, given as a data URL. Rejects when the model files are missing or
 * cannot be read; callers show "not available" and let the resident pick a type.
 */
export async function classifyPhoto(dataUrl: string): Promise<ClassificationResult> {
  const { model, labels, noProblem, imageSize } = await loaded();

  let input: import("@tensorflow/tfjs").Tensor | null = null;
  let output: import("@tensorflow/tfjs").Tensor | null = null;
  try {
    input = await inputTensor(dataUrl, imageSize);
    output = model.predict(input) as import("@tensorflow/tfjs").Tensor;
    const values = await output.data();

    if (values.length !== labels.length) {
      throw new Error("The AI model returned a different number of scores than labels.");
    }

    const scores: Record<Category, number> = {
      pothole: 0,
      waterlogging: 0,
      "open-manhole": 0,
      other: 0,
    };
    // "No road problem" is kept apart, so it is never counted as an "Other hazard".
    let noProblemScore = 0;
    labels.forEach((category, i) => {
      const value = values[i] ?? 0;
      if (noProblem[i]) noProblemScore = Math.max(noProblemScore, value);
      else scores[category] = Math.max(scores[category], value);
    });

    let best: Category = labels.find((_, i) => !noProblem[i]) ?? "other";
    for (const category of labels) {
      if (scores[category] > scores[best]) best = category;
    }
    if (noProblemScore > scores[best]) {
      return { category: "other", confidence: noProblemScore, scores, noProblem: true };
    }
    return { category: best, confidence: scores[best], scores };
  } finally {
    // Phones run out of memory quickly if tensors are left behind.
    input?.dispose();
    output?.dispose();
  }
}
