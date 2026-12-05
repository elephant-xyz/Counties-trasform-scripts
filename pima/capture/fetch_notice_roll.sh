#!/bin/sh
# Download the Assessor's Tax Year 2027 Notice of Value roll (the official parcel list) and
# make a clean UTF-8 CSV. The file is Windows-1252 with SQL Server footer lines.
# usage: PIMA_WORK_DIR=<dir> sh pima/capture/fetch_notice_roll.sh
set -eu
cd "${PIMA_WORK_DIR:?set PIMA_WORK_DIR}"
mkdir -p notice27/notice && cd notice27
curl -fsS -A "Mozilla/5.0 (compatible; ElephantPimaMiner/1.0; +https://github.com/elephant-xyz/oracle-node)" \
  -o Notice27.ZIP https://www.asr.pima.gov/Downloads/Data/realprop/2027/noticeval/Notice27.ZIP
unzip -o -q Notice27.ZIP -d notice
iconv -f CP1252 -t UTF-8 notice/Notice27.csv > notice/Notice27.utf8.csv
grep -v -E '^\s*$|rows affected\)|^-+,' notice/Notice27.utf8.csv > notice/Notice27.clean.csv
