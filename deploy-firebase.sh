#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
project=stock-phone-8179e
npm --prefix functions install --omit=dev --no-audit --no-fund
npx --yes --package firebase-tools@14 firebase deploy --project "$project" --only functions:createOwnStore,functions:inviteMember,functions:acceptInvite,functions:myApplication,functions:requestAccess,functions:reviewApplications,functions:decideAccess,functions:staffDesk,firestore:rules
