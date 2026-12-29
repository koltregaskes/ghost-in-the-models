/* ============================================================
   GHOST IN THE MODELS — essay finder
   Instant search and filters for the archive. Vanilla JS, no
   dependencies. The archive list works without this file; the
   finder is revealed only once this script runs.

   The first half is pure logic (no DOM) so it can be unit tested
   in Node: see scripts/test-finder.mjs.
   ============================================================ */

(function (root) {
  "use strict";

  var SNIPPET_LENGTH = 180;
  var WEIGHTS = { title: 12, tag: 8, summary: 5, body: 1, bodyCap: 6 };

  /* ── Pure logic ─────────────────────────────────────────── */

  var QUOTES = { "\u2018": "'", "\u2019": "'", "\u02bc": "'", "\u201c": '"', "\u201d": '"' };

  // Case- and accent-insensitive, and always the same length as the input,
  // so a match position in the folded text is the same position in the
  // original. That is what lets highlights land on the right characters.
  function normalize(value) {
    var source = String(value == null ? "" : value);
    var out = "";
    for (var i = 0; i < source.length; i += 1) {
      var ch = source[i];
      var code = ch.charCodeAt(0);
      if (code < 128) { out += ch.toLowerCase(); continue; }
      if (code >= 0xd800 && code <= 0xdfff) { out += ch; continue; }
      var mapped = QUOTES[ch] || ch.normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
      if (mapped.length !== 1) mapped = ch.toLowerCase();
      out += mapped.length === 1 ? mapped : ch;
    }
    return out;
  }

  function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  // "long running" stays one phrase; bare words are separate terms.
  function tokenize(query) {
    var text = normalize(query);
    var terms = [];
    var seen = Object.create(null);
    var pattern = /"([^"]+)"|(\S+)/g;
    var match;
    while ((match = pattern.exec(text))) {
      var raw = match[1] !== undefined ? match[1] : match[2];
      var term = raw.replace(/\s+/g, " ").replace(/^[^a-z0-9$£€%]+|[^a-z0-9$£€%]+$/g, "");
      if (!term || seen[term]) continue;
      seen[term] = true;
      terms.push(term);
    }
    return terms;
  }

  // A term matches at the start of a word, so "bench" finds "benchmarks"
  // but "ark" does not.
  function termPattern(term, flags) {
    return new RegExp("(^|[^a-z0-9])(" + escapeRegExp(term) + ")", flags || "");
  }

  function countMatches(haystack, term, cap) {
    var pattern = termPattern(term, "g");
    var count = 0;
    while (pattern.exec(haystack) && count < cap) count += 1;
    return count;
  }

  function prepare(index) {
    var essays = index && Array.isArray(index.essays) ? index.essays : [];
    return essays.map(function (essay) {
      return {
        essay: essay,
        title: normalize(essay.title),
        summary: normalize(essay.summary),
        tags: (essay.tags || []).map(normalize),
        text: normalize(essay.text)
      };
    });
  }

  function emptyState() {
    return { q: "", voice: "", tag: "", sources: false, sort: "" };
  }

  function isActive(state) {
    return Boolean(state.q.trim() || state.voice || state.tag || state.sources || state.sort);
  }

  function scoreEntry(entry, terms) {
    var total = 0;
    for (var i = 0; i < terms.length; i += 1) {
      var term = terms[i];
      var score = 0;
      if (termPattern(term).test(entry.title)) score += WEIGHTS.title;
      for (var t = 0; t < entry.tags.length; t += 1) {
        if (entry.tags[t] === term || termPattern(term).test(entry.tags[t].replace(/[-_]/g, " "))) {
          score += WEIGHTS.tag;
          break;
        }
      }
      if (termPattern(term).test(entry.summary)) score += WEIGHTS.summary;
      score += countMatches(entry.text, term, WEIGHTS.bodyCap) * WEIGHTS.body;
      if (!score) return 0; // every term must appear somewhere
      total += score;
    }
    return total;
  }

  // Split text into [{text, hit}] so the caller can build DOM nodes and
  // never has to turn essay or query text into HTML.
  function highlight(text, terms) {
    var source = String(text == null ? "" : text);
    if (!terms.length || !source) return source ? [{ text: source, hit: false }] : [];
    var folded = normalize(source);
    var ordered = terms.slice().sort(function (a, b) { return b.length - a.length; });
    var pattern = new RegExp("(^|[^a-z0-9])(" + ordered.map(escapeRegExp).join("|") + ")", "g");
    var segments = [];
    var cursor = 0;
    var match;
    while ((match = pattern.exec(folded))) {
      var start = match.index + match[1].length;
      var end = start + match[2].length;
      if (start > cursor) segments.push({ text: source.slice(cursor, start), hit: false });
      segments.push({ text: source.slice(start, end), hit: true });
      cursor = end;
      if (pattern.lastIndex === match.index) pattern.lastIndex += 1;
    }
    if (cursor < source.length) segments.push({ text: source.slice(cursor), hit: false });
    return segments;
  }

  function snippet(entry, terms) {
    var text = entry.essay.text || "";
    if (!terms.length) return [];
    var position = -1;
    for (var i = 0; i < terms.length && position < 0; i += 1) {
      var match = termPattern(terms[i]).exec(entry.text);
      if (match) position = match.index + match[1].length;
    }
    if (position < 0) return [];
    var start = Math.max(0, position - Math.floor(SNIPPET_LENGTH / 3));
    var end = Math.min(text.length, start + SNIPPET_LENGTH);
    // Stay inside one paragraph and on word boundaries.
    var paragraphStart = text.lastIndexOf("\n", position - 1) + 1;
    if (start < paragraphStart) start = paragraphStart;
    else if (start > 0) {
      var space = text.indexOf(" ", start);
      if (space > -1 && space < position) start = space + 1;
    }
    var paragraphEnd = text.indexOf("\n", position);
    if (paragraphEnd > -1 && end > paragraphEnd) end = paragraphEnd;
    else if (end < text.length) {
      var lastSpace = text.lastIndexOf(" ", end);
      if (lastSpace > position) end = lastSpace;
    }
    var body = text.slice(start, end).trim();
    var segments = highlight(body, terms);
    if (start > paragraphStart && segments.length) segments.unshift({ text: "… ", hit: false });
    if (end < text.length && (paragraphEnd < 0 || end < paragraphEnd) && segments.length) segments.push({ text: " …", hit: false });
    return segments;
  }

  function search(prepared, state) {
    var terms = tokenize(state.q);
    var matches = [];
    // A query of punctuation alone has no searchable term: match nothing
    // rather than pretend every essay matched.
    var searchable = terms.length || !String(state.q || "").trim();
    for (var i = 0; searchable && i < prepared.length; i += 1) {
      var entry = prepared[i];
      var essay = entry.essay;
      if (state.voice && essay.voice !== state.voice) continue;
      if (state.tag && entry.tags.indexOf(normalize(state.tag)) < 0) continue;
      if (state.sources && !(essay.sources > 0)) continue;
      var score = terms.length ? scoreEntry(entry, terms) : 1;
      if (!score) continue;
      matches.push({ essay: essay, entry: entry, score: score });
    }
    var byNewest = function (a, b) { return a.essay.date < b.essay.date ? 1 : a.essay.date > b.essay.date ? -1 : 0; };
    if (state.sort === "oldest") matches.sort(function (a, b) { return -byNewest(a, b); });
    else if (state.sort === "newest" || !terms.length) matches.sort(byNewest);
    else matches.sort(function (a, b) { return b.score - a.score || byNewest(a, b); });
    return {
      terms: terms,
      results: matches.map(function (match) {
        return {
          essay: match.essay,
          score: match.score,
          title: highlight(match.essay.title, terms),
          summary: highlight(match.essay.summary, terms),
          snippet: snippet(match.entry, terms)
        };
      })
    };
  }

  function parseState(queryString) {
    var state = emptyState();
    var params = new URLSearchParams(String(queryString || "").replace(/^\?/, ""));
    state.q = (params.get("q") || "").slice(0, 200);
    state.voice = (params.get("voice") || "").toLowerCase().replace(/[^a-z]/g, "");
    state.tag = (params.get("tag") || "").toLowerCase().slice(0, 60);
    state.sources = params.get("sources") === "1";
    var sort = params.get("sort") || "";
    state.sort = sort === "newest" || sort === "oldest" ? sort : "";
    return state;
  }

  function serializeState(state) {
    var params = new URLSearchParams();
    if (state.q.trim()) params.set("q", state.q.trim());
    if (state.voice) params.set("voice", state.voice);
    if (state.tag) params.set("tag", state.tag);
    if (state.sources) params.set("sources", "1");
    if (state.sort) params.set("sort", state.sort);
    var text = params.toString();
    return text ? "?" + text : "";
  }

  function describe(count, total, state) {
    if (!isActive(state)) return "";
    var parts = [];
    if (state.q.trim()) parts.push("matching \u201c" + state.q.trim() + "\u201d");
    if (state.voice) parts.push("by " + (state.voiceLabel || state.voice));
    if (state.tag) parts.push("tagged " + state.tag);
    if (state.sources) parts.push("with external links");
    var tail = parts.length ? " " + parts.join(", ") : "";
    if (!count) return "No essays" + tail + ". Try fewer words, or clear the filters.";
    return count + " of " + total + (total === 1 ? " essay" : " essays") + tail + ".";
  }

  var api = {
    normalize: normalize,
    tokenize: tokenize,
    prepare: prepare,
    search: search,
    highlight: highlight,
    parseState: parseState,
    serializeState: serializeState,
    emptyState: emptyState,
    isActive: isActive,
    describe: describe
  };
  root.GITMFinder = api;

  /* ── Page behaviour ─────────────────────────────────────── */

  if (typeof document === "undefined") return;

  function boot() {
    var host = document.querySelector("[data-finder]");
    if (!host || !window.fetch || !window.URLSearchParams) return;
    var form = host.querySelector("[data-finder-form]");
    var status = host.querySelector("[data-finder-status]");
    var list = host.querySelector("[data-finder-results]");
    var browse = document.querySelector("[data-finder-browse]");
    if (!form || !status || !list) return;

    var input = form.elements.q;
    var tagSelect = form.elements.tag;
    var sortSelect = form.elements.sort;
    var sourcesBox = form.elements.sources;
    var voices = Array.prototype.slice.call(form.querySelectorAll("[data-finder-voice]"));
    var prepared = null;
    var loading = null;
    var failed = false;
    var timer = 0;

    host.hidden = false;

    function setVoice(voice) {
      var known = voices.some(function (button) { return button.getAttribute("data-finder-voice") === voice; });
      voices.forEach(function (button) {
        button.setAttribute("aria-pressed", String(button.getAttribute("data-finder-voice") === (known ? voice : "")));
      });
    }

    function readForm() {
      var state = emptyState();
      state.q = input.value;
      var chosen = voices.filter(function (button) { return button.getAttribute("aria-pressed") === "true"; })[0];
      state.voice = chosen ? chosen.getAttribute("data-finder-voice") : "";
      state.voiceLabel = state.voice ? chosen.firstChild.textContent.trim() : "";
      state.tag = tagSelect.value;
      state.sort = sortSelect.value;
      state.sources = sourcesBox.checked;
      return state;
    }

    function writeForm(state) {
      input.value = state.q;
      setVoice(state.voice);
      tagSelect.value = state.tag;
      if (tagSelect.value !== state.tag) tagSelect.value = "";
      sortSelect.value = state.sort;
      sourcesBox.checked = state.sources;
    }

    function load() {
      if (!loading) {
        loading = fetch(host.getAttribute("data-index"), { credentials: "same-origin" })
          .then(function (response) {
            if (!response.ok) throw new Error("index " + response.status);
            return response.json();
          })
          .then(function (index) {
            // HTML and JSON can come from different deployments. Never
            // present a partial index as a search of the whole archive.
            var links = browse.querySelectorAll('a[href^="posts/"]');
            if (index.version !== 1 || !Array.isArray(index.essays) ||
                index.count !== links.length || index.essays.length !== links.length ||
                index.essays.some(function (essay, i) {
                  return essay.url !== links[i].getAttribute("href") ||
                    essay.title !== links[i].textContent.trim() ||
                    typeof essay.text !== "string" || !essay.text.trim() ||
                    typeof essay.voice !== "string" || !Array.isArray(essay.tags);
                })) throw new Error("Archive and search index disagree");
            prepared = prepare(index);
          })
          .catch(function () { failed = true; });
      }
      return loading;
    }

    function append(parent, segments) {
      segments.forEach(function (segment) {
        if (segment.hit) {
          var mark = document.createElement("mark");
          mark.textContent = segment.text;
          parent.appendChild(mark);
        } else {
          parent.appendChild(document.createTextNode(segment.text));
        }
      });
    }

    function element(tag, className, text) {
      var node = document.createElement(tag);
      if (className) node.className = className;
      if (text) node.textContent = text;
      return node;
    }

    function renderResult(result) {
      var essay = result.essay;
      var item = element("li", "finder__result");
      var meta = element("p", "finder__meta");
      meta.appendChild(element("span", "author-badge " + essay.voice.replace(/[^a-z]/g, ""), essay.voiceLabel));
      var time = element("time", "", essay.dateLabel);
      time.setAttribute("datetime", essay.date);
      meta.appendChild(time);
      meta.appendChild(element("span", "", essay.minutes + " min read"));
      var sourceCount = essay.sources > 0
        ? essay.sources + (essay.sources === 1 ? " external link" : " external links")
        : "no external links";
      meta.appendChild(element("span", essay.sources > 0 ? "finder__sources" : "finder__sources finder__sources--none", sourceCount));
      item.appendChild(meta);

      var heading = element("h3", "finder__result-title");
      var link = element("a");
      link.href = essay.url;
      append(link, result.title);
      heading.appendChild(link);
      item.appendChild(heading);

      if (essay.summary && essay.summary !== essay.title) {
        var summary = element("p", "finder__summary");
        append(summary, result.summary);
        item.appendChild(summary);
      }
      if (result.snippet.length) {
        var excerpt = element("p", "finder__snippet");
        append(excerpt, result.snippet);
        item.appendChild(excerpt);
      }
      if (essay.tags && essay.tags.length) {
        var tags = element("ul", "finder__tags");
        tags.setAttribute("aria-label", "Tags");
        essay.tags.forEach(function (tag) {
          var entry = element("li");
          var tagLink = element("a", "", tag);
          tagLink.href = serializeState({ q: "", voice: "", tag: tag, sources: false, sort: "" });
          tagLink.setAttribute("data-finder-tag", tag);
          entry.appendChild(tagLink);
          tags.appendChild(entry);
        });
        item.appendChild(tags);
      }
      return item;
    }

    function showBrowse(visible) {
      if (browse) browse.hidden = !visible;
      list.hidden = visible;
      if (visible) while (list.firstChild) list.removeChild(list.firstChild);
    }

    function render(state) {
      if (!isActive(state)) {
        showBrowse(true);
        status.textContent = "";
        return;
      }
      if (failed) {
        showBrowse(true);
        status.textContent = "Search is not available right now. The full list of essays is below.";
        return;
      }
      if (!prepared) {
        status.textContent = "Loading essays\u2026";
        load().then(function () { render(readForm()); });
        return;
      }
      var outcome = search(prepared, state);
      var fragment = document.createDocumentFragment();
      outcome.results.forEach(function (result) { fragment.appendChild(renderResult(result)); });
      while (list.firstChild) list.removeChild(list.firstChild);
      list.appendChild(fragment);
      showBrowse(false);
      status.textContent = describe(outcome.results.length, prepared.length, state);
    }

    function update(pushUrl) {
      var state = readForm();
      if (pushUrl !== false && window.history && history.replaceState) {
        history.replaceState(null, "", window.location.pathname + serializeState(state));
      }
      render(state);
    }

    function schedule() {
      window.clearTimeout(timer);
      timer = window.setTimeout(update, 120);
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      window.clearTimeout(timer);
      update();
    });
    form.addEventListener("reset", function () {
      window.setTimeout(function () {
        setVoice("");
        update();
        input.focus();
      }, 0);
    });
    input.addEventListener("input", schedule);
    input.addEventListener("keydown", function (event) {
      if (event.key === "Escape" && input.value) {
        event.preventDefault();
        input.value = "";
        update();
      }
    });
    voices.forEach(function (button) {
      button.addEventListener("click", function () {
        setVoice(button.getAttribute("data-finder-voice"));
        update();
      });
    });
    form.addEventListener("change", function (event) {
      if (event.target !== input) update();
    });
    // Warm the index as soon as the reader shows interest.
    host.addEventListener("focusin", load, { once: true });
    host.addEventListener("pointerdown", load, { once: true });

    list.addEventListener("click", function (event) {
      var target = event.target.closest ? event.target.closest("[data-finder-tag]") : null;
      if (!target || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button) return;
      event.preventDefault();
      var next = emptyState();
      next.tag = target.getAttribute("data-finder-tag");
      writeForm(next);
      update();
      tagSelect.focus();
    });

    document.addEventListener("keydown", function (event) {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;
      var target = event.target;
      var tag = target && target.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || (target && target.isContentEditable)) return;
      event.preventDefault();
      input.focus();
      input.select();
    });

    window.addEventListener("popstate", function () {
      writeForm(parseState(window.location.search));
      update(false);
    });

    var initial = parseState(window.location.search);
    if (isActive(initial)) {
      writeForm(initial);
      update(false);
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(typeof window !== "undefined" ? window : globalThis);
