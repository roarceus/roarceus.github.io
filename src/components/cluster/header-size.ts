/**
 * Keeps the header's height in `--header` on the body (#305): the phone's contact window covers the header by it,
 * and the desk's object list starts under it. Returns a function that stops it.
 */
export function startHeaderSize(doc: Document): () => void {
  const header = doc.querySelector<HTMLElement>('[data-scene-header]');
  if (!header) return () => undefined;
  const set = () => {
    doc.body.style.setProperty('--header', `${String(header.getBoundingClientRect().height)}px`);
  };
  set();
  const observer = new ResizeObserver(set);
  observer.observe(header);
  return () => {
    observer.disconnect();
  };
}
