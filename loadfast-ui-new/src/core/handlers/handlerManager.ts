import { BaseHandler } from "./baseHandler";
import { RedditHandler } from "./redditHandler";
import { GoogleDocsHandler } from "./googleDocsHandler";
import { GoogleSheetsHandler } from "./googleSheetsHandler";
import { UniversalHandler } from "./universalHandler";
import { LexicalHandler } from "./lexicalHandler";
import { XHandler } from "./xHandler";
import { MonitoringHandler } from "./monitoringHandler";
import { EditorCapabilities } from "../types/editorCapabilities";
import { RichTextFormatter } from "../formatting/types/RichTextFormatter";
import { FormatType } from "../formatting/types/FormattingTypes";
import { GmailHandler } from "./gmailHandler";
import { GoogleChatHandler } from "./googleChatHandler";
import { DiscordHandler } from "./discordHandler";
import { ChatGptHandler } from "./chatGptHandler";
import { GeminiHandler } from "./geminiHandler";
import { ClaudeHandler } from "./claudeHandler";
import { WhatsAppHandler } from "./whatsAppHandler";
import { SlackHandler } from "./slackHandler";
import { BlueSkyHandler } from "./blueSkyHandler";
import { LinkedinHandler } from "./linkedinHandler";
import { ProductHuntHandler } from "./productHuntHandler";
import { TikTokHandler } from "./tikTokHandler";
import { GoogleKeepHandler } from "./googleKeepHandler";

interface HandlerRegistration {
  handler: {
    getInstance(): BaseHandler;
    name: string;
  };
  priority: number;
  pattern: RegExp;
  supportedFormats: FormatType[];
}

export class HandlerManager {
  private static instance: HandlerManager;
  private handlers: Map<string, HandlerRegistration>;
  private formatter: RichTextFormatter;
  private handlerInstances: Map<string, BaseHandler>;
  private isInitializingHandler: boolean = false;

