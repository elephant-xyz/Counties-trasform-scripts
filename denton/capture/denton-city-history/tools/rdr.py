import openpyxl,xlrd,re,datetime,xml.etree.ElementTree as ET
NS='{urn:schemas-microsoft-com:office:spreadsheet}'
def read_rows(path):
    """yield list of rows (lists of values) of first sheet(s); returns (kind, sheets:list[(name,rows)])"""
    head=open(path,'rb').read(8)
    if head.startswith(b'PK'):
        wb=openpyxl.load_workbook(path,read_only=True,data_only=True)
        return 'xlsx',[(ws.title,[list(r) for r in ws.iter_rows(values_only=True)]) for ws in wb.worksheets]
    if head.startswith(b'<?xml') or head.startswith(b'\xef\xbb\xbf<?'):
        root=ET.parse(path).getroot(); out=[]
        for ws in root.iter(NS+'Worksheet'):
            rows=[]
            for row in ws.iter(NS+'Row'):
                vals=[]
                for c in row.findall(NS+'Cell'):
                    idx=c.get(NS+'Index')
                    if idx:
                        while len(vals)<int(idx)-1: vals.append(None)
                    d=c.find(NS+'Data'); v=d.text if d is not None else None
                    if d is not None and d.get(NS+'Type')=='Number' and v is not None:
                        try: v=float(v); v=int(v) if v.is_integer() else v
                        except: pass
                    if d is not None and d.get(NS+'Type')=='DateTime' and v: 
                        try: v=datetime.datetime.fromisoformat(v[:19])
                        except: pass
                    vals.append(v)
                rows.append(vals)
            out.append((ws.get(NS+'Name'),rows))
        return 'spreadsheetml',out
    if path.lower().endswith('.csv'):
        import csv,io
        return 'csv',[('csv',[r for r in csv.reader(io.open(path,encoding='utf-8-sig',newline=''))])]
    b=xlrd.open_workbook(path); out=[]
    for sh in b.sheets():
        rows=[]
        for i in range(sh.nrows):
            r=[]
            for j,c in enumerate(sh.row(i)):
                v=c.value
                if c.ctype==xlrd.XL_CELL_DATE: v=xlrd.xldate.xldate_as_datetime(v,b.datemode)
                r.append(v)
            rows.append(r)
        out.append((sh.name,rows))
    return 'xls',out
