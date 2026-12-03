"use client";

import { LaptopIcon, MoonIcon, SunIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { commonMessages } from "@/messages/common";

const subscribeToMount = () => () => {};
const getClientMountState = () => true;
const getServerMountState = () => false;

export function ThemeToggle({ menuRow = false }: { menuRow?: boolean }) {
  const { resolvedTheme, setTheme, theme } = useTheme();
  const mounted = useSyncExternalStore(subscribeToMount, getClientMountState, getServerMountState);

  const isDark = !mounted || resolvedTheme !== "light";
  const tooltip = isDark ? commonMessages.actions.switchToLight : commonMessages.actions.switchToDark;

  if (menuRow) {
    const preference = mounted && theme === "system" ? "Sistema" : !mounted ? "Apariencia del dispositivo" : isDark ? "Oscuro" : "Claro";
    const Icon = theme === "system" ? LaptopIcon : isDark ? MoonIcon : SunIcon;
    return <Button aria-label={commonMessages.actions.changeTheme} className="h-11 w-full justify-start px-3" variant="ghost" onClick={() => setTheme(isDark ? "light" : "dark")}>
      <Icon aria-hidden="true" className="text-muted-foreground" /> Apariencia
      <span className="ml-auto text-xs text-muted-foreground">{preference}</span>
    </Button>;
  }

  return (
    <Tooltip>
      <TooltipTrigger render={<Button aria-label={commonMessages.actions.changeTheme} size="icon" variant="ghost" onClick={() => setTheme(isDark ? "light" : "dark")} />}>
        {isDark ? <SunIcon aria-hidden="true" /> : <MoonIcon aria-hidden="true" />}
      </TooltipTrigger>
      <TooltipContent>{tooltip}</TooltipContent>
    </Tooltip>
  );
}