  private constructor() {
    this.handlers = new Map();
    this.handlerInstances = new Map();
    this.formatter = new RichTextFormatter();

    // Initialize handlers map first
    this.initializeHandlers();

    // Then handle specific site initialization
    try {
      const hostname = window.location.hostname;

      // Check if we're on a Meta platform
      const isMetaPlatform =
        hostname.includes("facebook.com") ||
        hostname.includes("messenger.com") ||
        hostname.includes("instagram.com") ||
        hostname.includes("threads.net");

      if (isMetaPlatform) {
        console.log(
          "[LoadFast] Initializing LexicalHandler for Meta platform..."
        );
        const lexicalHandler = LexicalHandler.getInstance();
        if (lexicalHandler) {
          lexicalHandler.initialize();
        }
        // Set flag to prevent other handlers, particularly the UniversalHandler
        document.documentElement.setAttribute("data-handler", "lexical");
        document.documentElement.setAttribute("data-exclusive-handler", "true");
        return;
      } else if (hostname.match(/^(?:www\.)?(?:x)\.com$/)) {
        console.log("[LoadFast] Initializing XHandler for x.com...");
        const xHandler = XHandler.getInstance();
        if (xHandler) {
          xHandler.initialize();
        }
      } else if (hostname.includes("discord.com")) {
        console.log(
          "[LoadFast] Initializing DiscordHandler for discord.com..."
        );
        const discordHandler = DiscordHandler.getInstance();
        if (discordHandler) {
          discordHandler.initialize();
        }
      } else if (hostname.includes("web.whatsapp.com")) {
        console.log(
          "[LoadFast] Initializing WhatsAppHandler for WhatsApp Web..."
        );
        const whatsAppHandler = WhatsAppHandler.getInstance();
        if (whatsAppHandler) {
          whatsAppHandler.initialize();
        }
      } else if (hostname.includes("linkedin.com")) {
        console.log("[LoadFast] Initializing LinkedinHandler for LinkedIn...");
        const linkedinHandler = LinkedinHandler.getInstance();
        if (linkedinHandler) {
          linkedinHandler.initialize();
        }
      } else if (hostname.includes("slack.com")) {
        console.log("[LoadFast] Initializing SlackHandler for Slack...");
        const slackHandler = SlackHandler.getInstance();
        if (slackHandler) {
          slackHandler.initialize();
        }
      } else if (
        hostname.includes("chat.openai.com") ||
        hostname.includes("chatgpt.com")
      ) {
        console.log("[LoadFast] Initializing ChatGptHandler...");
        const chatGptHandler = ChatGptHandler.getInstance();
        if (chatGptHandler) {
          chatGptHandler.initialize();
        }
      } else if (
        hostname.includes("gemini.google.com") ||
        hostname.includes("bard.google.com")
      ) {
        console.log("[LoadFast] Initializing GeminiHandler for Gemini...");
        const geminiHandler = GeminiHandler.getInstance();
        if (geminiHandler) {
          geminiHandler.initialize();
        }
      } else if (hostname.includes("claude.ai")) {
        console.log("[LoadFast] Initializing ClaudeHandler...");
        const claudeHandler = ClaudeHandler.getInstance();
        if (claudeHandler) {
          claudeHandler.initialize();
        }
      } else if (hostname.includes("bsky.app")) {
        console.log("[LoadFast] Initializing BlueSkyHandler...");
        const blueSkyHandler = BlueSkyHandler.getInstance();
        if (blueSkyHandler) {
          blueSkyHandler.initialize();
        }
      } else if (hostname.includes("producthunt.com")) {
        console.log("[LoadFast] Initializing ProductHuntHandler...");
        const productHuntHandler = ProductHuntHandler.getInstance();
        if (productHuntHandler) {
          productHuntHandler.initialize();
        }
      } else if (hostname.includes("tiktok.com")) {
        console.log("[LoadFast] Initializing TikTokHandler for TikTok...");
        const tikTokHandler = TikTokHandler.getInstance();
        if (tikTokHandler) {
          tikTokHandler.initialize();
        }
      } else if (hostname.includes("keep.google.com")) {
        console.log(
          "[LoadFast] Initializing GoogleKeepHandler for Google Keep..."
        );
        const googleKeepHandler = GoogleKeepHandler.getInstance();
        if (googleKeepHandler) {
          googleKeepHandler.initialize();
        }
      } else {
        console.log("[LoadFast] Initializing UniversalHandler...");
        const universalHandler = UniversalHandler.getInstance();
        if (universalHandler) {
          universalHandler.initialize();
        }
      }
    } catch (error) {
      console.error("[LoadFast] Handler initialization failed:", error);
    }
  }

  public static getInstance(): HandlerManager {
    if (!HandlerManager.instance) {
      HandlerManager.instance = new HandlerManager();
    }
    return HandlerManager.instance;
  }

