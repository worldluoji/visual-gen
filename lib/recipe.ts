import { IMAGE_PROMPT_MAX_LENGTH } from "./minimax";
import {
  parseImagePrefs,
  storageGet,
  storageSet,
  type ImageFormPrefs,
} from "./prefs";

// 沿用旧前缀，与参数/草稿共用同一套浏览器存储约定
export const RECIPES_KEY = "image-gen:recipes";
export const RECIPE_NAME_MAX_LENGTH = 24;
export const MAX_RECIPES = 12;

export interface Recipe {
  id: string;
  name: string;
  prompt: string;
  prefs: ImageFormPrefs;
}

function normalizeRecipe(value: unknown): Recipe | null {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return null;
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj.id !== "string" || obj.id === "") {
    return null;
  }
  if (typeof obj.name !== "string" || obj.name.trim() === "") {
    return null;
  }
  if (
    obj.prefs !== undefined &&
    (typeof obj.prefs !== "object" || obj.prefs === null || Array.isArray(obj.prefs))
  ) {
    return null;
  }
  const prefs =
    obj.prefs === undefined
      ? parseImagePrefs(null)
      : parseImagePrefs(JSON.stringify(obj.prefs));
  return {
    id: obj.id,
    name: obj.name.trim().slice(0, RECIPE_NAME_MAX_LENGTH),
    prompt:
      typeof obj.prompt === "string"
        ? obj.prompt.slice(0, IMAGE_PROMPT_MAX_LENGTH)
        : "",
    prefs,
  };
}

export function parseRecipes(raw: string | null): Recipe[] {
  if (raw === null) {
    return [];
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) {
    return [];
  }
  const seen = new Set<string>();
  const recipes: Recipe[] = [];
  for (const item of parsed) {
    const recipe = normalizeRecipe(item);
    if (!recipe || seen.has(recipe.id)) {
      continue;
    }
    seen.add(recipe.id);
    recipes.push(recipe);
    if (recipes.length >= MAX_RECIPES) {
      break;
    }
  }
  return recipes;
}

export function makeRecipe(
  id: string,
  name: string,
  prompt: string,
  prefs: ImageFormPrefs,
): Recipe | null {
  if (name.trim() === "") {
    return null;
  }
  return {
    id,
    name: name.trim().slice(0, RECIPE_NAME_MAX_LENGTH),
    prompt: prompt.slice(0, IMAGE_PROMPT_MAX_LENGTH),
    prefs,
  };
}

export function addRecipe(
  recipes: readonly Recipe[],
  recipe: Recipe,
): Recipe[] {
  return [recipe, ...recipes.filter((r) => r.id !== recipe.id)].slice(
    0,
    MAX_RECIPES,
  );
}

export function removeRecipe(
  recipes: readonly Recipe[],
  id: string,
): Recipe[] {
  return recipes.filter((r) => r.id !== id);
}

export function loadRecipes(): Recipe[] {
  return parseRecipes(storageGet(RECIPES_KEY));
}

export function saveRecipes(recipes: readonly Recipe[]): void {
  storageSet(RECIPES_KEY, JSON.stringify(recipes));
}
