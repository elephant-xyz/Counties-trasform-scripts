// Real rows from published county address tables (Hillsborough FL, King WA, Travis TX, Wake NC, Lake FL).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAddress, repairCounty, unitRequired, schemaProblem } from '../address.mjs';

const f = (t) => parseAddress(t).fields;

test('condo unit trailing the suffix (Hillsborough)', () => {
  assert.deepEqual(f('11937 DIETZ DR 1, TAMPA, FL 33626'), {
    street_number: '11937', street_pre_directional_text: null, street_name: 'DIETZ', street_suffix_type: 'Dr',
    street_post_directional_text: null, unit_identifier: '1', city_name: 'TAMPA', state_code: 'FL', postal_code: '33626', plus_four_postal_code: null,
  });
  assert.equal(parseAddress('4315 AEGEAN DR 202C, TAMPA, FL 33611').fields.unit_identifier, '202C');
  assert.equal(parseAddress('4315 AEGEAN DR 202C, TAMPA, FL 33611').unitSource, 'trailing');
});

test('pre-directional and numbered street (Hillsborough)', () => {
  const x = f('11733 N 14TH ST, TAMPA, FL 33612');
  assert.equal(x.street_pre_directional_text, 'N');
  assert.equal(x.street_name, '14TH');
  assert.equal(x.street_suffix_type, 'St');
});

test('post-directional and # unit, no city (King)', () => {
  const x = f('31922 45TH PL SW #K-204, WA 98023');
  assert.equal(x.street_name, '45TH');
  assert.equal(x.street_suffix_type, 'Pl');
  assert.equal(x.street_post_directional_text, 'SW');
  assert.equal(x.unit_identifier, 'K-204');
  assert.equal(x.city_name, null);
  assert.equal(x.postal_code, '98023');
});

test('city and state in one segment with ZIP+4 (Wake)', () => {
  const x = f('917 BRIDLEMINE DR, FUQUAY VARINA NC 27526-3703');
  assert.equal(x.city_name, 'FUQUAY VARINA');
  assert.equal(x.state_code, 'NC');
  assert.equal(x.postal_code, '27526');
  assert.equal(x.plus_four_postal_code, '3703');
});

test('multi-word names keep a suffix-like word inside (Hillsborough, Travis)', () => {
  assert.equal(f('5637 PADDOCK TRAIL DR, TAMPA, FL 33624').street_name, 'PADDOCK TRAIL');
  assert.equal(f('19156 GRANGE HALL LOOP, WIMAUMA, FL 33598').street_suffix_type, 'Loop');
  assert.equal(f('106 TOP O THE LAKE DR, LAKEWAY, TX 78734').street_name, 'TOP O THE LAKE');
});

test('explicit designators', () => {
  assert.equal(f('1101 CHANNELSIDE DR STE 400, TAMPA, FL 33602').unit_identifier, '400');
  assert.equal(f('500 MAIN ST APT 3B, RALEIGH, NC 27601').unit_identifier, '3B');
});

test('reasons', () => {
  assert.equal(parseAddress('').reason, 'NO_ADDRESS_TEXT');
  assert.equal(parseAddress(null).reason, 'NO_ADDRESS_TEXT');
  assert.equal(parseAddress('HUMMINGBIRD LN, TX 78732').reason, 'NO_HOUSE_NUMBER');
  assert.equal(parseAddress('EGMONT KEY, ST PETERSBURG, FL 33715').reason, 'NO_HOUSE_NUMBER');
  // Lexicon #240 allows a lone letter inside the name, so a directional word inside it no longer fails the pattern.
  assert.equal(parseAddress('12 AVENUE N OF THE PINES, X, FL 33000').status, 'parsed');
});

test('no suffix: named route keeps its post-directional', () => {
  const x = f('2001 US HIGHWAY 27 N, CLERMONT, FL 34711');
  assert.equal(x.street_name, 'US HIGHWAY 27');
  assert.equal(x.street_post_directional_text, 'N');
});

test('deterministic: same input, same output', () => {
  const t = '31922 45TH PL SW #K-204, WA 98023';
  assert.equal(JSON.stringify(parseAddress(t)), JSON.stringify(parseAddress(t)));
});

