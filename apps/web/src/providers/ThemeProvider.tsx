import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from "react";

export type ThemePreference = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

interface ThemeContextValue {
  theme: ThemePreference;
  resolvedTheme: ResolvedTheme;
  calmMode: boolean;
  dyslexiaFont: boolean;
  setTheme: (next: ThemePreference) => void;
  toggleTheme: () => void;
  setCalmMode: (enabled: boolean) => void;
  setDyslexiaFont: (enabled: boolean) => void;
}

const STORAGE_KEYS = {
  theme: "cc_theme",
  calm: "cc_calm_mode",
  dyslexia: "cc_dyslexia_font"
} as const;

const ThemeContext = createContext<ThemeContextValue | null>(null);

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Private browsing or blocked storage should never crash the app
    return null;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota or permission errors gracefully
  }
}

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return "light";
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function resolveTheme(preference: ThemePreference): ResolvedTheme {
  return preference === "system" ? getSystemTheme() : preference;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemePreference>(() => {
    const saved = readStorage(STORAGE_KEYS.theme);
    if (saved === "light" || saved === "dark" || saved === "system") {
      return saved;
    }
    return "light";
  });

  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(() =>
    resolveTheme(theme)
  );

  const [calmMode, setCalmModeState] = useState<boolean>(
    () => readStorage(STORAGE_KEYS.calm) === "true"
  );

  const [dyslexiaFont, setDyslexiaFontState] = useState<boolean>(
    () => readStorage(STORAGE_KEYS.dyslexia) === "true"
  );

  // Sync HTML attributes and PWA theme-color meta tag whenever settings change
  useEffect(() => {
    const nextResolved = resolveTheme(theme);
    setResolvedTheme(nextResolved);

    const root = document.documentElement;
    root.setAttribute("data-theme", nextResolved);
    root.setAttribute("data-calm", calmMode ? "true" : "false");
    root.setAttribute("data-font", dyslexiaFont ? "dyslexia" : "default");

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      const primaryColor = getComputedStyle(root)
        .getPropertyValue("--color-primary")
        .trim();
      if (primaryColor) {
        metaTheme.setAttribute("content", primaryColor);
      }
    }
  }, [theme, calmMode, dyslexiaFont]);

  // Listen to OS dark/light preference changes only when user selects "system"
  useEffect(() => {
    if (theme !== "system" || typeof window.matchMedia !== "function") {
      return;
    }
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => {
      const nextResolved = media.matches ? "dark" : "light";
      setResolvedTheme(nextResolved);
      document.documentElement.setAttribute("data-theme", nextResolved);
    };
    media.addEventListener("change", handleChange);
    return () => media.removeEventListener("change", handleChange);
  }, [theme]);

  const setTheme = useCallback((next: ThemePreference) => {
    setThemeState(next);
    writeStorage(STORAGE_KEYS.theme, next);
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemePreference = resolvedTheme === "dark" ? "light" : "dark";
    setThemeState(next);
    writeStorage(STORAGE_KEYS.theme, next);
  }, [resolvedTheme]);

  const setCalmMode = useCallback((enabled: boolean) => {
    setCalmModeState(enabled);
    writeStorage(STORAGE_KEYS.calm, String(enabled));
  }, []);

  const setDyslexiaFont = useCallback((enabled: boolean) => {
    setDyslexiaFontState(enabled);
    writeStorage(STORAGE_KEYS.dyslexia, String(enabled));
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      theme,
      resolvedTheme,
      calmMode,
      dyslexiaFont,
      setTheme,
      toggleTheme,
      setCalmMode,
      setDyslexiaFont
    }),
    [theme, resolvedTheme, calmMode, dyslexiaFont, setTheme, toggleTheme, setCalmMode, setDyslexiaFont]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used inside a ThemeProvider");
  }
  return ctx;
}