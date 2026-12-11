import sanitizeHtml from "sanitize-html";

export function cleanCommentHtml(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ["p", "a", "i", "em", "b", "strong", "code", "pre", "blockquote", "br"],
    allowedAttributes: { a: ["href", "rel", "target"] },
    allowedSchemes: ["http", "https", "mailto"],
    transformTags: { a: sanitizeHtml.simpleTransform("a", { rel: "nofollow noopener noreferrer", target: "_blank" }) },
  });
}
