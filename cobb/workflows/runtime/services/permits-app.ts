/**
 * PermitHarvest-only Restate endpoint, in its own Node process.
 *
 *   PERMIT_SERVICES_PORT=19081 node --env-file-if-exists=.env services/permits-app.ts
 *   POST <admin>/deployments {"uri":"http://127.0.0.1:19081/"}
 *
 * Registering it makes this process the latest deployment for PermitHarvest
 * only; Parcel, CountyLedger and the rest stay on the main services process.
 * Bulk-linked permit reads re-hash the snapshot file on every call, so this
 * keeps that CPU and GC off the appraisal process's event loop.
 */
import * as restate from "@restatedev/restate-sdk";

import { permitHarvest } from "./permits.ts";
import { dataRoot } from "./lib/config.ts";

const port = Number(process.env.PERMIT_SERVICES_PORT ?? 19081);

restate.serve({ services: [permitHarvest], port });

process.stdout.write(
  `${JSON.stringify({
    event: "oracle_permit_services_listening",
    port,
    services: [permitHarvest.name],
    dataDir: dataRoot(),
  })}\n`,
);
