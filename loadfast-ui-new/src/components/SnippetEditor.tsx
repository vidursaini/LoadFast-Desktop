import * as React from "react";
import { useState, useRef } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "./ui/select";
import { Snippet, LoadFastVariable } from "../types";
import RichTextEditor from "./RichTextEditor";
import { VariablesEditor } from "./VariablesEditor";

interface Props {
  onClose: () => void;
  onSave: (newSnippet: Snippet) => void;
  initialSnippet?: Snippet;
}

const SnippetEditor: React.FC<Props> = ({
  onClose,
  onSave,
  initialSnippet,
}) => {
  const [snippet, setSnippet] = useState<Snippet>(
    initialSnippet || {
      id: "",
      trigger: "",
      label: "",
      content: "",
      type: "text",
      category: "templates",
      isFavorite: false,
      vars: [],
    }
  );

  // Ref to track if we need to insert placeholder into content
  const pendingPlaceholder = useRef<string | null>(null);

  const handleContentChange = (content: string) => {
    setSnippet((prev) => ({ ...prev, content }));
  };

  const handleVariablesChange = (vars: LoadFastVariable[]) => {
    setSnippet((prev) => ({ ...prev, vars }));
  };

  // Handle adding a variable from the toolbar dropdown
  const handleAddVariableFromToolbar = (variable: LoadFastVariable) => {
    // Check if variable with same name already exists
    const existingVars = snippet.vars || [];
    const exists = existingVars.some((v) => v.name === variable.name);

    if (!exists) {
      setSnippet((prev) => ({
        ...prev,
        vars: [...(prev.vars || []), variable],
      }));
    }
  };

  // Handle inserting a placeholder from the variables editor
  const handleInsertPlaceholder = (placeholder: string) => {
    // Store the placeholder to be inserted
    // The RichTextEditor will need to be refactored to support programmatic insertion
    // For now, we'll just copy it to clipboard
    navigator.clipboard.writeText(placeholder);
  };

  const handleSave = () => {
    // Clean up empty vars array
    const snippetToSave = {
      ...snippet,
      vars: snippet.vars && snippet.vars.length > 0 ? snippet.vars : undefined,
    };
    onSave(snippetToSave);
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {initialSnippet ? "Edit Snippet" : "Add New Snippet"}
          </DialogTitle>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid grid-cols-4 gap-4">
            <Label htmlFor="label" className="text-right">
              Label
            </Label>
            <Input
              id="label"
              value={snippet.label}
              onChange={(e) =>
                setSnippet({ ...snippet, label: e.target.value })
              }
              className="col-span-3"
              placeholder="A descriptive name for your snippet"
            />
          </div>
          <div className="grid grid-cols-4 gap-4">
            <Label htmlFor="trigger" className="text-right">
              Trigger
            </Label>
            <Input
              id="trigger"
              value={snippet.trigger}
              onChange={(e) =>
                setSnippet({ ...snippet, trigger: e.target.value })
              }
              className="col-span-3"
              placeholder=".example"
            />
          </div>
          <div className="grid grid-cols-4 gap-4">
            <Label htmlFor="content" className="text-right">
              Content
            </Label>
            <div className="col-span-3">
              <RichTextEditor
                content={snippet.content}
                onChange={handleContentChange}
                onAddVariable={handleAddVariableFromToolbar}
              />
            </div>
          </div>

          {/* Variables Section */}
          <div className="grid grid-cols-4 gap-4">
            <div className="text-right" />
            <div className="col-span-3">
              <VariablesEditor
                variables={snippet.vars || []}
                onChange={handleVariablesChange}
                onInsertPlaceholder={handleInsertPlaceholder}
              />
            </div>
          </div>

          <div className="grid grid-cols-4 gap-4">
            <Label htmlFor="category" className="text-right">
              Category
            </Label>
            <Select
              value={snippet.category}
              onValueChange={(value) =>
                setSnippet({ ...snippet, category: value })
              }
            >
              <SelectTrigger className="col-span-3">
                <SelectValue placeholder="Select category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="AI Prompts">AI Prompts</SelectItem>
                <SelectItem value="Templates">Templates</SelectItem>
                <SelectItem value="Messages">Messages</SelectItem>
                <SelectItem value="Code">Code</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Save</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};

export default SnippetEditor;
