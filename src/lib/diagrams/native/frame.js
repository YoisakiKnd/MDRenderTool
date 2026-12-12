// Classic script inside an opaque-origin, scripts-only sandbox.
// Receive a private port once. Diagram text is never part of srcdoc.
addEventListener('message', (event) => {
  if (event.source !== parent || !event.ports[0]) return;
  const port = event.ports[0];
  let id = 0;
  port.onmessage = async ({ data: { source, dark } }) => {
    try {
      if (typeof plantuml !== 'undefined') {
        plantuml.renderToString(source.split(/\r?\n/), svg => port.postMessage({ svg }),
          error => port.postMessage({ error: String(error) }), { dark, maxSvgSize: 8192 });
        return;
      }
      if (!globalThis.mermaid) {
        port.postMessage({ unavailable: '图表引擎加载失败' });
        return;
      }
      mermaid.initialize({
        startOnLoad: false, securityLevel: 'strict', suppressErrorRendering: true,
        theme: dark ? 'dark' : 'default', htmlLabels: false,
        maxTextSize: 120000, maxEdges: 600,
      });
      const { svg } = await mermaid.render('mdrt' + ++id, source);
      port.postMessage({ svg });
    } catch (error) {
      port.postMessage({ error: String(error) });
    } finally {
      if (globalThis.mermaid) document.body.replaceChildren();
    }
  };
}, { once: true });
