import zipfile, re, sys, html
def rows(path):
    z = zipfile.ZipFile(path)
    ss = [html.unescape(''.join(re.findall(r'<t[^>]*>(.*?)</t>', si, re.S))) for si in re.findall(r'<si>(.*?)</si>', z.read('xl/sharedStrings.xml').decode('utf-8'), re.S)] if 'xl/sharedStrings.xml' in z.namelist() else []
    wb = z.read('xl/workbook.xml').decode(); names = re.findall(r'<sheet [^>]*name="([^"]+)"', wb)
    for i, n in enumerate(names, 1):
        x = z.read(f'xl/worksheets/sheet{i}.xml').decode('utf-8')
        out = []
        for r in re.findall(r'<row[^>]*>(.*?)</row>', x, re.S):
            cells = []
            for attrs, v in re.findall(r'<c ([^>]*?)(?:/>|>(.*?)</c>)', r, re.S):
                m = re.search(r'<v>(.*?)</v>', v or '')
                val = m.group(1) if m else re.sub(r'<[^>]+>', '', v or '')
                if 't="s"' in attrs and m: val = ss[int(val)]
                cells.append(html.unescape(val))
            out.append(cells)
        yield n, out
if __name__ == '__main__':
    for n, rs in rows(sys.argv[1]):
        print('##', n, len(rs)); [print(r[:9]) for r in rs[:3]]
