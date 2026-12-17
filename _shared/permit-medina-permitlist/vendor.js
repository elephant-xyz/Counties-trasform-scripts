// ---- Medina County OH "Permits Issued" day list reader (_shared/permit-medina-permitlist/vendor.js), for county-scripts
// medina-oh/permit/medina-oh-county-building.js captures: input.html is permitList.php?code=R|C&sDate=..&eDate=.., the one-day
// list of the permit's issue date (the portal has no page for one permit). Sections "Building Permits", "Electrical
// Permits", "HVAC Permits"; each entry is a 6-cell row: issue date (+ estimated value, Building), permit number (+ PPN,
// Building), project type / location / township, owner, contractor, electrician. rows() returns every entry; the
// config sets listSelect, so the handler keeps the entry whose permit number captures.json names (the first one: the
// Building entry, which carries the PPN, comes before the same permit's Electrical/HVAC entries). Read: permit number,
// project type and section, issue date, PPN (county parcel number), location street line, contractor (else the
// electrician). The estimated value is not a fee and owner names are not read. The township is not a postal city.
const VENDOR = {
  name: "medina-permitlist",
  rows(text) {
    const unent = (s) => String(s == null ? "" : s).replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'");
    const lines = (s) => unent(s).split("\n").map((l) => l.replace(/[ \t\r]+/g, " ").trim()).filter(Boolean);
    const html = String(text);
    if (!/Permits Issued/i.test(html)) throw new Error("page is not a Medina Permits Issued list");
    const out = [];
    let section = null;
    // split on the outer entry rows: a <tr> whose first cell is valign="top"
    const parts = html.split(/<tr>\s*(?=<td valign="top">)|<b><u>/i);
    for (const part of parts) {
      const sec = /^([A-Za-z ]+) Permits:<\/u>/.exec(part);
      if (sec) {
        section = sec[1].trim();
        continue;
      }
      // the six top-level cells of one entry (nested owner/contractor tables are kept whole inside their cell)
      const cells = [];
      let i = 0;
      while (cells.length < 6) {
        const start = part.indexOf('<td valign="top">', i);
        if (start < 0) break;
        let depth = 0;
        let j = start;
        const re = /<(\/?)td\b[^>]*>/gi;
        re.lastIndex = start;
        let m;
        while ((m = re.exec(part))) {
          depth += m[1] ? -1 : 1;
          if (depth === 0) {
            j = m.index + m[0].length;
            break;
          }
        }
        cells.push(part.slice(start + 17, j - 5));
        i = j;
      }
      if (cells.length < 6) continue;
      const c0 = lines(cells[0]);
      const c1 = lines(cells[1]);
      const c2 = lines(cells[2]);
      if (!/^[A-Z]{1,2}-\d{5}-\d{2}$/.test(c1[0] || "")) continue;
      out.push({
        section,
        issued: c0[0] || null,
        value: c0[1] || null,
        permit: c1[0],
        ppn: c1[1] || null,
        project: c2[0] || null,
        location: c2[1] || null,
        township: c2[2] || null,
        contractor: lines(cells[4])[0] || null,
        electrician: lines(cells[5])[0] || null,
      });
    }
    if (!out.length) throw new Error("the list has no permits");
    return out;
  },
  normalize(r, CONFIG) {
    const t = (v) => cleanText(v);
    const none = (v) => (v && !/^NONE SPECIFIED$/i.test(v) ? t(v) : null);
    const d = /^(\d{2})\/(\d{2})\/(\d{2})$/.exec(String(r.issued || ""));
    return {
      permit_number: t(r.permit),
      types: [t(r.project), r.section ? t(r.section + " permit") : null].filter(Boolean),
      actions: [],
      descriptions: [],
      status: null,
      applied: null,
      issued: d ? `20${d[3]}-${d[1]}-${d[2]}` : null,
      finaled: null,
      completed: null,
      closed: null,
      fee: null,
      contractor: none(r.contractor) || none(r.electrician),
      owner_builder: null,
      parcel: r.ppn ? t(r.ppn) : null,
      address: r.location ? { line: t(r.location), city: null, state: (CONFIG && CONFIG.state) || "OH", zip: null } : null,
    };
  },
};