test('unit rule (D3), property kinds exactly as the lexicon property_has_address rule', () => {
  assert.equal(unitRequired({ propertyType: 'Unit' }), true);
  assert.equal(unitRequired({ ownershipEstateType: 'Condominium' }), true);
  assert.equal(unitRequired({ ownershipEstateType: 'Timeshare' }), true);
  assert.equal(unitRequired({ ownershipEstateType: 'NonWarrantableCondo' }), true);
  assert.equal(unitRequired({ structureForm: 'ApartmentUnit' }), true);
  assert.equal(unitRequired({ structureForm: 'Loft' }), true);
  // A whole apartment complex (Dallas 00000119032000000, 1917 ASHBY ST) needs no unit; nor does a property_type
  // the lexicon rule does not name, unless its estate or structure form does.
  assert.equal(unitRequired({ propertyType: 'Apartment', structureForm: 'MultiFamily5Plus' }), false);
  assert.equal(unitRequired({ propertyType: 'Apartment' }), false);
  assert.equal(unitRequired({ propertyType: 'Condominium' }), false);
  assert.equal(unitRequired({ propertyType: 'Condominium', ownershipEstateType: 'Condominium' }), true);
  assert.equal(unitRequired({ ownershipEstateType: 'Cooperative' }), true);
  assert.equal(unitRequired({ propertyType: 'SingleFamily', parcelsAtStreetAddress: 3 }), true);
  assert.equal(unitRequired({ propertyType: 'SingleFamily' }), false);
});

test('county repair: every row ends repaired or with one reason', () => {
  const rows = [
    { id: 'a', parcelId: 'P1', text: '4315 AEGEAN DR 201, TAMPA, FL 33611', propertyType: 'Condominium' },
    { id: 'b', parcelId: 'P2', text: '4315 AEGEAN DR 202, TAMPA, FL 33611', propertyType: 'Condominium' },
    { id: 'c', parcelId: 'P3', text: '4315 AEGEAN DR, TAMPA, FL 33611', propertyType: 'Condominium' },
    { id: 'd', parcelId: 'P4', text: '8609 DRIFTWOOD DR, TAMPA, FL 33615', propertyType: 'SingleFamily' },
    { id: 'e', parcelId: 'P5', text: '8609 DRIFTWOOD DR, TAMPA, FL 33615', propertyType: 'SingleFamily' },
    { id: 'f', parcelId: null, text: '1 ANY ST, TAMPA, FL 33600' },
    { id: 'g', parcelId: 'P7', text: '' },
  ];
  const out = Object.fromEntries(repairCounty(rows).map((r) => [r.id, r.status === 'repaired' ? 'repaired' : r.reason]));
  assert.deepEqual(out, {
    a: 'repaired', b: 'repaired', c: 'UNIT_REQUIRED_NOT_FOUND',
    d: 'UNIT_REQUIRED_NOT_FOUND', e: 'UNIT_REQUIRED_NOT_FOUND',
    f: 'NO_PARCEL_MATCH', g: 'NO_ADDRESS_TEXT',
  });
  assert.equal(repairCounty(rows).length, rows.length);
});

