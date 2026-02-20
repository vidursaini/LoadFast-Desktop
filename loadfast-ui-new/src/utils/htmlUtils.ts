import DOMPurify from "dompurify";

export const sanitizeHtml = (html: string) => {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["p", "strong", "em", "u", "ul", "ol", "li", "br"],
    ALLOWED_ATTR: [],
  });
};

export const stripHtmlAndTruncate = (html: string) => {
  const div = document.createElement("div");
  div.innerHTML = sanitizeHtml(html);
  const text = div.textContent || div.innerText || "";
  return text.substring(0, 50) + (text.length > 50 ? "..." : "");
};
