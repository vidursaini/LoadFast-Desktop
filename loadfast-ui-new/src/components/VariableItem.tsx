import { useState } from "react";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { Textarea } from "./ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import type { LoadFastVariable, VariableType, DateParams, ShellParams, ScriptParams, ChoiceParams, RandomParams, EchoParams } from "../types";
import {
  Calendar,
  Terminal,
  FileCode,
  Clipboard,
  List,
  Shuffle,
  Type,
  ChevronDown,
  ChevronRight,
  Trash2,
  ArrowUp,
  ArrowDown,
  Copy,
} from "lucide-react";

interface VariableItemProps {
  variable: LoadFastVariable;
  onUpdate: (variable: LoadFastVariable) => void;
  onDelete: () => void;
  onMoveUp?: () => void;
  onMoveDown?: () => void;
  onInsertPlaceholder?: (placeholder: string) => void;
}

const TYPE_ICONS: Record<VariableType, React.ReactNode> = {
  date: <Calendar className="h-4 w-4" />,
  shell: <Terminal className="h-4 w-4" />,
  script: <FileCode className="h-4 w-4" />,
  clipboard: <Clipboard className="h-4 w-4" />,
  choice: <List className="h-4 w-4" />,
  random: <Shuffle className="h-4 w-4" />,
  echo: <Type className="h-4 w-4" />,
};

const TYPE_LABELS: Record<VariableType, string> = {
  date: "Date",
  shell: "Shell",
  script: "Script",
  clipboard: "Clipboard",
  choice: "Choice",
  random: "Random",
  echo: "Echo",
};

// Common date format presets
const DATE_FORMAT_PRESETS = [
  { label: "YYYY-MM-DD", value: "%Y-%m-%d" },
  { label: "MM/DD/YYYY", value: "%m/%d/%Y" },
  { label: "DD/MM/YYYY", value: "%d/%m/%Y" },
  { label: "Month Day, Year", value: "%B %d, %Y" },
  { label: "Day Month Year", value: "%d %B %Y" },
  { label: "HH:MM", value: "%H:%M" },
  { label: "HH:MM:SS", value: "%H:%M:%S" },
  { label: "Full DateTime", value: "%Y-%m-%d %H:%M:%S" },
  { label: "ISO 8601", value: "%Y-%m-%dT%H:%M:%S" },
];

