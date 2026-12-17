"""Shared helpers for the v5 measurements: v4 address index (repair/harris-tx-permits-v4/scripts/houston_addr.py over
work-houston/roll.tsv) and the v4 account set dumped by scripts/v4-transform-dump-have.mjs (work/have-v4.txt)."""
import sys, os
R = os.environ['HARRIS_REPAIR_DIR']  # folder that holds repair/ (see ../../../README.md, Settings)
V5 = f'{R}/repair/harris-tx-permits-v5'
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'v4'))
from houston_addr import Index, parse_addr, toks, core  # noqa
ROLL = f'{R}/repair/harris-tx-permits-v4/work-houston/roll.tsv'
DENOM = 1583000
def have(): return set(open(f'{V5}/work/have-v4.txt').read().split())
def index(): return Index(ROLL)
