// ---- LAMA OneStop public permit page reader (_shared/permit-lama-onestop/vendor.js), for county-scripts
// berkeley-wv/permit/berkeley-wv-county-onestop.js captures: input.html is PrmtView.aspx?ref=<reference>, the public
// page of one permit: header cards (permit number, type, location: a street line or "Parcel: <number>"), Description,
// Details (Name / Value: Type of Work, Estimated Construction Value, ...), Status Information (Name / Completed / Date:
// Application Submittal, Issuance, Certificate of Completion, Finalize), Fees (Type / Amount / Paid), Inspections and
// Contractors (Name / License). Read: applied = Application Submittal date, issued = Issuance date, completed =
// Certificate of Completion date, finaled = Finalize date (each only when Completed is Yes); fee = the sum of the paid
// fee lines; contractor = the first contractor line. The page prints no city or ZIP: CONFIG.state is used. Plain
// pattern reading, so the handler needs no HTML library.
const VENDOR = {
  name: "lama-onestop",
  rows(text) {
    const unent = (s) => String(s == null ? "" : s).replace(/<[^>]+>/g, " ").replace(/&nbsp;|&#160;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;|&#x27;|&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n))).replace(/\s+/g, " ").trim();
    const html = String(text).replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ");
    const area = html.indexOf('id="printArea"');
    if (area < 0) throw new Error("page has no permit (printArea)");
    // header cards: <h4 class="card-title">VALUE</h4><p class="card-text">LABEL</p>
    const cards = {};
    const re = /<h4 class="card-title[^"]*">([\s\S]*?)<\/h4>\s*<p class="card-text">([\s\S]*?)<\/p>/gi;
    let m;
    while ((m = re.exec(html.slice(area)))) cards[unent(m[2]).toLowerCase()] = unent(m[1]);
    // sections: <h5 class="section-title">NAME</h5> then a paragraph or a table
    const sections = {};
    const parts = html.slice(area).split(/<h5 class="section-title">/i).slice(1);
    for (const p of parts) {
      const name = unent(p.slice(0, p.indexOf("</h5>"))).toLowerCase();
      const body = p.slice(p.indexOf("</h5>") + 5);
      const table = /<table[\s\S]*?<\/table>/i.exec(body);
      if (table) {
        const rows = (table[0].match(/<tr[\s\S]*?<\/tr>/gi) || []).map((tr) => (tr.match(/<t[dh][^>]*>[\s\S]*?<\/t[dh]>/gi) || []).map(unent));
        sections[name] = { head: rows[0] || [], rows: rows.slice(1) };
      } else {
        const para = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(body);
        sections[name] = { text: para ? unent(para[1]) : null };
      }
    }
    if (!cards.permit) throw new Error("page has no permit number");
    return [{ cards, sections }];
  },
  normalize(r, CONFIG) {
    const t = (v) => cleanText(v);
    const sec = (n) => r.sections[n] || {};
    const detail = (name) => {
      for (const row of sec("details").rows || []) if (String(row[0] || "").toLowerCase() === name.toLowerCase()) return t(row[1]);
      return null;
    };
    const step = (name) => {
      for (const row of sec("status information").rows || []) if (String(row[0] || "").toLowerCase() === name.toLowerCase() && /^yes$/i.test(String(row[1] || ""))) return t(row[2]);
      return null;
    };
    let fee = 0;
    let anyFee = false;
    for (const row of sec("fees").rows || []) {
      const amt = /\$?\s*([\d,]+\.?\d*)/.exec(String(row[1] || ""));
      if (amt && /^yes$/i.test(String(row[2] || ""))) {
        fee += Number(amt[1].replace(/,/g, ""));
        anyFee = true;
      }
    }
    const loc = t(r.cards.location);
    const parcelM = loc ? /^Parcel:\s*(\S+)/i.exec(loc) : null;
    const contractors = (sec("contractors").rows || []).map((row) => t(row[0])).filter(Boolean);
    const role = detail("Applicant Role");
    return {
      permit_number: t(r.cards.permit),
      types: [t(r.cards.type), detail("Type of Work")].filter(Boolean),
      actions: [detail("Type of Work")].filter(Boolean),
      descriptions: [t(sec("description").text)].filter(Boolean),
      status: null,
      applied: step("Application Submittal"),
      issued: step("Issuance"),
      finaled: step("Finalize"),
      completed: step("Certificate of Completion"),
      closed: null,
      fee: anyFee ? fee.toFixed(2) : null,
      contractor: contractors[0] || null,
      owner_builder: role == null ? null : /owner\s*-\s*(acting as|self|doing)/i.test(role) ? true : /hiring contractor/i.test(role) ? false : null,
      parcel: parcelM ? parcelM[1] : null,
      address: loc && !parcelM ? { line: loc, city: null, state: (CONFIG && CONFIG.state) || null, zip: null } : null,
    };
  },
};
