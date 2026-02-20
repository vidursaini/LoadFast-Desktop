export interface KeyboardEventOptions extends KeyboardEventInit {
  key: string;
  code?: string;
  location?: number;
  repeat?: boolean;
}

export interface MouseEventOptions extends MouseEventInit {
  clientX?: number;
  clientY?: number;
  button?: number;
  buttons?: number;
}

export interface TouchEventOptions extends TouchEventInit {
  touches?: Touch[];
  targetTouches?: Touch[];
  changedTouches?: Touch[];
}

export class EventSimulator {
  /**
   * Simulates a keyboard event sequence (keydown, keypress, input, keyup)
   */
  static simulateKeyboardSequence(
    element: HTMLElement,
    options: KeyboardEventOptions
  ): boolean {
    const events = [
      new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
      new KeyboardEvent("keypress", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
      new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        data: options.key,
        inputType: "insertText",
      }),
      new InputEvent("input", {
        bubbles: true,
        cancelable: false,
        data: options.key,
        inputType: "insertText",
      }),
      new KeyboardEvent("keyup", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
    ];

    return events.every((event) => element.dispatchEvent(event));
  }

  /**
   * Simulates a mouse event sequence
   */
  static simulateMouseSequence(
    element: HTMLElement,
    type: "click" | "dblclick" | "contextmenu",
    options: MouseEventOptions = {}
  ): boolean {
    const events: MouseEvent[] = [];

    switch (type) {
      case "click":
        events.push(
          new MouseEvent("mousedown", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("mouseup", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            ...options,
          })
        );
        break;

      case "dblclick":
        events.push(
          new MouseEvent("mousedown", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("mouseup", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("mousedown", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("mouseup", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            ...options,
          }),
          new MouseEvent("dblclick", {
            bubbles: true,
            cancelable: true,
            ...options,
          })
        );
        break;

      case "contextmenu":
        events.push(
          new MouseEvent("mousedown", {
            bubbles: true,
            cancelable: true,
            button: 2,
            ...options,
          }),
          new MouseEvent("mouseup", {
            bubbles: true,
            cancelable: true,
            button: 2,
            ...options,
          }),
          new MouseEvent("contextmenu", {
            bubbles: true,
            cancelable: true,
            ...options,
          })
        );
        break;
    }

    return events.every((event) => element.dispatchEvent(event));
  }

  /**
   * Simulates a touch event sequence
   */
  static simulateTouchSequence(
    element: HTMLElement,
    type: "tap" | "doubletap" | "longtap",
    options: TouchEventOptions = {}
  ): Promise<boolean> {
    return new Promise((resolve) => {
      const touch = new Touch({
        identifier: Date.now(),
        target: element,
        clientX: 0,
        clientY: 0,
        ...options,
      });

      const events = [
        new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
          touches: [touch],
          targetTouches: [touch],
          changedTouches: [touch],
          ...options,
        }),
      ];

      switch (type) {
        case "tap":
          setTimeout(() => {
            events.push(
              new TouchEvent("touchend", {
                bubbles: true,
                cancelable: true,
                touches: [],
                targetTouches: [],
                changedTouches: [touch],
                ...options,
              })
            );
            resolve(events.every((event) => element.dispatchEvent(event)));
          }, 50);
          break;

        case "doubletap":
          setTimeout(() => {
            events.push(
              new TouchEvent("touchend", {
                bubbles: true,
                cancelable: true,
                touches: [],
                targetTouches: [],
                changedTouches: [touch],
                ...options,
              })
            );
            setTimeout(() => {
              events.push(
                new TouchEvent("touchstart", {
                  bubbles: true,
                  cancelable: true,
                  touches: [touch],
                  targetTouches: [touch],
                  changedTouches: [touch],
                  ...options,
                }),
                new TouchEvent("touchend", {
                  bubbles: true,
                  cancelable: true,
                  touches: [],
                  targetTouches: [],
                  changedTouches: [touch],
                  ...options,
                })
              );
              resolve(events.every((event) => element.dispatchEvent(event)));
            }, 100);
          }, 50);
          break;

        case "longtap":
          setTimeout(() => {
            events.push(
              new TouchEvent("touchend", {
                bubbles: true,
                cancelable: true,
                touches: [],
                targetTouches: [],
                changedTouches: [touch],
                ...options,
              })
            );
            resolve(events.every((event) => element.dispatchEvent(event)));
          }, 500);
          break;
      }
    });
  }

  /**
   * Simulates a focus event sequence
   */
  static simulateFocusSequence(element: HTMLElement): boolean {
    const events = [
      new FocusEvent("focusin", { bubbles: true, cancelable: true }),
      new FocusEvent("focus", { bubbles: false, cancelable: false }),
    ];

    return events.every((event) => element.dispatchEvent(event));
  }

  /**
   * Simulates a blur event sequence
   */
  static simulateBlurSequence(element: HTMLElement): boolean {
    const events = [
      new FocusEvent("blur", { bubbles: false, cancelable: false }),
      new FocusEvent("focusout", { bubbles: true, cancelable: true }),
    ];

    return events.every((event) => element.dispatchEvent(event));
  }

  /**
   * Simulates a drag event sequence
   */
  static simulateDragSequence(
    element: HTMLElement,
    target: HTMLElement,
    options: MouseEventOptions = {}
  ): boolean {
    const events = [
      new MouseEvent("mousedown", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
      new DragEvent("dragstart", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
      new DragEvent("drag", { bubbles: true, cancelable: true, ...options }),
      new DragEvent("dragenter", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
      new DragEvent("dragover", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
      new DragEvent("drop", { bubbles: true, cancelable: true, ...options }),
      new DragEvent("dragend", { bubbles: true, cancelable: true, ...options }),
      new MouseEvent("mouseup", {
        bubbles: true,
        cancelable: true,
        ...options,
      }),
    ];

    return events.every((event, index) => {
      if (index >= 3 && index <= 5) {
        return target.dispatchEvent(event);
      }
      return element.dispatchEvent(event);
    });
  }

  /**
   * Simulates a composition event sequence
   */
  static simulateCompositionSequence(
    element: HTMLElement,
    text: string
  ): boolean {
    const events = [
      new CompositionEvent("compositionstart", {
        bubbles: true,
        cancelable: true,
        data: "",
      }),
      new CompositionEvent("compositionupdate", {
        bubbles: true,
        cancelable: true,
        data: text,
      }),
      new CompositionEvent("compositionend", {
        bubbles: true,
        cancelable: true,
        data: text,
      }),
    ];

    return events.every((event) => element.dispatchEvent(event));
  }

  /**
   * Simulates a clipboard event sequence
   */
  static simulateClipboardSequence(
    element: HTMLElement,
    type: "copy" | "cut" | "paste",
    data: string
  ): boolean {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", data);

    const events = [
      new ClipboardEvent(type, {
        bubbles: true,
        cancelable: true,
        clipboardData,
      }),
    ];

    return events.every((event) => element.dispatchEvent(event));
  }

  /**
   * Simulates a wheel event
   */
  static simulateWheelEvent(
    element: HTMLElement,
    deltaX: number,
    deltaY: number
  ): boolean {
    const event = new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaX,
      deltaY,
    });

    return element.dispatchEvent(event);
  }
}
