// You can toggle this during development
export const isDevelopment = process.env.NODE_ENV === "development";

// Debug mode for logging - true in development, false in production
export const isDebug = process.env.NODE_ENV !== "production";

export const config = {
  // Always use production URL for Tauri app
  baseUrl: "https://loadfast.store",
  allowedOrigins: isDevelopment
    ? ["http://localhost:3000"]
    : ["https://loadfast.store"],
  debug: isDebug,
  auth: {
    extensionEndpoint: "/api/auth/extension",
    refreshInterval: 30 * 60 * 1000, // 30 minutes in milliseconds
  },
};