test('county quirks seen in the 46-county sample', () => {
  // Maricopa: unit written twice
  assert.equal(f('17200 W BELL RD 1785 #1785, SURPRISE, AZ 85374').unit_identifier, '1785');
  // Clark: house number 0 means none
  assert.equal(parseAddress('0, BUNKERVILLE, NV 89007').reason, 'NO_HOUSE_NUMBER');
  // Jackson: "U S RD"
  assert.equal(f('3511 OLD U S RD, MARIANNA, FL 32446').street_name, 'OLD US');
  // Los Angeles: unit as its own segment, city + ZIP with no state, ZIP+4 of 0000 is empty
  const la = f('4080 GLENCOE AVE, 219, MARINA DEL REY 90292-0000');
  assert.equal(la.unit_identifier, '219');
  assert.equal(la.city_name, 'MARINA DEL REY');
  assert.equal(la.postal_code, '90292');
  assert.equal(la.plus_four_postal_code, null);
  assert.equal(f('820 N FORMOSA LANE, LOS ANGELES 90046-7612').city_name, 'LOS ANGELES');
  // Still: "CITY ST ZIP" keeps the state
  assert.equal(f('917 BRIDLEMINE DR, FUQUAY VARINA NC 27526-3703').state_code, 'NC');
  // Mecklenburg: comma-less "STREET CITY ST" when city/state hint is provided
  const meck = parseAddress('15915 BEATTIES FORD RD HUNTERSVILLE NC', { city: 'HUNTERSVILLE', state: 'NC' });
  assert.equal(meck.status, 'parsed');
  assert.equal(meck.fields.street_number, '15915');
  assert.equal(meck.fields.street_name, 'BEATTIES FORD');
  assert.equal(meck.fields.street_suffix_type, 'Rd');
  assert.equal(meck.fields.city_name, 'HUNTERSVILLE');
  assert.equal(meck.fields.state_code, 'NC');
});

test('Baker FL: spelled-out direction before the only suffix is the street name', () => {
  const x = f('124 NORTH BLVD W, MACCLENNY, FL 32063');
  assert.equal(x.street_pre_directional_text, null);
  assert.equal(x.street_name, 'NORTH');
  assert.equal(x.street_suffix_type, 'Blvd');
  assert.equal(x.street_post_directional_text, 'W');
  assert.equal(f('330 EAST BLVD S, MACCLENNY, FL 32063').street_name, 'EAST');
  // Still a pre-directional when a name follows it
  assert.equal(f('11733 N 14TH ST, TAMPA, FL 33612').street_pre_directional_text, 'N');
});

test("Baker FL: apostrophes dropped (USPS), so \"'S\" is not read as a directional", () => {
  assert.equal(f("10799 HARRY'S PL, GLEN ST MARY, FL 32040").street_name, 'HARRYS');
  assert.equal(f("10150 JARED & SARAH'S PLACE, SANDERSON, FL 32087").street_name, 'JARED & SARAHS');
});

test('Baker FL: several addresses in one text are UNPARSEABLE, not a unit', () => {
  for (const t of ['39 MCIVER AVE & 41 MCIVER W, MACCLENNY, FL 32063', '5893 CLOVER DR & 5975, MACCLENNY, FL 32063',
    '600 BIG OAK CT APT 109 & 111, MACCLENNY, FL 32063', '16049 US HWY 90 & I-10, SANDERSON, FL 32087',
    '14850 RYBA RD CR 23D, GLEN ST MARY, FL 32040', '472 CANARY LN(472,474,482,484, MACCLENNY, FL 32063'])
    assert.equal(parseAddress(t).reason, 'UNPARSEABLE', t);
});

test('Baker FL: repeated city, bare designator and LT after the street', () => {
  const a = f('8504 HILLCREST DR MACCLENNY, MACCLENNY, FL 32063');
  assert.equal(a.street_name, 'HILLCREST'); assert.equal(a.unit_identifier, null);
  assert.equal(f('351 LOWDER ST N APT, MACCLENNY, FL 32063').unit_identifier, null);
  assert.equal(f('7425 OAKRIDGE LOOP LOT 25, GLEN ST MARY, FL 32040').unit_identifier, '25');
  assert.equal(f('3903 E M SPENCE RD LT 10, MACCLENNY, FL 32063').unit_identifier, '10');
  assert.equal(f('28 MARTHA DR A, MACCLENNY, FL 32063').unit_identifier, 'A');
});

test('Baker FL: initials containing E/W are a valid street name under lexicon #240', () => {
  assert.equal(f('6040 C W WEBB RD, MACCLENNY, FL 32063').street_name, 'C W WEBB');
});

