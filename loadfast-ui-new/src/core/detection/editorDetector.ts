export enum EditorType {
  Unknown = "unknown",
  Lexical = "lexical",
  DraftJs = "draft",
  ProseMirror = "prosemirror",
  X = "x",
  TipTap = "tiptap",
  Quill = "quill",
  Reddit = "reddit",
  Universal = "universal",
  GoogleDocs = "googleDocs",
  UniversalHandler = "universalHandler",
  Gmail = "gmail",
  GoogleChat = "googleChat",
  Discord = "discord",
  WhatsApp = "whatsApp",
  ChatGpt = "chatGpt",
  Gemini = "gemini",
  Claude = "claude",
  Slack = "slack",
  BlueSky = "blueSky",
  LinkedIn = "linkedin",
  ProductHunt = "productHunt",
  TikTok = "tiktok",
  GoogleKeep = "googleKeep",
}

export interface EditorInfo {
  type: EditorType;
  framework?: string;
  features?: string[];
}

export class EditorDetector {
  detect(element: HTMLElement): EditorInfo {
    // Check for TikTok editor
    if (
      window.location.hostname.includes("tiktok.com") &&
      (element.classList.contains("public-DraftEditor-content") ||
        element.closest(".public-DraftEditor-content") !== null ||
        element.closest(".DraftEditor-root") !== null ||
        element.matches('div[contenteditable="true"][data-gramm="false"]'))
    ) {
      return { type: EditorType.TikTok };
    }

    // Check for ProductHunt editor
    if (
      window.location.hostname.includes("producthunt.com") &&
      ((element.classList.contains("tiptap") &&
        element.classList.contains("ProseMirror")) ||
        element.matches(
          'div[contenteditable="true"][role="textbox"].tiptap.ProseMirror'
        ) ||
        element.closest(".tiptap.ProseMirror") !== null)
    ) {
      return { type: EditorType.ProductHunt };
    }

    // Check for ChatGPT editor
    if (
      (window.location.hostname.includes("chat.openai.com") ||
        window.location.hostname.includes("chatgpt.com")) &&
      (element.matches('[role="textbox"]') ||
        element.matches('[contenteditable="true"]'))
    ) {
      return { type: EditorType.ChatGpt };
    }

    // Check for LinkedIn editor
    if (
      window.location.hostname.includes("linkedin.com") &&
      (element.matches('.ql-editor[contenteditable="true"]') ||
        element.matches('[data-test-ql-editor-contenteditable="true"]') ||
        element.matches('[role="textbox"][aria-multiline="true"]') ||
        element.classList.contains("ql-editor"))
    ) {
      return { type: EditorType.LinkedIn };
    }

    // Check for Claude editor
    if (
      window.location.hostname.includes("claude.ai") &&
      (element.matches('[role="textbox"]') ||
        element.matches('[contenteditable="true"]'))
    ) {
      return { type: EditorType.Claude };
    }

    // Check for BlueSky editor
    if (
      window.location.hostname.includes("bsky.app") &&
      (element.matches('[role="textbox"]') ||
        element.matches('[contenteditable="true"]') ||
        (element.classList.contains("ProseMirror") &&
          element.classList.contains("tiptap")))
    ) {
      return { type: EditorType.BlueSky };
    }

    // Check for Gemini editor
    if (
      (window.location.hostname.includes("gemini.google.com") ||
        window.location.hostname.includes("bard.google.com")) &&
      (element.matches('[role="textbox"]') ||
        element.matches('[contenteditable="true"]'))
    ) {
      return { type: EditorType.Gemini };
    }

    // Check for Slack editor
    if (
      window.location.hostname.includes("slack.com") &&
      (element.matches('.ql-editor[contenteditable="true"][role="textbox"]') ||
        element.closest('[data-qa="message_input"]') !== null ||
        element.closest(".c-texty_input_unstyled") !== null ||
        element.closest(".ql-container") !== null)
    ) {
      return { type: EditorType.Slack };
    }

    // Check for WhatsApp editor
    if (
      window.location.hostname.includes("web.whatsapp.com") &&
      (element.matches('div[contenteditable="true"][role="textbox"]') ||
        element.matches('div.selectable-text[contenteditable="true"]') ||
        element.matches('div.copyable-text[contenteditable="true"]') ||
        element.matches('div[data-tab="1"][role="textbox"]') ||
        element.matches('div[data-tab="10"][role="textbox"]'))
    ) {
      return { type: EditorType.WhatsApp };
    }

    // Check for Discord editor
    if (
      window.location.hostname.includes("discord.com") &&
      (element.matches('[role="textbox"]') ||
        element.matches('[contenteditable="true"]') ||
        element.matches('[class*="slateTextArea"]') ||
        element.matches('[class*="editor"]') ||
        element.closest('[class*="slateContainer"]'))
    ) {
      return { type: EditorType.Discord };
    }

    // Add Google Chat detection before Gmail detection
    if (
      window.location.href.match(
        /mail\.google\.com\/(mail|chat)\/u\/\d+\/#chat/
      ) &&
      (element.matches('[role="textbox"]') ||
        element.matches('[contenteditable="true"]'))
    ) {
      return { type: EditorType.GoogleChat };
    }

    // Check for Reddit editor
    if (
      window.location.hostname.includes("reddit.com") &&
      (element.matches('[role="textbox"]') ||
        element.matches('[contenteditable="true"]') ||
        element.matches("textarea") ||
        element.matches(".RichTextJSON-root") ||
        element.matches(".public-DraftEditor-content") ||
        element.matches(".ProseMirror") ||
        element.matches(".usertext-edit textarea") ||
        element.matches(".commentarea textarea"))
    ) {
      return { type: EditorType.Reddit };
    }

    // Check for Google Keep editor
    if (
      window.location.hostname.includes("keep.google.com") &&
      (element.classList.contains("notranslate") ||
        element.closest(".notranslate"))
    ) {
      return { type: EditorType.GoogleKeep };
    }

    // Check for Lexical editor
    if (
      element.getAttribute("data-lexical-editor") === "true" ||
      element.matches('div[data-lexical-editor="true"]') ||
      element.closest('[data-lexical-editor="true"]') ||
      (window.location.hostname.includes("facebook.com") &&
        element.isContentEditable) ||
      (window.location.hostname.includes("instagram.com") &&
        element.isContentEditable) ||
      (window.location.hostname.includes("threads.net") &&
        element.isContentEditable)
    ) {
      return { type: EditorType.Lexical, framework: "Meta" };
    }

    // Check for Draft.js editor
    if (
      element.matches(".DraftEditor-root") ||
      element.closest(".DraftEditor-root") ||
      element.matches(".public-DraftEditor-content") ||
      element.closest(".public-DraftEditor-content")
    ) {
      return { type: EditorType.DraftJs };
    }

    // Check for ProseMirror editor
    if (
      element.matches(".ProseMirror") ||
      element.closest(".ProseMirror") ||
      element.getAttribute("data-pm-slice")
    ) {
      return { type: EditorType.ProseMirror };
    }

    // Check for X editor
    if (
      element.getAttribute("data-x-editor") ||
      element.closest("[data-x-editor]")
    ) {
      return { type: EditorType.X };
    }

    // Check for TipTap editor
    if (
      element.matches(".tiptap") ||
      element.closest(".tiptap") ||
      element.getAttribute("data-tiptap-root")
    ) {
      return { type: EditorType.TipTap };
    }

    // Check for Quill editor
    if (
      element.matches(".ql-editor") ||
      element.closest(".ql-editor") ||
      element.getAttribute("data-quill")
    ) {
      return { type: EditorType.Quill };
    }

    // Check for basic editable elements (Universal handler)
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement ||
      element.isContentEditable ||
      element.getAttribute("role") === "textbox" ||
      element.getAttribute("contenteditable") === "true"
    ) {
      return { type: EditorType.Universal };
    }

    return { type: EditorType.Unknown };
  }
}
