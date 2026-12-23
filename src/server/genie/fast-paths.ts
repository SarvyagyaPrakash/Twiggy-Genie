const AFFIRMATIVE_PHRASES = new Set([
  "yes",
  "yeah",
  "yep",
  "y",
  "ok",
  "okay",
  "sure",
  "confirm",
  "go ahead",
  "place it",
  "place the order",
  "do it",
  "haan",
  "ha",
  "haan kar do",
  "kar do",
  "theek hai",
  "order kar do",
  "done",
]);

const NEGATION_PHRASES = new Set([
  "no",
  "nope",
  "nah",
  "nahi",
  "nahin",
  "cancel",
  "wait",
  "stop",
  "ruko",
  "dont",
  "don't",
  "never mind",
  "nevermind",
  "rehne do",
  "nahi rehne do",
  "mat karo",
]);

const POLITENESS_WORDS = new Set([
  "please",
  "pls",
  "plz",
  "thanks",
  "thank you",
  "ji",
  "bhai",
  "yaar",
]);

function normalizeUtterance(text: string): string {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/[.!,]+$/g, "")
    .replace(/\s+/g, " ");
  if (!cleaned || cleaned.includes("?")) return "";
  const tokens = cleaned.split(" ").filter((t) => !POLITENESS_WORDS.has(t));
  return tokens.join(" ").trim();
}

export function isPlainAffirmative(text: string): boolean {
  if (text.includes("?")) return false;
  const norm = normalizeUtterance(text);
  if (!norm) return false;
  return AFFIRMATIVE_PHRASES.has(norm);
}

export function isPlainNegation(text: string): boolean {
  const norm = normalizeUtterance(text);
  if (!norm) return false;
  if (NEGATION_PHRASES.has(norm)) return true;
  return /\b(no|nahi|cancel|stop|wait|ruko|don't|dont|rehne do|mat karo)\b/i.test(norm);
}

const FOOD_OR_CONSTRAINT_HINT =
  /\b(veg|nonveg|non-veg|jain|egg|eggetarian|spicy|teekha|mild|sweet|light|heavy|biryani|paneer|dosa|idli|upma|pizza|burger|pasta|noodles|rice|curry|thali|dessert|drink|chai|coffee|soup|salad|chaat|breakfast|lunch|dinner|snack|indian|chinese|italian|south|north|usual|suggest|recommend|table|under|below|less|rs|rupees|₹|min|minutes|eta|cheap|budget|r\d{3}|d\d{4}|[1-9]\d{2,3})\b/i;

const EDIT_PHRASE_HINT = /\b(make it|ek aur|double|swap|change|remove|clear|another|more|less)\b/i;

export interface FastPathReply {
  reply: string;
  quickReplies: string[];
}

export function checkDeterministicPreReply(
  text: string,
  cartItemCount: number
): FastPathReply | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      reply: "What kind of food are you in the mood for today?",
      quickReplies: ["Spicy", "Light", "Dessert", "Biryani"],
    };
  }

  if (
    cartItemCount === 0 &&
    EDIT_PHRASE_HINT.test(trimmed) &&
    !FOOD_OR_CONSTRAINT_HINT.test(trimmed)
  ) {
    return {
      reply: "Your cart is empty right now. What dish or cuisine should I search for first?",
      quickReplies: ["Spicy", "Light", "Dessert", "Biryani"],
    };
  }

  const wordCount = trimmed.split(/\s+/).length;
  if (wordCount <= 4 && !FOOD_OR_CONSTRAINT_HINT.test(trimmed)) {
    return {
      reply:
        "What kind of meal would you like today — something spicy, light, a biryani, or dessert?",
      quickReplies: ["Spicy", "Light", "Dessert", "Biryani"],
    };
  }

  return null;
}
