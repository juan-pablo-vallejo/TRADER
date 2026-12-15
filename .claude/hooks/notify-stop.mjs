// Says on this Mac that a session in this repository ended its turn and waits.
// Reads the hook's JSON from stdin; the text is passed as an argument, never as script.
import { spawnSync } from "node:child_process";

let raw = "";
for await (const chunk of process.stdin) raw += chunk;
let said = "";
try {
  said = String(JSON.parse(raw).last_assistant_message ?? "");
} catch {
  // Not JSON: the fixed sentence is said.
}
const line =
  said.trim().split("\n").pop()?.slice(0, 140) || "A session stopped and waits for you.";
spawnSync("osascript", [
  "-e",
  "on run a",
  "-e",
  'display notification (item 1 of a) with title "TRADER: a session stopped" sound name "Glass"',
  "-e",
  "end run",
  line,
]);
