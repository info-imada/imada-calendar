"use client";

import { useSyncExternalStore } from "react";

const subscribe = () => () => {};
const client = () => true;
const server = () => false;

/** Keep controlled fields read-only until the client can handle input. */
export function useClientReady() {
  return useSyncExternalStore(subscribe, client, server);
}
