const AFFIRMATIVE_PHRASES = new Set([
  "yes",
  "yeah",
  "yep",
  "y",
  "ok",
  "okay",
  "sure",
  "confirm",
  "confirm order",
  "confirm the order",
  "yes confirm",
  "yes confirm order",
  "yes place order",
  "yes place the order",
  "place order",
  "yes order",
  "yes order it",
  "order now",
  "ok confirm",
  "ok place order",
  "okay place order",
  "sure place order",
  "go ahead",
  "place it",
  "place the order",
  "do it",
  "haan",
  "ha",
  "haan kar do",
  "haan order kar do",
  "haan place order",
  "haan confirm",
  "haan confirm kar do",
  "kar do",
  "theek hai",
  "theek",
  "order kar do",
  "ok kar do",
  "bilkul",
  "chalo kar do",
  "done",
  "हाँ",
  "हां",
  "हाँ कर दो",
  "कर दो",
  "ठीक है",
  "ऑर्डर कर दो",
  "बिल्कुल",
]);

const NEGATION_PHRASES = new Set([
  "no",
  "nope",
  "nah",
  "nahi",
  "nahin",
  "abhi nahi",
  "cancel",
  "cancel order",
  "cancel kar do",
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
  "mat kar",
  "chhodo",
  "नहीं",
  "नही",
  "नहीं रहने दो",
  "रहने दो",
  "मत करो",
  "रुको",
  "कैंसल",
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
  "boss",
  "जी",
  "भाई",
  "यार",
  "प्लीज",
]);

export const HINGLISH_QUANTITY_WORDS: Record<string, number> = {
  ek: 1,
  do: 2,
  teen: 3,
  chaar: 4,
  char: 4,
  paanch: 5,
  panch: 5,
  chhe: 6,
  saat: 7,
  aath: 8,
  nau: 9,
  das: 10,
  एक: 1,
  दो: 2,
  तीन: 3,
  चार: 4,
  पांच: 5,
  पाँच: 5,
  छह: 6,
  सात: 7,
  आठ: 8,
  नौ: 9,
  दस: 10,
};

const HINGLISH_DO_PREFIX_VERBS = new Set([
  "kar",
  "de",
  "bhej",
  "badal",
  "rehne",
  "rhne",
  "khana",
  "manga",
  "la",
  "laa",
  "karo",
  "chhod",
]);

const FOOD_OR_CONSTRAINT_HINT =
  /(?:\b(?:veg|nonveg|non-veg|jain|egg|eggetarian|spicy|teekha|tikha|mild|sweet|meetha|mitha|light|halka|heavy|biryani|paneer|dosa|idli|upma|pizza|burger|pasta|noodles|rice|curry|thali|dessert|drink|chai|coffee|soup|salad|chaat|samosa|roti|naan|dal|sabzi|poha|halwa|lassi|khana|khane|khaun|bhookh|eat|nasta|nashta|breakfast|lunch|dinner|snack|indian|chinese|italian|south|north|usual|suggest|recommend|table|under|below|less\s+than|andar|kam|zyada|rs|rupees|₹|min|minutes|eta|cheap|budget|peanuts?|dairy|gluten|soy|shellfish|sesame|mustard|nuts?|onion|garlic|r\d{3}|d\d{4}|[1-9]\d{2,3})\b|मसाला|डोसा|इडली|पनीर|बिरयानी|चाट|समोसा|वेज|जैन|तीखा|स्पाइसी|लाइट|हल्का|मीठा|खाना|पीनट|मूंगफली|रुपये|अंदर|बजट)/i;

const NON_VAGUE_INTENT_HINT =
  /\b(?:track|tracking|status|where|kahan|kahaan|cancel|order|orders|usual|repeat|suggest|recommend|table|group|profile|cart|help)\b/i;

