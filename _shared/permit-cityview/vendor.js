// ---- CityView Portal reader (_shared/permit-cityview/vendor.js), for county-scripts permit/cityview.js captures:
// input.html is the public Permit/Status page of one permit. Fields are read by their data-cy markers
// (inp-permitNumber, inp-applicationType, inp-applicationStatus, inp-workclass, inp-description, inp-dateApplication,
// inp-subpermitType0, inp-dateIssued0) and the Locations block (Property = parcel number, Address = site address).
// Plain pattern reading, so the handler needs no HTML library.
const VENDOR = {
  name: "cityview",
  rows(text) {
    const unent = (s) => String(s).replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&#x27;/g, "'").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
    const cy = (name) => {
      const m = new RegExp("data-cy=[\"']" + name + "[\"'][^>]*>([\\s\\S]*?)</", "i").exec(text);
      return m ? unent(m[1]) || null : null;
    };
    const permit = cy("inp-permitNumber");
    if (!permit) throw new Error("page has no inp-permitNumber");
    const loc = /id=['"]locations['"][\s\S]*?<\/fieldset>/i.exec(text);
    const block = loc ? loc[0] : "";
    const after = (label) => {
      const m = new RegExp(">\\s*" + label + "\\s*</span>[\\s\\S]*?<span[^>]*>([\\s\\S]*?)</span>", "i").exec(block);
      return m ? unent(m[1]) || null : null;
    };
    return [{
      permit, type: cy("inp-applicationType"), status: cy("inp-applicationStatus"), workclass: cy("inp-workclass"),
      description: cy("inp-description"), applied: cy("inp-dateApplication"), subtype: cy("inp-subpermitType0"),
      issued: cy("inp-dateIssued0"), property: after("Property"), address: after("Address"),
    }];
  },
  normalize(rec) {
    const m = rec.address ? /^(.*?),\s*([^,]+),\s*([A-Z]{2})\s+(\d{5})/.exec(rec.address) : null;
    return {
      permit_number: rec.permit,
      types: [rec.type, rec.subtype, rec.workclass].filter((v) => v && !/^not applicable$/i.test(v)),
      actions: [rec.workclass].filter((v) => v && !/^not applicable$/i.test(v)),
      descriptions: [rec.description].filter(Boolean),
      status: rec.status,
      applied: rec.applied,
      issued: rec.issued,
      finaled: null,
      completed: null,
      closed: null,
      fee: null,
      contractor: null,
      owner_builder: null,
      parcel: rec.property,
      address: m ? { line: m[1], city: m[2], state: m[3], zip: m[4] } : rec.address ? { line: rec.address } : null,
    };
  },
};
