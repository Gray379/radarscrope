import { defaults } from '../background/radars.js';

const $ = (selector) => document.querySelector(selector);
const modal = $('dialog');
const pages = {};
const initial = await chrome.storage.local.get(['radars', 'radarLast', 'settings', 'badge', 'readAt', 'messages']);
let state = { ...defaults, ...initial.radars };
const route = location.hash.slice(1);
let current = route.startsWith('competition/')
  ? 'competition'
  : route && route !== 'manage'
    ? 'model'
    : initial.radarLast || (initial.settings ? 'model' : 'competition');

function render() {
  if (!state[current]) current = Object.keys(defaults).find((key) => state[key]);
  $('main').hidden = !!current;
  for (const key of Object.keys(defaults)) {
    const active = current === key;
    const button = $('[data-view="' + key + '"]');
    button.setAttribute('aria-pressed', String(active));
    button.classList.toggle('off', !state[key]);
    const count =
      key === 'model'
        ? initial.badge
        : (initial.messages || []).filter((m) => m.at > (initial.readAt || 0)).length;
    button.querySelector('small').textContent = !state[key] ? '关' : count > 99 ? '99+' : count || '';
    $('#' + key).checked = state[key];
    if (!state[key] && pages[key]) {
      pages[key].remove();
      delete pages[key];
    }
    if (active && !pages[key]) {
      const frame = document.createElement('iframe');
      frame.title = key === 'model' ? '模型雷达' : '竞赛雷达';
      const section = route.split('/')[1];
      const modelTab = ['radar', 'watch', 'timeline', 'compare', 'chart', 'diag', 'settings'].includes(route)
        ? route
        : 'radar';
      frame.src =
        key === 'model'
          ? 'app.html#' + modelTab
          : '../competition/index.html#' +
            (['home', 'find', 'save', 'watch', 'inbox', 'prefs'].includes(section) ? section : 'home');
      pages[key] = document.body.appendChild(frame);
    }
    if (pages[key]) pages[key].hidden = !active;
  }
}
function manage() {
  $('output').textContent = '';
  modal.showModal();
}
$('#manage').onclick = $('#restart').onclick = manage;
for (const button of document.querySelectorAll('[data-view]')) {
  const key = button.dataset.view;
  button.onclick = () => {
    if (!state[key]) {
      manage();
      $('#' + key).focus();
      return;
    }
    if (current !== key && pages[key]) {
      pages[key].contentWindow.dispatchEvent(new Event('radar-visible'));
    }
    current = key;
    const tab = pages[key]?.contentWindow.location.hash.slice(1);
    history.replaceState(null, '', key === 'model' ? '#' + (tab || 'radar') : '#competition/' + (tab || 'home'));
    chrome.storage.local.set({ radarLast: key });
    render();
    if (key === 'model') chrome.runtime.sendMessage({ type: 'markViewed' });
  };
  const input = $('#' + key);
  input.onchange = async () => {
    input.disabled = true;
    try {
      const result = await chrome.runtime.sendMessage({ type: 'toggleRadar', key, enabled: input.checked });
      if (!result?.ok) throw Error(result?.error || '保存失败');
      state = result.radars;
    } catch (err) {
      $('output').textContent = err.message;
    } finally {
      input.disabled = false;
      render();
    }
  };
}
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  let dirty = false;
  for (const key of ['radars', 'badge', 'readAt', 'messages']) {
    if (!changes[key]) continue;
    initial[key] = changes[key].newValue;
    dirty = true;
  }
  if (dirty) {
    state = { ...defaults, ...initial.radars };
    render();
  }
});
render();
if (route === 'manage') manage();
