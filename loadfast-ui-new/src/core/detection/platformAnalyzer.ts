export interface PlatformCapabilities {
  browser: {
    name: string;
    version: string;
    engine: string;
    supportsClipboard: boolean;
    supportsCustomEvents: boolean;
    supportsShadowDOM: boolean;
    supportsComposition: boolean;
  };
  os: {
    name: string;
    version: string;
    platform: string;
    mobile: boolean;
    touch: boolean;
  };
  features: {
    clipboard: {
      read: boolean;
      write: boolean;
      richText: boolean;
      events: boolean;
    };
    keyboard: {
      events: boolean;
      composition: boolean;
      layout: string;
    };
    dom: {
      mutation: boolean;
      selection: boolean;
      focus: boolean;
      contentEditable: boolean;
    };
  };
}

export class PlatformAnalyzer {
  private capabilities: PlatformCapabilities;

  constructor() {
    this.capabilities = this.analyze();
  }

  getCapabilities(): PlatformCapabilities {
    return { ...this.capabilities };
  }

  private analyze(): PlatformCapabilities {
    return {
      browser: this.analyzeBrowser(),
      os: this.analyzeOS(),
      features: this.analyzeFeatures(),
    };
  }

  private analyzeBrowser(): PlatformCapabilities["browser"] {
    const ua = navigator.userAgent;
    const browserData = {
      name: this.getBrowserName(ua),
      version: this.getBrowserVersion(ua),
      engine: this.getBrowserEngine(ua),
      supportsClipboard: this.hasClipboardSupport(),
      supportsCustomEvents: typeof CustomEvent === "function",
      supportsShadowDOM: !!HTMLElement.prototype.attachShadow,
      supportsComposition: "CompositionEvent" in window,
    };

    return browserData;
  }

  private analyzeOS(): PlatformCapabilities["os"] {
    const ua = navigator.userAgent;
    const platform = navigator.platform;

    return {
      name: this.getOSName(ua),
      version: this.getOSVersion(ua),
      platform: platform,
      mobile: this.isMobile(ua),
      touch: this.hasTouch(),
    };
  }

  private analyzeFeatures(): PlatformCapabilities["features"] {
    return {
      clipboard: {
        read: this.hasClipboardRead(),
        write: this.hasClipboardWrite(),
        richText: this.hasRichTextClipboard(),
        events: "ClipboardEvent" in window,
      },
      keyboard: {
        events: "KeyboardEvent" in window,
        composition: "CompositionEvent" in window,
        layout: navigator.language || "unknown",
      },
      dom: {
        mutation: typeof MutationObserver === "function",
        selection: typeof window.getSelection === "function",
        focus: "FocusEvent" in window,
        contentEditable: this.hasContentEditable(),
      },
    };
  }

  private getBrowserName(ua: string): string {
    if (ua.includes("Firefox/")) return "Firefox";
    if (ua.includes("Chrome/")) return "Chrome";
    if (ua.includes("Safari/") && !ua.includes("Chrome/")) return "Safari";
    if (ua.includes("Edge/") || ua.includes("Edg/")) return "Edge";
    if (ua.includes("OPR/") || ua.includes("Opera/")) return "Opera";
    return "Unknown";
  }

  private getBrowserVersion(ua: string): string {
    const browser = this.getBrowserName(ua);
    let match: RegExpMatchArray | null;

    switch (browser) {
      case "Firefox":
        match = ua.match(/Firefox\/(\d+\.\d+)/);
        break;
      case "Chrome":
        match = ua.match(/Chrome\/(\d+\.\d+)/);
        break;
      case "Safari":
        match = ua.match(/Version\/(\d+\.\d+)/);
        break;
      case "Edge":
        match = ua.match(/Edge?\/(\d+\.\d+)/);
        break;
      case "Opera":
        match = ua.match(/OPR\/(\d+\.\d+)/);
        break;
      default:
        return "0.0";
    }

    return match ? match[1] : "0.0";
  }

  private getBrowserEngine(ua: string): string {
    if (ua.includes("Gecko/")) return "Gecko";
    if (ua.includes("WebKit/")) return "WebKit";
    if (ua.includes("Trident/")) return "Trident";
    if (ua.includes("Blink/")) return "Blink";
    return "Unknown";
  }

  private getOSName(ua: string): string {
    if (ua.includes("Windows")) return "Windows";
    if (ua.includes("Mac OS X")) return "macOS";
    if (ua.includes("Linux")) return "Linux";
    if (ua.includes("Android")) return "Android";
    if (ua.includes("iOS")) return "iOS";
    return "Unknown";
  }

  private getOSVersion(ua: string): string {
    const os = this.getOSName(ua);
    let match: RegExpMatchArray | null;

    switch (os) {
      case "Windows":
        match = ua.match(/Windows NT (\d+\.\d+)/);
        break;
      case "macOS":
        match = ua.match(/Mac OS X (\d+[._]\d+)/);
        break;
      case "Android":
        match = ua.match(/Android (\d+\.\d+)/);
        break;
      case "iOS":
        match = ua.match(/OS (\d+_\d+)/);
        break;
      default:
        return "0.0";
    }

    return match ? match[1].replace("_", ".") : "0.0";
  }

  private isMobile(ua: string): boolean {
    return /Mobile|Android|iOS|iPhone|iPad|iPod|Windows Phone/i.test(ua);
  }

  private hasTouch(): boolean {
    return (
      "ontouchstart" in window ||
      navigator.maxTouchPoints > 0 ||
      (navigator as any).msMaxTouchPoints > 0
    );
  }

  private hasClipboardSupport(): boolean {
    return (
      !!navigator.clipboard ||
      (document.queryCommandSupported && document.queryCommandSupported("copy"))
    );
  }

  private hasClipboardRead(): boolean {
    return !!(
      navigator.clipboard && typeof navigator.clipboard.readText === "function"
    );
  }

  private hasClipboardWrite(): boolean {
    return !!(
      navigator.clipboard && typeof navigator.clipboard.writeText === "function"
    );
  }

  private hasRichTextClipboard(): boolean {
    return !!(
      navigator.clipboard && typeof navigator.clipboard.write === "function"
    );
  }

  private hasContentEditable(): boolean {
    const div = document.createElement("div");
    return typeof div.contentEditable !== "undefined";
  }
}
