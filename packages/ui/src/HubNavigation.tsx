import styles from "./theme.module.css";

export const HUB_NAME = "Kiswire Factory AI Hub";

export function HubNavigation({ title, signedIn }: { title?: string; signedIn: boolean }) {
  return (
    <a href={signedIn ? "/" : "/login"} className={styles.hubDashboardLink} aria-label={HUB_NAME}>
      <span className={styles.hubIcon} aria-hidden="true"><i /><i /><i /></span>
      <span className={styles.brandText}>
        <strong>{HUB_NAME}</strong>
        {title && <span>{title}</span>}
      </span>
    </a>
  );
}
