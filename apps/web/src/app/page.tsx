import Link from 'next/link';
import { redirect } from 'next/navigation';
import { readStationPort } from './station/port';
import { copy } from './language';
import { getLanguage } from './get-language';
import { getHubAccess, getHubIdentity, hubRequest, type FactoryOption } from './hub-session';
import { signIn } from './hub-actions';

export default async function HubHome({ searchParams }: { searchParams: { login?: string | string[] } }) {
  const identity = getHubIdentity();
  const stationPort = readStationPort(process.env.PAPA_STATION_PORT);
  if (stationPort) redirect(`/station?port=${stationPort}`);

  const text = copy[getLanguage()];
  if (!identity) {
    let factories: FactoryOption[] = [];
    try {
      const response = await hubRequest('factories');
      if (response.ok) factories = await response.json();
    } catch { /* The form stays unavailable until the directory responds. */ }
    const available = factories.some(factory => factory.available);
    const error = searchParams.login === 'invalid' ? text.hubInvalid :
      searchParams.login === 'unavailable' || !available ? text.hubUnavailable : undefined;
    return <section className="card hub-login">
      <h1>{text.hubLogin}</h1>
      <p className="intro">{text.hubLoginIntro}</p>
      <form action={signIn}>
        <label>{text.factoryId}<select name="factory" defaultValue="" required>
          <option value="" disabled>{text.chooseFactory}</option>
          {factories.map(factory => <option key={factory.id} value={factory.id} disabled={!factory.available}>
            {`${factory.id} · ${factory.name}${factory.available ? '' : ` (${text.unavailable})`}`}
          </option>)}
        </select></label>
        <label>{text.userId}<input name="userId" autoComplete="username" required maxLength={20} /></label>
        <label>{text.hubPassword}<input name="password" type="password" autoComplete="current-password" required maxLength={20} /></label>
        {error && <p role="alert" className="form-error">{error}</p>}
        <button type="submit" disabled={!available}>{text.hubSignIn}</button>
      </form>
    </section>;
  }
  const access = await getHubAccess(identity);
  return <>
    <h1>{text.chooseArea}</h1>
    <div className="grid hub-areas">
      {access?.manager && <Link className="card hub-area" href="/manager">{text.portal}</Link>}
      {access?.kiosk && <Link className="card hub-area" href="/station">{text.kiosk}</Link>}
      {!access && <p role="alert">{text.hubUnavailable}</p>}
    </div>
  </>;
}
