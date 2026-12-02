/**
 * Social link normalization and classification for CoinGecko & GeckoTerminal metadata.
 *
 * Token metadata is often messy (raw handles, leading "@", full URLs, tweet/invite paths,
 * or social URLs stuffed into `websites` / `chat_url`). These helpers sanitize every URL
 * to http(s), detect the platform, and deduplicate so UI components get clean links.
 */

export type SocialKind =
  | "x"
  | "telegram"
  | "discord"
  | "reddit"
  | "github"
  | "farcaster"
  | "zora"
  | "youtube"
  | "instagram"
  | "tiktok"
  | "linkedin"
  | "medium"
  | "facebook"
  | "blog"
  | "forum";

export interface SocialLink {
  kind: SocialKind;
  label: string;
  title: string;
  href: string;
}

const SOCIAL_ORDER: SocialKind[] = [
  "x",
  "telegram",
  "discord",
  "github",
  "reddit",
  "farcaster",
  "zora",
  "youtube",
  "instagram",
  "tiktok",
  "linkedin",
  "medium",
  "facebook",
  "blog",
  "forum",
];

const PLACEHOLDER = /^(null|undefined|none|n\/a|na|-+|https?:\/\/?)$/i;
const RESERVED_X_PATHS = new Set(["home", "explore", "search", "intent", "share", "i", "hashtag", "settings", "login", "signup", "compose"]);
const X_HANDLE = /^[A-Za-z0-9_]{1,15}$/;

function cleanRaw(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || PLACEHOLDER.test(trimmed)) return null;
  return trimmed;
}

/** Validate and normalize an HTTP(S) URL. Rejects javascript:, data:, and malformed inputs. */
export function safeHttpUrl(raw: string | null | undefined, allowBareHost = false): string | null {
  const trimmed = cleanRaw(raw);
  if (!trimmed) return null;

  let candidate = trimmed;
  if (!/^https?:\/\//i.test(candidate)) {
    if (!allowBareHost) return null;
    if (/^[a-z][a-z0-9+.-]*:/i.test(candidate) || /\s/.test(candidate)) return null;
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+(\/|$)/i.test(candidate)) return null;
    candidate = `https://${candidate}`;
  }

  try {
    const url = new URL(candidate);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (!url.hostname.includes(".")) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function normalizedHost(url: URL): string {
  return url.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, "");
}

function canonicalUrlKey(href: string): string {
  try {
    const url = new URL(href);
    let host = normalizedHost(url);
    if (host === "twitter.com") host = "x.com";
    else if (host === "telegram.me" || host === "telegram.dog") host = "t.me";
    else if (host === "discordapp.com") host = "discord.com";
    const path = url.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return href.toLowerCase();
  }
}

function buildTwitterLink(path: string, query = ""): SocialLink | null {
  const cleanPath = path.replace(/^\/+|\/+$/g, "");
  if (!cleanPath || /\s/.test(cleanPath)) return null;

  const isSearch = cleanPath.toLowerCase() === "search";
  const href = `https://x.com/${cleanPath}${isSearch ? query : ""}`;

  if (X_HANDLE.test(cleanPath) && !RESERVED_X_PATHS.has(cleanPath.toLowerCase())) {
    return { kind: "x", label: `@${cleanPath}`, title: `X (Twitter) · @${cleanPath}`, href };
  }
  if (cleanPath.toLowerCase().startsWith("i/communities/")) {
    return { kind: "x", label: "X Community", title: "X Community", href };
  }
  return { kind: "x", label: "X", title: "X (Twitter)", href };
}