test('unit rule: only homes sharing an address need a unit (decision Dec 3)', () => {
  const rows = [
    { id: 'home', parcelId: 'P1', text: '1051 EAGLE CREEK WAY, MACCLENNY, FL 32063', propertyType: 'SingleFamily' },
    { id: 'lot', parcelId: 'P2', text: '1051 EAGLE CREEK WAY, MACCLENNY, FL 32063', propertyType: 'LandParcel' },
    { id: 'h1', parcelId: 'P3', text: '20 OAK ST, MACCLENNY, FL 32063', propertyType: 'SingleFamily' },
    { id: 'h2', parcelId: 'P4', text: '20 OAK ST, MACCLENNY, FL 32063', propertyType: 'ManufacturedHousing' },
    { id: 'l1', parcelId: 'P5', text: '9 PINE RD, MACCLENNY, FL 32063', propertyType: 'VacantLand' },
    { id: 'l2', parcelId: 'P6', text: '9 PINE RD, MACCLENNY, FL 32063', propertyType: 'LandParcel' },
  ];
  const out = Object.fromEntries(repairCounty(rows).map((r) => [r.id, r.status === 'repaired' ? 'repaired' : r.reason]));
  assert.deepEqual(out, {
    home: 'repaired', lot: 'repaired',
    h1: 'UNIT_REQUIRED_NOT_FOUND', h2: 'UNIT_REQUIRED_NOT_FOUND',
    l1: 'MULTIPLE_PARCEL_MATCH', l2: 'MULTIPLE_PARCEL_MATCH',
  });
});

test('two-letter county suffixes CR, BV, PY, TL, only for a text that does not parse otherwise (Mecklenburg)', () => {
  const x = f('18341 TORRENCE CHAPEL ESTATES CR, CORNELIUS, NC');
  assert.deepEqual([x.street_name, x.street_suffix_type], ['TORRENCE CHAPEL ESTATES', 'Cir']);
  assert.equal(f('19190 RIVER CROSSING BV, DAVIDSON, NC').street_suffix_type, 'Blvd');
  assert.equal(f('14301 WYNFIELD CREEK PY, HUNTERSVILLE, NC').street_suffix_type, 'Pkwy');
  assert.equal(f('12401 BLUFF MEADOW TL, HUNTERSVILLE, NC').street_suffix_type, 'Trl');
  assert.deepEqual([f('4948 AIRPORT CENTER PY UNIT A, CHARLOTTE, NC').street_suffix_type, f('4948 AIRPORT CENTER PY UNIT A, CHARLOTTE, NC').unit_identifier], ['Pkwy', 'A']);
  assert.deepEqual(parseAddress('12401 BLUFF MEADOW TL HUNTERSVILLE NC', { city: 'HUNTERSVILLE', state: 'NC' }).fields.street_name, 'BLUFF MEADOW');
  // a text that parses without them is unchanged
  assert.deepEqual([f('274 PONDEROSA CR, MOORESVILLE, NC').street_name, f('274 PONDEROSA CR, MOORESVILLE, NC').street_suffix_type], ['PONDEROSA CR', null]);
  // not the last word, or after a bare number: a county road, never a suffix
  assert.deepEqual([f('100 SMITH CR 12').street_name, f('100 SMITH CR 12').street_suffix_type], ['SMITH CR 12', null]);
  assert.equal(parseAddress('11128 TWIN HILLS CR PVT').reason, 'UNPARSEABLE');
  assert.equal(parseAddress('1100 OAK ST 140 CR').reason, 'UNPARSEABLE');
  assert.equal(parseAddress('12611 RIFLEMAN TRL TL, CYPRESS, TX 77429').reason, 'UNPARSEABLE');
  assert.deepEqual([f('500 CR 23').street_name, f('500 CR 23').street_suffix_type], ['CR 23', null]);
});

test('a spelled-out leading direction is a pre-directional, as USPS Pub 28 standardizes it', () => {
  // "SOUTH BEND DR" (Durham NC) reads S + BEND like "WEST MAIN ST" reads W + MAIN; only a direction directly
  // before the sole suffix is the name itself ("NORTH ST", "NORTH BLVD W").
  const x = f('315 SOUTH BEND DR, DURHAM, NC 27713');
  assert.equal(x.street_pre_directional_text, 'S');
  assert.equal(x.street_name, 'BEND');
  assert.equal(f('100 WEST MAIN ST, ROCHESTER, NH 03867').street_pre_directional_text, 'W');
  assert.equal(f('10 NORTH ST, RALEIGH, NC 27601').street_name, 'NORTH');
});

