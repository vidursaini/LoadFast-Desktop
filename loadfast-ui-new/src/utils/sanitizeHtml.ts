import DOMPurify from "dompurify";

export const sanitizeHtml = (html: string): string => {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [
      "b",
      "i",
      "em",
      "strong",
      "a",
      "p",
      "ul",
      "ol",
      "li",
      "br",
      "span",
      "div",
      "h1",
      "h2",
      "h3",
      "h4",
    ],
    ALLOWED_ATTR: ["href", "target", "style", "class"],
  });
};

export const stripHtmlTags = (html: string): string => {
  if (!html) return "";

  // Create a temporary div
  const temp = document.createElement("div");
  temp.innerHTML = html;

  // Replace <br> and <p> with newlines
  const elements = temp.getElementsByTagName("*");
  for (const element of Array.from(elements)) {
    if (element.tagName === "BR" || element.tagName === "P") {
      element.insertAdjacentText("afterend", "\n");
    }
  }

  return temp.textContent || "";
};

export const renderHtml = (html: string): string => {
  if (!html) return "";
  return html
    .split("\n")
    .map((line) => `<p>${line}</p>`)
    .join("");
};
