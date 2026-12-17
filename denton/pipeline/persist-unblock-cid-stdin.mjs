// Prints the UnixFS CID (cidVersion 1, rawLeaves, kubo defaults) and byte count of stdin.
const { importer } = await import('~/oracle-jobs/tools/elephant-cli-main/node_modules/ipfs-unixfs-importer/dist/src/index.js');
let n = 0; async function* src() { for await (const c of process.stdin) { n += c.length; yield c; } }
for await (const e of importer([{ content: src() }], { put: async (c) => c }, { cidVersion: 1, rawLeaves: true })) { console.log(e.cid.toString(), n); break; }
