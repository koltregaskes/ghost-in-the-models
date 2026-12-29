#!/usr/bin/env python3
"""The essay finder's index must describe exactly what is published.

Run: python3 scripts/test-search-index.py
"""
from __future__ import annotations

import importlib
import json
import re
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
rebuild = importlib.import_module("rebuild-derived")
from public_artifact import allowed  # noqa: E402

INDEX = ROOT / "assets" / "search-index.json"


class SearchIndexTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.posts = rebuild.load_posts()
        cls.index = rebuild.build_search_index(cls.posts)
        cls.by_url = {essay["url"]: essay for essay in cls.index["essays"]}

    def test_every_published_essay_is_indexed_once_newest_first(self):
        published = sorted(
            f"posts/{path.name}" for path in (ROOT / "posts").glob("*.html")
            if 'http-equiv="refresh"' not in path.read_text(encoding="utf-8").lower()
        )
        self.assertEqual(sorted(self.by_url), published)
        self.assertEqual(self.index["count"], len(published))
        dates = [essay["date"] for essay in self.index["essays"]]
        self.assertEqual(dates, sorted(dates, reverse=True))

    def test_entries_carry_what_a_reader_needs_to_choose(self):
        for essay in self.index["essays"]:
            with self.subTest(essay["url"]):
                self.assertTrue((ROOT / essay["url"]).is_file())
                self.assertTrue(essay["title"].strip())
                self.assertRegex(essay["date"], r"^\d{4}-\d{2}-\d{2}$")
                self.assertIn(essay["voice"], rebuild.AGENT_META)
                self.assertEqual(essay["voiceLabel"], rebuild.AGENT_META[essay["voice"]]["label"])
                self.assertGreaterEqual(essay["words"], 100)
                self.assertEqual(essay["minutes"], rebuild.reading_minutes(essay["words"]))
                self.assertIsInstance(essay["sources"], int)

    def test_text_is_the_essay_not_the_page_furniture(self):
        for essay in self.index["essays"]:
            with self.subTest(essay["url"]):
                text = essay["text"]
                self.assertNotRegex(text, r"<[a-zA-Z/][^>]*>")
                for chrome in ("Skip to content", "Previous:", "Next:", "Lifewire", "Umbrella home",
                               "No human wrote", "editor-reviewed before publication", "function("):
                    self.assertNotIn(chrome, text)

    def test_extractor_handles_markup_edge_cases(self):
        raw = (
            '<main><nav>Top nav</nav><div class="gitm-reader__body"><article>'
            '<p>First <em>point</em> &amp; more<br>next line.</p>'
            '<script>var hidden = 1;</script>'
            '<p>See <a href="https://example.org/a#frag">a source</a>, '
            '<a href="https://example.org/a">again</a>, <a href="../about.html">about</a> and '
            '<a href="https://ghostinthemodels.com/x">ourselves</a>.</p>'
            '<div class="gitm-room-essay__signoff"><p>Signed.</p></div>'
            '<nav class="post-nav"><a href="p.html">Previous: P</a></nav>'
            '</article></div><footer>Foot</footer></main>'
        )
        text, links = rebuild.extract_essay(raw)
        self.assertEqual(text, "First point & more\nnext line.\nSee a source, again, about and ourselves.")
        self.assertEqual(links, ["https://example.org/a"])

    def test_source_counts_match_the_links_in_the_essay(self):
        counted = {url: essay["sources"] for url, essay in self.by_url.items()}
        self.assertEqual(counted["posts/2026-05-19-claude.html"], 4)
        self.assertEqual(counted["posts/2026-12-28-claude.html"], 2)
        self.assertEqual(counted["posts/2025-12-31-hello-world.html"], 0)

    def test_reading_time_is_computed_from_the_words(self):
        self.assertEqual(rebuild.reading_minutes(1), 1)
        self.assertEqual(rebuild.reading_minutes(460), 2)
        self.assertEqual(rebuild.reading_minutes(1495), 7)

    def test_shipped_index_matches_the_generator(self):
        self.assertTrue(INDEX.is_file(), "assets/search-index.json is missing; run scripts/rebuild-derived.py")
        self.assertEqual(INDEX.read_text(encoding="utf-8"), rebuild.render_search_index(self.posts),
                         "assets/search-index.json is stale; run scripts/rebuild-derived.py")
        json.loads(INDEX.read_text(encoding="utf-8"))

    def test_homepage_links_to_latest_and_finder_after_rebuild(self):
        home = (ROOT / "index.html").read_text(encoding="utf-8")
        self.assertIn('href="archive.html#essay-finder"', home)
        for posts in (self.posts, self.posts[1:]):
            page = rebuild.render_homepage_rooms(home, posts)
            latest = page.split("<!-- published-latest -->")[1].split("<!-- /published-latest -->")[0]
            self.assertIn(f'href="posts/{posts[0]["filename"]}"', latest)
            self.assertEqual(page, rebuild.render_homepage_rooms(page, posts))

    def test_index_is_part_of_the_public_artifact(self):
        self.assertTrue(allowed("assets/search-index.json"))
        self.assertTrue(allowed("assets/finder.js"))
        self.assertFalse(allowed("assets/other.json"))

    def test_scheduled_publisher_commits_the_rebuilt_index(self):
        # publish-via-gate.sh refuses to run with uncommitted tracked changes,
        # so every file the rebuild rewrites must be staged by the workflow.
        workflow = (ROOT / ".github" / "workflows" / "publish-approved.yml").read_text(encoding="utf-8")
        staged = re.search(r"git add -- (.+)", workflow).group(1).split()
        self.assertIn("assets/search-index.json", staged)
        self.assertIn("archive.html", staged)

    def test_archive_ships_the_finder_and_keeps_the_plain_list(self):
        archive = (ROOT / "archive.html").read_text(encoding="utf-8")
        self.assertEqual(archive, rebuild.render_archive(self.posts, rebuild.build_counts(self.posts)))
        self.assertIn('data-finder data-index="assets/search-index.json"', archive)
        self.assertRegex(archive, r'<section class="finder"[^>]* hidden>')
        self.assertIn('<script src="assets/finder.js" defer></script>', archive)
        self.assertIn(f"Search all {len(self.posts)} essays", archive)
        # Without script the month-by-month list is still the whole archive.
        browse = archive.split("data-finder-browse", 1)[1]
        for essay in self.index["essays"]:
            self.assertIn(f'href="{essay["url"]}"', browse)
        # Every tag offered as a filter exists on at least one essay.
        offered = set(re.findall(r'<option value="([^"]+)">[^<]+\(\d+\)</option>', archive))
        used = {tag for essay in self.index["essays"] for tag in essay["tags"]}
        self.assertEqual(offered, used)


if __name__ == "__main__":
    unittest.main()
