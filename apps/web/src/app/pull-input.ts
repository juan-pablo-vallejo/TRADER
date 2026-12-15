// What a worker's office asks `sync.pull` for: the newest protocol this build speaks, the
// same input wherever the pull is read (the header's name, Today, Week, and the server's
// first read), so they share one entry of the cache.
import { SYNC_PROTOCOL_VERSIONS } from "@trader/api/contract";

export const PULL_INPUT = { protocolVersion: SYNC_PROTOCOL_VERSIONS.at(-1)! };
