export type ShareTarget = { id: "x" | "linkedin" | "whatsapp" | "reddit" | "email"; label: string; href: string };

const enc = encodeURIComponent;

/** Links for each share target. `url` must already be the canonical story URL, with no query string. */
export function shareTargets({ url, title, text }: { url: string; title: string; text?: string | null }): ShareTarget[] {
  const body = text ? `${text}\n\n${url}` : url;
  return [
    { id: "x", label: "X", href: `https://twitter.com/intent/tweet?text=${enc(title)}&url=${enc(url)}` },
    { id: "linkedin", label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${enc(url)}` },
    { id: "whatsapp", label: "WhatsApp", href: `https://wa.me/?text=${enc(`${title}\n${text ? `${text}\n` : ""}${url}`)}` },
    { id: "reddit", label: "Reddit", href: `https://www.reddit.com/submit?url=${enc(url)}&title=${enc(title)}` },
    { id: "email", label: "Email", href: `mailto:?subject=${enc(title)}&body=${enc(body)}` },
  ];
}
