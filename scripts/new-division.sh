#!/usr/bin/env bash
# usage: pnpm new:division <name> <port> "<Title>"   e.g. pnpm new:division purchasing 4007 Purchasing
N=$1; P=$2; T=$3
[ -z "$N" ] && { echo "usage: new:division <name> <port 4007-4019> <Title>"; exit 1; }
cp -r apps/finance apps/$N
sed -i "s/finance/$N/g; s/4002/$P/g; s/Finance/$T/g" apps/$N/package.json apps/$N/app/layout.tsx apps/$N/app/page.tsx apps/$N/app/workflows/page.tsx
mkdir -p apps/$N/workflows
cp packages/shared/registry/example.incoming-inspection.workflow.json apps/$N/workflows/incoming-inspection.workflow.json
echo "Created apps/$N on port $P and seeded its workflow template. Tools remain defined in packages/shared/registry/tools.registry.json. Then: INSERT into JARVIS_DB.divisions(code,name,ui_port)."