test("a state's numbered route is the street name, not a unit (Johnston NC)", () => {
  const x = f('12340 NC HWY 210, ANGIER, NC 27501');
  assert.equal(x.street_name, 'NC HWY 210');
  assert.equal(x.street_suffix_type, null);
  assert.equal(x.unit_identifier, null);
  assert.equal(f('500 SC HIGHWAY 72, CLINTON, SC 29325').street_name, 'SC HIGHWAY 72');
  assert.equal(f('500 US HIGHWAY 27 N, CLERMONT, FL 34711').street_post_directional_text, 'N');
});

// Samples of 200 real parcels per county on the new lexicon schema (Dec 2026).
test('street, city, ZIP with no state: ZIP read as ZIP, state never invented (Bexar)', () => {
  for (const [t, name, sfx, city, zip] of [
    ['5534 ROSILLO HILL, SAN ANTONIO, 78222', 'ROSILLO', 'Hl', 'SAN ANTONIO', '78222'],
    ['14827 BRANDY BEND, SAN ANTONIO, 78253', 'BRANDY', 'Bnd', 'SAN ANTONIO', '78253'],
    ['1031 GRAHAM BEND, SAN ANTONIO, 78221', 'GRAHAM', 'Bnd', 'SAN ANTONIO', '78221'],
    ['3739 HARVEST DAY, SAN ANTONIO, 78223', 'HARVEST DAY', null, 'SAN ANTONIO', '78223'],
    ['14411 MUDSTONE PL, ELMENDORF, 78112', 'MUDSTONE', 'Pl', 'ELMENDORF', '78112'],
  ]) {
    const x = f(t);
    assert.deepEqual([x.street_name, x.street_suffix_type, x.city_name, x.state_code, x.postal_code], [name, sfx, city, null, zip], t);
  }
  const p4 = f('14411 MUDSTONE PL, ELMENDORF, 78112-1234');
  assert.deepEqual([p4.postal_code, p4.plus_four_postal_code, p4.state_code], ['78112', '1234', null]);
  // A state written in the text is still read; with only "STREET, ZIP" nothing tells city from ZIP, so it stays rejected.
  assert.deepEqual([f('5534 ROSILLO HILL, SAN ANTONIO TX, 78222').city_name, f('5534 ROSILLO HILL, SAN ANTONIO TX, 78222').state_code], ['SAN ANTONIO', 'TX']);
  assert.equal(parseAddress('5534 ROSILLO HILL, 78222').reason, 'SCHEMA_PATTERN_FAIL');
});

test('a stray backtick is dropped like an apostrophe, so it cannot hide the suffix (Denton)', () => {
  const x = f('123 DOUBLE EAGLE BLVD`, FORT WORTH, TX 76177');
  assert.deepEqual([x.street_name, x.street_suffix_type], ['DOUBLE EAGLE', 'Blvd']);
  // Denton 765181: the roll has no street number for this situs, so it stays rejected for that reason.
  assert.equal(parseAddress('DOUBLE EAGLE BLVD`, FORT WORTH, TX 76177').reason, 'NO_HOUSE_NUMBER');
});

test('words that are not USPS Pub 28 forms are never mapped to a suffix: they stay in the street name', () => {
  // PNT, TR (Tarrant) are not Pub 28 suffixes, and TR could be Trail, Trace, Track or Terrace. The word and the suffix
  // word before it stay in street_name, suffix none: nothing guessed, nothing dropped.
  const pnt = f('13204 LARKS VIEW PNT, FORT WORTH, TX 76244');
  assert.deepEqual([pnt.street_name, pnt.street_suffix_type, pnt.city_name], ['LARKS VIEW PNT', null, 'FORT WORTH']);
  const tr = f('1204 POWDER RIVER TR, SOUTHLAKE, TX 76092');
  assert.deepEqual([tr.street_name, tr.street_suffix_type], ['POWDER RIVER TR', null]);
  // The unit word UN (Gwinnett) is the lexicon suffix Un (Union), not a unit designator: left rejected.
  assert.equal(parseAddress('2160 KINGS GATE CIR UN B, SNELLVILLE, GA 30078').reason, 'UNPARSEABLE');
  // CRSG (Wake) is not a Pub 28 form either: it stays part of the name, which the Wake handler checks against its roll.
  assert.deepEqual([f('541 PRIDES CRSG').street_name, f('541 PRIDES CRSG').street_suffix_type], ['PRIDES CRSG', null]);
});

