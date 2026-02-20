import { logger } from "./logger";

/**
 * This file provides utility functions to integrate the logger
 * without modifying or overriding any console methods.
 *
 * This approach is much safer as it doesn't affect existing code.
 */

// Export debug log utility functions
export const debugLog = (message: string, ...args: any[]): void => {
  logger.log(message, ...args);
};

export const debugError = (message: string, ...args: any[]): void => {
  logger.error(message, ...args);
};

export const debugWarn = (message: string, ...args: any[]): void => {
  logger.warn(message, ...args);
};

export const debugInfo = (message: string, ...args: any[]): void => {
  logger.info(message, ...args);
};

export const debugDebug = (message: string, ...args: any[]): void => {
  logger.debug(message, ...args);
};

// No-op function to replace the previous implementation
export function integrateLogger(): void {
  // Does nothing - simply exists to maintain compatibility
  return;
}
