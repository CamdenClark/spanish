import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'

test('upgrading a populated deck preserves Camden’s credentials and history only for Camden', t => {
  const db = new DatabaseSync(':memory:')
  t.after(() => db.close())
  const migrate = file => db.exec(readFileSync(`dist/migrations/${file}.sql`, 'utf8'))
  for (const file of ['001', '002', '003', '004', '005']) migrate(file)
  db.exec(`UPDATE account SET password='existing-hash' WHERE id='camden';
    UPDATE cards SET reviews=9, misses=2, due=123, interval=60, rating='good' WHERE id='bread';
    INSERT INTO cards(id, spanish, english, example, translation) VALUES ('private','mi','my','mi casa','my house');
    INSERT INTO speech VALUES ('private','es',x'1234');
    INSERT INTO tutor VALUES (1,'Prior assessment');
    INSERT INTO conjugation_reviews VALUES ('present:ser:tú',60,123,3,1,'hard');`)
  const rows = sql => db.prepare(sql).all().map(row => ({ ...row }))
  const account = rows('SELECT * FROM account')
  const history = ['cards', 'speech', 'conjugation_reviews'].map(table => [table, rows(`SELECT * FROM ${table} ORDER BY rowid`)])
  migrate('006')
  migrate('007')
  migrate('009')
  assert.deepEqual(rows('PRAGMA foreign_key_check'), [])
  assert.deepEqual(rows('SELECT * FROM account'), account)
  for (const [table, prior] of history) {
    assert.deepEqual(rows(`SELECT * FROM ${table} WHERE learner='camden' ORDER BY rowid`), prior.map(row => ({ learner: 'camden', ...row })))
  }
  assert.deepEqual(rows('SELECT * FROM assessments'), [{ learner: 'camden', assessment: 'Prior assessment' }])
  assert.deepEqual(rows("SELECT count(*) AS fresh FROM cards WHERE learner='aaron' AND reviews=0 AND due=0"), [{ fresh: 85 }])
  for (const table of ['speech', 'conjugation_reviews']) assert.deepEqual(rows(`SELECT * FROM ${table} WHERE learner='aaron'`), [])
  db.exec(`UPDATE cards SET reviews=4, due=77 WHERE learner='aaron' AND id='hello';
    UPDATE cards SET reviews=7, misses=1, interval=5, due=88, rating='hard' WHERE id='private';`)
  migrate('010')
  migrate('011')
  assert.deepEqual(rows("SELECT spanish,english,example,translation,reviews,misses,interval,due,rating FROM cards WHERE learner='aaron' AND id='private'"),
    [{ spanish: 'mi', english: 'my', example: 'mi casa', translation: 'my house', reviews: 0, misses: 0, interval: 0, due: 0, rating: null }])
  assert.deepEqual(rows("SELECT reviews,due,chapter_key FROM cards WHERE learner='aaron' AND id='hello'"),
    [{ reviews: 4, due: 77, chapter_key: 'hola' }])
  db.exec(`DELETE FROM cards WHERE learner='aaron' AND id IN ('bread','private');
    INSERT INTO cards(learner,id,spanish,english,example,translation) VALUES ('camden','new','yo','I','','');`)
  const snapshot = rows('SELECT * FROM cards ORDER BY rowid')
  migrate('011')
  assert.deepEqual(rows('SELECT * FROM cards ORDER BY rowid'), snapshot)
})
