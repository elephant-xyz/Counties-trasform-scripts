"""Resumable, checkpointed fetch of published Atlas blocks from the Filebase gateway into a
SQLite block store (cid -> dag-json text). Usage: fetch_blocks.py <db> <cid-list-file> <concurrency>
Already-stored CIDs are skipped, so a rerun resumes. Logs status counts (incl. HTTP 429)."""
import asyncio, aiohttp, sqlite3, sys, time, json
db, listf, conc = sys.argv[1], sys.argv[2], int(sys.argv[3])
GW = "https://ipfs.filebase.io/ipfs/"
con = sqlite3.connect(db)
con.execute("create table if not exists blocks(cid text primary key, body text)")
have = set(r[0] for r in con.execute("select cid from blocks"))
todo = [c.strip() for c in open(listf) if c.strip() and c.strip() not in have]
print(f"todo {len(todo)} have {len(have)}", flush=True)
stats = {"ok": 0, "429": 0, "err": 0}
buf = []
t0 = time.time()

async def worker(q, sess):
    while True:
        cid = await q.get()
        if cid is None:
            return
        for attempt in range(8):
            try:
                async with sess.get(GW + cid + "?format=dag-json", timeout=aiohttp.ClientTimeout(total=120)) as r:
                    if r.status == 200:
                        body = await r.text(); buf.append((cid, body)); stats["ok"] += 1; break
                    if r.status == 429:
                        stats["429"] += 1; await asyncio.sleep(5 * (attempt + 1)); continue
                    stats["err"] += 1; await asyncio.sleep(2 * (attempt + 1))
            except Exception:
                stats["err"] += 1; await asyncio.sleep(2 * (attempt + 1))
        q.task_done()

async def flusher():
    last = 0
    while True:
        await asyncio.sleep(10)
        if buf:
            rows = buf[:]; del buf[:len(rows)]
            con.executemany("insert or ignore into blocks values (?,?)", rows); con.commit()
        el = time.time() - t0
        print(f"{el:.0f}s ok={stats['ok']} 429={stats['429']} err={stats['err']} rate={stats['ok']/max(el,1):.1f}/s", flush=True)

async def main():
    q = asyncio.Queue(maxsize=conc * 4)
    async with aiohttp.ClientSession(connector=aiohttp.TCPConnector(limit=conc)) as sess:
        ws = [asyncio.create_task(worker(q, sess)) for _ in range(conc)]
        fl = asyncio.create_task(flusher())
        for c in todo:
            await q.put(c)
        for _ in ws:
            await q.put(None)
        await asyncio.gather(*ws)
        fl.cancel()
    if buf:
        con.executemany("insert or ignore into blocks values (?,?)", buf); con.commit()
    el = time.time() - t0
    print(f"done {el:.0f}s ok={stats['ok']} 429={stats['429']} err={stats['err']}", flush=True)

asyncio.run(main())
