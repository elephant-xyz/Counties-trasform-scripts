#!/bin/bash
# Gather the per-part County tables into one directory of symlinks (tables-all/<table>/part-NN-<file>),
# for check-ids over all parts and for the permits job's county_tables check. No data is copied.
set -eu
W=${1:?convert-full dir}
rm -rf "$W/tables-all"; mkdir -p "$W/tables-all"
for p in "$W"/part-*/tables; do
  n=$(basename "$(dirname "$p")")
  find "$p" -name '*.parquet' | while read -r f; do
    rel=${f#"$p"/}; t=${rel%%/*}; mkdir -p "$W/tables-all/$t"
    ln -s "$f" "$W/tables-all/$t/$n-$(echo "${rel#*/}" | tr '/' '_')"
  done
done
find "$W/tables-all" -type l | wc -l
