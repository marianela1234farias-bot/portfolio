// Arma la página propia de cada proyecto a partir de public/index.html y textos/proyectos.txt.
// Lo corre wrangler antes de publicar (ver "build" en wrangler.jsonc). Lo que genera no se guarda en el repo.
import { readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const SITIO = "https://portfolio.marianfarias.workers.dev";
const PUB = fileURLToPath(new URL("../public/", import.meta.url));
const TEXTOS = fileURLToPath(new URL("../textos/proyectos.txt", import.meta.url));
const html = readFileSync(PUB + "index.html", "utf8");
const esc = (s) => String(s).replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
const json = (x) => JSON.stringify(x).replaceAll("<", "\\u003c");

// --- Datos de la página: secciones (D), galerías (G) y lugares (LUG) ---
const corta = (desde, hasta) => {
  const a = html.indexOf(desde), b = html.indexOf(hasta, a);
  if (a < 0 || b < 0) throw new Error(`No encuentro "${desde}" en index.html`);
  return html.slice(a, b);
};
const caja = {};
vm.runInNewContext(`${corta("const D=[", "const ang=")};${corta("const LUG={", ",ubi=")};Object.assign(caja,{D,G,LUG})`, { caja });
const { D, G, LUG } = caja;

// --- Textos ---
const textos = {};
let p;
for (const cruda of readFileSync(TEXTOS, "utf8").split("\n")) {
  const l = cruda.trim();
  if (!l || l === "#" || l.startsWith("# ")) continue;
  let m;
  if ((m = /^#(\S+)\s*\|\s*(.*)$/.exec(l))) p = textos[m[1]] = { sub: m[2], fuera: false, t: "", d: "", f: [], no: new Set() };
  else if (l === "X") p.fuera = true;
  else if (l === "P") p.portada = true;
  else if (l.startsWith("T ")) p.t = l.slice(2).trim();
  else if (l.startsWith("D ")) p.d = l.slice(2).trim();
  else if ((m = /^(\d+)(?:-(\d+))?\s+(!?)\s*(.*)$/.exec(l))) {
    for (let i = +m[1]; i <= +(m[2] || m[1]); i++) {
      p.f[i - 1] = m[4];
      if (m[3]) p.no.add(i);
    }
  } else console.warn("Línea que no entiendo en proyectos.txt:", l);
}

// --- Cambios en el encabezado ---
const cambia = (h, re, nuevo) => {
  if (!re.test(h)) throw new Error(`Falta en index.html: ${re}`);
  return h.replace(re, () => nuevo);
};
const meta = (h, clave, valor) => cambia(h, new RegExp(`<meta (?:name|property)="${clave}" content="[^"]*">`),
  `<meta ${clave.startsWith("og:") ? "property" : "name"}="${clave}" content="${esc(valor)}">`);

// Borra lo generado antes (solo carpetas de proyectos)
rmSync(PUB + "textos", { recursive: true, force: true });
for (const n of readdirSync(PUB, { withFileTypes: true }))
  if (n.isDirectory() && existsSync(`${PUB}${n.name}/index.html`)) rmSync(`${PUB}${n.name}`, { recursive: true });
mkdirSync(PUB + "textos");

const mapa = [`<url><loc>${SITIO}/</loc></url>`], tapadas = [];
let enGoogle = 0;
for (const [clave, [slug, anio, piezas, copies = [], , notas = {}]] of Object.entries(G)) {
  const sec = D.find((s) => s[3].some((a) => a[3] === clave));
  if (!sec) continue;
  if (existsSync(PUB + slug)) throw new Error(`El proyecto "${slug}" se llama igual que una carpeta de public/`);
  const afiches = D.flatMap((s) => s[3].filter((a) => a[3] === clave));
  const nombre = afiches.find((a) => a[1])[1].replace("Roche-|", "Roche-").replaceAll("-|", "").replaceAll("|", " ");
  const tx = textos[slug];
  if (!tx) console.warn(`Falta "${slug}" en textos/proyectos.txt: se ve en la página, pero no va a Google.`);
  const { sub = "", fuera = true, t = `${nombre}, ${sec[1].toLowerCase()}`, d = `${nombre}, ${sec[1].toLowerCase()} por Marianela Farias.`, f = [], no = new Set() } = tx || {};
  const faltan = piezas.filter((_, i) => !f[i]).length;
  if (tx && faltan) console.warn(`"${slug}": ${faltan} fotos sin descripción.`);
  const titulo = t.length <= 41 ? `${t} | Marianela Farias` : t;
  const url = `${SITIO}/${slug}/`, video = (i) => isNaN(piezas[i]);
  const alt = piezas.map((_, i) => f[i] || "");
  const lugar = LUG[slug] || [];
  const fotos = piezas.map((_, i) => i).filter((i) => !fuera && !no.has(i + 1));

  if (fuera) {
    tapadas.push(`/gal/${slug}/`, ...afiches.filter((a) => a[0]).map((a) => `/img/${a[0]}.jpg$`));
  } else {
    enGoogle++;
    if (tx.portada) tapadas.push(...afiches.filter((a) => a[0]).map((a) => `/img/${a[0]}.jpg$`));
    for (const i of no) tapadas.push(`/gal/${slug}/${i}.jpg$`, `/gal/${slug}/${i}-s.jpg$`, `/gal/${slug}/${i}.mp4$`);
    mapa.push(`<url><loc>${url}</loc>${fotos.filter((i) => !video(i)).map((i) => `<image:image><image:loc>${SITIO}/gal/${slug}/${i + 1}.jpg</image:loc></image:image>`).join("")}</url>`);
  }

  // para compartir: la primera foto apaisada, o la primera que haya
  const tapa = fotos.find((i) => piezas[i] >= 1.2) ?? fotos[0];
  const ld = {
    "@context": "https://schema.org", "@type": "CollectionPage", name: t, description: d, url, inLanguage: "es-AR",
    isPartOf: { "@type": "WebSite", name: "Marianela Farias", url: `${SITIO}/` },
    breadcrumb: { "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Marianela Farias", item: `${SITIO}/` },
      { "@type": "ListItem", position: 2, name: nombre, item: url }] },
  };

  let h = html;
  h = cambia(h, /<title>[^<]*<\/title>/, `<title>${esc(titulo)}</title>${fuera ? '<meta name="robots" content="noindex,noimageindex">' : ""}`);
  h = meta(h, "description", d);
  h = meta(h, "og:title", titulo);
  h = meta(h, "og:description", d);
  h = meta(h, "og:url", url);
  if (tapa !== undefined) {
    h = meta(h, "og:image", `${SITIO}/gal/${slug}/${tapa + 1}.jpg`);
    h = h.replace(/<meta property="og:image:(?:width|height)" content="[^"]*">/g, "");
  }
  h = cambia(h, /<link rel="canonical" href="[^"]*">/, `<link rel="canonical" href="${url}">`);
  h = cambia(h, /<script type="application\/ld\+json" id="ld">[\s\S]*?<\/script>/, fuera ? "" : `<script type="application/ld+json">${json(ld)}</script>`);

  // La galería escrita en la página; al cargar, el script la acomoda en filas como siempre
  const nota = (i) => (notas[i] ? `<p class="txt">${esc(notas[i])}</p>` : "");
  const obra = `<a href="/#${sec[0]}">${esc(sec[1])}</a><header><div><h1>${esc(nombre)}</h1><p>${esc(anio)}</p></div>${lugar.length ? `<p>${esc(lugar.join(", "))}</p>` : ""}</header><div id="filas"><div style="display:flex;flex-wrap:wrap;gap:8px">${
    piezas.map((_, i) => `${nota(i)}<img loading="lazy" height="240" src="gal/${slug}/${i + 1}${video(i) ? "" : "-s"}.jpg" alt="${esc(alt[i])}">`).join("")}${nota(piezas.length)}</div>${copies.filter(Boolean).map((c) => `<p>${c}</p>`).join("")}</div>`;
  h = cambia(h, /<main id="pared"([^>]*)><\/main>/, '<main id="pared" aria-label="Pared de afiches" hidden></main>');
  h = cambia(h, /<main id="obra" hidden><\/main>/, `<main id="obra">${obra}</main><script>self.TX=${json({ [slug]: { t: titulo, f: alt } })}</script>`);

  mkdirSync(PUB + slug);
  writeFileSync(`${PUB}${slug}/index.html`, h);
  writeFileSync(`${PUB}textos/${slug}.json`, JSON.stringify({ t: titulo, f: alt }));
}

writeFileSync(PUB + "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${mapa.join("\n")}
</urlset>
`);
writeFileSync(PUB + "robots.txt", `User-agent: *
Allow: /
${[...new Set(tapadas)].map((x) => `Disallow: ${x}`).join("\n")}

Sitemap: ${SITIO}/sitemap.xml
`);
console.log(`${Object.keys(G).length} proyectos con página propia, ${enGoogle} en Google.`);
