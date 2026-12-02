D=${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
cd $D/out/full && python3 - <<'PY'
import json
exp={"county":("baguqeerar2iwbbn5alvrqrxe4poa37pnuxahrkrrjwxncn4lyvelfxncsaea","baguqeerauupvnxch7dwraxaxpr6wnw7fn75ayziwdgb5kk4qkouioujyijrq"),
     "property_improvement":("baguqeerayvitp6frt2kmzzgiszge5xhcrhtxuaxe2aoz7xcsjogmsdixirka","baguqeeralo25pyp3ns74ua3t2ajyp7yqlpmwpcfrmx3oydibfp2zcxjzehzq")}
ok=True
for g,(a,t) in exp.items():
    h=json.load(open(f"dallas-{g}-hash.json")); v=json.load(open(f"dallas-{g}-car-validate.json")); e=json.load(open(f"dallas-{g}-export.json"))
    va=json.load(open(f"dallas-{g}-validate.json"))
    root=h["car"]["root"]; troot=e["root"]
    six=v["errors"]; g_ok = root==a and troot==t and v["valid"] and all(x==0 for x in six.values()) and va["error_count"]==0
    ok &= g_ok
    print(json.dumps({"group":g,"archive_root":root,"archive_match":root==a,"tables_root":troot,"tables_match":troot==t,"blocks":h["car"]["blocks"],"not_packed":h.get("not_packed"),"validate_errors":va["error_count"],"car_checks":six,"pass":g_ok}))
print("GATE", "PASS" if ok else "FAIL")
PY
cat $D/out/full/dallas-*-maxblock.json
