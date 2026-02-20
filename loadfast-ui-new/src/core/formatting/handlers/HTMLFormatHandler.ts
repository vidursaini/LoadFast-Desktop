import { FormattingHandler } from '../types/FormattingTypes';

export class HTMLFormatHandler implements FormattingHandler {
  async format(content: string): Promise<string> {
    try {
      // Convert markdown-style formatting to HTML
      let html = content
        .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
        .replace(/\*(.*?)\*/g, '<em>$1</em>')
        .replace(/__(.*?)__/g, '<u>$1</u>')
        .replace(/\n/g, '<br>');

      return html;
    } catch (error) {
      console.error('[LoadFast] HTML formatting error:', error);
      throw error;
    }
  }

  async unformat(content: string): Promise<string> {
    // Strip HTML tags
    return content.replace(/<[^>]+>/g, '');
  }
}