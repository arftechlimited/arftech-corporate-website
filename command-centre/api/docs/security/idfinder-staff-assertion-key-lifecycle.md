# ID Finder staff assertion key lifecycle

Status: design/runbook only. No keypair has been generated or provisioned by this document.

## Trust boundary

This is a dedicated RS256 keypair used only for Command Centre staff metadata authorization:

- Issuer: `https://command-centre.arftech.com.ng`
- Audience: `arftech-platform-api:idfinder`
- Purpose: `idfinder-staff-action`
- Assertion lifetime: 45 seconds
- Command Centre holds the PKCS#8 private key as the Cloudflare secret `IDFINDER_STAFF_ASSERTION_PRIVATE_KEY`.
- The dedicated private verifier Worker `arftech-idfinder-staff` holds the SubjectPublicKeyInfo public key as the Cloudflare secret `IDFINDER_STAFF_ASSERTION_PUBLIC_KEY`.
- Both Workers hold the same independently generated 256-bit-or-stronger random value as `IDFINDER_INTERNAL_SERVICE_SECRET`; it is sent only in the dedicated service-binding request header and compared in constant time by the verifier Worker.
- The Command Centre service binding `IDFINDER_STAFF_API` targets `arftech-idfinder-staff`, not the public Platform API Worker. The verifier Worker must have no public custom domain, route, Workers.dev endpoint, preview URL, or scheduled trigger.

Never reuse the Partner Network key, the ID Finder provider API key, webhook encryption key, OAuth keys, or any customer credential. Never commit PEM content, pass it in a ticket/chat, add it to CI logs, or put it in a Wrangler vars block.

## Generation (operator-controlled, offline)

Generate a fresh RSA 3072-bit keypair on a trusted, encrypted operator workstation. Keep the private key in a protected temporary location with restrictive filesystem permissions. Do not generate it in a repository, CI runner, Cloudflare Worker, browser, or shared shell.

Example commands for an authorized operator:

```sh
umask 077
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out idfinder-staff-private.pem
openssl pkey -in idfinder-staff-private.pem -pubout -out idfinder-staff-public.pem
openssl pkey -in idfinder-staff-private.pem -check -noout
openssl pkey -pubin -in idfinder-staff-public.pem -noout
```

The private PEM must be PKCS#8 (`BEGIN PRIVATE KEY`); the public PEM must be SPKI (`BEGIN PUBLIC KEY`). Do not paste either PEM into GitHub or ChatGPT. Transfer them directly through the approved Cloudflare secret-management interface.

## Initial provisioning sequence

Only after the draft PRs have passed review and a separate release approval exists:

1. Confirm the target Worker names and production environment from Cloudflare; do not rely on preview environments.
2. Add `IDFINDER_STAFF_ASSERTION_PUBLIC_KEY` and `IDFINDER_INTERNAL_SERVICE_SECRET` as secrets to the dedicated `arftech-idfinder-staff` verifier Worker.
3. Add `IDFINDER_STAFF_ASSERTION_PRIVATE_KEY` and the identical `IDFINDER_INTERNAL_SERVICE_SECRET` as secrets to `arftech-command-centre-native`.
4. Generate the service credential independently using a cryptographically secure random generator; never reuse the JWT keypair or provider API key.
5. Confirm only secret binding names and presence; never retrieve or print values.
6. Configure the dedicated `IDFINDER_STAFF_API` service binding from `arftech-command-centre-native` to `arftech-idfinder-staff` through the reviewed production deployment configuration. Keep the verifier Worker private at the network ingress layer.
7. Deploy only through the approved release process, then run the synthetic end-to-end verification below.
8. Delete local private-key and service-secret staging copies after secure transfer and follow the organization's approved backup/retention procedure.

A missing key or service binding must keep the proxy unavailable (503); do not weaken fail-closed behavior to make a test pass.

## Rotation and compromise response

The current verifier accepts one public key at a time and the signer uses one private key. Therefore rotation is a coordinated cutover, not an overlapping-key rotation:

1. Generate a new independent keypair offline.
2. Schedule a short maintenance window; metadata support requests may return 503 during the cutover.
3. Update the verifier Worker's public-key secret and Command Centre Worker's private-key secret as one controlled change.
4. Deploy both Workers through the approved release pipeline.
5. Allow at least 45 seconds after the final deployment (plus operational clock-skew margin) before considering assertions signed with the previous key fully expired.
6. Verify old-key assertions fail and new-key assertions succeed using synthetic identities.
7. Securely destroy the old private key after the incident/change record is closed.

If compromise is suspected, immediately disable the proxy by removing/withholding its private signing key or dedicated service binding, revoke affected staff grants, preserve audit evidence, then perform the coordinated key replacement. Do not wait for routine rotation.

Do not implement dual-key acceptance without a reviewed `kid` allow-list, bounded overlap window, explicit retirement procedure, and tests proving removed keys are rejected.

## Synthetic release verification

Use only synthetic staff/customer identifiers and a disposable or explicitly approved test grant:

- valid signed assertion and allowed metadata action succeed;
- wrong signature, wrong issuer/audience/purpose, unexpected claims, expired/future token, and wrong `typ` are rejected;
- replaying the same JTI is rejected;
- missing, expired, revoked, cross-organisation, or customer-mismatched grant is denied;
- missing or revoked consent blocks workflow metadata; consent support returns only active/inactive metadata;
- audit failure rolls back authorization and does not return an allow decision;
- the verifier Worker has no public ingress; requests through the Command Centre service binding without both the dedicated service credential and a valid short-lived staff assertion are rejected;
- no request, response, log, or audit row contains NIN/BVN values, provider payloads, photos, signatures, or credentials.

Do not use live NIN/BVN records or call the provider for this verification.

## Explicit non-goals

This keypair does not authorize NIN/BVN lookups, validation slips, modifications, delinks, SMS, airtime, data purchases, wallet activity, Store checkout, Paystack, or any customer money movement. Those capabilities remain outside this metadata-only staff assertion boundary.
