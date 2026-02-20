export interface DOMNode {
  element: HTMLElement;
  depth: number;
  path: string;
}

export class DOMTraversal {
  /**
   * Finds the nearest editable element by traversing up the DOM tree
   */
  static findNearestEditable(element: HTMLElement): HTMLElement | null {
    let current: HTMLElement | null = element;
    while (current && current !== document.body) {
      if (
        current.isContentEditable ||
        current instanceof HTMLInputElement ||
        current instanceof HTMLTextAreaElement ||
        current.getAttribute("role") === "textbox" ||
        current.getAttribute("contenteditable") === "true"
      ) {
        return current;
      }
      current = current.parentElement;
    }
    return null;
  }

  /**
   * Gets the DOM path to an element
   */
  static getElementPath(element: HTMLElement): string {
    const path: string[] = [];
    let current: HTMLElement | null = element;

    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase();

      if (current.id) {
        selector += `#${current.id}`;
      } else if (current.className) {
        selector += `.${current.className.split(" ").join(".")}`;
      }

      // Add position if there are siblings
      const siblings = current.parentElement?.children;
      if (siblings && siblings.length > 1) {
        const index = Array.from(siblings).indexOf(current) + 1;
        selector += `:nth-child(${index})`;
      }

      path.unshift(selector);
      current = current.parentElement;
    }

    return path.join(" > ");
  }

  /**
   * Finds all editable elements within a container
   */
  static findEditableElements(
    container: HTMLElement = document.body
  ): HTMLElement[] {
    const editables: HTMLElement[] = [];
    const walker = document.createTreeWalker(
      container,
      NodeFilter.SHOW_ELEMENT,
      {
        acceptNode: (node: Node) => {
          if (!(node instanceof HTMLElement)) return NodeFilter.FILTER_SKIP;

          if (
            node.isContentEditable ||
            node instanceof HTMLInputElement ||
            node instanceof HTMLTextAreaElement ||
            node.getAttribute("role") === "textbox" ||
            node.getAttribute("contenteditable") === "true"
          ) {
            return NodeFilter.FILTER_ACCEPT;
          }
          return NodeFilter.FILTER_SKIP;
        },
      }
    );

    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (node instanceof HTMLElement) {
        editables.push(node);
      }
    }

    return editables;
  }

  /**
   * Gets the depth of an element in the DOM tree
   */
  static getElementDepth(element: HTMLElement): number {
    let depth = 0;
    let current: HTMLElement | null = element;

    while (current && current !== document.body) {
      depth++;
      current = current.parentElement;
    }

    return depth;
  }

  /**
   * Finds elements matching a specific selector within a shadow DOM
   */
  static queryShadowDOM(root: HTMLElement, selector: string): HTMLElement[] {
    const results: HTMLElement[] = [];

    // Check if element has shadow root
    if (root.shadowRoot) {
      const shadowElements = Array.from(
        root.shadowRoot.querySelectorAll(selector)
      ) as HTMLElement[];
      results.push(...shadowElements);
    }

    // Recursively check child elements with shadow roots
    const children = Array.from(root.children) as HTMLElement[];
    children.forEach((child) => {
      results.push(...this.queryShadowDOM(child, selector));
    });

    return results;
  }

  /**
   * Gets all parent elements up to the root
   */
  static getAncestors(element: HTMLElement): HTMLElement[] {
    const ancestors: HTMLElement[] = [];
    let current: HTMLElement | null = element.parentElement;

    while (current && current !== document.body) {
      ancestors.push(current);
      current = current.parentElement;
    }

    if (document.body) {
      ancestors.push(document.body);
    }

    return ancestors;
  }

  /**
   * Finds the common ancestor of two elements
   */
  static findCommonAncestor(
    element1: HTMLElement,
    element2: HTMLElement
  ): HTMLElement | null {
    const ancestors1 = this.getAncestors(element1);
    const ancestors2 = this.getAncestors(element2);

    for (const ancestor of ancestors1) {
      if (ancestors2.includes(ancestor)) {
        return ancestor;
      }
    }

    return document.body;
  }

  /**
   * Gets all focusable elements within a container
   */
  static getFocusableElements(
    container: HTMLElement = document.body
  ): HTMLElement[] {
    const focusables = Array.from(
      container.querySelectorAll(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      )
    ) as HTMLElement[];

    return focusables.filter((el) => {
      const style = window.getComputedStyle(el);
      return (
        style.display !== "none" &&
        style.visibility !== "hidden" &&
        !el.hasAttribute("disabled")
      );
    });
  }

  /**
   * Checks if an element is visible in the viewport
   */
  static isElementVisible(element: HTMLElement): boolean {
    const rect = element.getBoundingClientRect();
    return (
      rect.top >= 0 &&
      rect.left >= 0 &&
      rect.bottom <=
        (window.innerHeight || document.documentElement.clientHeight) &&
      rect.right <= (window.innerWidth || document.documentElement.clientWidth)
    );
  }
}
