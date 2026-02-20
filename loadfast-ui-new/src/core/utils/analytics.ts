export interface InsertionAnalytics {
  handler: string;
  site: string;
  success: boolean;
  method: string;
  errorType?: string;
  timestamp: number;
}

export class AnalyticsTracker {
  private static instance: AnalyticsTracker;
  private buffer: InsertionAnalytics[] = [];

  public static getInstance(): AnalyticsTracker {
    if (!this.instance) {
      this.instance = new AnalyticsTracker();
    }
    return this.instance;
  }

  public trackInsertion(data: Omit<InsertionAnalytics, "timestamp">) {
    const analytics = {
      ...data,
      timestamp: Date.now(),
    };

    this.buffer.push(analytics);
    this.maybeFlush();

    // Log error details for debugging
    if (!data.success) {
      console.error(`[LoadFast] Insertion failed:`, {
        handler: data.handler,
        site: data.site,
        error: data.errorType,
      });
    }
  }

  private async maybeFlush() {
    if (this.buffer.length >= 10) {
      await this.flush();
    }
  }

  private async flush() {
    if (this.buffer.length === 0) return;

    try {
      // Store analytics in chrome.storage for now
      // In production, you might want to send this to a server
      const existing = await chrome.storage.local.get("insertionAnalytics");
      const analytics = existing.insertionAnalytics || [];

      await chrome.storage.local.set({
        insertionAnalytics: [...analytics, ...this.buffer],
      });

      this.buffer = [];
    } catch (error) {
      console.error("[LoadFast] Failed to flush analytics:", error);
    }
  }
}
