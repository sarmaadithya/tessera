// Keyboard hints in the interface are written the Mac way (⌘K, ⇧, ⌥). On Windows and Linux they are shown as Ctrl, Shift and Alt.
const isMac = () => {
  const p = (window as unknown as { tessera?: { platform?: string } }).tessera?.platform ?? navigator.platform ?? '';
  return /darwin|mac/i.test(p);
};
// the wide plus sign of the buttons is only in East Asian fonts, which not every Linux system has
const linux = /linux/i.test((window as unknown as { tessera?: { platform?: string } }).tessera?.platform ?? '');
const swap = (t: string) => (linux ? t.replace(/＋/g, '+') : t).replace(/⌘\s?/g, 'Ctrl+').replace(/⇧\s?/g, 'Shift+').replace(/⌥\s?/g, 'Alt+').replace(/⌫/g, 'Backspace').replace(/↩/g, 'Enter');

export function useWindowsKeyNames() {
  if (isMac()) return;
  document.documentElement.classList.add('not-mac');
  const fix = (root: Node) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = w.nextNode(); n; n = w.nextNode()) if (/[⌘⇧⌥⌫↩＋]/.test(n.nodeValue ?? '')) n.nodeValue = swap(n.nodeValue!);
    if (root instanceof Element) for (const el of [root, ...root.querySelectorAll('[title],[placeholder]')]) for (const a of ['title', 'placeholder']) { const v = el.getAttribute(a); if (v && /[⌘⇧⌥]/.test(v)) el.setAttribute(a, swap(v)); }
  };
  new MutationObserver((ms) => { for (const m of ms) { if (m.type === 'characterData') fix(m.target); m.addedNodes.forEach((n) => { if (!(n instanceof SVGElement)) fix(n); }); if (m.type === 'attributes') fix(m.target); } })
    .observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['title', 'placeholder'] });
  fix(document.body);
}
