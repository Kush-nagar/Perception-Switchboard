// Loose types for the first typecheck: DOM lookups and the server address are `any`.
// Remove a line here once the files that rely on it carry JSDoc.
interface Document {
  getElementById(id: string): any;
  querySelector(selector: string): any;
  querySelectorAll(selector: string): any;
  createElement(tag: string): any;
}
interface EventTarget { closest?: any; files?: any }
declare var player: any; // set by the fake Audio class in test/controller.test.mjs
declare module 'http' { interface Server { address(): any } }
