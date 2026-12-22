import { handleApiError, ok } from "@/server/contracts/http";
import { requireUser } from "@/server/services/auth";
import { getRestaurantMenu } from "@/server/services/catalog";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(request);
    const { id } = await context.params;
    const data = await getRestaurantMenu(user.userId, decodeURIComponent(id));
    return ok(data);
  } catch (err) {
    return handleApiError(err);
  }
}
