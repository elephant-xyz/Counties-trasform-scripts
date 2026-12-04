import { describe, expect, it } from "vitest";

import { createAccelaHttpClient } from "../src/permits/adapters/accela-http.mjs";

const row = (id, by = "Result by: DSD") =>
  `<tr><td>Pass 1035 Final Frame (${id}) ${by} on 10/18/2024 at 02:05 PM</td><td><a>View Details</a></td></tr>`;
const next = (target) => `<a href="javascript:__doPostBack('${target}','')">Next ></a>`;
const page = (rows, pagers = "") =>
  `<form><input name="__VIEWSTATE" value="x"></form>${pagers}<table><tr><td>Completed (3)</td></tr>${rows}</table>`;

describe("Accela record page over HTTP", () => {
  it("reads the whole inspection list, past other lists' pagers", async () => {
    const conditions = next("ctl00$PlaceHolderMain$capConditions$gdvList$ctl07");
    const inspections = next("ctl00$PlaceHolderMain$InspectionList$gvListCompleted$ctl14");
    const grid = [
      page(row(1), conditions + inspections),
      page(row(2, "Cancelled by: Pat Doe"), conditions + inspections),
      page(row(3), conditions),
    ];
    const targets = [];
    const client = createAccelaHttpClient({
      config: { agencyCode: "PIMA", module: "Building", maximumSearchPages: 1 },
      pacer: { wait: async () => {}, ok() {}, limited() {} },
      options: {
        fetchImpl: async (url, { method, body }) => {
          if (/CapDetail\.aspx\//.test(url)) return new Response('{"d":""}');
          if (method === "GET") return new Response(page(""));
          targets.push(new URLSearchParams(body).get("__EVENTTARGET"));
          return new Response(grid[targets.length - 1]);
        },
      },
    });
    const { inspections: found } = await client.detail("https://example.test/Cap/CapDetail.aspx?capID1=1");
    expect(found.map((entry) => entry.inspectionId)).toEqual(["1", "2", "3"]);
    expect(targets).toHaveLength(3);
    expect(targets.every((target) => target.includes("$InspectionList$"))).toBe(true);
  });
});
