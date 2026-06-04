import { useState, useEffect, useRef, useMemo } from "react";
import { ChevronDown, Search, X, Check } from "lucide-react";

export interface ComboboxItemOption {
  value: string;
  label: string;
}

export interface ComboboxProps {
  value: string;
  onChange: (value: string) => void;
  options: ComboboxItemOption[];
  placeholder?: string;
  emptyText?: string;
  searchText?: string;
}

export function ShadcnCombobox({
  value,
  onChange,
  options,
  placeholder = "Selecione...",
  emptyText = "Nenhum item encontrado.",
  searchText = "Pesquisar..."
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);

  // Close popover when clicking outside the component container
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const selectedOption = options.find((opt) => opt.value === value);

  const filteredOptions = useMemo(() => {
    if (!search.trim()) return options;
    const term = search.toLowerCase();
    return options.filter((opt) => opt.label.toLowerCase().includes(term));
  }, [options, search]);

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Combobox Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full px-3 py-2.5 bg-white/5 border border-white/10 rounded-lg text-slate-100 placeholder-slate-600 focus:border-primary focus:ring-1 focus:ring-primary text-xs font-sans flex items-center justify-between transition-all hover:bg-white/8 cursor-pointer text-left outline-none"
      >
        <span className={selectedOption ? "text-slate-200 font-semibold" : "text-slate-500"}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown className={`w-4 h-4 text-slate-400 shrink-0 transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>

      {/* Dropdown Popover */}
      {open && (
        <div className="absolute z-50 w-full mt-1 bg-[#1c1d1e] border border-white/10 rounded-lg shadow-xl overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
          {/* Search Box Header */}
          <div className="flex items-center gap-2 px-3 py-2 border-b border-white/5 bg-white/2">
            <Search className="w-4 h-4 text-slate-500 shrink-0" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={searchText}
              className="w-full bg-transparent text-slate-100 placeholder-slate-600 text-xs outline-none font-sans"
              autoFocus
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="text-slate-500 hover:text-white cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* List Options */}
          <div className="max-h-[200px] overflow-y-auto p-1 space-y-0.5">
            {filteredOptions.length === 0 ? (
              <div className="text-center py-4 text-xs text-slate-500 font-sans">
                {emptyText}
              </div>
            ) : (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      onChange(opt.value);
                      setOpen(false);
                      setSearch("");
                    }}
                    className={`w-full text-left px-3 py-2 rounded-md text-xs font-sans flex items-center justify-between cursor-pointer transition-all ${
                      isSelected
                        ? "bg-primary text-white"
                        : "text-slate-300 hover:bg-white/5"
                    }`}
                  >
                    <span className="truncate pr-2">{opt.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 shrink-0" />}
                  </button>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default ShadcnCombobox;
