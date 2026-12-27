// Verifies Neon Auth JWTs against the environment's published keys.
function createVerifier(authUrl) {
  let keys;
  return async function verifyToken(token) {
    const { createRemoteJWKSet, jwtVerify } = await import('jose');
    keys = keys || createRemoteJWKSet(new URL(authUrl + '/.well-known/jwks.json'));
    const { payload } = await jwtVerify(token, keys, { issuer: new URL(authUrl).origin, requiredClaims: ['sub', 'exp'] });
    if (payload.role === 'anonymous') throw new Error('anonymous token');
    return String(payload.sub);
  };
}

module.exports = { createVerifier };
