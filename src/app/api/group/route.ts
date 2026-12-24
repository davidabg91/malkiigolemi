import { getGroupFavourites } from "@/lib/group";

/** What people order in the Facebook group, asked for when the window about it is opened. */
export async function GET() {
  return Response.json(await getGroupFavourites());
}
