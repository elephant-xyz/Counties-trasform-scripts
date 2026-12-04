import { describe, expect, it } from "vitest";

import { createAccelaHttpClient, parseAccelaRecordDetails } from "../src/permits/adapters/accela-http.mjs";
import { parseAccelaSearchPage } from "../src/permits/adapters/accela.mjs";

const CONDITIONS = "ctl00$PlaceHolderMain$capConditions$gdvList$ctl07";
const INSPECTIONS = "ctl00$PlaceHolderMain$InspectionList$gvListCompleted$ctl14";
const row = (id, by = "Result by: DSD") =>
  `<tr><td>Pass 1035 Final Frame (${id}) ${by} on 10/18/2024 at 02:05 PM</td><td><a>View Details</a></td></tr>`;
const condition = (name) =>
  `<span id="x_lblGeneralConditionsInfo"><div>${name}</div><div>Post the address.</div><div>Applied | Notice | 07/18/2018</div></span>`;
const next = (target) => `<a href="javascript:__doPostBack('${target}','')">Next ></a>`;
const page = (rows, pagers = "") =>
  `<form><input name="__VIEWSTATE" value="x"></form>${pagers}<table><tr><td>Completed (3)</td></tr>${rows}</table>`;

describe("Accela record page over HTTP", () => {
  it("reads the whole condition and inspection lists, each by its own pager", async () => {
    const posts = [
      page("") + condition("DS0020"),
      page(row(1), next(CONDITIONS) + next(INSPECTIONS)),
      page(row(2, "Cancelled by: Pat Doe"), next(CONDITIONS) + next(INSPECTIONS)),
      page(row(3), next(CONDITIONS)),
    ];
    const targets = [];
    const client = createAccelaHttpClient({
      config: { agencyCode: "PIMA", module: "Building", maximumSearchPages: 1 },
      pacer: { wait: async () => {}, ok() {}, limited() {} },
      options: {
        fetchImpl: async (url, { method, body }) => {
          if (/CapDetail\.aspx\//.test(url)) return new Response('{"d":""}');
          if (method === "GET") return new Response(page("", next(CONDITIONS)) + condition("DS0010"));
          targets.push(new URLSearchParams(body).get("__EVENTTARGET"));
          return new Response(posts[targets.length - 1]);
        },
      },
    });
    const found = await client.detail("https://example.test/Cap/CapDetail.aspx?capID1=1");
    expect(found.inspections.map((entry) => entry.inspectionId)).toEqual(["1", "2", "3"]);
    expect(found.conditions.map((entry) => entry.name)).toEqual(["DS0010", "DS0020"]);
    expect(found.conditions[0]).toEqual({
      name: "DS0010",
      description: "Post the address.",
      status: "Applied",
      severity: "Notice",
      date: "2018-07-18",
    });
    expect(targets).toHaveLength(4);
    expect(targets[0]).toBe(CONDITIONS);
    expect(targets.slice(1).every((target) => target.includes("$InspectionList$"))).toBe(true);
  });

  it("reads application fields in both portal layouts", () => {
    const title = '<div class="MoreDetail_ItemTitle">BUILDING GENERAL</div>';
    const label = '<span class="ACA_SmLabelBolder">Number of Stories: </span>';
    const value = '<span class="ACA_SmLabel">2</span>';
    for (const fields of [`<div>${label}${value}</div>`, `<div>${label}</div><div>${value}</div>`]) {
      const details = parseAccelaRecordDetails(
        `<div id="tab-record_detail">Lot:80<span id="x_tbASIList">${title}${fields}</span></div>`,
      );
      expect(details.applicationInformation).toEqual([
        { group: "BUILDING GENERAL", label: "Number of Stories", value: "2" },
      ]);
      expect(details.text).toContain("Lot:80");
    }
  });

  it("counts unsubmitted drafts apart and leaves an open-ended total unknown", () => {
    const search = (total) =>
      parseAccelaSearchPage(
        `<span class="ACA_SmLabel">Showing 1-2 of ${total}</span>
         <span id="a_lblPermitNumber">26TMP-017973</span>
         <a href="/PIMA/Cap/CapDetail.aspx?capID1=1"><span id="b_lblPermitNumber">P26BP07417</span></a>`,
        { pageUrl: "https://example.test/" },
      );
    expect(search("2")).toMatchObject({ drafts: 1, reportedTotal: 2 });
    expect(search("2").references).toHaveLength(1);
    expect(search("100+").reportedTotal).toBeNull();
  });
});
