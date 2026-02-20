"use client";

import * as React from "react";
import { useState, useEffect } from "react";
import { ArrowLeft, Save, RefreshCw, Info } from "lucide-react";
import { invoke } from "@tauri-apps/api/core";
import { Button } from "./ui/button";
import { useToast } from "./ui/use-toast";

interface LoadFastConfig {
  search_shortcut: string | null;
  toggle_key: string | null;
  backend: string | null;
}

interface SettingsProps {
  onBack: () => void;
}

// Shortcut options for the search bar
const SHORTCUT_OPTIONS = [
  { value: "CMD+SHIFT+L", label: "Command + Shift + L", description: "Default - LoadFast specific" },
  { value: "ALT+SPACE", label: "Option + Space", description: "May conflict with Spotlight/ChatGPT" },
  { value: "CTRL+SPACE", label: "Control + Space", description: "Alternative shortcut" },
  { value: "ALT+SHIFT+SPACE", label: "Option + Shift + Space", description: "Less common, fewer conflicts" },
  { value: "CTRL+SHIFT+L", label: "Control + Shift + L", description: "Cross-platform friendly" },
  { value: "ALT+L", label: "Option + L", description: "Quick access" },
  { value: "OFF", label: "Disabled", description: "Turn off the search shortcut" },
];

// Toggle key options
const TOGGLE_KEY_OPTIONS = [
  { value: "", label: "Default (ALT)", description: "Double-tap to toggle on/off" },
  { value: "CTRL", label: "Control", description: "Double-tap Control to toggle" },
  { value: "SHIFT", label: "Shift", description: "Double-tap Shift to toggle" },
  { value: "CMD", label: "Command", description: "Double-tap Command to toggle" },
  { value: "OFF", label: "Disabled", description: "No toggle key" },
];

