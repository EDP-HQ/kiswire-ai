import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ApiStatus } from '../ApiStatus';
import { copy } from '../language';
import { getLanguage } from '../get-language';
import { getHubAccess, isGlobalItAdmin, issueManagerStatusToken } from '../hub-session';
import { ServiceStatus } from './ServiceStatus';
import { adminCopy } from './ai-admin/admin-copy';

export default async function ManagerPortal() {
  const access = await getHubAccess();
  if (!access?.manager) redirect('/');
  const language = getLanguage();
  const text = copy[language];

  return <>
    <h1>{text.portal}</h1>
    <p className="intro">{text.intro}</p>
    {isGlobalItAdmin(access) && <p><Link href="/manager/ai-admin">{adminCopy[language].title}</Link></p>}
    <div className="grid">
      <section className="card"><h2>{text.gateway}</h2><ApiStatus language={language} /></section>
      <ServiceStatus language={language} statusToken={issueManagerStatusToken()} />
      <section className="card"><h2>{text.kioskAccess}</h2><p>{text.loginNotice}</p>
        <Link href="/station">{text.defaultStation}</Link>
      </section>
    </div>
  </>;
}