  private initializeHandlers(): void {
    try {
      // Register UniversalHandler FIRST with highest priority
      this.registerHandler(
        "*",
        UniversalHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        100,
        ["plainText", "html"]
      );

      // Register TikTok handler with higher priority
      this.registerHandler(
        "tiktok.com",
        TikTokHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        15,
        ["plainText", "html"]
      );

      // Register Google Keep handler with high priority
      this.registerHandler(
        "keep.google.com",
        GoogleKeepHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        15,
        ["plainText", "html"]
      );

      // Register ProductHunt handler (higher priority than UniversalHandler)
      this.registerHandler(
        "producthunt.com",
        ProductHuntHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        30,
        ["plainText", "html"]
      );

      // Register ChatGPT handler for OpenAI platforms
      this.registerHandler(
        "chat.openai.com",
        ChatGptHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        20,
        ["plainText", "html"]
      );

      this.registerHandler(
        "chatgpt.com",
        ChatGptHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        20,
        ["plainText", "html"]
      );

      // Register LinkedIn handler
      this.registerHandler(
        "linkedin.com",
        LinkedinHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        25,
        ["plainText", "html"]
      );

      // Also register for domains containing "lnkd." which are LinkedIn tracking domains
      this.registerHandler(
        "lnkd.",
        LinkedinHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        25,
        ["plainText", "html"]
      );

      // Register Claude handler
      this.registerHandler(
        "claude.ai",
        ClaudeHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        20,
        ["plainText", "html"]
      );

      // Register BlueSky handler
      this.registerHandler(
        "bsky.app",
        BlueSkyHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        20,
        ["plainText", "html"]
      );

      // Register Gemini handler for Google platforms
      this.registerHandler(
        "gemini.google.com",
        GeminiHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        20,
        ["plainText", "html"]
      );

      this.registerHandler(
        "bard.google.com",
        GeminiHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        20,
        ["plainText", "html"]
      );

      // Register Slack handler
      this.registerHandler(
        "slack.com",
        SlackHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        10,
        ["plainText", "html"]
      );

      // Register WhatsApp handler
      this.registerHandler(
        "web.whatsapp.com",
        WhatsAppHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        10,
        ["plainText", "html"]
      );

      // Add X.com handler with high priority
      this.registerHandler(
        "x.com",
        XHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        10,
        ["plainText", "html"]
      );

      // Add Discord handler with high priority
      this.registerHandler(
        "discord.com",
        DiscordHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        10,
        ["plainText", "html"]
      );

      // Then register site-specific handlers
      this.registerHandler(
        "facebook.com",
        LexicalHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        5,
        ["lexical", "html"]
      );
      this.registerHandler(
        "messenger.com",
        LexicalHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        5,
        ["lexical", "html"]
      );
      this.registerHandler(
        "instagram.com",
        LexicalHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        5,
        ["lexical", "html"]
      );
      this.registerHandler(
        "threads.net",
        LexicalHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        5,
        ["lexical", "html"]
      );
      this.registerHandler(
        "docs.google.com/document",
        GoogleDocsHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        3,
        ["html", "plainText"]
      );
      this.registerHandler(
        "docs.google.com/spreadsheets",
        GoogleSheetsHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        3,
        ["html", "plainText"]
      );
      this.registerHandler(
        "reddit.com",
        RedditHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        3,
        ["markdown", "html"]
      );

      // Register Google Chat handler with higher priority than Gmail handler
      // Match all Google Chat URLs including those under /mail/
      this.registerHandler(
        "mail.google.com/chat",
        GoogleChatHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        4,
        ["html", "plainText"]
      );
      this.registerHandler(
        "mail.google.com.*#chat/.*",
        GoogleChatHandler as unknown as {
          getInstance(): BaseHandler;
          name: string;
        },
        4,
        ["html", "plainText"]
      );

      // Register Gmail handler for mail paths
      this.registerHandler(
        "mail.google.com/mail",
        GmailHandler as unknown as { getInstance(): BaseHandler; name: string },
        3,
        ["html", "plainText"]
      );

      // Remove any other wildcard handlers
      this.handlers.forEach((registration, key) => {
        if (
          key.startsWith("*:") &&
          registration.handler.name !== "UniversalHandler"
        ) {
          this.handlers.delete(key);
        }
      });

      console.log("[LoadFast] Initialized HandlerManager with all handlers");
    } catch (error) {
      console.error("[LoadFast] Error initializing handlers:", error);
    }
  }

  private createHandlerKey(urlPattern: string, handlerName: string): string {
    return `${urlPattern}:${handlerName}`;
  }

  private registerHandler(
    urlPattern: string,
    HandlerClass: { getInstance(): BaseHandler; name: string },
    priority: number,
    supportedFormats: FormatType[]
  ): void {
    const key = this.createHandlerKey(urlPattern, HandlerClass.name);
    this.handlers.set(key, {
      handler: HandlerClass,
      priority,
      pattern: this.createPattern(urlPattern),
      supportedFormats,
    });

    console.log(
      `[LoadFast] Registered ${HandlerClass.name} for ${
        urlPattern === "*" ? "all sites" : urlPattern
      } with priority ${priority} and formats: ${supportedFormats.join(", ")}`
    );
  }

