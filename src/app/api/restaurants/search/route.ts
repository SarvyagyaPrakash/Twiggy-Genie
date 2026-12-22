import { searchRestaurantsQuerySchema } from "@/server/contracts/catalog";
import { handleApiError, ok } from "@/server/contracts/http";
import { requireUser } from "@/server/services/auth";
import { searchRestaurants } from "@/server/services/catalog";

export async function GET(request: Request) {
  try {
    const user = await requireUser(request);
    const url = new URL(request.url);
    const sp = url.searchParams;

    // Support both ?exclude_allergens=peanut,milk and repeated ?exclude_allergens=peanut&exclude_allergens=milk
    const rawExcludeAllergens = sp
      .getAll("exclude_allergens")
      .flatMap((v) => v.split(","))
      .map((v) => v.trim())
      .filter(Boolean);

    const parsed = searchRestaurantsQuerySchema.parse({
      city: sp.get("city") ?? undefined,
      cuisine: sp.get("cuisine") ?? undefined,
      query: sp.get("query") ?? undefined,
      diet: sp.get("diet") ?? undefined,
      max_price: sp.get("max_price") ?? undefined,
      min_rating: sp.get("min_rating") ?? undefined,
      max_eta: sp.get("max_eta") ?? undefined,
      min_spice: sp.get("min_spice") ?? undefined,
      exclude_allergens: rawExcludeAllergens,
      limit: sp.get("limit") ?? undefined,
    });

    const data = await searchRestaurants(user.userId, parsed);
    return ok(data);
  } catch (err) {
    return handleApiError(err);
  }
}
