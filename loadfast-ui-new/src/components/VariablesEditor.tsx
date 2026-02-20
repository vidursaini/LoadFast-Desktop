import { useState } from "react";
import { Button } from "./ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { VariableItem } from "./VariableItem";
import type { LoadFastVariable, VariableType } from "../types";
import { Plus, ChevronDown, ChevronRight } from "lucide-react";

interface VariablesEditorProps {
  variables: LoadFastVariable[];
  onChange: (variables: LoadFastVariable[]) => void;
  onInsertPlaceholder?: (placeholder: string) => void;
}

const VARIABLE_TYPES: { value: VariableType; label: string; description: string }[] = [
  { value: "date", label: "Date", description: "Insert dynamic date/time" },
  { value: "shell", label: "Shell", description: "Run shell command" },
  { value: "script", label: "Script", description: "Run external script" },
  { value: "clipboard", label: "Clipboard", description: "Insert clipboard content" },
  { value: "choice", label: "Choice", description: "Show selection dialog" },
  { value: "random", label: "Random", description: "Random text selection" },
  { value: "echo", label: "Echo", description: "Fixed value" },
];

export function VariablesEditor({
  variables,
  onChange,
  onInsertPlaceholder,
}: VariablesEditorProps) {
  const [isExpanded, setIsExpanded] = useState(variables.length > 0);
  const [selectedType, setSelectedType] = useState<VariableType>("date");

  const handleAddVariable = () => {
    const baseName = selectedType;
    let name = baseName;
    let counter = 1;

    // Generate unique name
    while (variables.some((v) => v.name === name)) {
      name = `${baseName}${counter}`;
      counter++;
    }

    const newVariable: LoadFastVariable = {
      name,
      type: selectedType,
      params: getDefaultParams(selectedType),
    };

    onChange([...variables, newVariable]);

    // Insert placeholder into content
    if (onInsertPlaceholder) {
      onInsertPlaceholder(`{{${name}}}`);
    }
  };

  const handleUpdateVariable = (index: number, updated: LoadFastVariable) => {
    const newVariables = [...variables];
    newVariables[index] = updated;
    onChange(newVariables);
  };

  const handleDeleteVariable = (index: number) => {
    const newVariables = variables.filter((_, i) => i !== index);
    onChange(newVariables);
  };

  const handleMoveVariable = (index: number, direction: "up" | "down") => {
    const newIndex = direction === "up" ? index - 1 : index + 1;
    if (newIndex < 0 || newIndex >= variables.length) return;

    const newVariables = [...variables];
    [newVariables[index], newVariables[newIndex]] = [
      newVariables[newIndex],
      newVariables[index],
    ];
    onChange(newVariables);
  };

  return (
    <div className="border rounded-lg overflow-hidden">
      <button
        type="button"
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-3 bg-muted/50 hover:bg-muted transition-colors"
      >
        <div className="flex items-center gap-2">
          {isExpanded ? (
            <ChevronDown className="h-4 w-4" />
          ) : (
            <ChevronRight className="h-4 w-4" />
          )}
          <span className="font-medium text-sm">Variables</span>
          {variables.length > 0 && (
            <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
              {variables.length}
            </span>
          )}
        </div>
        <span className="text-xs text-muted-foreground">
          Dynamic content like dates, commands, etc.
        </span>
      </button>

      {isExpanded && (
        <div className="p-3 space-y-3">
          {variables.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-2">
              No variables yet. Add one to insert dynamic content.
            </p>
          ) : (
            <div className="space-y-2">
              {variables.map((variable, index) => (
                <VariableItem
                  key={`${variable.name}-${index}`}
                  variable={variable}
                  onUpdate={(updated) => handleUpdateVariable(index, updated)}
                  onDelete={() => handleDeleteVariable(index)}
                  onMoveUp={index > 0 ? () => handleMoveVariable(index, "up") : undefined}
                  onMoveDown={
                    index < variables.length - 1
                      ? () => handleMoveVariable(index, "down")
                      : undefined
                  }
                  onInsertPlaceholder={onInsertPlaceholder}
                />
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2 border-t">
            <Select
              value={selectedType}
              onValueChange={(value) => setSelectedType(value as VariableType)}
            >
              <SelectTrigger className="w-[180px]">
                <SelectValue placeholder="Select type" />
              </SelectTrigger>
              <SelectContent>
                {VARIABLE_TYPES.map((type) => (
                  <SelectItem key={type.value} value={type.value}>
                    <div className="flex flex-col">
                      <span>{type.label}</span>
                      <span className="text-xs text-muted-foreground">
                        {type.description}
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleAddVariable}
              className="gap-1"
            >
              <Plus className="h-4 w-4" />
              Add Variable
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function getDefaultParams(type: VariableType): LoadFastVariable["params"] {
  switch (type) {
    case "date":
      return { format: "%Y-%m-%d" };
    case "shell":
      return { cmd: "", trim: true };
    case "script":
      return { args: [], trim: true };
    case "clipboard":
      return {};
    case "choice":
      return { values: [] };
    case "random":
      return { choices: [] };
    case "echo":
      return { echo: "" };
    default:
      return {};
  }
}