export function VariableItem({
  variable,
  onUpdate,
  onDelete,
  onMoveUp,
  onMoveDown,
  onInsertPlaceholder,
}: VariableItemProps) {
  const [isExpanded, setIsExpanded] = useState(true);

  const handleNameChange = (name: string) => {
    onUpdate({ ...variable, name: name.replace(/\s+/g, "_") });
  };

  const handleParamsChange = (params: LoadFastVariable["params"]) => {
    onUpdate({ ...variable, params });
  };

  const handleCopyPlaceholder = () => {
    const placeholder = `{{${variable.name}}}`;
    navigator.clipboard.writeText(placeholder);
    if (onInsertPlaceholder) {
      onInsertPlaceholder(placeholder);
    }
  };

  const getPreviewText = (): string => {
    switch (variable.type) {
      case "date": {
        const params = variable.params as DateParams;
        return params?.format || "%Y-%m-%d";
      }
      case "shell": {
        const params = variable.params as ShellParams;
        return params?.cmd ? `$ ${params.cmd.substring(0, 30)}...` : "No command";
      }
      case "script": {
        const params = variable.params as ScriptParams;
        return params?.args?.length ? params.args.join(" ").substring(0, 30) : "No args";
      }
      case "clipboard":
        return "Clipboard content";
      case "choice": {
        const params = variable.params as ChoiceParams;
        const values = params?.values || [];
        return `${values.length} option${values.length !== 1 ? "s" : ""}`;
      }
      case "random": {
        const params = variable.params as RandomParams;
        const choices = params?.choices || [];
        return `${choices.length} choice${choices.length !== 1 ? "s" : ""}`;
      }
      case "echo": {
        const params = variable.params as EchoParams;
        return params?.echo?.substring(0, 30) || "Empty";
      }
      default:
        return "";
    }
  };

  return (
    <div className="border rounded-lg overflow-hidden bg-background">
      <div
        className="flex items-center gap-2 p-2 bg-muted/30 cursor-pointer hover:bg-muted/50"
        onClick={() => setIsExpanded(!isExpanded)}
      >
        {isExpanded ? (
          <ChevronDown className="h-4 w-4 text-muted-foreground" />
        ) : (
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        )}
        <span className="text-primary">{TYPE_ICONS[variable.type]}</span>
        <span className="font-mono text-sm font-medium">{`{{${variable.name}}}`}</span>
        <span className="text-xs text-muted-foreground">
          {TYPE_LABELS[variable.type]}
        </span>
        <span className="text-xs text-muted-foreground ml-auto mr-2 truncate max-w-[150px]">
          {getPreviewText()}
        </span>
        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6"
            onClick={handleCopyPlaceholder}
            title="Copy placeholder"
          >
            <Copy className="h-3 w-3" />
          </Button>
          {onMoveUp && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={onMoveUp}
              title="Move up"
            >
              <ArrowUp className="h-3 w-3" />
            </Button>
          )}
          {onMoveDown && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              onClick={onMoveDown}
              title="Move down"
            >
              <ArrowDown className="h-3 w-3" />
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-destructive hover:text-destructive"
            onClick={onDelete}
            title="Delete variable"
          >
            <Trash2 className="h-3 w-3" />
          </Button>
        </div>
      </div>

      {isExpanded && (
        <div className="p-3 space-y-3 border-t">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor={`var-name-${variable.name}`} className="text-xs">
                Variable Name
              </Label>
              <Input
                id={`var-name-${variable.name}`}
                value={variable.name}
                onChange={(e) => handleNameChange(e.target.value)}
                className="h-8 text-sm font-mono"
                placeholder="variable_name"
              />
            </div>
            <div>
              <Label className="text-xs">Placeholder</Label>
              <div className="h-8 px-3 flex items-center bg-muted rounded-md text-sm font-mono text-muted-foreground">
                {`{{${variable.name}}}`}
              </div>
            </div>
          </div>

          {/* Type-specific parameter editors */}
          {variable.type === "date" && (
            <DateParamsEditor
              params={variable.params as DateParams}
              onChange={handleParamsChange}
            />
          )}
          {variable.type === "shell" && (
            <ShellParamsEditor
              params={variable.params as ShellParams}
              onChange={handleParamsChange}
            />
          )}
          {variable.type === "script" && (
            <ScriptParamsEditor
              params={variable.params as ScriptParams}
              onChange={handleParamsChange}
            />
          )}
          {variable.type === "choice" && (
            <ChoiceParamsEditor
              params={variable.params as ChoiceParams}
              onChange={handleParamsChange}
            />
          )}
          {variable.type === "random" && (
            <RandomParamsEditor
              params={variable.params as RandomParams}
              onChange={handleParamsChange}
            />
          )}
          {variable.type === "echo" && (
            <EchoParamsEditor
              params={variable.params as EchoParams}
              onChange={handleParamsChange}
            />
          )}
          {variable.type === "clipboard" && (
            <div className="text-sm text-muted-foreground">
              This variable will insert the current clipboard content when the snippet is expanded.
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// Date params editor
function DateParamsEditor({
  params,
  onChange,
}: {
  params?: DateParams;
  onChange: (params: DateParams) => void;
}) {
  const currentFormat = params?.format || "%Y-%m-%d";
  const isPreset = DATE_FORMAT_PRESETS.some((p) => p.value === currentFormat);

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Format Preset</Label>
        <Select
          value={isPreset ? currentFormat : "custom"}
          onValueChange={(value) => {
            if (value !== "custom") {
              onChange({ ...params, format: value });
            }
          }}
        >
          <SelectTrigger className="h-8">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {DATE_FORMAT_PRESETS.map((preset) => (
              <SelectItem key={preset.value} value={preset.value}>
                {preset.label}
              </SelectItem>
            ))}
            <SelectItem value="custom">Custom</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div>
        <Label className="text-xs">Format String (strftime)</Label>
        <Input
          value={currentFormat}
          onChange={(e) => onChange({ ...params, format: e.target.value })}
          className="h-8 text-sm font-mono"
          placeholder="%Y-%m-%d"
        />
        <p className="text-xs text-muted-foreground mt-1">
          %Y=year, %m=month, %d=day, %H=hour, %M=minute, %S=second
        </p>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">Offset (seconds)</Label>
          <Input
            type="number"
            value={params?.offset || 0}
            onChange={(e) =>
              onChange({ ...params, offset: parseInt(e.target.value) || 0 })
            }
            className="h-8 text-sm"
            placeholder="0"
          />
          <p className="text-xs text-muted-foreground mt-1">
            86400 = +1 day, -86400 = -1 day
          </p>
        </div>
        <div>
          <Label className="text-xs">Timezone</Label>
          <Input
            value={params?.tz || ""}
            onChange={(e) => onChange({ ...params, tz: e.target.value })}
            className="h-8 text-sm"
            placeholder="America/New_York"
          />
        </div>
      </div>
    </div>
  );
}

// Shell params editor
function ShellParamsEditor({
  params,
  onChange,
}: {
  params?: ShellParams;
  onChange: (params: ShellParams) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Command</Label>
        <Textarea
          value={params?.cmd || ""}
          onChange={(e) => onChange({ ...params, cmd: e.target.value })}
          className="text-sm font-mono min-h-[60px]"
          placeholder="echo 'Hello World'"
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <Label className="text-xs">Shell</Label>
          <Select
            value={params?.shell || "bash"}
            onValueChange={(value) =>
              onChange({ ...params, shell: value as ShellParams["shell"] })
            }
          >
            <SelectTrigger className="h-8">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="bash">Bash</SelectItem>
              <SelectItem value="zsh">Zsh</SelectItem>
              <SelectItem value="sh">Sh</SelectItem>
              <SelectItem value="powershell">PowerShell</SelectItem>
              <SelectItem value="cmd">CMD (Windows)</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-end gap-2">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={params?.trim !== false}
              onChange={(e) => onChange({ ...params, trim: e.target.checked })}
              className="rounded"
            />
            Trim whitespace
          </label>
        </div>
      </div>
    </div>
  );
}

// Script params editor
function ScriptParamsEditor({
  params,
  onChange,
}: {
  params?: ScriptParams;
  onChange: (params: ScriptParams) => void;
}) {
  const argsString = (params?.args || []).join(" ");

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Command and Arguments</Label>
        <Input
          value={argsString}
          onChange={(e) => {
            const args = e.target.value.split(" ").filter(Boolean);
            onChange({ ...params, args });
          }}
          className="h-8 text-sm font-mono"
          placeholder="python script.py arg1 arg2"
        />
        <p className="text-xs text-muted-foreground mt-1">
          Use %CONFIG% for config directory path
        </p>
      </div>
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={params?.trim !== false}
            onChange={(e) => onChange({ ...params, trim: e.target.checked })}
            className="rounded"
          />
          Trim whitespace
        </label>
      </div>
    </div>
  );
}

// Choice params editor
function ChoiceParamsEditor({
  params,
  onChange,
}: {
  params?: ChoiceParams;
  onChange: (params: ChoiceParams) => void;
}) {
  const values = (params?.values || []) as string[];
  const valuesString = values.join("\n");

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Options (one per line)</Label>
        <Textarea
          value={valuesString}
          onChange={(e) => {
            const newValues = e.target.value.split("\n").filter(Boolean);
            onChange({ ...params, values: newValues });
          }}
          className="text-sm min-h-[80px]"
          placeholder="Option 1&#10;Option 2&#10;Option 3"
        />
        <p className="text-xs text-muted-foreground mt-1">
          User will see a selection dialog with these options
        </p>
      </div>
    </div>
  );
}

// Random params editor
function RandomParamsEditor({
  params,
  onChange,
}: {
  params?: RandomParams;
  onChange: (params: RandomParams) => void;
}) {
  const choices = params?.choices || [];
  const choicesString = choices.join("\n");

  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Choices (one per line)</Label>
        <Textarea
          value={choicesString}
          onChange={(e) => {
            const newChoices = e.target.value.split("\n").filter(Boolean);
            onChange({ ...params, choices: newChoices });
          }}
          className="text-sm min-h-[80px]"
          placeholder="Choice 1&#10;Choice 2&#10;Choice 3"
        />
        <p className="text-xs text-muted-foreground mt-1">
          One of these will be randomly selected each time
        </p>
      </div>
    </div>
  );
}

// Echo params editor
function EchoParamsEditor({
  params,
  onChange,
}: {
  params?: EchoParams;
  onChange: (params: EchoParams) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <Label className="text-xs">Fixed Value</Label>
        <Input
          value={params?.echo || ""}
          onChange={(e) => onChange({ ...params, echo: e.target.value })}
          className="h-8 text-sm"
          placeholder="Enter fixed text"
        />
        <p className="text-xs text-muted-foreground mt-1">
          This exact text will be inserted every time
        </p>
      </div>
    </div>
  );
}
