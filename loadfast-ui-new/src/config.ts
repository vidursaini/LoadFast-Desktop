// You can toggle this during development
export const isDevelopment = process.env.NODE_ENV === "development";

// Debug mode for logging - true in development, false in production
export const isDebug = process.env.NODE_ENV !== "production";

// LoadFast runs fully offline. There is no server URL anymore.
export const config = {
  debug: isDebug,
};
