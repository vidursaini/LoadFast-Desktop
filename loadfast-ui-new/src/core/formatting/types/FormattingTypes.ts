export type FormatType = "lexical" | "html" | "markdown" | "plainText";

export interface FormattingHandler {
  format(content: string): Promise<string>;
  unformat(content: string): Promise<string>;
}

export interface FormatOptions {
  preserveFormatting?: boolean;
  targetFormat?: FormatType;
  fallbackToPlainText?: boolean;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: number;
  fontStyle?: string;
  textDecoration?: string;
}

export interface InsertOptions extends FormatOptions {
  format: FormatType;
}

export interface FormattedContent {
  content: string;
  format: FormatType;
  metadata?: {
    originalFormat?: FormatType;
    formatVersion?: string;
    timestamp?: number;
  };
}

export interface InsertionResult {
  success: boolean;
  method: string;
  error?: Error;
  details?: Record<string, any>;
}
