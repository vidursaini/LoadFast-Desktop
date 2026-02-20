import * as React from "react";
import { useState, useRef, useEffect } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Underline from "@tiptap/extension-underline";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  TextCursor,
  Calendar,
  Clipboard,
  Terminal,
  ChevronDown,
} from "lucide-react";
import { CURSOR_MARKER } from "../utils/cursorUtils";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "./ui/tooltip";
import type { LoadFastVariable } from "../types";

interface RichTextEditorProps {
  content: string;
  onChange: (content: string) => void;
  onAddVariable?: (variable: LoadFastVariable) => void;
}

// Quick variable presets that auto-add both placeholder and variable
const QUICK_VARIABLES: { label: string; icon: React.ReactNode; variable: LoadFastVariable }[] = [
  {
    label: "Today's Date",
    icon: <Calendar className="w-4 h-4" />,
    variable: { name: "date", type: "date", params: { format: "%Y-%m-%d" } },
  },
  {
    label: "Current Time",
    icon: <Calendar className="w-4 h-4" />,
    variable: { name: "time", type: "date", params: { format: "%H:%M" } },
  },
  {
    label: "Clipboard",
    icon: <Clipboard className="w-4 h-4" />,
    variable: { name: "clipboard", type: "clipboard", params: {} },
  },
];

const RichTextEditor = ({ content, onChange, onAddVariable }: RichTextEditorProps) => {
  const [showVarMenu, setShowVarMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const editor = useEditor({
    extensions: [StarterKit, Underline],
    content: content,
    onUpdate: ({ editor }) => {
      const html = editor.getHTML();
      if (html !== "<p></p>") {
        onChange(html);
      }
    },
    editorProps: {
      attributes: {
        class: "prose prose-sm max-w-none min-h-[150px] p-3 focus:outline-none",
      },
    },
  });

  // Close menu when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setShowVarMenu(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const insertCursorMarker = () => {
    if (editor) {
      editor.chain().focus().insertContent(CURSOR_MARKER).run();
    }
  };

  const insertVariable = (variable: LoadFastVariable) => {
    if (editor) {
      const placeholder = `{{${variable.name}}}`;
      editor.chain().focus().insertContent(placeholder).run();
      if (onAddVariable) {
        onAddVariable(variable);
      }
    }
    setShowVarMenu(false);
  };

  if (!editor) return null;

  return (
    <div className="border rounded-lg overflow-hidden">
      <div className="flex items-center gap-0.5 p-1 border-b bg-gray-50 dark:bg-gray-700">
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 ${
            editor.isActive("bold") ? "bg-gray-200 dark:bg-gray-600" : ""
          }`}
        >
          <Bold className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 ${
            editor.isActive("italic") ? "bg-gray-200 dark:bg-gray-600" : ""
          }`}
        >
          <Italic className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 ${
            editor.isActive("underline") ? "bg-gray-200 dark:bg-gray-600" : ""
          }`}
        >
          <UnderlineIcon className="w-4 h-4" />
        </button>
        <span className="w-px h-5 bg-gray-300 dark:bg-gray-500 mx-1" />
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 ${
            editor.isActive("bulletList") ? "bg-gray-200 dark:bg-gray-600" : ""
          }`}
        >
          <List className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 ${
            editor.isActive("orderedList") ? "bg-gray-200 dark:bg-gray-600" : ""
          }`}
        >
          <ListOrdered className="w-4 h-4" />
        </button>
        <span className="w-px h-5 bg-gray-300 dark:bg-gray-500 mx-1" />

        {/* Variable Insert Dropdown */}
        <div className="relative" ref={menuRef}>
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => setShowVarMenu(!showVarMenu)}
                  className={`p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600 flex items-center gap-0.5 ${
                    showVarMenu ? "bg-gray-200 dark:bg-gray-600" : ""
                  }`}
                >
                  <Terminal className="w-4 h-4" />
                  <ChevronDown className="w-3 h-3" />
                </button>
              </TooltipTrigger>
              <TooltipContent>
                <p>Insert dynamic variable</p>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>

          {showVarMenu && (
            <div className="absolute top-full left-0 mt-1 bg-white dark:bg-gray-800 border dark:border-gray-600 rounded-lg shadow-lg z-50 min-w-[180px] py-1">
              {QUICK_VARIABLES.map((item) => (
                <button
                  key={item.variable.name}
                  type="button"
                  onClick={() => insertVariable(item.variable)}
                  className="w-full px-3 py-2 text-left text-sm hover:bg-gray-100 dark:hover:bg-gray-700 flex items-center gap-2"
                >
                  {item.icon}
                  <span>{item.label}</span>
                  <span className="ml-auto text-xs text-gray-400 dark:text-gray-500 font-mono">
                    {`{{${item.variable.name}}}`}
                  </span>
                </button>
              ))}
              <div className="border-t my-1" />
              <div className="px-3 py-1.5 text-xs text-gray-500 dark:text-gray-400">
                More options in Variables section below
              </div>
            </div>
          )}
        </div>

        <span className="w-px h-5 bg-gray-300 dark:bg-gray-500 mx-1" />
        <TooltipProvider>
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                onClick={insertCursorMarker}
                className="p-2 rounded hover:bg-gray-200 dark:hover:bg-gray-600"
              >
                <TextCursor className="w-4 h-4" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Position cursor after insertion</p>
              <p className="text-xs text-gray-500">
                Inserts {"{cursor}"} marker
              </p>
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      </div>
      <EditorContent editor={editor} />
    </div>
  );
};

export default RichTextEditor;
