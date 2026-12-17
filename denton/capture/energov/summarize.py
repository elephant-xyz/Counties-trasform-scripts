import json,sys
b=json.load(open(f'bench-{sys.argv[1]}.json'))
for k in ['tenant','exportCaseLimit','totalNoFilter','totalWithIssueDate','totalWithApplyDate','earliestIssue','latestIssue','earliestApply','pageSizeTest','parcelSearchTests','latency']:
  print(k, json.dumps(b[k],default=str)[:900])
print({y:v for y,v in b['yearCounts'].items() if v['issued'] or v['applied']})
h=sum(t['exactHit'] for t in b['dcadSampleTests']); print('hits',h,'/',len(b['dcadSampleTests']))
for t in b['dcadSampleTests']: print(t['dcadIssue'],t['issuer'],t['permitNumber'],t['exactHit'],t.get('portalIssue'),t.get('portalParcel'),t['dcadPID'],t.get('parcelEqualsPID'),t.get('portalType'))
for d in b['detailTests']: print(d['fields'].get('PermitNumber'),d['fields'].get('MainParcelNumber'),d['fields'].get('Value'),'| contacts',d['contactsSuccess'],d['contactsError'],[(c['ContactTypeName'],c['GlobalEntityName']) for c in (d['contacts'] or [])][:5],'| insp',d['inspSuccess'],d['inspError'], (d['inspResultSample'] or '')[:300])
