// Takes an App Store version that is still waiting in Apple's review queue out of it (store-app-build.yml,
// platforms=ios-withdraw). Dec 30, 2026: the New Year's icon update would have been approved after New Year's.
// Only WAITING_FOR_REVIEW is touched: a version a reviewer has opened, or one already approved, is left alone. The
// version on sale is never affected. The caller sets the store_apps row afterwards.
//
// Usage: node booking-api/scripts/asc-withdraw.mjs <AuthKey.p8> <key id> <issuer id> <bundle id> <version>
// Prints states and counts only (public logs).
import { token } from "./asc-free-cert-slot.mjs";

const API = "https://api.appstoreconnect.apple.com/v1";
const stateOf = (v) => v?.attributes?.appStoreState || v?.attributes?.appVersionState || "UNKNOWN";

export async function withdraw(call, bundleId, version, pause = () => new Promise((r) => setTimeout(r, 10000))) {
  const app = (await call("GET", `/apps?filter[bundleId]=${encodeURIComponent(bundleId)}&limit=10`)).data?.find((a) => a.attributes?.bundleId === bundleId);
  if (!app) throw new Error("app not found");
  const find = async () => (await call("GET", `/apps/${app.id}/appStoreVersions?filter[platform]=IOS&filter[versionString]=${encodeURIComponent(version)}&limit=1`)).data?.[0];
  const before = stateOf(await find());
  if (before !== "WAITING_FOR_REVIEW") return { withdrawn: false, state: before };
  const queued = (await call("GET", `/reviewSubmissions?filter[app]=${app.id}&filter[platform]=IOS&filter[state]=WAITING_FOR_REVIEW&limit=10`)).data || [];
  for (const q of queued) await call("PATCH", `/reviewSubmissions/${q.id}`, { data: { type: "reviewSubmissions", id: q.id, attributes: { canceled: true } } });
  let state = before;
  for (let i = 0; i < 30 && state === "WAITING_FOR_REVIEW"; i++) { await pause(); state = stateOf(await find()); }
  return { withdrawn: state !== "WAITING_FOR_REVIEW", state };
}

if (process.argv[1]?.endsWith("asc-withdraw.mjs")) {
  const [keyFile, keyId, issuerId, bundleId, version] = process.argv.slice(2);
  const call = async (method, path, body) => {
    const res = await fetch(API + path, { method, headers: { Authorization: `Bearer ${await token(keyFile, keyId, issuerId)}`, ...(body ? { "Content-Type": "application/json" } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(`Apple answered ${res.status} ${out.errors?.[0]?.code || ""}`);
    return out;
  };
  const out = await withdraw(call, bundleId, version);
  console.log(`App Store version ${version}: ${out.withdrawn ? "taken out of review" : "not withdrawn"} (${out.state})`);
  if (!out.withdrawn) process.exit(1);
}