test('ambiguous units stay rejected (Cobb, Harris, Fulton)', () => {
  // Two suites, one slash-joined unit that could be a list, and a lone letter before the unit number.
  assert.equal(parseAddress('1275 SHILOH RD SUITE 2020/2021').reason, 'UNPARSEABLE');
  assert.equal(parseAddress('1540 SILVERPINES RD 1/540, HOUSTON, TX 77062').reason, 'UNPARSEABLE');
});

test('"THE" plus a suffix word is the whole street name (Wake)', () => {
  const x = f('2211 THE CIRCLE, RALEIGH, NC 27608');
  assert.deepEqual([x.street_name, x.street_suffix_type], ['THE CIRCLE', null]);
  assert.deepEqual([f('12 THE CIRCLE N').street_name, f('12 THE CIRCLE N').street_post_directional_text], ['THE CIRCLE', 'N']);
  // A name with more words keeps its suffix.
  assert.deepEqual([f('100 THE OAKS DR').street_name, f('100 THE OAKS DR').street_suffix_type], ['THE OAKS', 'Dr']);
});

test('1,000-parcel samples: cases left as they are, on purpose', () => {
  // Lexicon #240 allows a middle initial (Bexar 155129).
  assert.deepEqual([f('3718 W CESAR E CHAVEZ BLVD, SAN ANTONIO, TX 78207').street_pre_directional_text, f('3718 W CESAR E CHAVEZ BLVD, SAN ANTONIO, TX 78207').street_name], ['W', 'CESAR E CHAVEZ']);
  // RET (Wake roll unit "RET B") is not a Pub 28 word and "RET B" has no number: left rejected.
  assert.equal(parseAddress('702 ABEL ALY RET B, RALEIGH, NC 27604').reason, 'UNPARSEABLE');
  // No suffix and a unit with no designator: not safe to split (Hillsborough).
  assert.equal(parseAddress('1101 E KENNEDY W-1H').reason, 'SCHEMA_PATTERN_FAIL');
  // Pub 28 reads a trailing direction after the suffix as post-directional, and a leading spelled-out direction before
  // another name word as pre-directional; a county roll that says otherwise is checked by that county's handler.
  assert.equal(f('308 W MILLBROOK RD E, RALEIGH, NC 27609').street_post_directional_text, 'E');
  assert.deepEqual([f('100 SOUTH BEACH PKWY').street_pre_directional_text, f('100 SOUTH BEACH PKWY').street_name], ['S', 'BEACH']);
});

test('Georgia 1,000-parcel samples: lexicon limits and combined units stay rejected', () => {
  // UN is Pub 28's abbreviation for the suffix Union, not a unit designator.
  assert.equal(parseAddress('3615 BRASELTON HWY UN 204F, BUFORD, GA 30519').reason, 'UNPARSEABLE');
  // Lexicon #240 allows a middle initial.
  assert.equal(f('575 JOSEPH E LOWERY BLVD NW').street_name, 'JOSEPH E LOWERY');
  // A building and a unit in one slash pair do not fit the one unit_identifier field without inventing a format.
  assert.equal(parseAddress('3225 SHALLOWFORD RD BLDG/UNIT 600/630').reason, 'UNPARSEABLE');
  assert.equal(parseAddress('625 AUNT LUCY LN SUITE/UNIT 4/2').reason, 'UNPARSEABLE');
});

