import * as React from "react";
import { Button } from "./ui/button";
import { cn } from "../lib/utils";
import { Star, FileText, MessageSquare, Code } from "lucide-react";

interface Props {
  categories: string[];
  selectedCategory: string;
  setSelectedCategory: (category: string) => void;
  categoryColors: Record<string, string>;
}

const CategoryFilter: React.FC<Props> = ({
  categories,
  selectedCategory,
  setSelectedCategory,
  categoryColors,
}) => {
  return (
    <div className="p-2 border-b bg-white/80 overflow-x-auto flex items-center gap-2">
      {categories.map((category) => (
        <Button
          key={category}
          variant={selectedCategory === category ? "default" : "ghost"}
          size="sm"
          onClick={() => setSelectedCategory(category)}
          className={cn(
            "whitespace-nowrap transition-all duration-300",
            selectedCategory === category
              ? `${categoryColors[category]} text-white`
              : "hover:bg-gray-100"
          )}
        >
          {category === "Favorites" && <Star className="w-4 h-4 mr-1" />}
          {category === "Templates" && <FileText className="w-4 h-4 mr-1" />}
          {category === "Messages" && (
            <MessageSquare className="w-4 h-4 mr-1" />
          )}
          {category === "Code" && <Code className="w-4 h-4 mr-1" />}
          {category}
        </Button>
      ))}
    </div>
  );
};

export default CategoryFilter;
