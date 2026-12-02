# WebPermit listing parser and address join, on the fixtures.
# Run from the repository root: python3 -m unittest discover -s mecklenburg/tests
import ast, gzip, json, os, shutil, subprocess, sys, tempfile, unittest

def read(p, opener=open):
    with opener(p, 'rt') as f:
        return f.read()


HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
FIX = os.path.join(ROOT, 'fixtures')
LISTING = os.path.join(FIX, 'capture', 'webpermit-listing')


def load_parser():
    # parse() and cells() from the harvest script, without running the harvest itself
    src = read(os.path.join(ROOT, 'capture', 'webpermit_harvest.py'))
    tree = ast.parse(src)
    keep = [n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name in ('cells', 'parse')]
    ns = {}
    exec('import re, html\n' + '\n'.join(ast.unparse(n) for n in keep), ns)
    return ns['parse']


def fixture_rows():
    return [json.loads(l) for l in read(os.path.join(LISTING, 'rows.ndjson')).splitlines()]


class ListingParser(unittest.TestCase):
    def test_pages_give_the_harvested_rows(self):
        parse = load_parser()
        by_prefix = {}
        for r in fixture_rows():
            by_prefix.setdefault(r['prefix'], []).append({k: v for k, v in r.items() if k != 'prefix'})
        for prefix, want in by_prefix.items():
            page = read(os.path.join(LISTING, 'pages', prefix + '.html.gz'), gzip.open)
            self.assertEqual(parse(page), want, prefix)


class AddressJoin(unittest.TestCase):
    def test_join_matches_the_published_parcels(self):
        work = tempfile.mkdtemp()
        try:
            shutil.copytree(FIX, work, dirs_exist_ok=True)
            env = dict(os.environ, MECKLENBURG_WORK_DIR=work, JOIN_V2='1', CO_JOIN='1')
            out = subprocess.run([sys.executable, '-I', os.path.join(ROOT, 'transform', 'webpermit_join.py')],
                                 env=env, capture_output=True, text=True, check=True)
            stats = json.loads(out.stdout)
            got = {}
            for l in read(os.path.join(work, 'capture', 'webpermit-listing', 'joined.ndjson.gz'), gzip.open).splitlines():
                r = json.loads(l)
                got[r['permit']] = r.get('parcel')
            want = json.loads(read(os.path.join(LISTING, 'expected-parcels.json')))
            self.assertEqual(got, want)
            self.assertEqual(stats['permits'], 57)
            self.assertEqual(stats['joined'], 55)
            self.assertGreater(stats.get('co_printed_parcel', 0), 0)
            self.assertGreater(sum(v for k, v in stats.items() if k.startswith('canonical_T')), 0)
        finally:
            shutil.rmtree(work)


if __name__ == '__main__':
    unittest.main()
