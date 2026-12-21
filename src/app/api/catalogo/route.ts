import { getCatalogFeed } from "@/lib/catalog";

export const revalidate = 45;

export async function GET() {
  const feed = await getCatalogFeed();
  return Response.json(feed);
}