test('fallback: county street-type words after a suffix stay in the street name (Fulton, Tarrant, Wake, Mecklenburg)', () => {
  // TRC, PTE, OVLK/OVRLK are not Pub 28 forms (Trace is TRCE; Pub 28 and the lexicon have no Pointe or Overlook), CRSG is
  // not a Pub 28 form of Crossing, PVT marks a private road. Each stays in street_name with the word before it.
  for (const [t, name] of [['5150 FOREST RUN TRC', 'FOREST RUN TRC'], ['1787 BELMONT CREEK PTE', 'BELMONT CREEK PTE'],
    ['1169 BENNETT CREEK OVLK', 'BENNETT CREEK OVLK'], ['7066 SILVER BEND OVRLK', 'SILVER BEND OVRLK'],
    ['1292 CAULEY CREEK OVERLOOK', 'CAULEY CREEK OVERLOOK'], ['604 CANYON CREEK TR, FORT WORTH, TX 76112', 'CANYON CREEK TR'],
    ['8920 CONWAY RIDGE CRSG, KNIGHTDALE, NC 27545', 'CONWAY RIDGE CRSG'], ['6621 GAYWIND DR PVT', 'GAYWIND DR PVT']]) {
    const x = f(t);
    assert.deepEqual([x.street_name, x.street_suffix_type, x.unit_identifier], [name, null, null], t);
  }
  // A post-directional and a unit after the word are still read.
  const x = f('100 FOREST RUN TRC NW 5');
  assert.deepEqual([x.street_name, x.street_post_directional_text, x.unit_identifier], ['FOREST RUN TRC', 'NW', '5']);
});

test('fallback: a two-part unit with no designator after the street, as the text writes it (Fulton)', () => {
  // Fulton's Tax_Parcels AddrUnit holds these units split from the street ("B 3", "302 F").
  for (const [t, unit, post] of [['3694 PEACHTREE RD NE B 3', 'B 3', 'NE'], ['425 PEACHTREE HILLS AVE NE 13 2', '13 2', 'NE'],
    ['3530 PIEDMONT RD NE I 7', 'I 7', 'NE'], ['55 PHARR RD NW 302 F', '302 F', 'NW'], ['195 FOURTEENTH ST T S4', 'T S4', null],
    ['120 ALDEN AVE NW 1 I', '1 I', 'NW'], ['5400 ROSWELL RD NE O 4', 'O 4', 'NE']]) {
    const x = f(t);
    assert.deepEqual([x.unit_identifier, x.street_post_directional_text], [unit, post], t);
  }
  // Not a unit: a county road, a word list with no number, a ZIP, a suffix word, a direction.
  for (const t of ['12 OAK ST 140 CR', '702 ABEL ALY RET B', '10 MAIN ST TX 75001', '10 MAIN ST UN 204F', '10 MAIN ST N 5 W', '1000 CHASTAIN RD MD 9101',
    '539 W COMMERCE ST PMB 3070', '6215 WILSON BLVD BOX 9', '200 N LAURA ST 2ND FLR', '6338 NEWTOWN CIR 38A6 38A6']) {
    assert.notEqual(parseAddress(t).status, 'parsed', t);
  }
});

test('fallback: USPS designators that take no number are the unit (REAR, FRONT, ...)', () => {
  const x = f('1 VILLANOVA DR REAR');
  assert.deepEqual([x.street_name, x.street_suffix_type, x.unit_identifier], ['VILLANOVA', 'Dr', 'REAR']);
  assert.equal(f('20 ELM ST FRNT').unit_identifier, 'FRNT');
  assert.equal(f('7000 MAE ANNE AVE OFC, RENO, NV 89523').unit_identifier, 'OFC');
});

test('fallbacks never change an address the rules already parse', () => {
  // No suffix: the whole text is the name, as before.
  assert.deepEqual([f('8960 HUNTCLIFF TRC').street_name, f('8960 HUNTCLIFF TRC').street_suffix_type], ['HUNTCLIFF TRC', null]);
  assert.equal(f('11937 DIETZ DR 1').unit_identifier, '1');
});

test('street_name follows the lexicon #240 pattern: initials allowed, a leading or trailing direction refused', () => {
  for (const name of ['JOHN W CARPENTER', 'JOSEPH E LOWERY', 'HARRY S TRUMAN', 'W W M DAVIS', 'E R S BAILEY']) assert.equal(schemaProblem({ street_name: name }), null, name);
  for (const name of ['N MAIN', 'MAIN N', 'N-MAIN', 'N E 2ND', 'NE MAIN', 'N', 'KENNEDY W-1H']) assert.equal(schemaProblem({ street_name: name }), 'street_name', name);
  assert.equal(f('100 JOHN W CARPENTER FWY, IRVING, TX 75039').street_name, 'JOHN W CARPENTER');
});

