// Nothing in this lab may leave the computer: no request to real Azure, and no
// look at a real sign-in. index.mjs installs this before anything else runs.
//
// - A connection to any host but this computer is refused, with a sentence that
//   says so. (The storage endpoints and the models are all on 127.0.0.1.)
// - `DefaultAzureCredential` normally also tries the machine's own identity
//   service (169.254.169.254), the Azure CLI, PowerShell and VS Code. Here it is
//   told to use managed identity only, and where that is: an address with
//   nobody behind it until a check sets up an identity (cloud.mjs).
import net from 'node:net';

const HOME = /^(localhost|127\.\d+\.\d+\.\d+|::1|\[::1\]|::ffff:127\.\d+\.\d+\.\d+)$/i;

export function stayHome() {
  Object.assign(process.env, {
    AZURE_TOKEN_CREDENTIALS: 'ManagedIdentityCredential',
    IDENTITY_ENDPOINT: 'http://127.0.0.1:9/msi/token',
    IDENTITY_HEADER: 'none',
  });
  const connect = net.Socket.prototype.connect;
  net.Socket.prototype.connect = function connectAtHome(...args) {
    const first = Array.isArray(args[0]) ? args[0][0] : args[0];
    const options = typeof first === 'object' && first !== null ? first : { port: first, host: typeof args[1] === 'string' ? args[1] : undefined };
    const host = options.host ?? 'localhost';
    if (options.path || HOME.test(host)) return connect.apply(this, args);
    const error = Object.assign(new Error(`This lab never leaves your computer, so nothing was sent to ${host}. Use the endpoint the step gives you.`), { code: 'ENETUNREACH' });
    process.nextTick(() => this.destroy(error));
    return this;
  };
}