export function parseTwitterLink(raw: string | null | undefined): SocialLink | null {
  const trimmed = cleanRaw(raw);
  if (!trimmed) return null;

  const maybeUrl = safeHttpUrl(trimmed, /^(www\.|mobile\.)?(x\.com|twitter\.com)\//i.test(trimmed));
  if (maybeUrl) {
    const url = new URL(maybeUrl);
    const host = normalizedHost(url);
    if (host !== "x.com" && host !== "twitter.com") return null;
    return buildTwitterLink(url.pathname, url.search);
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) return null;
  return buildTwitterLink(trimmed.replace(/^@+/, ""));
}

export function parseTelegramLink(raw: string | null | undefined): SocialLink | null {
  const trimmed = cleanRaw(raw);
  if (!trimmed) return null;

  const maybeUrl = safeHttpUrl(trimmed, /^(www\.)?(t\.me|telegram\.me|telegram\.dog)\//i.test(trimmed));
  if (maybeUrl) {
    const url = new URL(maybeUrl);
    const host = normalizedHost(url);
    if (host !== "t.me" && host !== "telegram.me" && host !== "telegram.dog") return null;
    const path = url.pathname.replace(/^\/+|\/+$/g, "");
    if (!path) return null;
    const isInvite = path.startsWith("+") || path.toLowerCase().startsWith("joinchat/");
    return {
      kind: "telegram",
      label: "Telegram",
      title: isInvite || path.includes("/") ? "Telegram" : `Telegram · @${path}`,
      href: `https://t.me/${path}`,
    };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || /\s/.test(trimmed)) return null;
  const clean = trimmed.replace(/^@+/, "").replace(/^\/+|\/+$/g, "");
  if (!clean) return null;
  const isInvite = clean.startsWith("+") || clean.toLowerCase().startsWith("joinchat/");
  return {
    kind: "telegram",
    label: "Telegram",
    title: isInvite || clean.includes("/") ? "Telegram" : `Telegram · @${clean}`,
    href: `https://t.me/${clean}`,
  };
}

export function parseFacebookLink(raw: string | null | undefined): SocialLink | null {
  const trimmed = cleanRaw(raw);
  if (!trimmed) return null;

  const maybeUrl = safeHttpUrl(trimmed, /^(www\.|m\.)?(facebook\.com|fb\.com)\//i.test(trimmed));
  if (maybeUrl) {
    const url = new URL(maybeUrl);
    const host = normalizedHost(url);
    if (host !== "facebook.com" && host !== "fb.com") return null;
    const path = url.pathname.replace(/^\/+|\/+$/g, "");
    if (!path) return null;
    return { kind: "facebook", label: "Facebook", title: "Facebook", href: url.toString() };
  }

  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed) || /\s/.test(trimmed)) return null;
  const clean = trimmed.replace(/^@+/, "").replace(/^\/+|\/+$/g, "");
  if (!clean) return null;
  return { kind: "facebook", label: "Facebook", title: "Facebook", href: `https://www.facebook.com/${clean}` };
}

/**
 * Classify a URL as a known social/community link.
 * Returns `null` if it's a normal project website (unless `fallbackKind` is provided).
 */
export function classifySocialUrl(raw: string | null | undefined, fallbackKind?: "blog" | "forum"): SocialLink | null {
  const href = safeHttpUrl(raw, true);
  if (!href) return null;

  const url = new URL(href);
  const host = normalizedHost(url);
  const path = url.pathname.replace(/^\/+|\/+$/g, "");

  if (host === "x.com" || host === "twitter.com") return parseTwitterLink(href);
  if (host === "t.me" || host === "telegram.me" || host === "telegram.dog") return parseTelegramLink(href);
  if (host === "discord.gg" || host === "discord.com" || host === "discordapp.com") {
    return path ? { kind: "discord", label: "Discord", title: "Discord", href } : null;
  }
  if (host === "reddit.com" || host === "old.reddit.com") {
    return path && path.toLowerCase() !== "r" ? { kind: "reddit", label: "Reddit", title: "Reddit", href } : null;
  }
  if (host === "github.com") {
    return path ? { kind: "github", label: "GitHub", title: "GitHub", href } : null;
  }
  if (host === "warpcast.com" || host === "farcaster.xyz") {
    return { kind: "farcaster", label: "Farcaster", title: "Farcaster", href };
  }
  if (host === "zora.co") {
    return { kind: "zora", label: "Zora", title: "Zora", href };
  }
  if (host === "youtube.com" || host === "youtu.be") {
    return path ? { kind: "youtube", label: "YouTube", title: "YouTube", href } : null;
  }
  if (host === "instagram.com") {
    return path ? { kind: "instagram", label: "Instagram", title: "Instagram", href } : null;
  }
  if (host === "tiktok.com" || host === "vm.tiktok.com") {
    return path ? { kind: "tiktok", label: "TikTok", title: "TikTok", href } : null;
  }
  if (host === "linkedin.com") {
    return path ? { kind: "linkedin", label: "LinkedIn", title: "LinkedIn", href } : null;
  }
  if (host === "medium.com" || host.endsWith(".medium.com")) {
    return { kind: "medium", label: "Medium", title: "Medium", href };
  }
  if (host === "facebook.com" || host === "fb.com") {
    return parseFacebookLink(href);
  }
  if (
    host === "mirror.xyz" ||
    host === "substack.com" ||
    host.endsWith(".substack.com") ||
    host === "paragraph.xyz" ||
    host === "paragraph.com" ||
    host.startsWith("blog.")
  ) {
    return { kind: "blog", label: "Blog", title: "Blog", href };
  }

  if (fallbackKind === "blog") return { kind: "blog", label: "Blog", title: "Blog", href };
  if (fallbackKind === "forum") return { kind: "forum", label: "Forum", title: "Forum", href };
  return null;
}

function dedupeAndSortSocials(candidates: Array<SocialLink | null | undefined>, excludeUrls: string[] = []): SocialLink[] {
  const excluded = new Set(excludeUrls.map(canonicalUrlKey));
  const byKind = new Map<SocialKind, SocialLink>();
  const seenUrls = new Set<string>();

  for (const item of candidates) {
    if (!item) continue;
    const key = canonicalUrlKey(item.href);
    if (excluded.has(key) || seenUrls.has(key)) continue;
    if (byKind.has(item.kind)) continue;
    byKind.set(item.kind, item);
    seenUrls.add(key);
  }

  return SOCIAL_ORDER.map((k) => byKind.get(k)).filter((v): v is SocialLink => !!v);
}

/** Extract clean non-social websites + deduplicated socials from GeckoTerminal token info. */
export function extractTokenLinks(input: {
  websites?: Array<string | null> | null;
  twitterHandle?: string | null;
  telegramHandle?: string | null;
  discordUrl?: string | null;
  farcasterUrl?: string | null;
  zoraUrl?: string | null;
}): { websites: string[]; socials: SocialLink[] } {
  const websites: string[] = [];
  const websiteSocials: SocialLink[] = [];

  for (const raw of input.websites ?? []) {
    const url = safeHttpUrl(raw, true);
    if (!url) continue;
    const social = classifySocialUrl(url);
    if (social) {
      websiteSocials.push(social);
    } else if (!websites.includes(url)) {
      websites.push(url);
    }
  }

  const socials = dedupeAndSortSocials(
    [
      parseTwitterLink(input.twitterHandle),
      parseTelegramLink(input.telegramHandle),
      classifySocialUrl(input.discordUrl),
      classifySocialUrl(input.farcasterUrl),
      classifySocialUrl(input.zoraUrl),
      ...websiteSocials,
    ],
    websites,
  );

  return { websites, socials };
}

/** Extract clean homepage, whitepaper, and deduplicated socials from CoinGecko `coins/{id}`. */
export function extractCoinLinks(links?: {
  homepage?: Array<string | null> | null;
  whitepaper?: string | null;
  official_forum_url?: Array<string | null> | null;
  chat_url?: Array<string | null> | null;
  announcement_url?: Array<string | null> | null;
  twitter_screen_name?: string | null;
  facebook_username?: string | null;
  telegram_channel_identifier?: string | null;
  subreddit_url?: string | null;
  repos_url?: { github?: Array<string | null> | null } | null;
}): { homepage: string | null; whitepaper: string | null; socials: SocialLink[] } {
  if (!links) return { homepage: null, whitepaper: null, socials: [] };

  let homepage: string | null = null;
  const homepageSocials: SocialLink[] = [];
  for (const raw of links.homepage ?? []) {
    const url = safeHttpUrl(raw);
    if (!url) continue;
    const social = classifySocialUrl(url);
    if (social) {
      homepageSocials.push(social);
    } else if (!homepage) {
      homepage = url;
    }
  }

  const whitepaper = safeHttpUrl(links.whitepaper);
  const exclude = [homepage, whitepaper].filter((u): u is string => !!u);

  const candidates: Array<SocialLink | null> = [
    parseTwitterLink(links.twitter_screen_name),
    parseTelegramLink(links.telegram_channel_identifier),
    ...(links.chat_url ?? []).map((u) => classifySocialUrl(u)),
    ...(links.official_forum_url ?? []).map((u) => classifySocialUrl(u)),
    ...(links.repos_url?.github ?? []).map((u) => classifySocialUrl(u)),
    classifySocialUrl(links.subreddit_url),
    ...(links.announcement_url ?? []).map((u) => classifySocialUrl(u, "blog")),
    parseFacebookLink(links.facebook_username),
    // Non-platform links in official_forum_url / chat_url (e.g. Discourse forums)
    ...(links.official_forum_url ?? []).map((u) => classifySocialUrl(u, "forum")),
    ...homepageSocials,
  ];

  return {
    homepage,
    whitepaper,
    socials: dedupeAndSortSocials(candidates, exclude),
  };
}
