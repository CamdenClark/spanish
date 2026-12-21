import { build } from 'esbuild'
import { cp, readFile, writeFile } from 'node:fs/promises'

await cp('public', 'dist/public', { recursive: true })
await cp('migrations', 'dist/migrations', { recursive: true })
const chapters = JSON.parse(await readFile('content/chapters.json', 'utf8'))
const sql = value => `'${value.replaceAll("'", "''")}'`
const rows = chapters.flatMap(({ chapter, title, cards }) => cards.map((c, i) =>
  `(${chapter},${sql(title)},${i},${sql(c.spanish)},${sql(c.english)},${sql(c.example)},${sql(c.translation)})`))
// Match by Spanish so that starter cards keep their IDs and existing reviews.
await writeFile('dist/migrations/004.sql', `
CREATE TABLE IF NOT EXISTS chapters (
  chapter INTEGER, title TEXT, position INTEGER, spanish TEXT PRIMARY KEY,
  english TEXT, example TEXT, translation TEXT
);
INSERT OR REPLACE INTO chapters VALUES ${rows.join(',\n')};
INSERT OR IGNORE INTO cards(id, spanish, english, example, translation)
  SELECT 'chapter-' || chapter || '-' || position, spanish, english, example, translation
  FROM chapters ORDER BY chapter, position;
`)
for (const [entry, outfile] of [['client', 'dist/public/app.js'], ['worker', 'dist/worker.mjs']]) {
  await build({ entryPoints: [`src/${entry}.ts`], outfile, bundle: true, format: 'esm', minify: true,
    ...(entry === 'worker' ? { conditions: ['workerd'], external: ['node:*'] } : {}) })
}
