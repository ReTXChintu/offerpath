const $ = (id) => document.getElementById(id);

const VIEWS = {
  CONNECTED: ['Connected', 'Offerpath works in this Chrome profile, in a window of its own.'],
  PAIRING: [
    'Waiting for you to approve',
    'In the Offerpath app, open Settings → Claude and Chrome and approve this profile if the code matches.',
  ],
  OFFLINE: ['Offerpath is not running', 'Open the Offerpath app on this computer.'],
  REFUSED: ['Not connected', 'This Chrome profile was refused or removed in the Offerpath app.'],
  OUTDATED: [
    'Update needed',
    'Open chrome://extensions and load the folder that Offerpath shows in Settings.',
  ],
};

function show(status) {
  const [title, help] = VIEWS[status.state];
  $('state').textContent = title;
  $('help').textContent = help;
  $('code').hidden = !status.code;
  $('code').textContent = status.code ?? '';
  $('connect').hidden = !['OFFLINE', 'REFUSED'].includes(status.state);
}

$('connect').addEventListener('click', () => chrome.runtime.sendMessage({ type: 'connect' }));
chrome.runtime.onMessage.addListener((message) => {
  if (message.type === 'status') show(message.status);
});
show(await chrome.runtime.sendMessage({ type: 'get-status' }));
