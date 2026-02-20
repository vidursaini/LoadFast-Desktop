import { BaseHandler } from "./baseHandler";
import { InsertionResult } from "../types/insertionResult";
import { EditorCapabilities } from "../types/editorCapabilities";

export class GoogleSheetsHandler extends BaseHandler {
  public static readonly handlerName = "GoogleSheetsHandler";
  private static instance: GoogleSheetsHandler | null = null;
  private buffer: string = "";
  private isProcessing: boolean = false;
  private boundHandleKeydown: (event: KeyboardEvent) => void;
  private boundHandleInput: (event: Event) => void;
  private isInitialized: boolean = false;
  private activeCell: HTMLElement | null = null;

  protected constructor() {
    super({
      supportsClipboard: true,
      supportsDirectInsertion: true,
      supportsKeyboardEvents: true,
      supportsComposition: true,
      requiresFocus: true,
      requiresDelay: true,
    });

    // Bind event handlers
    this.boundHandleKeydown = this.handleKeydown.bind(this);
    this.boundHandleInput = this.handleInput.bind(this);
  }

  public static getInstance(): GoogleSheetsHandler {
    if (!GoogleSheetsHandler.instance) {
      GoogleSheetsHandler.instance = new GoogleSheetsHandler();
    }
    return GoogleSheetsHandler.instance;
  }

  public initialize(): boolean {
    try {
      if (this.isInitialized) {
        console.log("[LoadFast] Google Sheets handler already initialized");
        return true;
      }

      // Add check to ensure we're on a Google Sheets page
      const isGoogleSheets = window.location.pathname.includes("/spreadsheets");
      if (!isGoogleSheets) {
        console.log(
          "[LoadFast] Not a Google Sheets page, skipping initialization"
        );
        return false;
      }

      console.log("[LoadFast] Initializing Google Sheets handler");
      this.setupListeners();
      this.isInitialized = true;
      return true;
    } catch (error) {
      console.error(
        "[LoadFast] Failed to initialize Google Sheets handler:",
        error
      );
      return false;
    }
  }

  private setupListeners(): void {
    if (this.isInitialized) {
      console.log("[LoadFast] Listeners already initialized, skipping");
      return;
    }

    console.log("[LoadFast] Setting up Google Sheets listeners");

    // Ensure we're running after DOM is ready
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () =>
        this.setupListeners()
      );
      return;
    }

    // Setup cell detection and event listeners
    this.detectAndSetupCells();

    // Watch for new cells being added/modified
    const observer = new MutationObserver(() => this.detectAndSetupCells());
    observer.observe(document.body, {
      childList: true,
      subtree: true,
    });

    this.isInitialized = true;
    console.log("[LoadFast] Google Sheets listeners initialized");
  }

  private detectAndSetupCells(): void {
    const cells = document.querySelectorAll('[role="gridcell"]');
    cells.forEach((cell) => this.setupCell(cell as HTMLElement));
  }

  private setupCell(cell: HTMLElement): void {
    try {
      cell.addEventListener("keydown", this.boundHandleKeydown, true);
      cell.addEventListener("input", this.boundHandleInput, true);
    } catch (e) {
      console.error("[LoadFast] Error setting up cell:", e);
    }
  }

  public cleanup(): void {
    if (this.isInitialized) {
      document.querySelectorAll('[role="gridcell"]').forEach((cell) => {
        try {
          cell.removeEventListener("keydown", this.boundHandleKeydown, true);
          cell.removeEventListener("input", this.boundHandleInput, true);
        } catch (e) {
          // Ignore cross-origin errors
        }
      });

      this.isInitialized = false;
      this.buffer = "";
      this.isProcessing = false;
      this.activeCell = null;
      GoogleSheetsHandler.instance = null;
    }
  }

  private handleKeydown(event: KeyboardEvent): void {
    // Handle keydown events
  }

  private handleInput(event: Event): void {
    if (!(event instanceof InputEvent)) return;

    if (this.isProcessing) {
      console.log("[LoadFast] Skipping due to processing");
      return;
    }

    if (event.data) {
      this.buffer += event.data;
      console.log("[LoadFast] Buffer updated from input:", this.buffer);
      void this.checkTriggers();
    }
  }

  private async checkTriggers(): Promise<void> {
    if (this.isProcessing) {
      console.log("[LoadFast] Already checking triggers, skipping");
      return;
    }

    try {
      this.isProcessing = true;
      console.log("[LoadFast] Checking triggers with buffer:", this.buffer);

      const snippets = await this.getSnippets();
      console.log("[LoadFast] Retrieved snippets for Google Sheets:", snippets);

      for (const snippet of snippets) {
        if (this.buffer.endsWith(snippet.trigger)) {
          console.log("[LoadFast] Trigger matched:", {
            trigger: snippet.trigger,
            content: snippet.content,
          });

          const activeCell = document.activeElement as HTMLElement;
          if (!activeCell || !this.isValidEditor(activeCell)) {
            console.log("[LoadFast] No valid active cell found");
            continue;
          }

          // Delete trigger text
          const deleteSuccess = await this.deleteTriggerWord(
            activeCell,
            snippet.trigger
          );
          console.log("[LoadFast] Trigger deletion result:", deleteSuccess);

          if (deleteSuccess) {
            const hasHTMLTags = /<[a-z][\s\S]*>/i.test(snippet.content);

            const insertResult = await this.insertText(
              activeCell,
              snippet.content,
              {
                format: hasHTMLTags ? "html" : "plainText",
              }
            );

            console.log("[LoadFast] Insertion result:", insertResult);
          }

          this.buffer = "";
          break;
        }
      }
    } catch (error) {
      console.error("[LoadFast] Error in checkTriggers:", error);
    } finally {
      this.isProcessing = false;
    }
  }
}

export default GoogleSheetsHandler;
