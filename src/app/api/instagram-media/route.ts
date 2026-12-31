import { isInstagramCdnUrl } from "@/lib/instagram-public";
import { NextResponse } from "next/server";

export const revalidate = 3600;

export async function GET(request: Request) {
  const source = new URL(request.url).searchParams.get("src")?.trim() ?? "";
  if (!source || !isInstagramCdnUrl(source)) {
    return NextResponse.json({ error: "invalid_source" }, { status: 400 });
  }

  try {
    const upstream = await fetch(source, {
      headers: {
        "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
        referer: "https://www.instagram.com/",
      },
      next: { revalidate: 3600 },
    });

    if (!upstream.ok || !upstream.body) {
      return NextResponse.json({ error: "media_unavailable" }, { status: 502 });
    }

    return new NextResponse(upstream.body, {
      status: 200,
      headers: {
        "content-type": upstream.headers.get("content-type") ?? "image/jpeg",
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    });
  } catch {
    return NextResponse.json({ error: "media_unavailable" }, { status: 502 });
  }
}
