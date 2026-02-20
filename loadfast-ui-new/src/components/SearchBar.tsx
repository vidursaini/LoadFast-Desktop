import * as React from "react";
import { Command } from "cmdk";
import { Search } from "lucide-react";

interface Props {
  search: string;
  setSearch: (search: string) => void;
}

const SearchBar: React.FC<Props> = ({ search, setSearch }) => {
  return (
    <div className="flex-1">
      <Command className="rounded-lg border shadow-md">
        <div className="flex items-center px-3" cmdk-input-wrapper="">
          <Search className="h-4 w-4 shrink-0 opacity-50" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="flex h-10 w-full rounded-md bg-transparent py-3 px-2 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
            placeholder="Search snippets..."
          />
        </div>
      </Command>
    </div>
  );
};

export default SearchBar;