  public getHandler(url: string): BaseHandler {
    if (this.isInitializingHandler) {
      const universal = UniversalHandler.getInstance();
      universal.initialize(); // Make sure it's initialized
      return universal;
    }

    try {
      this.isInitializingHandler = true;

      // Check if exclusive handler is already active
      if (
        document.documentElement.getAttribute("data-exclusive-handler") ===
        "true"
      ) {
        const handlerName =
          document.documentElement.getAttribute("data-handler");
        if (handlerName && this.handlerInstances.has(handlerName)) {
          console.log(
            `[LoadFast] Exclusive handler '${handlerName}' already active, using it`
          );
          return this.handlerInstances.get(handlerName)!;
        }

        // If this is a Meta site, try to use Lexical handler
        const hostname = window.location.hostname;
        const isMetaPlatform =
          hostname.includes("facebook.com") ||
          hostname.includes("messenger.com") ||
          hostname.includes("instagram.com") ||
          hostname.includes("threads.net");

        if (isMetaPlatform && handlerName === "lexical") {
          console.log(
            "[LoadFast] Meta platform detected, forcing LexicalHandler"
          );
          const lexicalHandler = LexicalHandler.getInstance();
          if (!this.handlerInstances.has("LexicalHandler")) {
            this.handlerInstances.set("LexicalHandler", lexicalHandler);
          }
          return lexicalHandler;
        }
      }

      const registration = this.findBestMatchingHandlerRegistration(url);

      if (!registration) {
        console.log(
          "[LoadFast] No matching handler found, using UniversalHandler"
        );
        const universal = UniversalHandler.getInstance();
        universal.initialize(); // Make sure it's initialized
        return universal;
      }

      const HandlerClass = registration.handler;
      const handlerName = HandlerClass.name;

      console.log(`[LoadFast] Found handler: ${handlerName} for URL: ${url}`);

      // Return existing instance if available
      const existingInstance = this.handlerInstances.get(handlerName);
      if (existingInstance) {
        // Check if there's a way to determine if the handler is initialized
        // Some handlers have a specific method for this
        const isInitialized =
          // First try the isHandlerInitialized method that might be implemented by some handlers
          (typeof existingInstance.isHandlerInitialized === "function" &&
            existingInstance.isHandlerInitialized()) ||
          // Or check a protected property if it's exposed somehow (fallback)
          (existingInstance as any)._isInitialized ||
          false;

        if (isInitialized) {
          console.log(
            `[LoadFast] Handler ${handlerName} already initialized, reusing`
          );
          return existingInstance;
        }
      }

      // Clean up any existing handlers before initializing a new one
      this.cleanupExistingHandlers(handlerName);

      // Get instance using getInstance()
      const instance = HandlerClass.getInstance();

      // Initialize the handler
      if (handlerName !== "UniversalHandler") {
        const initialized = instance.initialize();
        if (!initialized) {
          console.warn(
            `[LoadFast] Failed to initialize ${handlerName}, using UniversalHandler`
          );
          return (
            this.handlerInstances.get("UniversalHandler") ||
            UniversalHandler.getInstance()
          );
        }
      } else {
        // If it's UniversalHandler, make sure we initialize it
        instance.initialize();
      }

      // Store and return the new instance
      this.handlerInstances.set(handlerName, instance);
      console.log(`[LoadFast] Successfully initialized ${handlerName}`);
      return instance;
    } catch (error) {
      console.error(`[LoadFast] Error creating/initializing handler:`, error);
      return (
        this.handlerInstances.get("UniversalHandler") ||
        UniversalHandler.getInstance()
      );
    } finally {
      this.isInitializingHandler = false;
    }
  }

  private cleanupExistingHandlers(exceptHandlerName: string): void {
    console.log(
      `[LoadFast] Cleaning up existing handlers except ${exceptHandlerName}`
    );

    // Clean up all existing handlers
    for (const [name, handler] of this.handlerInstances.entries()) {
      if (
        name !== exceptHandlerName &&
        handler &&
        typeof handler.cleanup === "function"
      ) {
        console.log(`[LoadFast] Cleaning up handler: ${name}`);
        handler.cleanup();
        this.handlerInstances.delete(name);
      }
    }
  }

  private createPattern(pattern: string): RegExp {
    // Escape special characters except those used in the pattern
    const escapedPattern = pattern
      .replace(/[.+?^${}()|[\]\\]/g, "\\$&") // Escape all special regex chars except * and ?
      .replace(/\*/g, ".*?"); // Replace * with non-greedy .*?

    // Create pattern that matches with or without www. prefix
    return new RegExp(`^(?:www\\.)?${escapedPattern}`, "i");
  }

