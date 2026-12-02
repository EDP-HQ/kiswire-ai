const themeCookie = "kiswire_hub_theme";
const themeCookiePattern = `(?:^|;\\s*)${themeCookie}=(light|dark|device)(?:;|$)`;

export const deviceLightQuery = "(prefers-color-scheme: light)";
export const defaultHubTheme = "dark";
export type HubTheme = "light" | "dark" | "device";

export function readHubTheme(): HubTheme {
  const value = document.cookie.match(new RegExp(themeCookiePattern))?.[1];
  return value === "light" || value === "device" ? value : defaultHubTheme;
}

export function applyHubTheme(theme: HubTheme, deviceIsLight: boolean) {
  document.documentElement.dataset.hubTheme =
    theme === "device" ? (deviceIsLight ? "light" : "dark") : theme;
}

export function saveHubTheme(theme: HubTheme) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${themeCookie}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export const hubThemeBootstrap = `(() => {
  const theme = document.cookie.match(new RegExp(${JSON.stringify(themeCookiePattern)}))?.[1] || "${defaultHubTheme}";
  document.documentElement.dataset.hubTheme = theme === "device"
    ? (window.matchMedia("${deviceLightQuery}").matches ? "light" : "dark")
    : theme;
})();`;
