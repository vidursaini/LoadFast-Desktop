export interface BufferPosition {
  line: number;
  column: number;
}

export interface BufferRange {
  start: BufferPosition;
  end: BufferPosition;
}

export class TextBuffer {
  private lines: string[] = [];
  private cursor: BufferPosition = { line: 0, column: 0 };
  private selection: BufferRange | null = null;

  constructor(text: string = "") {
    this.setText(text);
  }

  setText(text: string): void {
    this.lines = text.split("\n");
    this.cursor = { line: 0, column: 0 };
    this.selection = null;
  }

  getText(): string {
    return this.lines.join("\n");
  }

  getLines(): string[] {
    return [...this.lines];
  }

  getLine(lineNumber: number): string {
    return this.lines[lineNumber] || "";
  }

  insertText(text: string, position?: BufferPosition): void {
    const pos = position || this.cursor;
    const currentLine = this.lines[pos.line] || "";

    if (!text.includes("\n")) {
      // Single line insertion
      this.lines[pos.line] =
        currentLine.slice(0, pos.column) + text + currentLine.slice(pos.column);
      this.cursor = {
        line: pos.line,
        column: pos.column + text.length,
      };
    } else {
      // Multiline insertion
      const textLines = text.split("\n");
      const beforeCursor = currentLine.slice(0, pos.column);
      const afterCursor = currentLine.slice(pos.column);

      // First line
      const newLines = [beforeCursor + textLines[0]];

      // Middle lines
      newLines.push(...textLines.slice(1, -1));

      // Last line
      const lastLine = textLines[textLines.length - 1] + afterCursor;
      newLines.push(lastLine);

      // Replace lines
      this.lines.splice(pos.line, 1, ...newLines);
      this.cursor = {
        line: pos.line + textLines.length - 1,
        column: textLines[textLines.length - 1].length,
      };
    }
  }

  deleteRange(range: BufferRange): void {
    if (range.start.line === range.end.line) {
      // Single line deletion
      const line = this.lines[range.start.line];
      this.lines[range.start.line] =
        line.slice(0, range.start.column) + line.slice(range.end.column);
    } else {
      // Multiline deletion
      const startLine = this.lines[range.start.line];
      const endLine = this.lines[range.end.line];
      const newLine =
        startLine.slice(0, range.start.column) +
        endLine.slice(range.end.column);

      this.lines.splice(
        range.start.line,
        range.end.line - range.start.line + 1,
        newLine
      );
    }

    this.cursor = { ...range.start };
    this.selection = null;
  }

  setCursor(position: BufferPosition): void {
    this.cursor = this.normalizePosition(position);
    this.selection = null;
  }

  getCursor(): BufferPosition {
    return { ...this.cursor };
  }

  setSelection(range: BufferRange): void {
    this.selection = {
      start: this.normalizePosition(range.start),
      end: this.normalizePosition(range.end),
    };
    this.cursor = { ...range.end };
  }

  getSelection(): BufferRange | null {
    return this.selection ? { ...this.selection } : null;
  }

  getTextInRange(range: BufferRange): string {
    if (range.start.line === range.end.line) {
      return this.lines[range.start.line].slice(
        range.start.column,
        range.end.column
      );
    }

    const result = [];
    result.push(this.lines[range.start.line].slice(range.start.column));

    for (let i = range.start.line + 1; i < range.end.line; i++) {
      result.push(this.lines[i]);
    }

    result.push(this.lines[range.end.line].slice(0, range.end.column));

    return result.join("\n");
  }

  private normalizePosition(position: BufferPosition): BufferPosition {
    const line = Math.max(0, Math.min(position.line, this.lines.length - 1));
    const lineLength = this.lines[line]?.length || 0;
    const column = Math.max(0, Math.min(position.column, lineLength));
    return { line, column };
  }

  clear(): void {
    this.lines = [""];
    this.cursor = { line: 0, column: 0 };
    this.selection = null;
  }
}
