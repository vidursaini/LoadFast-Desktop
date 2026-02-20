export { BaseHandler } from "./baseHandler";
export { GoogleDocsHandler } from "./googleDocsHandler";
export { GoogleSheetsHandler } from "./googleSheetsHandler";
export { RedditHandler } from "./redditHandler";
export { UniversalHandler } from "./universalHandler";
export { LexicalHandler } from "./lexicalHandler";
export { XHandler } from "./xHandler";
export { MonitoringHandler } from "./monitoringHandler";
export { HandlerManager } from "./handlerManager";
export { GmailHandler } from "./gmailHandler";
export { GoogleChatHandler } from "./googleChatHandler";
export { DiscordHandler } from "./discordHandler";
export { ChatGptHandler } from "./chatGptHandler";
export { GeminiHandler } from "./geminiHandler";
export { ClaudeHandler } from "./claudeHandler";
export { WhatsAppHandler } from "./whatsAppHandler";
export { SlackHandler } from "./slackHandler";
export { BlueSkyHandler } from "./blueSkyHandler";
export { LinkedinHandler } from "./linkedinHandler";
export { ProductHuntHandler } from "./productHuntHandler";
export { TikTokHandler } from "./tikTokHandler";
export { GoogleKeepHandler } from "./googleKeepHandler";

import { EditorType } from "../detection/editorDetector";
import { BaseHandler } from "./baseHandler";
import { LexicalHandler } from "./lexicalHandler";
import { XHandler } from "./xHandler";
import { MonitoringHandler } from "./monitoringHandler";
import { UniversalHandler } from "./universalHandler";
import { GoogleDocsHandler } from "./googleDocsHandler";
import { GoogleSheetsHandler } from "./googleSheetsHandler";
import { RedditHandler } from "./redditHandler";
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

export function getHandler(type: EditorType): BaseHandler {
  switch (type) {
    case EditorType.Lexical:
      return LexicalHandler.getInstance();
    case EditorType.X:
      return XHandler.getInstance() as unknown as BaseHandler;
    case EditorType.GoogleDocs:
      return GoogleDocsHandler.getInstance();
    case EditorType.Reddit:
      return new RedditHandler() as unknown as BaseHandler;
    case EditorType.Universal:
      return UniversalHandler.getInstance();
    case EditorType.Gmail:
      return GmailHandler.getInstance();
    case EditorType.GoogleChat:
      return GoogleChatHandler.getInstance();
    case EditorType.Discord:
      return DiscordHandler.getInstance();
    case EditorType.WhatsApp:
      return WhatsAppHandler.getInstance();
    case EditorType.ChatGpt:
      return ChatGptHandler.getInstance();
    case EditorType.Gemini:
      return GeminiHandler.getInstance();
    case EditorType.Claude:
      return ClaudeHandler.getInstance();
    case EditorType.Slack:
      return SlackHandler.getInstance();
    case EditorType.BlueSky:
      return BlueSkyHandler.getInstance();
    case EditorType.LinkedIn:
      return LinkedinHandler.getInstance();
    case EditorType.ProductHunt:
      return ProductHuntHandler.getInstance();
    case EditorType.TikTok:
      return TikTokHandler.getInstance();
    case EditorType.GoogleKeep:
      return GoogleKeepHandler.getInstance();
    default:
      return new MonitoringHandler();
  }
}
