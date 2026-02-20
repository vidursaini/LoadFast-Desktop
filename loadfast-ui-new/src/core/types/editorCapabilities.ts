/**
 * Interface defining the capabilities of an editor handler
 */
export interface EditorCapabilities {
  /** Whether the editor supports clipboard operations */
  supportsClipboard: boolean;

  /** Whether the editor supports direct text insertion */
  supportsDirectInsertion: boolean;

  /** Whether the editor supports keyboard event simulation */
  supportsKeyboardEvents: boolean;

  /** Whether the editor supports composition events */
  supportsComposition: boolean;

  /** Whether the editor requires focus before insertion */
  requiresFocus: boolean;

  /** Whether the editor requires delays between operations */
  requiresDelay: boolean;

  /** Custom events that need to be triggered */
  customEvents?: string[];

  /** Events that should have preventDefault() called */
  preventDefaultEvents?: string[];

  /** Whether the editor has custom paste handling */
  hasCustomPaste?: boolean;
}
