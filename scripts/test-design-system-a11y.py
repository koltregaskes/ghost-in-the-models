#!/usr/bin/env python3
"""Regression suite for rooms-os-hub #1410 design system and accessibility fixes.

Proves Tests 1, 3, 4, 6, 7, 8, and 9 fail on unpatched main and pass with the fix.
"""
from __future__ import annotations

import re
import subprocess
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from css_cascade import audit_sources  # noqa: E402


def tracked_html_files() -> list[Path]:
    names = subprocess.check_output(
        ["git", "-C", str(ROOT), "ls-files", "*.html"],
        encoding="utf-8",
        text=True,
    ).splitlines()
    return [ROOT / name for name in sorted(names)]


def find_sub_12px_declarations() -> list[str]:
    offenders: list[str] = []
    targets = sorted((ROOT / "assets").rglob("*.css")) + tracked_html_files()
    for path in targets:
        text = path.read_text(encoding="utf-8")
        rel = path.relative_to(ROOT).as_posix()
        for match in re.finditer(r"font-size\s*:\s*([^;}\"\n>]+)", text, re.IGNORECASE):
            val = match.group(1).strip()
            px = [float(x) for x in re.findall(r"(?<![\w.-])(\d+(?:\.\d+)?)px\b", val)]
            rem = [float(x) for x in re.findall(r"(?<![\w.-])(\d+(?:\.\d+)?)rem\b", val)]
            em = [float(x) for x in re.findall(r"(?<![\w.-])(\d+(?:\.\d+)?)em\b", val)]
            pct = [float(x) for x in re.findall(r"(?<![\w.-])(\d+(?:\.\d+)?)%", val)]
            if (
                any(x < 12.0 for x in px)
                or any(x < 0.75 for x in rem)
                or any(x < 0.75 for x in em)
                or any(x < 75.0 for x in pct)
            ):
                line = text[: match.start()].count("\n") + 1
                offenders.append(f"{rel}:{line}: font-size: {val}")
    return offenders