  private findBestMatchingHandlerRegistration(
    url: string
  ): HandlerRegistration | null {
    const hostname = this.extractHostname(url);
    const pathname = this.extractPathname(url);
    const hash = this.extractHash(url);
    const fullPath = `${hostname}${pathname}${hash}`;

    console.log(`[LoadFast] Finding handler for path: ${fullPath}`);

    let bestMatch: HandlerRegistration | null = null;
    let bestPriority = -1;

    // Check for Meta platforms first (Facebook, Instagram, Messenger, Threads)
    const isMetaPlatform =
      hostname.includes("facebook.com") ||
      hostname.includes("messenger.com") ||
      hostname.includes("instagram.com") ||
      hostname.includes("threads.net");

    if (isMetaPlatform) {
      for (const registration of this.handlers.values()) {
        if (registration.handler.name === "LexicalHandler") {
          console.log(
            `[LoadFast] Found LexicalHandler for Meta platform: ${hostname}`
          );
          return registration;
        }
      }
    }

    // First check for LinkedIn URLs specifically
    if (hostname.includes("linkedin.com")) {
      for (const registration of this.handlers.values()) {
        if (registration.handler.name === "LinkedinHandler") {
          console.log(
            `[LoadFast] Found LinkedIn handler for ${hostname}: ${registration.handler.name}`
          );
          return registration;
        }
      }
    }

    // First check for chat URLs specifically
    if (hash && hash.includes("#chat")) {
      for (const registration of this.handlers.values()) {
        const patternStr = registration.pattern.toString();
        if (
          patternStr.includes("chat") &&
          registration.handler.name === "GoogleChatHandler"
        ) {
          console.log(
            `[LoadFast] Found chat handler for chat URL: ${registration.handler.name}`
          );
          return registration;
        }
      }
    }

    // Then check for Gmail URLs
    if (pathname.includes("/mail") && (!hash || !hash.includes("#chat"))) {
      for (const registration of this.handlers.values()) {
        if (
          registration.handler.name === "GmailHandler" &&
          registration.pattern.test(fullPath)
        ) {
          console.log(
            `[LoadFast] Found Gmail handler for mail URL: ${registration.handler.name}`
          );
          return registration;
        }
      }
    }

    // Then try other matches
    for (const registration of this.handlers.values()) {
      if (registration.pattern.test(fullPath)) {
        const isHigherPriority = registration.priority > bestPriority;
        const isUniversalHandler =
          registration.handler.name === "UniversalHandler";

        // Skip UniversalHandler for known domains
        if (
          isUniversalHandler &&
          (hostname === "mail.google.com" ||
            hostname === "slack.com" ||
            hostname === "linkedin.com" ||
            hostname.includes("lnkd."))
        ) {
          continue;
        }

        if (isHigherPriority) {
          bestMatch = registration;
          bestPriority = registration.priority;
          console.log(
            `[LoadFast] Found match: ${registration.handler.name} for ${fullPath} (priority: ${registration.priority})`
          );
        }
      }
    }

    // Only use UniversalHandler if no specific handler was found
    // and we're not on a known domain
    if (
      !bestMatch &&
      hostname !== "mail.google.com" &&
      hostname !== "slack.com" &&
      hostname !== "linkedin.com" &&
      !hostname.includes("lnkd.") &&
      !hostname.includes("facebook.com") &&
      !hostname.includes("messenger.com") &&
      !hostname.includes("instagram.com") &&
      !hostname.includes("threads.net") &&
      !hostname.includes("tiktok.com")
    ) {
      for (const registration of this.handlers.values()) {
        if (registration.handler.name === "UniversalHandler") {
          bestMatch = registration;
          console.log(`[LoadFast] Using UniversalHandler as fallback`);
          break;
        }
      }
    }

    return bestMatch;
  }

  private extractHostname(url: string): string {
    try {
      return new URL(url).hostname;
    } catch {
      return url;
    }
  }

  private extractPathname(url: string): string {
    try {
      return new URL(url).pathname;
    } catch {
      return "";
    }
  }

  private extractHash(url: string): string {
    try {
      return new URL(url).hash;
    } catch {
      return "";
    }
  }
}
