import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getHubIdentity, hubRequest } from '../../hub-session';
import { getLanguage } from '../../get-language';
import { copy } from '../../language';
import { adminCopy } from './admin-copy';
import { adminFilters, adminUrl, agentTypes, areas, catalogCategories, catalogStatuses, isArea, type Area } from './areas';
import { saveAiRecord } from './actions';
import { DatabaseScopeFields } from './DatabaseScopeFields';

type Choice = { id: number; name: string };
type Scope = { factoryId: number; divisionId: number };
type Tag = { factories: number[]; divisions: number[]; roles: number[]; reason: string };
type RecordRow = {
  revision: string; id?: number; code?: string; name?: string; agent_type?: (typeof agentTypes)[number]; description?: string;
  parent_agent_id?: number; is_active?: boolean; agent_id?: number; agent_code?: string;
  database_name?: string; factory_id?: number; division_id?: number;
  object_key?: string; schema_name?: string; object_name?: string; object_kind?: (typeof catalogCategories)[number];
  draft?: Tag; reviewed?: Tag; version?: number;
};
type Catalog = { rows: RecordRow[]; more: boolean; agents: Choice[]; factories: Choice[]; divisions: Choice[];
  roles: Choice[]; scopes: Scope[]; databaseNames: string[] };
type Labels = (typeof adminCopy)['en'];

function rowKey(row: RecordRow) { return row.object_key ?? String(row.id); }

function choiceName(choices: Choice[], id?: number) {
  return choices.find(choice => choice.id === id)?.name ?? (id ? `#${id}` : '');
}

function recordName(area: Area, row: RecordRow, text: Labels) {
  if (area === 'agents') return row.name;
  if (area === 'assignments') return row.agent_code;
  if (area === 'databases') return row.database_name;
  return row.object_name ? `${row.database_name}.${row.schema_name}.${row.object_name}` : text.unknown;
}

function fieldsForTags(text: Labels, data: Catalog) {
  return [
    { key: 'factories', label: text.factory, choices: data.factories },
    { key: 'divisions', label: text.division, choices: data.divisions },
    { key: 'roles', label: text.role, choices: data.roles },
  ] as const;
}

function ListContext({ area, search, page, filters }: { area: Area; search: string; page: number; filters: Record<string, string> }) {
  return <>
    <input name="area" type="hidden" value={area} />
    <input name="q" type="hidden" value={search} />
    <input name="page" type="hidden" value={page} />
    {Object.entries(filters).map(([name, value]) => <input key={name} name={name} type="hidden" value={value} />)}
  </>;
}

function AddDatabaseAssignment({ data, text, search, page, filters }: {
  data: Catalog; text: Labels; search: string; page: number; filters: Record<string, string>;
}) {
  return <section className="card ai-editor">
    <h2>{text.addAssignment}</h2>
    <form action={saveAiRecord} className="ai-editor-form">
      <ListContext area="databases" search={search} page={page} filters={filters} />
      <input name="mode" type="hidden" value="add" />
      <label>{text.database}<select name="databaseName" defaultValue={filters.database ?? ''} required>
        <option value="">{text.chooseDatabase}</option>
        {data.databaseNames.map(name => <option key={name} value={name}>{name}</option>)}
      </select></label>
      <DatabaseScopeFields factories={data.factories} divisions={data.divisions} scopes={data.scopes} text={text} />
      <div className="actions">
        <button type="submit">{text.addAssignment}</button>
        <Link href={adminUrl('databases', search, page, filters)}>{text.cancel}</Link>
      </div>
    </form>
  </section>;
}