class DesignSystemAndAccessibilityTests(unittest.TestCase):
    def test_1_and_7_no_sub_12px_declarations(self) -> None:
        """Tests 1 & 7: Zero sub-12px font-size declarations across CSS and HTML."""
        offenders = find_sub_12px_declarations()
        self.assertEqual(
            offenders,
            [],
            f"Found {len(offenders)} sub-12px declarations: {offenders[:10]}",
        )

    def test_3_html_lang_en_gb_across_all_routes_and_generator(self) -> None:
        """Test 3: Every HTML page and rebuild-derived.py declare lang='en-GB'."""
        html_files = tracked_html_files()
        self.assertGreater(len(html_files), 0, "No HTML pages found")
        bad_pages = [
            p.relative_to(ROOT).as_posix()
            for p in html_files
            if '<html lang="en-GB">' not in p.read_text(encoding="utf-8")
        ]
        self.assertEqual(
            bad_pages,
            [],
            f"{len(bad_pages)} HTML pages lack <html lang=\"en-GB\">: {bad_pages[:10]}",
        )
        generator = (ROOT / "scripts" / "rebuild-derived.py").read_text(encoding="utf-8")
        self.assertNotIn('<html lang="en">', generator)
        self.assertNotIn('<html lang=\\"en\\">', generator)
        self.assertTrue(
            '<html lang="en-GB">' in generator or '<html lang=\\"en-GB\\">' in generator,
            "scripts/rebuild-derived.py does not emit <html lang=\"en-GB\">",
        )

    def test_4_design_md_merges_oct_24_spec_and_stays_dark_first(self) -> None:
        """Test 4: DESIGN.md merges the 24 Oct four-room spec with the estate draft and stays dark-first."""
        design = (ROOT / "DESIGN.md").read_text(encoding="utf-8")
        for token in ("#150a04", "#050912", "#03100c", "#0b0612"):
            self.assertIn(token, design, f"24 Oct dark-first voice token {token} missing from DESIGN.md")
        self.assertIn("2026-10-24", design, "24 Oct provenance missing from DESIGN.md")
        self.assertRegex(
            design,
            r"(?i)merg(ed|es).*24\s+Oct",
            "DESIGN.md lacks explicit merge note linking the 24 Oct spec with the estate design-system draft",
        )
        self.assertRegex(design, r"(?i)dark-first", "DESIGN.md must state dark-first posture")
        self.assertIn("prefers-color-scheme: light", design, "DESIGN.md must document device-following light theme")
        self.assertNotIn("10–11px", design, "DESIGN.md still prescribes sub-12px (10-11px) chrome type")

    def test_6_contrast_at_or_above_4_5_in_both_themes(self) -> None:
        """Test 6: Both dark and light themes exist in assets/ and pass >= 4.5:1 contrast."""
        for css_name in ("voices.css", "style.css"):
            css_text = (ROOT / "assets" / css_name).read_text(encoding="utf-8")
            self.assertIn(
                "prefers-color-scheme: light",
                css_text,
                f"assets/{css_name} has no @media (prefers-color-scheme: light) theme",
            )
        sources = [
            (p.name, p.read_text(encoding="utf-8"))
            for p in sorted((ROOT / "assets").glob("*.css"))
        ]
        report = audit_sources(sources)
        self.assertEqual(report["unsupported"], [], f"Unsupported CSS cases: {report['unsupported'][:5]}")
        self.assertEqual(report["failures"], [], f"Contrast failures: {report['failures'][:5]}")
        for css_name in ("voices.css", "style.css"):
            schemes = report["viewports"].get(css_name, {}).get("schemes", [])
            self.assertEqual(
                schemes,
                ["dark", "light"],
                f"Contrast checker did not audit both dark and light schemes for {css_name}: {schemes}",
            )
        dark_pairs = [p for p in report["pairs"] if p.get("scheme") == "dark"]
        light_pairs = [p for p in report["pairs"] if p.get("scheme") == "light"]
        self.assertGreater(len(dark_pairs), 0, "Zero dark-theme pairs audited")
        self.assertGreater(len(light_pairs), 0, "Zero light-theme pairs audited")

    def test_8_lang_skip_link_and_visible_keyboard_focus(self) -> None:
        """Test 8: <html lang='en-GB'>, skip link on every content page, and global :focus-visible."""
        missing_skip = []
        for path in tracked_html_files():
            raw = path.read_text(encoding="utf-8")
            rel = path.relative_to(ROOT).as_posix()
            self.assertIn('<html lang="en-GB">', raw, f"{rel} missing lang=\"en-GB\"")
            if 'http-equiv="refresh"' in raw.lower():
                continue
            if 'class="skip-link"' not in raw:
                missing_skip.append(rel)
        self.assertEqual(missing_skip, [], f"Pages missing .skip-link: {missing_skip}")
        for css_name in ("voices.css", "style.css"):
            css_text = (ROOT / "assets" / css_name).read_text(encoding="utf-8")
            self.assertRegex(
                css_text,
                r"(?m)^:focus-visible\s*\{",
                f"assets/{css_name} lacks a global :focus-visible rule",
            )

    def test_9_lifewire_ticker_has_visible_pause_button(self) -> None:
        """Test 9: Every Lifewire ticker has a visible Pause button (WCAG 2.2.2), not hover-only."""
        lifewire_pages = []
        missing_button = []
        missing_script = []
        for path in tracked_html_files():
            raw = path.read_text(encoding="utf-8")
            if 'class="gitm-lifewire"' not in raw:
                continue
            rel = path.relative_to(ROOT).as_posix()
            lifewire_pages.append(rel)
            # Without this script the button does nothing and an automatic ticker stays empty.
            if not re.search(r'<script\b[^>]*src="[^"]*assets/voices\.js', raw):
                missing_script.append(rel)
            if not re.search(
                r'<div class="gitm-lifewire__viewport">\s*<div class="gitm-lifewire__track">.*?</div>\s*</div>\s*<button\b[^>]*class="[^"]*\bgitm-lifewire__toggle\b[^"]*"[^>]*aria-pressed="false"[^>]*>\s*Pause\s*</button>',
                raw,
                re.DOTALL,
            ):
                missing_button.append(rel)
        self.assertGreater(len(lifewire_pages), 0, "No Lifewire pages found")
        self.assertEqual(
            missing_button,
            [],
            f"{len(missing_button)}/{len(lifewire_pages)} Lifewire pages lack visible pause button: {missing_button[:10]}",
        )
        self.assertEqual(missing_script, [], f"Lifewire pages that never load voices.js: {missing_script}")
        voices_css = (ROOT / "assets" / "voices.css").read_text(encoding="utf-8")
        self.assertIn(".gitm-lifewire__toggle", voices_css)
        self.assertRegex(
            voices_css,
            r"\.gitm-lifewire\.is-paused\s+\.gitm-lifewire__track\s*\{\s*animation-play-state\s*:\s*paused",
        )
        voices_js = (ROOT / "assets" / "voices.js").read_text(encoding="utf-8")
        self.assertIn("gitm-lifewire__toggle", voices_js)
        self.assertIn("aria-pressed", voices_js)

    def test_9_play_can_start_the_ticker_under_reduced_motion(self) -> None:
        """Test 9: with reduced motion the ticker starts still, and Play really starts it."""
        css = (ROOT / "assets" / "voices.css").read_text(encoding="utf-8")
        start = css.index("@media (prefers-reduced-motion: reduce)")
        block = css[start : css.index("\n}", start)]
        self.assertRegex(
            block,
            r"\.gitm-lifewire:not\(\.is-playing\)\s+\.gitm-lifewire__track\s*\{\s*animation-play-state\s*:\s*paused",
        )
        track = re.search(r"(?m)^\s*\.gitm-lifewire__track\s*\{([^}]*)\}", block)
        self.assertIsNotNone(track, "Reduced motion must keep a real scroll for Play to start")
        self.assertRegex(track.group(1), r"animation-duration\s*:\s*[1-9]\d*s\s*!important")
        self.assertRegex(track.group(1), r"animation-iteration-count\s*:\s*infinite\s*!important")
        voices_js = (ROOT / "assets" / "voices.js").read_text(encoding="utf-8")
        self.assertIn('classList.toggle("is-playing", !paused)', voices_js)


if __name__ == "__main__":
    unittest.main(verbosity=2)
