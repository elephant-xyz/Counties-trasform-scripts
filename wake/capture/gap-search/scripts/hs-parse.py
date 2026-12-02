import json, subprocess, sys
months = {'47214':'2023-12','47646':'2024-01','48063':'2024-02','48550':'2024-03','48974':'2024-04','49426':'2024-05','49854':'2024-06','50516':'2024-07','50842':'2024-08','51074':'2024-09','51730':'2024-10','51870':'2024-11'}
rec = {json.loads(l)['url'].rsplit('/',1)[1]: json.loads(l) for l in open('receipts.ndjson')}
n=0
with open('records.ndjson','w') as o:
    for id_, m in months.items():
        out = subprocess.run(['duckdb','-json','-c',f"load excel; select * from read_xlsx('raw/files/doc{id_}', range='A2:Z20000', header=true, all_varchar=true) where \"Permit Number\" is not null"],capture_output=True,text=True,check=True).stdout
        rq = rec[id_]
        for r in json.loads(out or '[]'):
            o.write(json.dumps({'permit_number': r['Permit Number'].strip(), 'report_month': m, **{k:v for k,v in r.items() if v is not None}, 'source_request': {'url': rq['url'], 'final_url': rq['final'], 'time': rq['time'], 'sha256': rq['sha256']}})+'\n'); n+=1
print(n)
