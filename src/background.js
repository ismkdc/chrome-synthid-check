importScripts('shared/constants.js', 'shared/settings.js');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message && message.type === 'OPEN_WORKER') {
    chrome.tabs.create({ url: 'https://synthid.com/', active: true }).then((tab) => {
      sendResponse({ ok: true, tabId: tab.id });
    }).catch((error) => {
      sendResponse({ ok: false, error: String(error) });
    });
    return true;
  }
  return false;
});
