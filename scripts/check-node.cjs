// Vite needs Node 18 or newer; an older Node "builds" nothing and still exits 0, which once shipped a stale interface.
const major = Number(process.versions.node.split('.')[0]);
if (major < 18) { console.error(`Tessera needs Node 18 or newer to build (this is Node ${process.versions.node}). Put a newer node first on PATH, e.g. export PATH=/opt/homebrew/bin:$PATH`); process.exit(1); }
