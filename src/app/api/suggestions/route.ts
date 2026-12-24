import { NextResponse } from "next/server";
import type { Diet, KnownAllergen } from "@/server/contracts/safety";
import { handleApiError } from "@/server/contracts/http";
import { requireUser } from "@/server/services/auth";
import { getProfile } from "@/server/services/profile";
import { getSuggestions } from "@/server/services/suggestions";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const profile = await getProfile(user.userId);
    const data = await getSuggestions({
      city: profile.city,
      diet: profile.diet as Diet,
      allergens: profile.allergens as KnownAllergen[],
      defaultBudget: profile.default_budget,
    });
    return NextResponse.json({ data }, { status: 200 });
  } catch (err) {
    return handleApiError(err);
  }
}
