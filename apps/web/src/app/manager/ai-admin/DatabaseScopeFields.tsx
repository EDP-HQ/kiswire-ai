'use client';

import { useState } from 'react';

type Choice = { id: number; name: string };
type Scope = { factoryId: number; divisionId: number };

export function DatabaseScopeFields({ factories, divisions, scopes, factoryId, divisionId, text }: {
  factories: Choice[]; divisions: Choice[]; scopes: Scope[]; factoryId?: number; divisionId?: number;
  text: { factory: string; division: string; chooseFactory: string; chooseDivision: string };
}) {
  const [factory, setFactory] = useState(factoryId ? String(factoryId) : '');
  const [division, setDivision] = useState(divisionId ? String(divisionId) : '');
  const availableFactories = factories.filter(choice => choice.id === factoryId ||
    scopes.some(scope => scope.factoryId === choice.id));
  const availableDivisions = divisions.filter(choice => scopes.some(scope =>
    String(scope.factoryId) === factory && scope.divisionId === choice.id) ||
    (Number(factory) === factoryId && choice.id === divisionId));
  return <>
    <label>{text.factory}
      <select name="assignmentFactory" required value={factory} onChange={event => {
        setFactory(event.target.value);
        setDivision('');
      }}>
        <option value="">{text.chooseFactory}</option>
        {factoryId && !availableFactories.some(choice => choice.id === factoryId) &&
          <option value={factoryId}>#{factoryId}</option>}
        {availableFactories.map(choice => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
      </select>
    </label>
    <label>{text.division}
      <select name="assignmentDivision" required disabled={!factory} value={division}
        onChange={event => setDivision(event.target.value)}>
        <option value="">{text.chooseDivision}</option>
        {divisionId && Number(factory) === factoryId && !availableDivisions.some(choice => choice.id === divisionId) &&
          <option value={divisionId}>#{divisionId}</option>}
        {availableDivisions.map(choice => <option key={choice.id} value={choice.id}>{choice.name}</option>)}
      </select>
    </label>
  </>;
}
