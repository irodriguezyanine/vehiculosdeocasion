import {
  decodeInstagramText,
  INSTAGRAM_FALLBACK_PROFILE,
  INSTAGRAM_PROFILE_URL,
  INSTAGRAM_USERNAME,
  type InstagramFeedResponse,
  type InstagramMediaItem,
  type InstagramProfile,
} from "@/lib/instagram";

const SHORTCODE_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const PUBLIC_PROFILE_UA = "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)";

type ImageCandidate = {
  url?: string;
  width?: number;
};

type PublicMediaNode = {
  pk?: string;
  media_type?: number;
  product_type?: string;
  display_uri?: string;
  image_versions2?: { candidates?: ImageCandidate[] };
  caption?: { text?: string } | null;
};

type PublicUserNode = {
  username?: string;
  full_name?: string;
  biography?: string;
  follower_count?: number;
  following_count?: number;
  media_count?: number;
  profile_pic_url?: string;
};

export function instagramShortcodeFromMediaId(mediaId: string): string {
  let value = BigInt(mediaId);
  const sixtyFour = BigInt(64);
  const zero = BigInt(0);
  let shortcode = "";
  while (value > zero) {
    const remainder = Number(value % sixtyFour);
    shortcode = SHORTCODE_ALPHABET[remainder] + shortcode;
    value /= sixtyFour;
  }
  return shortcode;
}

export function isInstagramCdnUrl(value: string): boolean {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    return url.hostname.endsWith(".cdninstagram.com") || url.hostname.endsWith(".fbcdn.net");
  } catch {
    return false;
  }
}

export function proxiedInstagramImage(url?: string): string | undefined {
  if (!url || !isInstagramCdnUrl(url)) return url;
  return `/api/instagram-media?src=${encodeURIComponent(url)}`;
}

function pickThumbnail(node: PublicMediaNode): string | undefined {
  const candidates = node.image_versions2?.candidates ?? [];
  const ranked = candidates
    .filter((candidate) => Boolean(candidate.url))
    .sort((left, right) => Math.abs((left.width ?? 0) - 720) - Math.abs((right.width ?? 0) - 720));
  return ranked[0]?.url ?? node.display_uri;
}

function walkJson(node: unknown, visit: (value: Record<string, unknown>) => void) {
  if (Array.isArray(node)) {
    for (const entry of node) walkJson(entry, visit);
    return;
  }
  if (!node || typeof node !== "object") return;
  const record = node as Record<string, unknown>;
  visit(record);
  for (const value of Object.values(record)) walkJson(value, visit);
}

function readJsonScripts(html: string): unknown[] {
  const scripts = html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g);
  const parsed: unknown[] = [];
  for (const match of scripts) {
    try {
      parsed.push(JSON.parse(match[1] ?? ""));
    } catch {
      // Instagram mezcla scripts que no son JSON usable.
    }
  }
  return parsed;
}

function readMetaContent(html: string, property: string): string {
  const match = html.match(new RegExp(`property="${property}" content="([^"]*)"`));
  if (!match?.[1]) return "";
  return match[1]
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, code: string) => String.fromCodePoint(Number(code)))
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"');
}

function readPostsCount(html: string, fallback?: number): number | undefined {
  if (typeof fallback === "number") return fallback;
  const description = readMetaContent(html, "og:description");
  const match = description.match(/([\d.]+)\s+publicaciones/i);
  if (!match?.[1]) return undefined;
  const count = Number(match[1].replace(/\./g, ""));
  return Number.isFinite(count) ? count : undefined;
}

function mapPublicNode(node: PublicMediaNode): InstagramMediaItem | null {
  if (!node.pk) return null;
  const shortcode = instagramShortcodeFromMediaId(node.pk);
  if (!shortcode) return null;
  const caption = node.caption?.text?.trim() ?? "";
  return {
    id: node.pk,
    imageUrl: proxiedInstagramImage(pickThumbnail(node)),
    permalink: `https://www.instagram.com/p/${shortcode}/`,
    caption: decodeInstagramText(caption),
    isVideo: node.media_type === 2 || node.product_type === "clips",
  };
}

let publicFeedCache: { expiresAt: number; feed: InstagramFeedResponse } | null = null;

export async function fetchPublicInstagramFeed(): Promise<InstagramFeedResponse | null> {
  if (publicFeedCache && publicFeedCache.expiresAt > Date.now()) {
    return publicFeedCache.feed;
  }

  const response = await fetch(`https://www.instagram.com/${INSTAGRAM_USERNAME}/`, {
    headers: {
      "user-agent": PUBLIC_PROFILE_UA,
      accept: "text/html",
      "accept-language": "es-CL,es;q=0.9",
    },
    cache: "no-store",
  });
  if (!response.ok) return null;

  const html = await response.text();
  const scripts = readJsonScripts(html);
  let user: PublicUserNode | null = null;
  const nodes: PublicMediaNode[] = [];

  for (const script of scripts) {
    walkJson(script, (record) => {
      if (record.username === INSTAGRAM_USERNAME && typeof record.follower_count === "number") {
        user = record as PublicUserNode;
      }
      const timeline = record.polaris_timeline_connection as { edges?: Array<{ node?: PublicMediaNode }> } | undefined;
      if (!timeline?.edges || nodes.length > 0) return;
      for (const edge of timeline.edges) {
        if (edge.node?.pk) nodes.push(edge.node);
      }
    });
  }

  const items = nodes
    .map(mapPublicNode)
    .filter((item): item is InstagramMediaItem => item !== null && Boolean(item.imageUrl))
    .slice(0, 12);

  if (!user && items.length === 0) return null;

  const profileUser: PublicUserNode = user ?? {};
  const profile: InstagramProfile = {
    username: profileUser.username ?? INSTAGRAM_USERNAME,
    fullName: decodeInstagramText(profileUser.full_name ?? INSTAGRAM_FALLBACK_PROFILE.fullName),
    biography: decodeInstagramText(profileUser.biography ?? ""),
    profilePictureUrl: proxiedInstagramImage(profileUser.profile_pic_url),
    followersCount: profileUser.follower_count,
    followingCount: profileUser.following_count,
    postsCount: readPostsCount(html, profileUser.media_count),
    profileUrl: INSTAGRAM_PROFILE_URL,
  };

  const feed: InstagramFeedResponse = {
    profile,
    items,
    source: "public_html",
  };
  publicFeedCache = { expiresAt: Date.now() + 30 * 60 * 1000, feed };
  return feed;
}
