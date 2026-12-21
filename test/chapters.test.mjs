import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const chapters = JSON.parse(readFileSync(new URL("../content/chapters.json", import.meta.url), "utf8"));

test("each chapter offers distinct spoken cues and translated practice", () => {
  assert.deepEqual(chapters.map(group => group.chapter), [1, 2, 3]);
  const seen = new Set();
  for (const { title, cards } of chapters) {
    assert.ok(title.trim() && cards.length > 0);
    for (const card of cards) {
      for (const field of ["spanish", "english", "example", "translation"]) {
        const text = card[field];
        const limit = field === "spanish" || field === "english" ? 100 : 200;
        assert.equal(typeof text, "string", `${title}: missing ${field}`);
        assert.ok(text.trim() && text.length <= limit, `${title}: ${field}: ${text}`);
        assert.doesNotMatch(text, /[()/*_<>\n]/u);
      }
      const key = card.spanish.normalize().trim().toLowerCase().replace(/[¿?¡!.]/g, "");
      assert.ok(!seen.has(key), `Duplicate Spanish cue: ${card.spanish}`);
      seen.add(key);
    }
  }
});
