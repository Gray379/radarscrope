export function h(tag, attrs, children) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'text') el.textContent = String(v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, String(v));
    }
  }
  append(el, children);
  return el;
}

export function append(el, children) {
  const list = Array.isArray(children) ? children : [children];
  for (const c of list) {
    if (c === null || c === undefined || c === false || c === '') continue;
    el.appendChild(typeof c === 'object' && c.nodeType ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function clear(el) {
  while (el.firstChild) el.removeChild(el.firstChild);
  return el;
}

export function txt(tag, className, text) {
  return h(tag, { class: className, text: text });
}

export function chip(text, kind) {
  return h('span', { class: 'chip' + (kind ? ' chip-' + kind : ''), text: text });
}

export function bar(pct, kind) {
  const inner = h('i', { style: { width: Math.max(0, Math.min(100, pct)) + '%' } });
  return h('span', { class: 'bar' + (kind ? ' bar-' + kind : '') }, inner);
}

export function btn(label, onClick, kind, title) {
  return h('button', { class: 'btn' + (kind ? ' ' + kind : ''), text: label, onclick: onClick, title: title || null });
}

export function field(label, value, cls) {
  return h('div', { class: 'field' + (cls ? ' ' + cls : '') }, [h('span', { class: 'k', text: label }), h('span', { class: 'v', text: value === null || value === undefined || value === '' ? '—' : String(value) })]);
}

export function kvRow(label, value) {
  return h('div', { class: 'kv' }, [h('span', { class: 'k', text: label }), h('span', { class: 'v', text: value === null || value === undefined ? '—' : String(value) })]);
}

export function section(title, children, right) {
  return h('section', { class: 'section' }, [
    h('div', { class: 'section-head' }, [h('h3', { text: title }), right || null]),
    h('div', { class: 'section-body' }, children)
  ]);
}

export function link(label, url) {
  return h('a', { class: 'link', href: url, target: '_blank', rel: 'noreferrer', text: label });
}
