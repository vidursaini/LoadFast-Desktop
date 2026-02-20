import { EditorType } from "../core/detection/editorDetector";

export interface SiteConfig {
  editorType: EditorType;
  selectors: string[];
  insertionDelay: number;
  maxRetries: number;
  customEvents?: string[];
  features?: {
    supportsRichText: boolean;
    requiresFocus: boolean;
    useNativeInsertion: boolean;
  };
}

export const siteConfigs: Record<string, SiteConfig> = {
  "facebook.com": {
    editorType: EditorType.Lexical,
    selectors: [
      ".x1ypdohk",
      ".xdj266r",
      '[data-lexical-editor="true"]',
      '[contenteditable="true"][role="textbox"]',
      // ... other Facebook selectors
    ],
    insertionDelay: 10,
    maxRetries: 3,
    features: {
      supportsRichText: true,
      requiresFocus: true,
      useNativeInsertion: false,
    },
  },
  "keep.google.com": {
    editorType: EditorType.GoogleKeep,
    selectors: [
      '.notranslate[contenteditable="true"]',
      '[role="textbox"][contenteditable="true"]',
      ".notranslate",
      '[contenteditable="true"]',
    ],
    insertionDelay: 10,
    maxRetries: 3,
    customEvents: ["input", "change", "beforeinput"],
    features: {
      supportsRichText: false,
      requiresFocus: true,
      useNativeInsertion: true,
    },
  },
  "web.whatsapp.com": {
    editorType: EditorType.Lexical,
    selectors: [
      'div[contenteditable="true"][role="textbox"]',
      'div[contenteditable="true"]',
      'div[data-tab="1"][role="textbox"]',
      'div[data-testid="conversation-compose-box-input"]',
      'div.selectable-text[contenteditable="true"]',
      'div.copyable-text[contenteditable="true"]',
      'div.selectable-text.copyable-text[spellcheck="true"]',
      'div[role="textbox"].focused',
    ],
    insertionDelay: 50,
    maxRetries: 3,
    customEvents: ["input", "change", "beforeinput"],
    features: {
      supportsRichText: false,
      requiresFocus: true,
      useNativeInsertion: true,
    },
  },
  "discord.com": {
    editorType: EditorType.Discord,
    selectors: [
      '[role="textbox"]',
      '[contenteditable="true"]',
      '[class*="slateTextArea"]',
      '[class*="editor"]',
    ],
    insertionDelay: 10,
    maxRetries: 3,
    customEvents: ["input", "change", "beforeinput"],
    features: {
      supportsRichText: true,
      requiresFocus: true,
      useNativeInsertion: true,
    },
  },
  "reddit.com": {
    editorType: EditorType.Reddit,
    selectors: [
      '[role="textbox"]',
      '[contenteditable="true"]',
      "textarea",
      ".RichTextJSON-root",
      ".public-DraftEditor-content",
      ".ProseMirror",
      ".usertext-edit textarea",
      ".commentarea textarea",
    ],
    insertionDelay: 50,
    maxRetries: 2,
    features: {
      supportsRichText: true,
      requiresFocus: true,
      useNativeInsertion: true,
    },
  },
};

// Default configuration for unknown sites
const defaultConfig: SiteConfig = {
  editorType: EditorType.Universal,
  selectors: ['[contenteditable="true"]', "textarea", 'input[type="text"]'],
  insertionDelay: 0,
  maxRetries: 1,
  features: {
    supportsRichText: false,
    requiresFocus: true,
    useNativeInsertion: true,
  },
};

export function getSiteConfig(hostname: string): SiteConfig {
  return siteConfigs[hostname] || defaultConfig;
}
