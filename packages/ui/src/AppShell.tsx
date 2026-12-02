import * as React from "react";
import { AccountControl, HeaderControls } from "./HeaderControls";
import { HubNavigation } from "./HubNavigation";
import { HubStatusCard, HubStatusProvider } from "./HubStatusControls";
import { HubWorkspace } from "./HubWorkspace";
import styles from "./theme.module.css";

interface AppShellProps {
  title?: string;
  user?: string;
  signedIn?: boolean;
  showStatusCard?: boolean;
  statusCardPlacement?: "top" | "inline";
  chatFirst?: boolean;
  headerActions?: React.ReactNode;
  children: React.ReactNode;
}

export function AppShell({
  title, user, signedIn = true, showStatusCard = signedIn, statusCardPlacement = "top",
  chatFirst = false, headerActions, children,
}: AppShellProps) {
  const controls = (
    <div className={styles.headerTools}>
      <HeaderControls signedIn={signedIn} />
      {signedIn && <AccountControl user={user} />}
      {headerActions}
    </div>
  );
  const workspace = (
    <>
      {showStatusCard && statusCardPlacement === "top" && <HubStatusCard />}
      <div className={styles.frame}>{children}</div>
    </>
  );

  if (signedIn) {
    return (
      <HubStatusProvider enabled={showStatusCard}>
        <HubWorkspace title={title} controls={controls} chatFirst={chatFirst}>
          {workspace}
        </HubWorkspace>
      </HubStatusProvider>
    );
  }

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <HubNavigation title={title} signedIn={signedIn} />
        {controls}
      </header>
      <HubStatusProvider enabled={showStatusCard}>
        <main className={styles.main}>{workspace}</main>
      </HubStatusProvider>
    </div>
  );
}

export function Panel({ className, ...props }: React.ComponentPropsWithoutRef<"section">) {
  return <section {...props} className={[styles.panel, className].filter(Boolean).join(" ")} />;
}

export function ModuleLinks(props: React.ComponentPropsWithoutRef<"nav">) {
  return <nav {...props} className={[styles.moduleLinks, props.className].filter(Boolean).join(" ")} />;
}
