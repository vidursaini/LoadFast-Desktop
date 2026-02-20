import type { LoadFastVariable } from "../types";

/**
 * Predefined variable templates for common use cases.
 * These can be quickly added to snippets via the UI.
 */
export const VARIABLE_TEMPLATES: Record<string, LoadFastVariable> = {
  // Date templates
  today: {
    name: "date",
    type: "date",
    params: { format: "%Y-%m-%d" },
  },
  todayUS: {
    name: "date",
    type: "date",
    params: { format: "%m/%d/%Y" },
  },
  todayEU: {
    name: "date",
    type: "date",
    params: { format: "%d/%m/%Y" },
  },
  todayLong: {
    name: "date",
    type: "date",
    params: { format: "%B %d, %Y" },
  },
  now: {
    name: "time",
    type: "date",
    params: { format: "%H:%M" },
  },
  nowWithSeconds: {
    name: "time",
    type: "date",
    params: { format: "%H:%M:%S" },
  },
  datetime: {
    name: "datetime",
    type: "date",
    params: { format: "%Y-%m-%d %H:%M:%S" },
  },
  iso8601: {
    name: "datetime",
    type: "date",
    params: { format: "%Y-%m-%dT%H:%M:%S" },
  },
  tomorrow: {
    name: "tomorrow",
    type: "date",
    params: { format: "%Y-%m-%d", offset: 86400 },
  },
  yesterday: {
    name: "yesterday",
    type: "date",
    params: { format: "%Y-%m-%d", offset: -86400 },
  },
  nextWeek: {
    name: "nextweek",
    type: "date",
    params: { format: "%Y-%m-%d", offset: 604800 },
  },
  dayOfWeek: {
    name: "day",
    type: "date",
    params: { format: "%A" },
  },
  monthName: {
    name: "month",
    type: "date",
    params: { format: "%B" },
  },
  year: {
    name: "year",
    type: "date",
    params: { format: "%Y" },
  },

  // Utility templates
  clipboard: {
    name: "clipboard",
    type: "clipboard",
    params: {},
  },

  // Shell command templates (macOS/Linux)
  uuid: {
    name: "uuid",
    type: "shell",
    params: { cmd: "uuidgen", trim: true },
  },
  username: {
    name: "username",
    type: "shell",
    params: { cmd: "whoami", trim: true },
  },
  hostname: {
    name: "hostname",
    type: "shell",
    params: { cmd: "hostname", trim: true },
  },
  pwd: {
    name: "pwd",
    type: "shell",
    params: { cmd: "pwd", trim: true },
  },
  randomNumber: {
    name: "random",
    type: "shell",
    params: { cmd: "echo $RANDOM", trim: true },
  },
};

/**
 * Grouped templates for UI display
 */
export const TEMPLATE_GROUPS = [
  {
    label: "Date & Time",
    templates: [
      { key: "today", label: "Today (YYYY-MM-DD)" },
      { key: "todayUS", label: "Today (MM/DD/YYYY)" },
      { key: "todayEU", label: "Today (DD/MM/YYYY)" },
      { key: "todayLong", label: "Today (Month Day, Year)" },
      { key: "now", label: "Current Time (HH:MM)" },
      { key: "datetime", label: "Full DateTime" },
      { key: "tomorrow", label: "Tomorrow" },
      { key: "yesterday", label: "Yesterday" },
      { key: "dayOfWeek", label: "Day of Week" },
    ],
  },
  {
    label: "Clipboard",
    templates: [
      { key: "clipboard", label: "Clipboard Content" },
    ],
  },
  {
    label: "System (macOS/Linux)",
    templates: [
      { key: "uuid", label: "Random UUID" },
      { key: "username", label: "Current Username" },
      { key: "hostname", label: "Hostname" },
      { key: "pwd", label: "Working Directory" },
    ],
  },
];

/**
 * Get a variable template by key
 */
export function getVariableTemplate(key: string): LoadFastVariable | undefined {
  return VARIABLE_TEMPLATES[key];
}

/**
 * Create a unique variable from a template
 * Appends a number suffix if the name already exists
 */
export function createVariableFromTemplate(
  templateKey: string,
  existingNames: string[]
): LoadFastVariable | undefined {
  const template = VARIABLE_TEMPLATES[templateKey];
  if (!template) return undefined;

  let name = template.name;
  let counter = 1;

  while (existingNames.includes(name)) {
    name = `${template.name}${counter}`;
    counter++;
  }

  return {
    ...template,
    name,
  };
}
