import { FormattingHandler } from '../types/FormattingTypes';

export class MarkdownFormatHandler implements FormattingHandler {
  async format(content: string): Promise<string> {
    // Already in markdown format, just clean it up
    return content;
  }

  async unformat(content: string): Promise<string> {
    // Remove markdown formatting
    return content
      .replace(/\*\*(.*?)\*\*/g, '$1')
      .replace(/\*(.*?)\*/g, '$1')
      .replace(/__(.*?)__/g, '$1');
  }
}