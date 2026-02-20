import { FormattingHandler } from '../types/FormattingTypes';

export class LexicalFormatHandler implements FormattingHandler {
  async format(content: string): Promise<string> {
    try {
      // Convert to Lexical format
      return JSON.stringify({
        root: {
          children: [
            {
              children: [
                {
                  text: content,
                  type: 'text',
                  ...this.extractFormatting(content)
                }
              ],
              direction: null,
              format: '',
              indent: 0,
              type: 'paragraph'
            }
          ],
          direction: null,
          format: '',
          indent: 0,
          type: 'root'
        }
      });
    } catch (error) {
      console.error('[LoadFast] Lexical formatting error:', error);
      throw error;
    }
  }

  async unformat(content: string): Promise<string> {
    try {
      const lexicalContent = JSON.parse(content);
      return this.extractTextFromLexical(lexicalContent);
    } catch {
      return content;
    }
  }

  private extractFormatting(text: string) {
    const format = {
      bold: false,
      italic: false,
      underline: false,
    };

    // Check for markdown-style formatting
    if (text.match(/\*\*(.*?)\*\*/)) format.bold = true;
    if (text.match(/\*(.*?)\*/)) format.italic = true;
    if (text.match(/__(.*?)__/)) format.underline = true;

    return format;
  }

  private extractTextFromLexical(lexicalContent: any): string {
    if (!lexicalContent.root) return '';
    return this.extractTextFromNodes(lexicalContent.root.children);
  }

  private extractTextFromNodes(nodes: any[]): string {
    return nodes
      .map(node => {
        if (node.text) return node.text;
        if (node.children) return this.extractTextFromNodes(node.children);
        return '';
      })
      .join('');
  }
}