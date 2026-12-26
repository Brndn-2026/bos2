import { createRemoteJWKSet, jwtVerify } from "jose";

/** Verifies the JWT that Neon Auth issues to a signed-in browser. */
export function neonVerifier(authUrl, getKey) {
  const keys = getKey ?? createRemoteJWKSet(new URL(`${authUrl}/.well-known/jwks.json`));
  const origin = new URL(authUrl).origin;

  return async (token) => {
    const { payload } = await jwtVerify(token, keys, {
      // Neon signs with either the origin or the full auth URL as issuer.
      issuer: [origin, authUrl],
      audience: origin,
      algorithms: ["EdDSA"],
      requiredClaims: ["exp", "sub", "email"],
    });
    return {
      email: String(payload.email).toLowerCase(),
      emailVerified: payload.emailVerified === true,
    };
  };
}
