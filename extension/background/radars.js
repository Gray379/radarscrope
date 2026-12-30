export const defaults = { model: true, competition: true };

export async function readRadars() {
  const { radars } = await chrome.storage.local.get('radars');
  return { ...defaults, ...radars };
}

// Recompute both counters together, including after a worker restart or module toggle.
let painting = Promise.resolve();
export function paintBadge() {
  painting = painting
    .catch(() => {})
    .then(async () => {
      const {
        radars,
        badge = 0,
        messages = [],
        readAt = 0
      } = await chrome.storage.local.get(['radars', 'badge', 'messages', 'readAt']);
      const enabled = { ...defaults, ...radars };
      const n =
        (enabled.model ? badge : 0) +
        (enabled.competition ? messages.filter((item) => item.at > readAt).length : 0);
      await chrome.action.setBadgeBackgroundColor({ color: '#2255ca' });
      await chrome.action.setBadgeText({ text: n > 99 ? '99+' : n ? String(n) : '' });
    });
  return painting;
}
