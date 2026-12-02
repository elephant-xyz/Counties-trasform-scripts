#!/bin/bash
# Sequentially download every published table part; skip parts already complete (size match).
cd ${DALLAS_WORKDIR:?set DALLAS_WORKDIR}
while read g t i c b; do
  f=published/tables/$g/$t.part$i.parquet
  [ -f "$f" ] && [ "$(stat -f %z "$f")" = "$b" ] && continue
  curl -sS --retry 5 -m 3600 -o "$f" "https://ipfs.filebase.io/ipfs/$c" -w "$g $t %{http_code} %{size_download} %{time_total}\n"
done < work/table_urls.txt
echo done
