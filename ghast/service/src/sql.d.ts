// Wrangler bundles .sql files as text (the [[rules]] in wrangler.toml), so the Worker carries its own migrations.
declare module '*.sql' { const sql: string; export default sql; }
// The same for the website's fonts and pictures, as bytes (type "Data").
declare module '*.woff2' { const bytes: ArrayBuffer; export default bytes; }
declare module '*.png' { const bytes: ArrayBuffer; export default bytes; }
declare module '*.svg' { const bytes: ArrayBuffer; export default bytes; }
