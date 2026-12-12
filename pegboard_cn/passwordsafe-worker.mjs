import { nativePermission } from './passwordsafe.mjs';

const host = 'io.github.chikagonight.pegboard_passwordsafe';
const failure = error => ({ ok: false, error });
let connection;
let sequence = 0;

function openConnection() {
  const port = chrome.runtime.connectNative(host);
  const pending = new Map();
  const current = {
    port,
    paired: false,
    finish(error) {
      if (connection === current) connection = undefined;
      for (const complete of pending.values()) complete(failure(error));
      pending.clear();
    },
    send(operation, fields) {
      return new Promise(resolve => {
        const requestId = ++sequence;
        const timer = setTimeout(() => {
          current.finish('host');
          port.disconnect();
        }, 65_000);
        pending.set(requestId, response => {
          clearTimeout(timer);
          resolve(response);
        });
        try { port.postMessage({ requestId, operation, ...fields }); }
        catch {
          current.finish('host');
          port.disconnect();
        }
      });
    },
  };
  port.onMessage.addListener(({ requestId, ...response }) => {
    const complete = pending.get(requestId);
    pending.delete(requestId);
    complete?.(response);
  });
  port.onDisconnect.addListener(() => {
    const error = chrome.runtime.lastError;
    current.finish(error ? 'host' : 'disconnected');
  });
  return current;
}

function disconnect() {
  if (!connection) return;
  const { port } = connection;
  connection.finish('disconnected');
  port.disconnect();
}

async function dispatch({ operation, key, offset, limit, id }) {
  if (operation === 'status') return { ok: true, connected: connection?.paired === true };
  if (operation === 'disconnect') {
    disconnect();
    return { ok: true };
  }
  if (operation === 'connect') {
    if (!await chrome.permissions.contains(nativePermission)) return failure('permission');
    disconnect();
    const current = connection = openConnection();
    const response = await current.send(operation, { key });
    if (connection === current) {
      if (response.ok) current.paired = true;
      else disconnect();
    }
    return response;
  }
  const current = connection;
  if (!current?.paired) return failure('disconnected');
  if (operation !== 'list' && operation !== 'password') return failure('protocol');
  const response = await current.send(operation, operation === 'list' ? { offset, limit } : { id });
  if (response.error === 'scope' && connection === current) disconnect();
  return response;
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.target !== 'passwordsafe' || sender.id !== chrome.runtime.id
      || sender.url !== chrome.runtime.getURL('dashboard.html')) return false;
  dispatch(message).then(respond, () => respond(failure('host')));
  return true;
});

chrome.permissions.onRemoved.addListener(({ permissions }) => {
  if (permissions?.includes('nativeMessaging')) disconnect();
});