const EDIT_PHRASE_HINT =
  /\b(make(?:\s+it)?|ek\s+aur|double|swap|change|badal|badlo|hatao|hatado|remove|clear|delete|another|more|less|cheaper|sasta|costlier|add(?:\s+kar)?|reduce|kam|zyada|jyada|instead|extra|(?:do|teen|chaar|char|paanch|[2-9])\s+kar\s+do)\b/i;

const QUANTITY_WORD_HINT =
  /(?:^|\s)(?:[1-9]\d*|one|two|three|four|five|six|seven|eight|nine|ten|ek|teen|chaar|char|paanch|panch|chhe|saat|aath|nau|das)(?=$|\s|[.,!?])|(?:^|\s)(?<!\b(?:kar|de|bhej|badal|rehne|rhne|khana|manga|la|laa|karo|chhod)\s+)do(?=$|\s|[.,!?])/i;

const AFFIRMATIVE_START_RE =
  /^(?:yes|yeah|yep|ok|okay|sure|confirm|haan|ha|theek(?:\s+hai)?|bilkul|हाँ|हां)\b/i;

/** Return true if a message starts with an affirmation but adds an edit/condition ("yes but make it three"). */
export function isAffirmationWithEdit(text: string): boolean {
  if (isPlainAffirmative(text)) return false;
  const trimmed = text.trim();
  if (!AFFIRMATIVE_START_RE.test(trimmed)) return false;
  return (
    EDIT_PHRASE_HINT.test(trimmed) ||
    QUANTITY_WORD_HINT.test(trimmed) ||
    FOOD_OR_CONSTRAINT_HINT.test(trimmed) ||
    /\b(?:but|par|lekin|aur|instead|without|only)\b/i.test(trimmed)
  );
}

function normalizeUtterance(text: string): string {
  const cleaned = text
    .trim()
    .toLowerCase()
    .replace(/,/g, " ")
    .replace(/[.!,]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned || cleaned.includes("?")) return "";
  const tokens = cleaned.split(" ").filter((t) => !POLITENESS_WORDS.has(t));
  return tokens.join(" ").trim();
}