export default function Settings({ onBack }: SettingsProps) {
  const [config, setConfig] = useState<LoadFastConfig>({
    search_shortcut: null,
    toggle_key: null,
    backend: null,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [hasChanges, setHasChanges] = useState(false);
  const [originalConfig, setOriginalConfig] = useState<LoadFastConfig | null>(null);
  const { toast } = useToast();

  useEffect(() => {
    loadConfig();
  }, []);

  const loadConfig = async () => {
    try {
      setIsLoading(true);
      const loadedConfig = await invoke<LoadFastConfig>("get_config");
      setConfig(loadedConfig);
      setOriginalConfig(loadedConfig);
    } catch (error) {
      console.error("Failed to load config:", error);
      toast({
        title: "Error",
        description: "Failed to load settings",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleShortcutChange = (value: string) => {
    setConfig((prev) => ({ ...prev, search_shortcut: value || null }));
    setHasChanges(true);
  };

  const handleToggleKeyChange = (value: string) => {
    setConfig((prev) => ({ ...prev, toggle_key: value || null }));
    setHasChanges(true);
  };

  const handleSave = async () => {
    try {
      setIsSaving(true);

      // Update search_shortcut
      if (config.search_shortcut !== originalConfig?.search_shortcut) {
        await invoke("update_config", {
          key: "search_shortcut",
          value: config.search_shortcut || "",
        });
      }

      // Update toggle_key
      if (config.toggle_key !== originalConfig?.toggle_key) {
        await invoke("update_config", {
          key: "toggle_key",
          value: config.toggle_key || "",
        });
      }

      setOriginalConfig(config);
      setHasChanges(false);

      toast({
        title: "Settings Saved",
        description: "You may need to restart LoadFast for changes to take effect.",
      });
    } catch (error) {
      console.error("Failed to save config:", error);
      toast({
        title: "Error",
        description: "Failed to save settings",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleRestart = async () => {
    try {
      toast({
        title: "Restarting...",
        description: "Restarting LoadFast daemon",
      });

      await invoke("restart_loadfast");

      toast({
        title: "Success",
        description: "LoadFast daemon restarted",
      });
    } catch (error) {
      console.error("Failed to restart:", error);
      toast({
        title: "Info",
        description: "Please manually restart LoadFast from the menu bar",
      });
    }
  };

  if (isLoading) {
    return (
      <div className="w-full h-screen bg-white dark:bg-gray-900 flex items-center justify-center">
        <div className="text-gray-500 dark:text-gray-400">Loading settings...</div>
      </div>
    );
  }

  return (
    <div className="w-full h-screen bg-white dark:bg-gray-900 flex flex-col">
      {/* Header */}
      <div className="p-4 border-b border-gray-200 dark:border-gray-700 flex items-center gap-3">
        <button
          onClick={onBack}
          className="p-2 hover:bg-gray-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
        >
          <ArrowLeft className="h-5 w-5 text-gray-600 dark:text-gray-300" />
        </button>
        <h1 className="text-xl font-semibold text-gray-900 dark:text-white">Settings</h1>
      </div>

      {/* Settings Content */}
      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl mx-auto space-y-8">
          {/* Search Shortcut Section */}
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-medium text-gray-900 dark:text-white">Search Shortcut</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                The keyboard shortcut to open the snippet search bar
              </p>
            </div>

            <div className="space-y-2">
              {SHORTCUT_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${
                    config.search_shortcut === option.value ||
                    (!config.search_shortcut && option.value === "CMD+SHIFT+L")
                      ? "border-blue-500 dark:border-blue-400 bg-blue-50 dark:bg-blue-900/30"
                      : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                  }`}
                >
                  <input
                    type="radio"
                    name="search_shortcut"
                    value={option.value}
                    checked={
                      config.search_shortcut === option.value ||
                      (!config.search_shortcut && option.value === "CMD+SHIFT+L")
                    }
                    onChange={(e) => handleShortcutChange(e.target.value)}
                    className="h-4 w-4 text-blue-600"
                  />
                  <div className="flex-1">
                    <div className="font-medium text-gray-900 dark:text-white">{option.label}</div>
                    <div className="text-sm text-gray-500 dark:text-gray-400">{option.description}</div>
                  </div>
                  {option.value !== "OFF" && (
                    <kbd className="px-2 py-1 bg-gray-100 dark:bg-gray-700 border border-gray-300 dark:border-gray-600 rounded text-sm font-mono text-gray-900 dark:text-gray-100">
                      {option.value.replace(/\+/g, " + ")}
                    </kbd>
                  )}
                </label>
              ))}
            </div>
          </div>

          {/* Toggle Key Section */}
          <div className="space-y-4">
            <div>
              <h2 className="text-lg font-medium text-gray-900 dark:text-white">Toggle Key</h2>
              <p className="text-sm text-gray-500 dark:text-gray-400 mt-1">
                Double-tap this key to enable/disable LoadFast
              </p>
            </div>

            <div className="space-y-2">
              {TOGGLE_KEY_OPTIONS.map((option) => (
                <label
                  key={option.value}
                  className={`flex items-center gap-3 p-3 border rounded-lg cursor-pointer transition-colors ${
                    config.toggle_key === option.value ||
                    (!config.toggle_key && option.value === "")
                      ? "border-blue-500 dark:border-blue-400 bg-blue-50 dark:bg-blue-900/30"
                      : "border-gray-200 dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800"
                  }`}
                >
                  <input
                    type="radio"
                    name="toggle_key"
                    value={option.value}
                    checked={
                      config.toggle_key === option.value ||
                      (!config.toggle_key && option.value === "")
                    }
                    onChange={(e) => handleToggleKeyChange(e.target.value)}
                    className="h-4 w-4 text-blue-600"
                  />
                  <div className="flex-1">
                    <div className="font-medium text-gray-900 dark:text-white">{option.label}</div>
                    <div className="text-sm text-gray-500 dark:text-gray-400">{option.description}</div>
                  </div>
                </label>
              ))}
            </div>
          </div>

          {/* Info Box */}
          <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4 flex gap-3">
            <Info className="h-5 w-5 text-blue-500 dark:text-blue-400 flex-shrink-0 mt-0.5" />
            <div className="text-sm text-blue-700 dark:text-blue-300">
              <p className="font-medium">Changes require restart</p>
              <p className="mt-1">
                After saving, click "Restart LoadFast" or manually restart the
                daemon from the menu bar for changes to take effect.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Footer with Save Button */}
      <div className="p-4 border-t border-gray-200 dark:border-gray-700 flex justify-between items-center">
        <Button
          variant="outline"
          onClick={handleRestart}
          className="flex items-center gap-2"
        >
          <RefreshCw className="h-4 w-4" />
          Restart LoadFast
        </Button>

        <Button
          onClick={handleSave}
          disabled={!hasChanges || isSaving}
          className={`flex items-center gap-2 ${
            hasChanges
              ? "bg-blue-500 text-white hover:bg-blue-600"
              : "bg-gray-300 dark:bg-gray-700 text-gray-500 dark:text-gray-400"
          }`}
        >
          <Save className="h-4 w-4" />
          {isSaving ? "Saving..." : "Save Changes"}
        </Button>
      </div>
    </div>
  );
}
