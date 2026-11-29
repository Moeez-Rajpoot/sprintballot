import '@testing-library/jest-dom/vitest';
import { cleanup, configure } from '@testing-library/react';
import { Buffer } from 'node:buffer';
import { afterEach } from 'vitest';

// All test files run at the same time, and the first render of a page can take longer than the default 1 second
// that findBy and waitFor wait. A longer limit costs nothing when the page is quick and stops a slow machine from failing tests.
configure({ asyncUtilTimeout: 5000 });

// jsdom has its own Uint8Array, which ethers does not accept for the bytes that Node produces.
// Using the Node one again fixes "invalid BytesLike value" errors in the tests.
globalThis.Uint8Array = Object.getPrototypeOf(Buffer.prototype).constructor;

// jsdom does not implement the <dialog> methods used by the modals.
if (typeof HTMLDialogElement !== 'undefined') {
  HTMLDialogElement.prototype.showModal ??= function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.show ??= function show(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function close(this: HTMLDialogElement) { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
}

afterEach(() => cleanup());