function Editor({ area, row, data, text, search, page, filters }: {
  area: Area; row: RecordRow; data: Catalog; text: Labels; search: string; page: number; filters: Record<string, string>;
}) {
  const scope = `${row.factory_id}:${row.division_id}`;
  const matchesScope = data.scopes.some(option => `${option.factoryId}:${option.divisionId}` === scope);
  const review = row.reviewed ?? row.draft;
  const tagFields = fieldsForTags(text, data);
  return <section className="card ai-editor">
    <h2>{text.edit} · {recordName(area, row, text)}</h2>
    {row.object_key && <p><code>{row.object_key}</code> · {text.version} {row.version}</p>}
    {area === 'catalog' && row.draft && <details>
      <summary>{text.draftDetails}</summary>
      <p>{row.draft.reason}</p>
      <ul>{tagFields.map(field => <li key={field.key}>
        {field.label} · {row.draft?.[field.key]?.map(id => choiceName(field.choices, id)).join(', ') || '—'}
      </li>)}</ul>
    </details>}
    <form action={saveAiRecord} className="ai-editor-form">
      <ListContext area={area} search={search} page={page} filters={filters} />
      <input name="key" type="hidden" value={rowKey(row)} />
      <input name="revision" type="hidden" value={row.revision} />
      {area === 'agents' && <>
        <label>{text.name}<input name="name" defaultValue={row.name} required maxLength={100} /></label>
        <label>{text.description}<textarea name="description" defaultValue={row.description ?? ''} maxLength={1000} rows={3} /></label>
        <label>{text.agentType}<select name="agentType" defaultValue={row.agent_type}>
          {agentTypes.map(type => <option key={type} value={type}>{text[type]}</option>)}
        </select></label>
        <label>{text.parent}<select name="parentId" defaultValue={row.parent_agent_id ?? ''}>
          <option value="">{text.noParent}</option>
          {data.agents.filter(agent => agent.id !== row.id).map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
        </select></label>
      </>}
      {area === 'assignments' && <label>{text.agent}<select name="agentId" defaultValue={row.agent_id} required>
        {data.agents.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
      </select></label>}
      {area === 'databases' && <>
        <label>{text.database}<input name="databaseName" defaultValue={row.database_name} required maxLength={128} /></label>
        <DatabaseScopeFields key={rowKey(row)} factories={data.factories} divisions={data.divisions} scopes={data.scopes}
          factoryId={row.factory_id} divisionId={row.division_id} text={text} />
      </>}
      {area === 'assignments' && <label>{text.scope}
        <select name="scope" defaultValue={scope} required>
          {!matchesScope && <option value={scope}>{choiceName(data.factories, row.factory_id)} · {choiceName(data.divisions, row.division_id)}</option>}
          {data.scopes.map(({ factoryId, divisionId }) => <option key={`${factoryId}:${divisionId}`} value={`${factoryId}:${divisionId}`}>
            {choiceName(data.factories, factoryId)} · {choiceName(data.divisions, divisionId)}
          </option>)}
        </select>
      </label>}
      {(area === 'agents' || area === 'assignments') && <label className="ai-checkbox">
        <input name="active" type="checkbox" defaultChecked={row.is_active} />{text.active}
      </label>}
      {area === 'catalog' && <>
        <div className="ai-tag-grid">
          {tagFields.map(({ key, label, choices }) => <fieldset key={key}>
            <legend>{label}</legend>
            {choices.map(choice => <label className="ai-checkbox" key={choice.id}>
              <input name={key} type="checkbox" value={choice.id} defaultChecked={review?.[key]?.includes(choice.id)} />{choice.name}
            </label>)}
          </fieldset>)}
        </div>
        <label>{text.reason}<textarea name="reason" defaultValue={review?.reason ?? ''} required maxLength={600} rows={3} /></label>
      </>}
      <div className="actions">
        <button type="submit">{text.save}</button>
        <Link href={adminUrl(area, search, page, filters)}>{text.cancel}</Link>
      </div>
    </form>
  </section>;
}

export default async function AiAdminPage({ searchParams }: {
  searchParams: { area?: string; q?: string; page?: string; edit?: string; state?: string; type?: string; status?: string;
    database?: string; object?: string; category?: string; version?: string;
    factoryIds?: string | string[]; divisionIds?: string | string[]; add?: string };
}) {
  const identity = getHubIdentity();
  if (!identity) redirect('/');
  const language = getLanguage();
  const text = adminCopy[language];
  const area = isArea(searchParams.area) ? searchParams.area : 'agents';
  const search = typeof searchParams.q === 'string' ? searchParams.q.trim().slice(0, 128) : '';
  const page = /^\d{1,4}$/.test(searchParams.page ?? '') ? Math.max(1, Number(searchParams.page)) : 1;
  const filters = adminFilters(area, searchParams);
  const response = await hubRequest('ai-admin/list', { ...identity, area, search, page, ...filters }).catch(() => undefined);
  if (response?.status === 403) redirect('/manager');
  const data: Catalog | undefined = response?.ok ? await response.json() : undefined;
  const editing = data?.rows.find(row => rowKey(row) === searchParams.edit);
  const adding = area === 'databases' && searchParams.add === '1';
  const state = searchParams.state;
  const message = state === 'saved' || state === 'invalid' || state === 'conflict' || state === 'error' ? text[state] : undefined;

  return <>
    <Link href="/manager">{copy[language].portal}</Link>
    <h1>{text.title}</h1>
    <nav className="ai-tabs" aria-label={text.title}>
      {areas.map(item => <Link key={item} href={adminUrl(item, '', 1)} aria-current={area === item ? 'page' : undefined}>{text[item]}</Link>)}
    </nav>
    {message && <p role={state === 'saved' ? 'status' : 'alert'} className={state === 'saved' ? 'status' : 'form-error'}>{message}</p>}
    {!data ? <p role="alert">{text.error}</p> : <>
      {adding ? <AddDatabaseAssignment data={data} text={text} search={search} page={page} filters={filters} />
        : editing && <Editor area={area} row={editing} data={data} text={text} search={search} page={page} filters={filters} />}
      {area === 'databases' && !adding && <Link className="ai-add-assignment" href={adminUrl(area, search, page, { ...filters, add: '1' })}>
        {text.addAssignment}
      </Link>}
      <form action="/manager/ai-admin" className="actions ai-search">
        <input type="hidden" name="area" value={area} />
        {area !== 'catalog' && <label>{text.search}<input type="search" name="q" defaultValue={search} maxLength={128} /></label>}
        {area === 'agents' && <>
          <label>{text.agentType}<select name="type" defaultValue={filters.type ?? ''}>
            <option value="">{text.allTypes}</option>
            {agentTypes.map(type => <option key={type} value={type}>{text[type]}</option>)}
          </select></label>
          <label>{text.status}<select name="status" defaultValue={filters.status ?? ''}>
            <option value="">{text.allStatuses}</option>
            <option value="active">{text.active}</option>
            <option value="inactive">{text.inactive}</option>
          </select></label>
        </>}
        {(area === 'catalog' || area === 'databases') && (
          <label>{text.database}<select name="database" defaultValue={filters.database ?? ''}>
            <option value="">{text.allDatabases}</option>
            {data.databaseNames.map(name => <option key={name} value={name}>{name}</option>)}
          </select></label>
        )}
        {area === 'databases' && <div className="ai-tag-grid ai-assignment-filters">
          {([
            ['factoryIds', text.factory, data.factories],
            ['divisionIds', text.division, data.divisions],
          ] as const).map(([name, label, choices]) => {
            const selected = new Set(filters[name]?.split(','));
            return <fieldset key={name}>
              <legend>{label}</legend>
              {choices.map(choice => <label className="ai-checkbox" key={choice.id}>
                <input name={name} type="checkbox" value={choice.id} defaultChecked={selected.has(String(choice.id))} />
                {choice.name}
              </label>)}
            </fieldset>;
          })}
        </div>}
        {area === 'catalog' && <>
          <label>{text.objectName}<input className="ai-object-filter" type="search" name="object" defaultValue={filters.object} maxLength={257} /></label>
          <label>{text.category}<select name="category" defaultValue={filters.category ?? ''}>
            <option value="">{text.allCategories}</option>
            {catalogCategories.map(category => <option key={category} value={category}>{text[category]}</option>)}
          </select></label>
          <label>{text.status}<select name="status" defaultValue={filters.status ?? ''}>
            <option value="">{text.allStatuses}</option>
            {catalogStatuses.map(status => <option key={status} value={status}>{text[status]}</option>)}
          </select></label>
          <label>{text.version}<input className="ai-version-filter" type="number" name="version" min={1} max={2147483647} step={1} defaultValue={filters.version} /></label>
        </>}
        <button type="submit">{area === 'assignments' ? text.search : text.filter}</button>
      </form>
      {data.rows.length ? <div className="ai-table-wrap card">
        <table>
          <thead><tr>
            {area === 'catalog' ? <>
              <th>{text.database}</th><th>{text.objectName}</th><th>{text.category}</th><th>{text.status}</th><th>{text.version}</th>
            </> : <>
              <th>{text.record}</th>
              {area === 'agents' ? <><th>{text.agentType}</th><th>{text.status}</th></> : <th>{text.details}</th>}
            </>}
            <th>{text.edit}</th>
          </tr></thead>
          <tbody>{data.rows.map(row => <tr key={rowKey(row)}>
            {area === 'catalog' && <td>{row.database_name ?? '—'}</td>}
            <td>{area === 'catalog' && row.object_name ? `${row.schema_name}.${row.object_name}` : recordName(area, row, text)}
              {area === 'agents' && <span className="ai-record-subtitle">{row.code}</span>}
              {area === 'catalog' && !row.object_name && <code className="ai-record-subtitle">{row.object_key}</code>}
            </td>
            {area === 'agents' ? <>
              <td>{row.agent_type && text[row.agent_type]}</td>
              <td>{row.is_active ? text.active : text.inactive}</td>
            </> : area === 'catalog' ? <>
              <td>{row.object_kind ? text[row.object_kind] : '—'}</td>
              <td>{row.reviewed ? text.reviewed : row.draft ? text.draft : text.unclassified}</td>
              <td>{row.version}</td>
            </> : <td>
              {area === 'assignments' && `${choiceName(data.factories, row.factory_id)} · ${choiceName(data.divisions, row.division_id)} · ${row.is_active ? text.active : text.inactive}`}
              {area === 'databases' && `${choiceName(data.factories, row.factory_id)} · ${choiceName(data.divisions, row.division_id)}`}
            </td>}
            <td><Link href={adminUrl(area, search, page, { ...filters, edit: rowKey(row) })}>{text.edit}<span className="sr-only"> {recordName(area, row, text)}</span></Link></td>
          </tr>)}</tbody>
        </table>
      </div> : <p>{text.empty}</p>}
      {(page > 1 || data.more) && <nav className="ai-tabs" aria-label={text[area]}>
        {page > 1 && <Link href={adminUrl(area, search, page - 1, filters)}>{text.previous}</Link>}
        {data.more && <Link href={adminUrl(area, search, page + 1, filters)}>{text.next}</Link>}
      </nav>}
    </>}
  </>;
}