test('last fallback (#240 rerun): county unit words, Publication 28 suffixes, county type words, (REAR), # #', () => {
  // BLD/BLG, SU/SUIT are unit designators. UN stays refused: Publication 28 reads it as the suffix Union.
  assert.notEqual(parseAddress('4483 TENCH RD UN 2841').status, 'parsed');
  for (const [t, unit] of [['5 OAK DR BLD 3', '3'], ['5 OAK DR BLG D', 'D'], ['5 OAK DR SU 4', '4'], ['5 OAK DR SUIT 100', '100']]) {
    assert.equal(f(t).unit_identifier, unit, t);
  }
  // Publication 28 standard suffixes the main table lacks.
  assert.deepEqual([f('4212 CANE MILL BLF').street_name, f('4212 CANE MILL BLF').street_suffix_type], ['CANE MILL', 'Blf']);
  assert.deepEqual([f('100 HYDE PARK HVN').street_name, f('100 HYDE PARK HVN').street_suffix_type], ['HYDE PARK', 'Hvn']);
  assert.equal(f('100 FOX RUN STA').street_suffix_type, 'Sta');
  // County type words after a suffix stay in the name, never mapped.
  for (const [t, name] of [['2683 BACK CREEK CHS', 'BACK CREEK CHS'], ['2681 DEER ISLE COV', 'DEER ISLE COV'], ['10880 S KIMBALL BRIDGE CRS', 'KIMBALL BRIDGE CRS'], ['100 CHESTNUT HILL WYND', 'CHESTNUT HILL WYND']]) {
    assert.deepEqual([f(t).street_name, f(t).street_suffix_type], [name, null], t);
  }
  const rear = f('4845 CAMPBELLTON RD SW (REAR)');
  assert.deepEqual([rear.street_name, rear.street_post_directional_text, rear.unit_identifier], ['CAMPBELLTON', 'SW', 'REAR']);
  assert.equal(f('140 WALKER ST SW # # A').unit_identifier, 'A');
  // Still refused: unit lists and ranges, combined building+unit, other brackets.
  for (const t of ['2361 JEFFERSON TER UNIT 1 & 2', '3492 WASHINGTON RD SW SUITE 100 - 1100', '4319 DULUTH HWY BLD 3 #4', '100 OLD FIELD (PRIVATE) RD', '208 CAMP ST 1/2']) {
    assert.notEqual(parseAddress(t).status, 'parsed', t);
  }
});

test('a designator word followed only by a suffix is part of the name (TACK ROOM RD)', () => {
  const x = f('100 TACK ROOM RD');
  assert.deepEqual([x.street_name, x.street_suffix_type, x.unit_identifier], ['TACK ROOM', 'Rd', null]);
  assert.equal(f('100 MAIN ST APT 4').unit_identifier, '4');
  assert.equal(f('100 MAIN ST UNIT B').unit_identifier, 'B');
});

test('two-letter fallback: Mecklenburg AL (Alley) and RW (Row) as the last word only', () => {
  const al = parseAddress('830 JAMES WALK AL HUNTERSVILLE NC', { city: 'HUNTERSVILLE', state: 'NC' }).fields;
  assert.deepEqual([al.street_name, al.street_suffix_type, al.city_name], ['JAMES WALK', 'Aly', 'HUNTERSVILLE']);
  assert.deepEqual([f('1105 DILWORTH CRESCENT RW').street_name, f('1105 DILWORTH CRESCENT RW').street_suffix_type], ['DILWORTH CRESCENT', 'Row']);
  // Not right after a number, and an address that parses today is unchanged.
  assert.notEqual(parseAddress('12 OAK ST 140 AL').status === 'parsed' && f('12 OAK ST 140 AL').street_suffix_type === 'Aly', true);
  assert.equal(f('100 MAIN ST').street_suffix_type, 'St');
});
