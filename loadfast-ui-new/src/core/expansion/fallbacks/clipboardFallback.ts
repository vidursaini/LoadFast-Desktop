class ClipboardFallback {
  private textArea: HTMLTextAreaElement | null = null;
  private contentHolder: HTMLDivElement | null = null;

  constructor() {
    this.createElements();
  }

  private createElements(): void {
    try {
      console.log("[LoadFast] Creating clipboard fallback elements");

      // Create textarea if it doesn't exist
      if (!this.textArea) {
        this.textArea = document.createElement("textarea");
        this.textArea.id = "loadfast-clipboard-textarea";
        this.textArea.style.cssText = `
          position: fixed;
          top: -9999px;
          left: -9999px;
          width: 1px;
          height: 1px;
          opacity: 0;
          pointer-events: none;
        `;
      }

      // Create content holder if it doesn't exist
      if (!this.contentHolder) {
        this.contentHolder = document.createElement("div");
        this.contentHolder.id = "loadfast-clipboard-holder";
        this.contentHolder.style.cssText = `
          position: fixed;
          top: -9999px;
          left: -9999px;
          width: 1px;
          height: 1px;
          opacity: 0;
          pointer-events: none;
        `;
      }

      const appendElements = () => {
        if (document.body) {
          // Only append if not already in document
          if (!document.body.contains(this.textArea)) {
            document.body.appendChild(this.textArea);
            console.log("[LoadFast] Appended textarea to document body");
          }
          if (!document.body.contains(this.contentHolder)) {
            document.body.appendChild(this.contentHolder);
            console.log("[LoadFast] Appended content holder to document body");
          }
        } else {
          console.warn(
            "[LoadFast] Document body not available, will retry on DOMContentLoaded"
          );
        }
      };

      // Try to append immediately if document.body exists
      if (document.body) {
        appendElements();
      } else {
        // Wait for DOMContentLoaded if document.body doesn't exist yet
        document.addEventListener(
          "DOMContentLoaded",
          () => {
            console.log(
              "[LoadFast] DOMContentLoaded fired, attempting to append elements"
            );
            appendElements();
          },
          { once: true }
        );
      }
    } catch (error) {
      console.error(
        "[LoadFast] Failed to create clipboard fallback elements:",
        {
          error,
          errorMessage: error instanceof Error ? error.message : String(error),
          errorStack: error instanceof Error ? error.stack : undefined,
        }
      );
      // Clean up any partially created elements
      this.cleanup();
    }
  }

  public cleanup(): void {
    try {
      console.log("[LoadFast] Cleaning up clipboard fallback elements");

      if (this.textArea && document.body?.contains(this.textArea)) {
        this.textArea.remove();
        console.log("[LoadFast] Removed textarea");
      }

      if (this.contentHolder && document.body?.contains(this.contentHolder)) {
        this.contentHolder.remove();
        console.log("[LoadFast] Removed content holder");
      }
    } catch (error) {
      console.error(
        "[LoadFast] Failed to cleanup clipboard fallback elements:",
        {
          error,
          errorMessage: error instanceof Error ? error.message : String(error),
          errorStack: error instanceof Error ? error.stack : undefined,
        }
      );
    } finally {
      this.textArea = null;
      this.contentHolder = null;
    }
  }
}
