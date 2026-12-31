"use client";

import {
  formatInstagramCount,
  INSTAGRAM_FALLBACK_PROFILE,
  INSTAGRAM_HANDLE,
  INSTAGRAM_PROFILE_URL,
  type InstagramFeedResponse,
  type InstagramMediaItem,
  type InstagramProfile,
} from "@/lib/instagram";
import { useEffect, useMemo, useState } from "react";

function InstagramIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="currentColor" aria-hidden="true">
      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
    </svg>
  );
}

function PlayIcon() {
  return (
    <svg viewBox="0 0 20 20" className="instagram-media-mark-icon" aria-hidden="true">
      <path d="M7.2 4.8v10.4L15.4 10 7.2 4.8z" fill="currentColor" />
    </svg>
  );
}

function shortCaption(caption: string): string {
  const clean = caption.replace(/\s+/g, " ").trim();
  if (!clean) return "Publicación de Instagram";
  return clean.length > 90 ? `${clean.slice(0, 87)}...` : clean;
}

function ProfileAvatar({ profile }: { profile: InstagramProfile }) {
  const [failed, setFailed] = useState(false);
  const showPhoto = Boolean(profile.profilePictureUrl) && !failed;

  return (
    <a
      href={INSTAGRAM_PROFILE_URL}
      target="_blank"
      rel="noreferrer"
      className="instagram-avatar ui-focus"
      aria-label={`Perfil de ${INSTAGRAM_HANDLE}`}
    >
      {showPhoto ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={profile.profilePictureUrl}
          alt=""
          className="instagram-avatar-image"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="instagram-avatar-fallback">VO</span>
      )}
    </a>
  );
}

function MediaTile({ item }: { item: InstagramMediaItem }) {
  const [failed, setFailed] = useState(false);

  return (
    <a
      href={item.permalink}
      target="_blank"
      rel="noreferrer"
      className="instagram-media-tile ui-focus"
      aria-label={shortCaption(item.caption)}
      title={shortCaption(item.caption)}
    >
      {item.imageUrl && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={item.imageUrl}
          alt=""
          className="instagram-media-image"
          loading="lazy"
          decoding="async"
          onError={() => setFailed(true)}
        />
      ) : (
        <span className="instagram-media-fallback" />
      )}
      {item.isVideo ? (
        <span className="instagram-media-mark" aria-hidden="true">
          <PlayIcon />
        </span>
      ) : null}
    </a>
  );
}

function LoadingGrid() {
  return (
    <div className="instagram-grid instagram-grid--feed" aria-hidden="true">
      {Array.from({ length: 12 }).map((_, index) => (
        <div key={`ig-skel-${index}`} className="instagram-skeleton instagram-media-tile" />
      ))}
    </div>
  );
}

export function InstagramSection() {
  const [loading, setLoading] = useState(true);
  const [feed, setFeed] = useState<InstagramFeedResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadFeed = async () => {
      try {
        const response = await fetch("/api/instagram-feed");
        if (!response.ok) return;
        const payload = (await response.json()) as InstagramFeedResponse;
        if (!cancelled) setFeed(payload);
      } catch {
        // El inicio sigue visible aunque Instagram no responda.
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    void loadFeed();
    return () => {
      cancelled = true;
    };
  }, []);

  const profile = feed?.profile ?? INSTAGRAM_FALLBACK_PROFILE;
  const items = useMemo(
    () => (feed?.items ?? []).filter((item) => Boolean(item.permalink && item.imageUrl)).slice(0, 12),
    [feed?.items],
  );
  const hasFeed = items.length > 0;
  const sectionState = loading ? "instagram-section--loading" : hasFeed ? "instagram-section--feed" : "instagram-section--empty";

  const counts = [
    profile.postsCount !== undefined ? `${formatInstagramCount(profile.postsCount)} publicaciones` : null,
    profile.followersCount !== undefined ? `${formatInstagramCount(profile.followersCount)} seguidores` : null,
  ].filter((value): value is string => Boolean(value));

  return (
    <section className={`section-shell instagram-section ${sectionState}`} aria-labelledby="instagram-section-title">
      <div className="instagram-head">
        <div className="instagram-identity">
          {loading ? <div className="instagram-skeleton instagram-avatar" /> : <ProfileAvatar profile={profile} />}
          <div className="instagram-identity-copy">
            <p className="premium-kicker">Instagram</p>
            <h2 id="instagram-section-title" className="instagram-handle">
              {INSTAGRAM_HANDLE}
            </h2>
            <p className="instagram-name">Vehículos de Ocasión</p>
            {counts.length > 0 ? <p className="instagram-counts">{counts.join(" · ")}</p> : null}
          </div>
        </div>
        <a
          href={INSTAGRAM_PROFILE_URL}
          target="_blank"
          rel="noreferrer"
          className="ui-focus instagram-follow"
        >
          <InstagramIcon className="h-4 w-4" />
          Seguir
        </a>
      </div>

      {loading ? <LoadingGrid /> : null}

      {!loading && hasFeed ? (
        <div className="instagram-grid instagram-grid--feed">
          {items.map((item) => (
            <MediaTile key={`instagram-media-${item.id}`} item={item} />
          ))}
        </div>
      ) : null}
    </section>
  );
}
