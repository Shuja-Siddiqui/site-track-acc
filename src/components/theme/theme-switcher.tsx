import { Palette } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { applyTheme, listThemes, THEME_STORAGE_KEY } from "@/theme";
import { useEffect, useState } from "react";

export function ThemeSwitcher() {
  const [activeId, setActiveId] = useState(() => {
    try {
      return localStorage.getItem(THEME_STORAGE_KEY) || "";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    setActiveId(document.documentElement.dataset.theme || activeId);
  }, []);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          aria-label="Change theme"
          title="Theme"
          data-testid="button-theme"
        >
          <Palette className="w-4 h-4 text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuLabel>Theme</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {listThemes().map((theme) => (
          <DropdownMenuItem
            key={theme.id}
            onClick={() => {
              applyTheme(theme.id);
              setActiveId(theme.id);
            }}
            className="flex flex-col items-start gap-0.5"
          >
            <span className="text-sm font-medium">
              {theme.name}
              {activeId === theme.id ? " · active" : ""}
            </span>
            <span className="text-xs text-muted-foreground">{theme.description}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
