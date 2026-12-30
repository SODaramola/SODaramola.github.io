/* Keeps the paper lists current.
   Home page (#featured): shows the two latest first-authored papers.
   Publications page (#papers): adds journal papers missing from the written list.
   OpenAlex (linked to ORCID) says which papers exist; Crossref supplies the citation.
   If either service is unavailable, the papers written in the HTML stay as they are. */
(async () => {
  const ORCID = "0000-0002-9945-9545";
  const FEATURED = 2;
  const featured = document.getElementById("featured");
  const list = document.getElementById("papers");
  if (!featured && !list) return;

  const getJson = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(res.status + " " + url);
    return res.json();
  };
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const plain = (html) =>
    new DOMParser().parseFromString(html, "text/html").body.textContent.replace(/\s+/g, " ").trim();
  const el = (tag, ...children) => {
    const node = document.createElement(tag);
    node.append(...children);
    return node;
  };
  const doiOf = (url) => decodeURIComponent(url).toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
  const key = (text) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const isMe = (a) => (a.ORCID || "").endsWith(ORCID) || (a.family === "Daramola" && /^S/.test(a.given || ""));

  const citation = async (work) => {
    const doi = doiOf(work.doi);
    const url = "https://api.crossref.org/works/" + encodeURIComponent(doi);
    const { message: m } = await getJson(url).catch(() => wait(2000).then(() => getJson(url)));
    if (!m.author.some(isMe)) throw new Error("Author not confirmed: " + doi);
    const link = (text) => Object.assign(el("a", text), { href: "https://doi.org/" + doi });
    return {
      doi, link,
      title: plain(m.title[0]),
      journal: plain(m["container-title"][0]),
      details: [m.volume, m["article-number"] || m.page].filter(Boolean).map((d) => ", " + d).join(""),
      year: work.publication_year,
      authors: m.author,
    };
  };
  /* Long author lists are shortened to the first three, me and the last. */
  const authorNodes = (authors) => {
    const last = authors.length - 1;
    const keep = authors.map((a, i) => i < 3 || i === last || authors.length <= 20 || isMe(a));
    const out = [];
    authors.forEach((a, i) => {
      if (!keep[i]) {
        if (keep[i - 1]) out.push(", …");
        return;
      }
      const initials = (a.given || "").split(/[\s.]+/).filter(Boolean).map((n) => n[0] + ".").join("");
      const name = a.family ? a.family + (initials ? ", " + initials : "") : a.name;
      out.push(i ? ", " : "", isMe(a) ? el("strong", name) : name);
    });
    return out;
  };

  const card = (c) => {
    const node = el("article", el("h3", c.link(c.title)), el("p", ...authorNodes(c.authors)),
      el("p", el("em", c.journal), `${c.details} (${c.year})`));
    node.className = "card";
    return node;
  };
  const updateFeatured = async (works) => {
    const latest = works.filter((w) => w.authorships.some((a) =>
      a.author_position === "first" && (a.author.orcid || "").endsWith(ORCID))).slice(0, FEATURED);
    if (latest.length < FEATURED) return;
    const shown = new Map([...featured.querySelectorAll(".card")].map((c) => [doiOf(c.querySelector("a").href), c]));
    const cards = [];
    for (const w of latest) cards.push(shown.get(doiOf(w.doi)) || card(await citation(w)));
    featured.replaceChildren(...cards);
  };

  const yearList = (year) => {
    const headings = [...list.querySelectorAll("h3")];
    const same = headings.find((h) => Number(h.textContent) === year);
    if (same) return same.nextElementSibling;
    const ul = el("ul");
    ul.className = "pubs";
    const older = headings.find((h) => Number(h.textContent) < year);
    const nodes = [el("h3", String(year)), ul];
    if (older) older.before(...nodes); else list.append(...nodes);
    return ul;
  };
  const updateList = async (works) => {
    const dois = new Set([...list.querySelectorAll("a")].map((a) => doiOf(a.href)));
    const text = key(list.textContent);
    const missing = works.filter((w) => !dois.has(doiOf(w.doi)) && !text.includes(key(plain(w.title))));
    /* One request at a time: Crossref refuses simultaneous ones. */
    const found = [];
    for (const w of missing) {
      try { found.push(await citation(w)); } catch (err) { console.warn("Paper skipped.", err); }
    }
    /* Oldest first, each placed at the top of its year, so the newest ends up first. */
    for (const c of found.reverse()) {
      yearList(c.year).prepend(el("li", ...authorNodes(c.authors), ` ${c.title}. `,
        el("em", c.journal), `${c.details}. `, c.link("doi:" + c.doi)));
    }
  };

  try {
    const data = await getJson("https://api.openalex.org/works?filter=author.orcid:" + ORCID +
      ",type:article|review&sort=publication_date:desc&per-page=100");
    const works = data.results.filter((w) =>
      w.doi && w.title && w.primary_location?.source?.type === "journal" &&
      !/^(author|publisher) (comment|correction)|^(correction|corrigendum|erratum)\b/i.test(w.title));
    if (featured) await updateFeatured(works);
    if (list) await updateList(works);
  } catch (err) {
    console.warn("Showing the saved papers.", err);
  }
})();
