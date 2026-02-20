import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog";
import { Button } from "./ui/button";
import { Input } from "./ui/input";
import { Label } from "./ui/label";
import { useToast } from "./ui/use-toast";
import {
  ChevronUp,
  ChevronDown,
  Pencil,
  Trash2,
  Plus,
  X,
  Check,
} from "lucide-react";
import * as LucideIcons from "lucide-react";
import type { Category } from "../types.d";
import {
  categoryService,
  AVAILABLE_ICONS,
  AVAILABLE_COLORS,
} from "../lib/categoryService";
import { isEntitlementRequiredError } from "../lib/entitlement";

interface CategoryManagerProps {
  isOpen: boolean;
  onClose: () => void;
  categories: Category[];
  onCategoriesChange: (categories: Category[]) => void;
  onEntitlementBlocked?: () => void;
}

// Helper to get icon component
const getIconComponent = (iconName: string) => {
  const Icon = (LucideIcons as any)[iconName];
  return Icon || LucideIcons.Folder;
};

export default function CategoryManager({
  isOpen,
  onClose,
  categories,
  onCategoriesChange,
  onEntitlementBlocked,
}: CategoryManagerProps) {
  const { toast } = useToast();
  const [isAdding, setIsAdding] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formData, setFormData] = useState({
    name: "",
    icon: "Folder",
    color: "#3B82F6",
  });
  const [isLoading, setIsLoading] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<Category | null>(null);

  const resetForm = () => {
    setFormData({ name: "", icon: "Folder", color: "#3B82F6" });
    setIsAdding(false);
    setEditingId(null);
  };

  const handleAdd = async () => {
    if (!formData.name.trim()) {
      toast({
        title: "Error",
        description: "Category name is required",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      const newCategory = await categoryService.createCategory({
        name: formData.name.trim(),
        icon: formData.icon,
        color: formData.color,
      });
      onCategoriesChange([...categories, newCategory]);
      resetForm();
      toast({
        title: "Success",
        description: "Category created successfully",
      });
    } catch (error: any) {
      if (isEntitlementRequiredError(error)) {
        onEntitlementBlocked?.();
        onClose();
        return;
      }
      toast({
        title: "Error",
        description: error.message || "Failed to create category",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const handleEdit = async () => {
    if (!editingId || !formData.name.trim()) return;

    setIsLoading(true);
    try {
      const updatedCategory = await categoryService.updateCategory(editingId, {
        name: formData.name.trim(),
        icon: formData.icon,
        color: formData.color,
      });
      onCategoriesChange(
        categories.map((cat) =>
          cat.id === editingId ? updatedCategory : cat
        )
      );
      resetForm();
      toast({
        title: "Success",
        description: "Category updated successfully",
      });
    } catch (error: any) {
      if (isEntitlementRequiredError(error)) {
        onEntitlementBlocked?.();
        onClose();
        return;
      }
      toast({
        title: "Error",
        description: error.message || "Failed to update category",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  // Show delete confirmation dialog
  const handleDeleteClick = (category: Category) => {
    setDeleteTarget(category);
  };

  // Confirm and execute deletion
  const confirmDelete = async () => {
    if (!deleteTarget) return;

    setIsLoading(true);
    try {
      const result = await categoryService.deleteCategory(deleteTarget.id);
      // Refresh categories to get updated list (including Uncategorized if created)
      const refreshed = await categoryService.fetchCategories();
      onCategoriesChange(refreshed);
      toast({
        title: "Success",
        description: result.message,
      });
    } catch (error: any) {
      if (isEntitlementRequiredError(error)) {
        onEntitlementBlocked?.();
        onClose();
        return;
      }
      toast({
        title: "Error",
        description: error.message || "Failed to delete category",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
      setDeleteTarget(null);
    }
  };

  const handleMoveUp = async (index: number) => {
    if (index === 0) return;
    const newCategories = [...categories];
    [newCategories[index - 1], newCategories[index]] = [
      newCategories[index],
      newCategories[index - 1],
    ];
    onCategoriesChange(newCategories);

    try {
      await categoryService.reorderCategories(
        newCategories.map((cat, i) => ({ id: cat.id, order: i }))
      );
    } catch (error) {
      if (isEntitlementRequiredError(error)) {
        onEntitlementBlocked?.();
        onClose();
        return;
      }
      console.error("Failed to save order:", error);
    }
  };

  const handleMoveDown = async (index: number) => {
    if (index === categories.length - 1) return;
    const newCategories = [...categories];
    [newCategories[index], newCategories[index + 1]] = [
      newCategories[index + 1],
      newCategories[index],
    ];
    onCategoriesChange(newCategories);

    try {
      await categoryService.reorderCategories(
        newCategories.map((cat, i) => ({ id: cat.id, order: i }))
      );
    } catch (error) {
      if (isEntitlementRequiredError(error)) {
        onEntitlementBlocked?.();
        onClose();
        return;
      }
      console.error("Failed to save order:", error);
    }
  };

  const startEdit = (category: Category) => {
    setEditingId(category.id);
    setFormData({
      name: category.name,
      icon: category.icon,
      color: category.color,
    });
    setIsAdding(false);
  };

  const startAdd = () => {
    resetForm();
    setIsAdding(true);
  };

  return (
    <>
    <Dialog open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md max-h-[80vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Manage Categories</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-2 py-2">
          {categories.map((category, index) => {
            const IconComponent = getIconComponent(category.icon);
            const isEditing = editingId === category.id;

            if (isEditing) {
              return (
                <div
                  key={category.id}
                  className="p-3 border rounded-lg bg-gray-50 dark:bg-gray-800 space-y-3"
                >
                  <Input
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    placeholder="Category name"
                    className="mb-2"
                  />

                  <div>
                    <Label className="text-xs text-gray-500 mb-1 block">
                      Icon
                    </Label>
                    <div className="grid grid-cols-5 gap-1">
                      {AVAILABLE_ICONS.slice(0, 10).map((iconName) => {
                        const Icon = getIconComponent(iconName);
                        return (
                          <button
                            key={iconName}
                            type="button"
                            onClick={() =>
                              setFormData({ ...formData, icon: iconName })
                            }
                            className={`p-1.5 rounded flex items-center justify-center transition-colors ${
                              formData.icon === iconName
                                ? "bg-blue-500 text-white"
                                : "hover:bg-gray-200 dark:hover:bg-gray-700"
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <Label className="text-xs text-gray-500 mb-1 block">
                      Color
                    </Label>
                    <div className="grid grid-cols-5 gap-1">
                      {AVAILABLE_COLORS.slice(0, 10).map((color) => (
                        <button
                          key={color.value}
                          type="button"
                          onClick={() =>
                            setFormData({ ...formData, color: color.value })
                          }
                          className={`p-1.5 rounded flex items-center justify-center transition-all ${
                            formData.color === color.value
                              ? "ring-2 ring-blue-500"
                              : ""
                          }`}
                        >
                          <div
                            className="w-5 h-5 rounded-full"
                            style={{ backgroundColor: color.value }}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={resetForm}
                      disabled={isLoading}
                    >
                      Cancel
                    </Button>
                    <Button
                      size="sm"
                      onClick={handleEdit}
                      disabled={isLoading}
                    >
                      {isLoading ? "Saving..." : "Save"}
                    </Button>
                  </div>
                </div>
              );
            }

            return (
              <div
                key={category.id}
                className="flex items-center gap-2 p-2 border rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                <div className="flex flex-col">
                  <button
                    onClick={() => handleMoveUp(index)}
                    disabled={index === 0}
                    className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded disabled:opacity-30"
                  >
                    <ChevronUp className="w-3 h-3" />
                  </button>
                  <button
                    onClick={() => handleMoveDown(index)}
                    disabled={index === categories.length - 1}
                    className="p-0.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded disabled:opacity-30"
                  >
                    <ChevronDown className="w-3 h-3" />
                  </button>
                </div>

                <div
                  className="w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0"
                  style={{ backgroundColor: category.color + "20" }}
                >
                  <IconComponent
                    className="w-3.5 h-3.5"
                    style={{ color: category.color }}
                  />
                </div>

                <span className="flex-1 font-medium truncate">
                  {category.name}
                </span>

                <button
                  onClick={() => startEdit(category)}
                  className="p-1.5 hover:bg-gray-200 dark:hover:bg-gray-700 rounded"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => handleDeleteClick(category)}
                  className="p-1.5 hover:bg-red-100 dark:hover:bg-red-900/30 rounded text-red-500"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}

          {isAdding && (
            <div className="p-3 border rounded-lg bg-gray-50 dark:bg-gray-800 space-y-3">
              <Input
                value={formData.name}
                onChange={(e) =>
                  setFormData({ ...formData, name: e.target.value })
                }
                placeholder="New category name"
                autoFocus
              />

              <div>
                <Label className="text-xs text-gray-500 mb-1 block">Icon</Label>
                <div className="grid grid-cols-5 gap-1">
                  {AVAILABLE_ICONS.slice(0, 10).map((iconName) => {
                    const Icon = getIconComponent(iconName);
                    return (
                      <button
                        key={iconName}
                        type="button"
                        onClick={() =>
                          setFormData({ ...formData, icon: iconName })
                        }
                        className={`p-1.5 rounded flex items-center justify-center transition-colors ${
                          formData.icon === iconName
                            ? "bg-blue-500 text-white"
                            : "hover:bg-gray-200 dark:hover:bg-gray-700"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <Label className="text-xs text-gray-500 mb-1 block">Color</Label>
                <div className="grid grid-cols-5 gap-1">
                  {AVAILABLE_COLORS.slice(0, 10).map((color) => (
                    <button
                      key={color.value}
                      type="button"
                      onClick={() =>
                        setFormData({ ...formData, color: color.value })
                      }
                      className={`p-1.5 rounded flex items-center justify-center transition-all ${
                        formData.color === color.value
                          ? "ring-2 ring-blue-500"
                          : ""
                      }`}
                    >
                      <div
                        className="w-5 h-5 rounded-full"
                        style={{ backgroundColor: color.value }}
                      />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resetForm}
                  disabled={isLoading}
                >
                  Cancel
                </Button>
                <Button size="sm" onClick={handleAdd} disabled={isLoading}>
                  {isLoading ? "Creating..." : "Create"}
                </Button>
              </div>
            </div>
          )}
        </div>

        {!isAdding && !editingId && (
          <div className="pt-2 border-t">
            <Button
              variant="outline"
              className="w-full"
              onClick={startAdd}
            >
              <Plus className="w-4 h-4 mr-2" />
              Add Category
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>

    {/* Delete Confirmation Dialog */}
    <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete Category</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-gray-600 dark:text-gray-400">
          Delete "{deleteTarget?.name}"? Snippets will be moved to "Uncategorized".
        </p>
        <div className="flex justify-end gap-2 mt-4">
          <Button
            variant="outline"
            onClick={() => setDeleteTarget(null)}
            disabled={isLoading}
          >
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={confirmDelete}
            disabled={isLoading}
          >
            {isLoading ? "Deleting..." : "Delete"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
    </>
  );
}
