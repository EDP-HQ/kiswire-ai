import type { ReactNode } from "react";
import { hubThemeBootstrap } from "./theme-preference";
import { HubModuleProvider } from "./HubWorkspace";

export function HubDocument({ children, modules }: {
  children: ReactNode;
  modules?: { href: string; label: string }[];
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: hubThemeBootstrap }} /></head>
      <body style={{ margin: 0 }}>
        {modules ? <HubModuleProvider modules={modules}>{children}</HubModuleProvider> : children}
      </body>
    </html>
  );
}
