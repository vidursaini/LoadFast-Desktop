// Variable types supported by LoadFast extensions
export type VariableType = 'date' | 'shell' | 'script' | 'clipboard' | 'choice' | 'random' | 'echo';

// Date extension parameters
export interface DateParams {
  format?: string;      // strftime format string, e.g., "%Y-%m-%d"
  offset?: number;      // seconds to add/subtract
  locale?: string;      // locale string, e.g., "en-US"
  tz?: string;          // timezone, e.g., "America/New_York"
}

// Shell extension parameters
export interface ShellParams {
  cmd: string;          // shell command to execute
  shell?: 'bash' | 'zsh' | 'sh' | 'powershell' | 'pwsh' | 'cmd' | 'nu';
  trim?: boolean;       // trim whitespace from output (default: true)
  debug?: boolean;      // log debug info
}

// Script extension parameters
export interface ScriptParams {
  args: string[];       // command and arguments, e.g., ["python", "script.py"]
  trim?: boolean;       // trim whitespace from output (default: true)
  debug?: boolean;      // log debug info
}

// Choice extension parameters
export interface ChoiceParams {
  values: string[] | { id: string; label: string }[];
}

// Random extension parameters
export interface RandomParams {
  choices: string[];
}

// Echo extension parameters (fixed value)
export interface EchoParams {
  echo: string;
}

// Union of all parameter types
export type VariableParams = DateParams | ShellParams | ScriptParams | ChoiceParams | RandomParams | EchoParams | Record<string, unknown>;

// LoadFast variable definition
export interface LoadFastVariable {
  name: string;
  type: VariableType;
  params?: VariableParams;
}

// Main Snippet interface
export interface Snippet {
  id: string;
  trigger: string;
  label: string;
  content: string;
  category: string;
  type: "text" | "code" | "template" | "message";
  isFavorite: boolean;
  vars?: LoadFastVariable[];
}

// Category interface
export interface Category {
  id: string;
  _id?: string;
  userId?: string;
  name: string;
  icon: string;
  color: string;
  order: number;
  createdAt?: string;
  updatedAt?: string;
}

// Available icons for categories (Lucide icon names)
export const AVAILABLE_ICONS: string[];

// Available colors for categories
export const AVAILABLE_COLORS: { name: string; value: string }[];
