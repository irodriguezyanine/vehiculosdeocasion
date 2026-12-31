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
const BROWSER_UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

type ImageCandidate = {
  url?: string;
  width?: number;
};

type PublicMediaNode = {
  pk?: string | number;
  code?: string;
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

type EmbedMediaNode = {
  id?: string;
  shortcode?: string;
  display_url?: string;
  thumbnail_src?: string;
  is_video?: boolean;
  edge_media_to_caption?: {
    edges?: Array<{ node?: { text?: string } }>;
  };
};

type TimelineConnection = {
  edges?: Array<{ node?: PublicMediaNode }>;
};

export function instagramShortcodeFromMediaId(mediaId: string | number): string {
  const digits = String(mediaId).split("_")[0]?.trim() ?? "";
  if (!/^\d+$/.test(digits)) return "";

  try {
    let value = BigInt(digits);
    const sixtyFour = BigInt(64);
    const zero = BigInt(0);
    let shortcode = "";
    while (value > zero) {
      const remainder = Number(value % sixtyFour);
      shortcode = SHORTCODE_ALPHABET[remainder] + shortcode;
      value /= sixtyFour;
    }
    return shortcode;
  } catch {
    return "";
  }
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
  const scripts = html.matchAll(/<script\b[^>]*\btype=["']application\/json["'][^>]*>([\s\S]*?)<\/script>/gi);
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

function asTimeline(value: unknown): TimelineConnection | undefined {
  if (!value || typeof value !== "object") return undefined;
  const timeline = value as TimelineConnection;
  return Array.isArray(timeline.edges) ? timeline : undefined;
}

function collectTimelineNodes(record: Record<string, unknown>, nodes: PublicMediaNode[]) {
  if (nodes.length > 0) return;
  const nestedUser = record.xig_user_by_username;
  const nestedTimeline =
    nestedUser && typeof nestedUser === "object"
      ? asTimeline((nestedUser as Record<string, unknown>).polaris_ordered_timeline_connection) ??
        asTimeline((nestedUser as Record<string, unknown>).polaris_timeline_connection)
      : undefined;
  const timeline =
    asTimeline(record.polaris_timeline_connection) ??
    asTimeline(record.polaris_ordered_timeline_connection) ??
    nestedTimeline;
  if (!timeline?.edges) return;
  for (const edge of timeline.edges) {
    if (edge.node?.pk) nodes.push(edge.node);
  }
}

function isPublicUserRecord(record: Record<string, unknown>): record is PublicUserNode {
  return record.username === INSTAGRAM_USERNAME && typeof record.follower_count === "number";
}

function mapPublicNode(node: PublicMediaNode): InstagramMediaItem | null {
  if (node.pk === undefined || node.pk === null || node.pk === "") return null;
  const shortcode = node.code?.trim() || instagramShortcodeFromMediaId(node.pk);
  if (!shortcode) return null;
  const caption = node.caption?.text?.trim() ?? "";
  return {
    id: String(node.pk),
    imageUrl: proxiedInstagramImage(pickThumbnail(node)),
    permalink: `https://www.instagram.com/p/${shortcode}/`,
    caption: decodeInstagramText(caption),
    isVideo: node.media_type === 2 || node.product_type === "clips",
  };
}

function mapEmbedNode(node: EmbedMediaNode): InstagramMediaItem | null {
  const shortcode = node.shortcode?.trim();
  if (!shortcode) return null;
  const caption = node.edge_media_to_caption?.edges?.[0]?.node?.text?.trim() ?? "";
  return {
    id: node.id ?? shortcode,
    imageUrl: proxiedInstagramImage(node.display_url ?? node.thumbnail_src),
    permalink: `https://www.instagram.com/p/${shortcode}/`,
    caption: decodeInstagramText(caption) || "Publicación de Instagram",
    isVideo: Boolean(node.is_video),
  };
}

function parseProfileHtml(html: string): InstagramFeedResponse | null {
  const scripts = readJsonScripts(html);
  let user: PublicUserNode | null = null;
  const nodes: PublicMediaNode[] = [];

  for (const script of scripts) {
    walkJson(script, (record) => {
      if (isPublicUserRecord(record)) {
        user = record;
      }
      const nestedUser = record.xig_user_by_username;
      if (nestedUser && typeof nestedUser === "object" && isPublicUserRecord(nestedUser as Record<string, unknown>)) {
        user = nestedUser as PublicUserNode;
      }
      collectTimelineNodes(record, nodes);
    });
  }

  if (nodes.length === 0) {
    const seen = new Set<string>();
    for (const script of scripts) {
      walkJson(script, (record) => {
        if (!record.pk || seen.has(String(record.pk))) return;
        if (!record.image_versions2 && !record.display_uri) return;
        if (record.media_type === undefined && !record.product_type && !record.code) return;
        seen.add(String(record.pk));
        nodes.push(record as PublicMediaNode);
      });
    }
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

  return {
    profile,
    items,
    source: "public_html",
  };
}

function readEmbedContext(html: string): Record<string, unknown> | null {
  const match = html.match(/"contextJSON":("(?:\\.|[^"\\])*")/);
  if (!match?.[1]) return null;
  try {
    const encoded = JSON.parse(match[1]) as string;
    const parsed = JSON.parse(encoded) as { context?: Record<string, unknown> } & Record<string, unknown>;
    return parsed.context ?? parsed;
  } catch {
    return null;
  }
}

function parseEmbedHtml(html: string): InstagramFeedResponse | null {
  const context = readEmbedContext(html);
  const nodes: EmbedMediaNode[] = [];
  const seen = new Set<string>();

  const pushNode = (node: EmbedMediaNode | undefined) => {
    const shortcode = node?.shortcode?.trim();
    if (!node || !shortcode || seen.has(shortcode)) return;
    seen.add(shortcode);
    nodes.push(node);
  };

  const graphqlMedia = context?.graphql_media;
  if (Array.isArray(graphqlMedia)) {
    for (const entry of graphqlMedia) {
      if (!entry || typeof entry !== "object") continue;
      const record = entry as { shortcode_media?: EmbedMediaNode } & EmbedMediaNode;
      pushNode(record.shortcode_media ?? record);
    }
  }

  if (nodes.length === 0) {
    walkJson(context, (record) => {
      if (typeof record.shortcode === "string" && (record.display_url || record.thumbnail_src)) {
        pushNode(record as EmbedMediaNode);
      }
      const nested = record.shortcode_media;
      if (nested && typeof nested === "object") {
        pushNode(nested as EmbedMediaNode);
      }
    });
  }

  const items = nodes
    .map(mapEmbedNode)
    .filter((item): item is InstagramMediaItem => item !== null && Boolean(item.imageUrl))
    .slice(0, 12);

  if (items.length === 0) return null;

  const username = typeof context?.username === "string" ? context.username : INSTAGRAM_USERNAME;
  const fullName = typeof context?.full_name === "string" ? context.full_name : INSTAGRAM_FALLBACK_PROFILE.fullName;
  const profilePictureUrl = typeof context?.profile_pic_url === "string" ? context.profile_pic_url : undefined;
  const followersCount = typeof context?.followers_count === "number" ? context.followers_count : undefined;
  const postsCount = typeof context?.posts_count === "number" ? context.posts_count : undefined;

  return {
    profile: {
      username,
      fullName: decodeInstagramText(fullName),
      biography: INSTAGRAM_FALLBACK_PROFILE.biography,
      profilePictureUrl: proxiedInstagramImage(profilePictureUrl),
      followersCount,
      postsCount,
      profileUrl: INSTAGRAM_PROFILE_URL,
    },
    items,
    source: "public_html",
  };
}

async function fetchHtml(url: string, userAgent: string): Promise<string | null> {
  const response = await fetch(url, {
    headers: {
      "user-agent": userAgent,
      accept: "text/html,application/xhtml+xml",
      "accept-language": "es-CL,es;q=0.9",
    },
    cache: "no-store",
  });
  if (!response.ok) return null;
  return response.text();
}

let publicFeedCache: { expiresAt: number; feed: InstagramFeedResponse } | null = null;

export async function fetchPublicInstagramFeed(): Promise<InstagramFeedResponse | null> {
  if (publicFeedCache && publicFeedCache.expiresAt > Date.now() && publicFeedCache.feed.items.length > 0) {
    return publicFeedCache.feed;
  }

  try {
    const profileUrl = `https://www.instagram.com/${INSTAGRAM_USERNAME}/`;
    for (const userAgent of [PUBLIC_PROFILE_UA, BROWSER_UA]) {
      const html = await fetchHtml(profileUrl, userAgent);
      if (!html) continue;
      const parsed = parseProfileHtml(html);
      if (parsed && parsed.items.length > 0) {
        publicFeedCache = { expiresAt: Date.now() + 30 * 60 * 1000, feed: parsed };
        return parsed;
      }
    }

    const embedHtml = await fetchHtml(`https://www.instagram.com/${INSTAGRAM_USERNAME}/embed/`, PUBLIC_PROFILE_UA);
    if (embedHtml) {
      const embedFeed = parseEmbedHtml(embedHtml);
      if (embedFeed && embedFeed.items.length > 0) {
        publicFeedCache = { expiresAt: Date.now() + 30 * 60 * 1000, feed: embedFeed };
        return embedFeed;
      }
    }
  } catch {
    return publicFeedCache?.feed.items.length ? publicFeedCache.feed : null;
  }

  return null;
}
