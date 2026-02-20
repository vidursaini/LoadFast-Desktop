// src/lib/utils.ts
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function stripHtmlTags(html: string): string {
  if (!html) return "";

  // Create a temporary element
  const temp = document.createElement("div");
  // Set the HTML content
  temp.innerHTML = html;

  // Get all elements
  const elements = temp.getElementsByTagName("*");

  // Replace block-level elements with newlines
  for (let i = elements.length - 1; i >= 0; i--) {
    const element = elements[i];
    if (getComputedStyle(element).display === "block") {
      element.insertAdjacentText("afterend", "\n");
    }
  }

  // Get the text content
  let text = temp.textContent || temp.innerText || "";

  // Clean up whitespace
  text = text
    .replace(/\n+/g, "\n") // Replace multiple newlines with single
    .replace(/^\s+|\s+$/g, "") // Trim start and end
    .replace(/\s+/g, " "); // Replace multiple spaces with single

  return text;
}
