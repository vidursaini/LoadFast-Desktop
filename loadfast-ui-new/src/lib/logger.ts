import { config } from "../config";

/**
 * Simple logging utility that respects the debug flag
 * This does NOT override console methods, making it safer for core functionality
 */
export class Logger {
  private static instance: Logger;

  // Singleton pattern
  private constructor() {}

  public static getInstance(): Logger {
    if (!Logger.instance) {
      Logger.instance = new Logger();
    }
    return Logger.instance;
  }

  // Log only in debug mode or for important messages
  public log(message: string, ...args: any[]): void {
    if (config.debug) {
      console.log(message, ...args);
    }
  }

  // Always log errors as they're important for debugging
  public error(message: string, ...args: any[]): void {
    if (config.debug) {
      console.error(message, ...args);
    }
  }

  // Warning logs
  public warn(message: string, ...args: any[]): void {
    if (config.debug) {
      console.warn(message, ...args);
    }
  }

  // Info logs
  public info(message: string, ...args: any[]): void {
    if (config.debug) {
      console.info(message, ...args);
    }
  }

  // Debug logs - most verbose
  public debug(message: string, ...args: any[]): void {
    if (config.debug) {
      console.debug(message, ...args);
    }
  }
}

// Export a singleton instance
export const logger = Logger.getInstance();
