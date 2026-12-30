/* Shows the two latest first-authored papers on the home page.
   OpenAlex (linked to ORCID) says which papers are newest; Crossref supplies the citation.
   If either service is unavailable, the papers written in index.html stay in place. */
(async () => {
  const ORCID = "0000-0002-9945-9545";
  const COUNT = 2;
  const box = document.getElementById("featured");
  if (!box) return;

  const getJson = async (url) => {
    const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) throw new Error(res.status + " " + url);
    return res.json();
  };
  const plain = (html) =>
    new DOMParser().parseFromString(html, "text/html").body.textContent.replace(/\s+/g, " ").trim();
  const el = (tag, ...children) => {
    const node = document.createElement(tag);
    node.append(...children);
    return node;
  };
  const doiOf = (url) => url.toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "");
  const isMe = (a) => (a.ORCID || "").endsWith(ORCID) || (a.family === "Daramola" && /^S/.test(a.given || ""));

  const card = (doi, w) => {
    const authors = el("p");
    w.author.forEach((a, i) => {
      const initials = (a.given || "").split(/[\s.]+/).filter(Boolean).map((n) => n[0] + ".").join("");
      const name = a.family ? a.family + (initials ? ", " + initials : "") : a.name;
      authors.append(i ? ", " : "", isMe(a) ? el("strong", name) : name);
    });
    const link = el("a", plain(w.title[0]));
    link.href = "https://doi.org/" + doi;
    const details = [w.volume, w["article-number"] || w.page].filter(Boolean).map((d) => ", " + d).join("");
    const node = el("article", el("h3", link), authors,
      el("p", el("em", plain(w["container-title"][0])), `${details} (${w.year})`));
    node.className = "card";
    return node;
  };

  try {
    const data = await getJson("https://api.openalex.org/works?filter=author.orcid:" + ORCID +
      ",type:article|review&sort=publication_date:desc&per-page=50");
    const latest = data.results.filter((w) =>
      w.doi && w.title &&
      !/^(author|publisher) (comment|correction)|^(correction|corrigendum|erratum)\b/i.test(w.title) &&
      w.primary_location?.source?.type === "journal" &&
      w.authorships.some((a) => a.author_position === "first" && (a.author.orcid || "").endsWith(ORCID))
    ).slice(0, COUNT);
    if (latest.length < COUNT) return;

    const shown = new Map([...box.querySelectorAll(".card")].map((c) => [doiOf(c.querySelector("a").href), c]));
    const cards = await Promise.all(latest.map(async (w) => {
      const doi = doiOf(w.doi);
      if (shown.has(doi)) return shown.get(doi);
      const { message } = await getJson("https://api.crossref.org/works/" + encodeURIComponent(doi));
      return card(doi, { ...message, year: w.publication_year });
    }));
    box.replaceChildren(...cards);
  } catch (err) {
    console.warn("Featured publications: showing the saved list.", err);
  }
})();
