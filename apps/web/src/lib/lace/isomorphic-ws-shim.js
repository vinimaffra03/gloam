// Browser shim for `isomorphic-ws`: its browser ESM build only has a default
// export, but @midnight-ntwrk/midnight-js-indexer-public-data-provider imports
// the named `WebSocket`. In the browser the native WebSocket is the right impl.
const WS = globalThis.WebSocket;
export default WS;
export { WS as WebSocket };
