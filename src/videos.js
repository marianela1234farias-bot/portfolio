// pesos.json (el tamaño de cada video) se genera al armar la página.
// Safari (iPhone y Mac) pide los videos por partes; los archivos estáticos de Cloudflare no responden así solos.
import pesos from "./pesos.json";

const fijar = (cuerpo, largo) => cuerpo.pipeThrough(new FixedLengthStream(largo));

export default {
  async fetch(request, env) {
    // Verificación de Search Console: Cloudflare redirige los .html a la dirección sin extensión; acá responde directo. No borrar.
    const url = new URL(request.url);
    if (/^\/google[0-9a-f]+\.html$/.test(url.pathname)) {
      url.pathname = url.pathname.slice(0, -5);
      return env.ASSETS.fetch(new Request(url, request));
    }
    const pedido = new Request(request);
    pedido.headers.delete("range");
    const r = await env.ASSETS.fetch(pedido);
    const total = pesos[new URL(request.url).pathname];
    if (r.status !== 200 || !total) return r;
    const headers = new Headers(r.headers);
    headers.set("accept-ranges", "bytes");
    headers.set("content-length", String(total));
    const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") || "");
    if (!m || (!m[1] && !m[2])) return new Response(r.body && fijar(r.body, total), { status: 200, headers });

    const desde = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
    const hasta = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
    if (desde > hasta) {
      await r.body?.cancel();
      return new Response(null, { status: 416, headers: { "content-range": `bytes */${total}` } });
    }
    headers.set("content-range", `bytes ${desde}-${hasta}/${total}`);
    headers.set("content-length", String(hasta - desde + 1));
    if (request.method === "HEAD" || !r.body) return new Response(null, { status: 206, headers });

    const lector = r.body.getReader();
    let pos = 0;
    const parte = new ReadableStream({
      async pull(c) {
        for (;;) {
          const { done, value } = await lector.read();
          if (done) return c.close();
          const ini = pos;
          pos += value.length;
          if (pos <= desde) continue;
          c.enqueue(value.subarray(Math.max(0, desde - ini), Math.min(value.length, hasta + 1 - ini)));
          if (pos > hasta) {
            c.close();
            await lector.cancel();
          }
          return;
        }
      },
      cancel: (x) => lector.cancel(x),
    });
    return new Response(fijar(parte, hasta - desde + 1), { status: 206, headers });
  },
};
