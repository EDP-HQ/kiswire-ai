"use client";

import { useEffect, useState } from "react";
import { applyHubTheme, defaultHubTheme, deviceLightQuery, readHubTheme, saveHubTheme, type HubTheme } from "./theme-preference";
import styles from "./theme.module.css";
import { useHeaderDisclosure } from "./useHeaderDisclosure";

const themeOptions: { value: HubTheme; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "device", label: "Follow device" },
];

function NotificationsControl() {
  const { disclosure, trigger, dismissWithKeyboard } = useHeaderDisclosure();

  return (
    <details className={styles.headerControl} ref={disclosure} onKeyDown={dismissWithKeyboard}>
      <summary className={styles.iconTrigger} ref={trigger} aria-label="Notifications" title="Notifications">
        <span className={styles.notificationIcon} aria-hidden="true" />
      </summary>
      <section className={styles.headerPanel} aria-label="Notifications">
        <h2>Notifications</h2>
        <p>No notifications.</p>
      </section>
    </details>
  );
}

function ThemeControl() {
  const [theme, setTheme] = useState<HubTheme>(defaultHubTheme);
  const { disclosure, trigger, dismissWithKeyboard } = useHeaderDisclosure();

  useEffect(() => {
    const device = window.matchMedia(deviceLightQuery);

    function syncTheme() {
      const preference = readHubTheme();
      setTheme(preference);
      applyHubTheme(preference, device.matches);
    }

    syncTheme();
    device.addEventListener("change", syncTheme);
    window.addEventListener("focus", syncTheme);
    window.addEventListener("pageshow", syncTheme);
    return () => {
      device.removeEventListener("change", syncTheme);
      window.removeEventListener("focus", syncTheme);
      window.removeEventListener("pageshow", syncTheme);
    };
  }, []);

  function selectTheme(preference: HubTheme) {
    saveHubTheme(preference);
    setTheme(preference);
    applyHubTheme(preference, window.matchMedia(deviceLightQuery).matches);
  }

  return (
    <details className={styles.headerControl} ref={disclosure} onKeyDown={dismissWithKeyboard}>
      <summary className={styles.iconTrigger} ref={trigger} aria-label="Theme" title="Theme">
        <span className={styles.themeIcon} aria-hidden="true" />
      </summary>
      <div className={styles.headerPanel}>
        <fieldset className={styles.themeOptions}>
          <legend>Theme</legend>
          {themeOptions.map(({ value, label }) => (
            <label key={value}>
              <input type="radio" name="hub-theme" value={value} checked={theme === value}
                onChange={() => selectTheme(value)} />
              {label}
            </label>
          ))}
        </fieldset>
      </div>
    </details>
  );
}

export function AccountControl({ user }: { user?: string }) {
  const { disclosure, trigger, dismissWithKeyboard } = useHeaderDisclosure();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function logOut() {
    setPending(true);
    setError("");
    try {
      const response = await fetch("/api/hub-logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{}",
      });
      if (response.status !== 204 && response.status !== 401) throw new Error("Logout unavailable");
      const login = new URL(process.env.NEXT_PUBLIC_LOGIN_URL ?? "/login", window.location.origin);
      if (!process.env.NEXT_PUBLIC_LOGIN_URL) login.port = "4000";
      window.location.replace(login.href);
    } catch {
      setError("Log out is unavailable. Please try again.");
      setPending(false);
    }
  }

  return (
    <details className={styles.headerControl} ref={disclosure} onKeyDown={dismissWithKeyboard}>
      <summary className={styles.iconTrigger} ref={trigger} aria-label="Account" title="Account">
        <span className={styles.accountIcon} aria-hidden="true" />
      </summary>
      <section className={styles.headerPanel} aria-label="Account">
        {user && <p className={styles.accountName}>{user}</p>}
        <button type="button" onClick={logOut} disabled={pending}>{pending ? "Logging out…" : "Log out"}</button>
        {error && <p role="alert">{error}</p>}
      </section>
    </details>
  );
}

export function HeaderControls({ signedIn }: { signedIn: boolean }) {
  return <>{signedIn && <NotificationsControl />}<ThemeControl /></>;
}
