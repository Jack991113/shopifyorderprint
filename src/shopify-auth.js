import fs from "node:fs";
import path from "node:path";

function getCliConfigPath() {
  const appData = process.env.APPDATA;
  if (!appData) {
    return null;
  }

  return path.join(appData, "shopify-cli-kit-nodejs", "Config", "config.json");
}

function resolveCliToken(storeDomain) {
  const configPath = getCliConfigPath();
  if (!configPath || !fs.existsSync(configPath)) {
    return { token: "", source: "none" };
  }

  const cliConfig = JSON.parse(fs.readFileSync(configPath, "utf8"));
  const sessionStore = JSON.parse(cliConfig.sessionStore || "{}");
  const currentSession = sessionStore["accounts.shopify.com"]?.[cliConfig.currentSessionId];
  const applications = currentSession?.applications || {};

  const directKey = Object.keys(applications).find((key) => key.startsWith(`${storeDomain}-`));
  if (directKey && applications[directKey]?.accessToken) {
    return { token: applications[directKey].accessToken, source: "shopify-cli" };
  }

  const firstApp = Object.values(applications).find((entry) => entry?.accessToken);
  if (firstApp?.accessToken) {
    return { token: firstApp.accessToken, source: "shopify-cli" };
  }

  const identityToken = currentSession?.identity?.accessToken || "";
  if (identityToken) {
    return { token: identityToken, source: "shopify-cli-identity" };
  }

  return { token: "", source: "none" };
}

async function fetchClientCredentialsToken(storeDomain, clientId, clientSecret) {
  const body = new URLSearchParams({
    grant_type: "client_credentials",
    client_id: clientId,
    client_secret: clientSecret
  });

  const response = await fetch(`https://${storeDomain}/admin/oauth/access_token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded"
    },
    body: body.toString()
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Client credentials token request failed (${response.status}): ${text}`);
  }

  const payload = await response.json();
  return {
    token: payload.access_token || "",
    expiresInSeconds: payload.expires_in || 0,
    scope: payload.scope || ""
  };
}

export function createTokenProvider({ storeDomain, adminApiToken, appClientId, appClientSecret }) {
  let cachedToken = "";
  let cachedSource = "none";
  let cachedScope = "";
  let expiresAt = 0;

  const cliTokenInfo = resolveCliToken(storeDomain);

  return {
    describe() {
      if (adminApiToken) {
        return "env";
      }

      if (appClientId && appClientSecret) {
        return cachedSource === "client-credentials" ? `client-credentials (${cachedScope || "unknown scopes"})` : "client-credentials";
      }

      return cliTokenInfo.source;
    },
    async getToken(forceRefresh = false) {
      if (adminApiToken) {
        cachedToken = adminApiToken;
        cachedSource = "env";
        return {
          token: cachedToken,
          source: cachedSource,
          headerType: adminApiToken.startsWith("atkn_") ? "authorization" : "x-shopify-access-token"
        };
      }

      if (appClientId && appClientSecret) {
        const stillValid = cachedToken && expiresAt && Date.now() < expiresAt - 60_000;
        if (!forceRefresh && stillValid) {
          return {
            token: cachedToken,
            source: "client-credentials",
            headerType: "x-shopify-access-token"
          };
        }

        const payload = await fetchClientCredentialsToken(storeDomain, appClientId, appClientSecret);
        cachedToken = payload.token;
        cachedSource = "client-credentials";
        cachedScope = payload.scope;
        expiresAt = Date.now() + payload.expiresInSeconds * 1000;
        return { token: cachedToken, source: cachedSource, headerType: "x-shopify-access-token" };
      }

      if (cliTokenInfo.token) {
        cachedToken = cliTokenInfo.token;
        cachedSource = cliTokenInfo.source;
        return { token: cachedToken, source: cachedSource, headerType: "authorization" };
      }

      return { token: "", source: "none", headerType: "authorization" };
    }
  };
}