export function extractRequestedQuantity(text: string): number | null {
  const cleaned = text
    .toLowerCase()
    .replace(/[.,!?]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return null;

  const digitUnitMatch = cleaned.match(
    /\b([1-9]|1\d|20)\s*(?:x|plate|plates|piece|pieces|pc|pcs|order|orders|biryani|biryanis|dosa|dosas|idli|idlis|paneer|tikka|samosa|roti|naan|thali|chai|coffee|soup|salad|chaat|dish|dishes|item|items)\b/
  );
  if (digitUnitMatch) {
    return Number(digitUnitMatch[1]);
  }

  const tokens = cleaned.split(" ");
  for (let i = 0; i < tokens.length; i += 1) {
    const tok = tokens[i];
    const numVal = HINGLISH_QUANTITY_WORDS[tok];
    if (!numVal) continue;
    const prev = i > 0 ? tokens[i - 1] : "";
    const next = i + 1 < tokens.length ? tokens[i + 1] : "";
    // Avoid treating trailing Hindi request verb "do" ("kar do", "khana do") as quantity 2.
    if (tok === "do" && (!next || HINGLISH_DO_PREFIX_VERBS.has(prev) || next === "it")) {
      continue;
    }
    if (tok === "ek" && next === "aur") {
      return 1;
    }
    if (next && !/^(ke|ka|ki|mein|se|for|or)$/.test(next)) {
      return numVal;
    }
  }
  return null;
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
  if (FOOD_OR_CONSTRAINT_HINT.test(norm) || norm.split(" ").length > 4) {
    return false;
  }
  return /\b(no|nahi|nahin|cancel|stop|wait|ruko|don't|dont|rehne do|mat karo)\b/i.test(norm);
}

export interface FastPathReply {
  reply: string;
  quickReplies: string[];
}

export function checkDeterministicPreReply(
  text: string,
  cartItemCount: number,
  hasPendingPreview = false
): FastPathReply | null {
  const trimmed = text.trim();
  if (!trimmed) {
    return {
      reply: "What kind of food are you in the mood for today?",
      quickReplies: ["Spicy", "Light", "Dessert", "Biryani"],
    };
  }

  if (cartItemCount > 0 || hasPendingPreview) {
    return null;
  }

  if (EDIT_PHRASE_HINT.test(trimmed) && !FOOD_OR_CONSTRAINT_HINT.test(trimmed)) {
    return {
      reply: "Your cart is empty right now. What dish or cuisine should I search for first?",
      quickReplies: ["Spicy", "Light", "Dessert", "Biryani"],
    };
  }

  const wordCount = trimmed.split(/\s+/).length;
  if (
    wordCount <= 5 &&
    !FOOD_OR_CONSTRAINT_HINT.test(trimmed) &&
    !EDIT_PHRASE_HINT.test(trimmed) &&
    !QUANTITY_WORD_HINT.test(trimmed) &&
    !NON_VAGUE_INTENT_HINT.test(trimmed)
  ) {
    return {
      reply:
        "What kind of meal would you like today — something spicy, light, a biryani, or dessert?",
      quickReplies: ["Spicy", "Light", "Dessert", "Biryani"],
    };
  }

  return null;
}

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;

/** Detect a direct order-tracking request so it routes straight to live status instead of the LLM. */
export function detectTrackOrderIntent(text: string): { isTrack: boolean; orderId?: string } {
  const norm = text
    .trim()
    .toLowerCase()
    .replace(/[?.!,]+$/g, "")
    .replace(/\s+/g, " ");
  if (!norm || norm.length > 80) return { isTrack: false };
  // Never intercept multi-intent requests that also mention food/editing.
  if (FOOD_OR_CONSTRAINT_HINT.test(norm) || /\b(?:cancel|clear|remove)\b/i.test(norm)) {
    return { isTrack: false };
  }
  const uuidMatch = text.match(UUID_RE);
  const directTrack =
    /^(?:track(?:\s+(?:my|the|latest|last))?\s+order|track\s+order|check\s+(?:my\s+)?order(?:\s+status)?|order\s+status|where(?:'s|\s+is)\s+(?:my|the)\s+order|mera\s+order\s+(?:kahan|kahaan)\s+hai|order\s+(?:kahan|kahaan)\s+hai)$/i.test(
      norm
    );
  if (directTrack || (uuidMatch && /\b(?:track|status|where)\b/i.test(norm))) {
    return uuidMatch ? { isTrack: true, orderId: uuidMatch[0] } : { isTrack: true };
  }
  return { isTrack: false };
}

export interface TurnLimits {
  maxTotal: number | null;
  maxEta: number | null;
  perDishMaxPrice: number | null;
}

const ETA_UNIT_LOOKAHEAD =
  "(?!\\s*(?:min(?:ute)?s?|mins?|hrs?|hours?|km|people|persons?|guests?)\\b)";

/** Extract explicit budget, per-dish price, and ETA limits from English or Hinglish text. */
export function extractTurnLimits(text: string): TurnLimits {
  const cleaned = text.replace(/,/g, "");
  let maxTotal: number | null = null;
  let maxEta: number | null = null;
  let perDishMaxPrice: number | null = null;

  // 1. ETA limits: "arrives in 30 minutes", "30 minute mein", "within 25 mins"
  const etaPrefix = cleaned.match(
    /\b(?:arrives?\s+in|deliver(?:ed|y)?\s+in|within|under|below|less\s+than|max(?:imum)?|in)\s*(\d{1,3})\s*(?:min(?:ute)?s?|mins?)\b/i
  );
  const etaHindi = cleaned.match(
    /\b(\d{1,3})\s*(?:min(?:ute)?s?|mins?)\s*(?:ke\s+andar|mein|tak|se\s+kam)?\b/i
  );
  const etaRaw = etaPrefix?.[1] ?? etaHindi?.[1];
  if (etaRaw) {
    const val = Number(etaRaw);
    if (Number.isFinite(val) && val >= 5 && val <= 180) {
      maxEta = val;
    }
  }

  // 2. Per-dish price hints: "under 150 each", "150 per dish", "each under 180"
  const perDishBefore = cleaned.match(
    new RegExp(
      `\\b(?:each(?:\\s+(?:dish|item|plate))?|per\\s+(?:dish|item|plate|person))\\s+(?:under|below|within|less\\s+than|up\\s+to|upto|max(?:imum)?)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d{2,5})${ETA_UNIT_LOOKAHEAD}\\b`,
      "i"
    )
  );
  const perDishPrefix = cleaned.match(
    new RegExp(
      `\\b(?:under|below|within|less\\s+than|up\\s+to|upto|max(?:imum)?)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d{2,5})${ETA_UNIT_LOOKAHEAD}\\s*(?:each|per\\s+(?:dish|item|plate|person))\\b`,
      "i"
    )
  );
  const perDishSuffix = cleaned.match(
    new RegExp(
      `(?:₹|rs\\.?|inr)?\\s*(\\d{2,5})${ETA_UNIT_LOOKAHEAD}\\s*(?:per\\s+(?:dish|item|plate|person)|each)\\b`,
      "i"
    )
  );
  const perDishMatch = perDishBefore ?? perDishPrefix ?? perDishSuffix;
  const perDishRaw = perDishMatch?.[1];
  if (perDishRaw) {
    const val = Number(perDishRaw);
    if (Number.isFinite(val) && val >= 20) {
      perDishMaxPrice = val;
    }
  }

  // 3. Total budget cap: "under 150", "below 300", "300 ke andar", "₹300", "Rs 300"
  const cleanedWithoutPerDish = perDishMatch ? cleaned.replace(perDishMatch[0], " ") : cleaned;

  const prefixMatch = cleanedWithoutPerDish.match(
    new RegExp(
      `\\b(?:under|below|within|less\\s+than|up\\s+to|upto|max(?:imum)?|budget(?:\\s+of)?|at\\s+most|not\\s+more\\s+than)\\s*(?:₹|rs\\.?|inr)?\\s*(\\d{2,5})${ETA_UNIT_LOOKAHEAD}\\b`,
      "i"
    )
  );
  const hindiSuffix = cleanedWithoutPerDish.match(
    new RegExp(
      `\\b(\\d{2,5})${ETA_UNIT_LOOKAHEAD}\\s*(?:₹|rs\\.?|rupees?|inr)?\\s*(?:ke\\s+andar|se\\s+kam|tak)\\b`,
      "i"
    )
  );
  const currencyMatch = cleanedWithoutPerDish.match(
    new RegExp(`(?:₹|\\brs\\.?|\\binr)\\s*(\\d{2,5})${ETA_UNIT_LOOKAHEAD}\\b`, "i")
  );
  const meinBudgetMatch = cleanedWithoutPerDish.match(
    new RegExp(`\\b(\\d{2,5})${ETA_UNIT_LOOKAHEAD}\\s*(?:₹|rs\\.?|rupees?|inr)?\\s*mein\\b`, "i")
  );

  const totalRaw =
    prefixMatch?.[1] ?? hindiSuffix?.[1] ?? currencyMatch?.[1] ?? meinBudgetMatch?.[1];
  if (totalRaw) {
    const val = Number(totalRaw);
    if (Number.isFinite(val) && val >= 20) {
      maxTotal = val;
    }
  }

  return { maxTotal, maxEta, perDishMaxPrice };
}

/** Extract an explicit user-stated maximum rupee budget ("under 150", "below ₹350", "300 ke andar"). */
export function extractMaxBudgetCap(text: string): number | null {
  return extractTurnLimits(text).maxTotal;
}
