import { createPrivateKey, createPublicKey, sign, verify } from "node:crypto";

const env = process.env;
const productionProject = "prj_7GNswelS3YCnW7LrsnE55NiOKrjr";
const productionDatabase = "https://rfwavxyxgxcezfhsznjq.supabase.co";

async function muxApiAcceptsToken() {
  const token = env.BRISK_EDIT_MUX_BASIC_AUTH ?? "";
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(token)) return false;
  const response = await fetch("https://api.mux.com/video/v1/uploads?limit=1", {
    method: "GET",
    headers: { Authorization: `Basic ${token}` },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  await response.body?.cancel();
  return response.status === 200;
}

function muxSigningKeySigns() {
  const keyId = env.BRISK_EDIT_MUX_SIGNING_KEY_ID ?? "";
  const privateKey = env.BRISK_EDIT_MUX_PRIVATE_KEY ?? "";
  if (!/^[a-z0-9_-]{8,128}$/i.test(keyId) || !privateKey || privateKey.length > 8192) return false;
  const pem = privateKey.startsWith("-----BEGIN") ? privateKey : Buffer.from(privateKey, "base64").toString("utf8");
  const key = createPrivateKey(pem);
  if (key.asymmetricKeyType !== "rsa" || (key.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) return false;
  const challenge = Buffer.from("Brisk Edit credential check");
  return verify("RSA-SHA256", challenge, createPublicKey(key), sign("RSA-SHA256", challenge, key));
}

async function supabaseAcceptsServiceRole() {
  const key = env.BRISK_EDIT_SUPABASE_SERVICE_ROLE_KEY ?? "";
  if (env.NEXT_PUBLIC_SUPABASE_URL !== productionDatabase || !/^[\w.-]+$/.test(key)) return false;
  // An impossible token makes this read-only, service-role-only function return its own error without returning a cut.
  const response = await fetch(`${productionDatabase}/rest/v1/rpc/read_edit_review_link?p_token=invalid-credential-check`, {
    method: "GET",
    headers: { apikey: key, Authorization: `Bearer ${key}`, "Accept-Profile": "brisk_test_api" },
    redirect: "error",
    signal: AbortSignal.timeout(10_000),
  });
  if (response.status !== 403) {
    await response.body?.cancel();
    return false;
  }
  const error = await response.json();
  return error?.code === "42501" && error.message === "Review link unavailable";
}

async function report(label, check) {
  let passed = false;
  try {
    passed = await check();
  } catch {
    // Provider and crypto errors stay out of the build log.
  }
  console.log(`[Brisk Edit credentials] ${label}: ${passed ? "PASS" : "FAIL"}`);
  return passed;
}

if (env.BRISK_VERIFY_EDIT_CREDENTIALS === "true") {
  const approvedBuild = env.VERCEL === "1" && env.VERCEL_ENV === "production"
    && env.VERCEL_TARGET_ENV === "production" && env.VERCEL_PROJECT_ID === productionProject;
  if (await report("Production build", () => approvedBuild)) {
    const results = await Promise.all([
      report("Mux Video API", muxApiAcceptsToken),
      report("Mux local signing", muxSigningKeySigns),
      report("Supabase service role", supabaseAcceptsServiceRole),
    ]);
    if (results.includes(false)) process.exitCode = 1;
  } else {
    process.exitCode = 1;
  }
}
