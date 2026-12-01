#!/usr/bin/env bash
# Fails when any production deployment secret is missing or empty.
# Prints only the names of missing secrets, never any value.
set -u
missing=()
for name in VERCEL_TOKEN VERCEL_ORG_ID VERCEL_PROJECT_ID; do
  value="${!name-}"
  if [ -z "${value//[[:space:]]/}" ]; then missing+=("$name"); fi
done
if [ "${#missing[@]}" -gt 0 ]; then
  echo "::error title=Deployment secrets missing::Production deployment requires repository secrets: ${missing[*]}"
  exit 1
fi
echo "All production deployment secrets are present."
