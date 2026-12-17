# New Hanover County, NC: County group findings

- Source: `https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query` (public ArcGIS layer; no login, token or challenge on the test).
- Samples: `3232-12-5188.000`, `3117-99-7795.000`, `3240-80-7668.000`. Script samples without a site address (not usable as a Seed): none.
- Result: 3 of 3 parcels prepared, transformed and validated, hashed and packed (CAR validated). Validate errors: 0.
- Elephant CLI 2 build `230def2499599d59c0b9d2b04860d79d9571b38a`, validated against the County group as it was before lexicon #238 (`bafkreihthowqc6gdhfmemec4joh4ktsimodeoanv7jsgcs4lj7woaad73e`: lexicon before #238 (pinned schema cache, County bafkreihthowqc6gd…)). #238 (merged 2026-12-16 23:11 AKST) replaced `address` with `normalized_address` + `location`; no CLI release builds those roots yet, so the engine change for it waits in #851.
- Heartbeat: County, `https://services.nconemap.gov/secure/rest/services/NC1Map_Parcels/FeatureServer/1/query?fips=37129`, RUNNING, prepare 3/3, transform 3/3 (HTTP 200).

## Field map

| Role | Layer field |
|---|---|
| `legal` | `legdecfull` |
| `subdivision` | `subdivisio` |
| `use_code` | `parusecode` |
| `use_desc` | `parusedesc` |
| `year_built` | `structyear` |
| `acres` | `recareano`, `gisacres` |
| `land_value` | `landval` |
| `building_value` | `improvval` |
| `assessed_value` | `parval` |
| `ag_value` | `presentval` |
| `sale_date` | `saledate` |
| `owner` | `ownname`, `ownname2` |
| `mail_street` | `mailadd`, `munit` |
| `mail_city` | `mcity` |
| `mail_state` | `mstate` |
| `mail_zip` | `mzip` |
| `situs` | `siteadd` |
| `situs_zip` | `szip` |
| `deed_ref` | `sourceref` |
| `situs_city` | `scity` |

## Not in a lexicon field

Kept whole in the embedded source document (`source_http_request_has_source_document`), not mapped: `objectid`, `altparno`, `sunit`, `struct`, `multistruc`, `saledatetx`, `parusecd2`, `parusedsc2`, `parvaltype`, `owntype`, `recareatx`, `revisedate`, `sourcedate`, `sourcedatx`, `nparno`, `cntyname`, `cntyfips`, `stfips`, `stcntyfips`, `gnisid`, `sourceagnt`, `transfdate`, `maddpref`, `maddrno`, `maddstname`, `maddstr`, `maddstsuf`, `maddsttyp`, `ownfrst`, `ownlast`, `revdatetx`, `reviseyear`, `saddno`, `saddpref`, `saddstname`, `saddstr`, `saddstsuf`, `saddsttyp`, `sstate`, `stname`, `subowntype`, `subsurfown`, `structno`, `mapref`, `Shape__Area`, `Shape__Length`.

## Transform notes

- none

## Not proved

- Coverage on 3 parcels only; no 10–20 parcel variability sample.
- Land-use codes are classified from the code's text; a code table (`useCodes`) is not built yet.
