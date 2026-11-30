#!/usr/bin/env bash
# Run once as the school project owner in Google Cloud Shell.
set -euo pipefail
project=the-one-school-system-zafarwal
number=593201780780
pool=school-github
provider=github-main
sa="school-hosting-deploy@${project}.iam.gserviceaccount.com"
account="$(gcloud config get-value account 2>/dev/null)"
if [[ "$account" != theoneschoolsystemzwl@gmail.com ]]; then
  echo 'Select the school owner account in Cloud Shell, then retry.' >&2
  exit 1
fi
[[ "$(gcloud projects describe "$project" --format='value(projectNumber)')" == "$number" ]]
gcloud services enable iam.googleapis.com iamcredentials.googleapis.com sts.googleapis.com firebasehosting.googleapis.com --project="$project"
if ! gcloud iam service-accounts describe "$sa" --project="$project" >/dev/null 2>&1; then
  gcloud iam service-accounts create school-hosting-deploy --display-name='School GitHub Hosting deploy' --project="$project"
fi
# Inspect deleted resources too, and fail closed on permission/API errors.
pool_state="$(gcloud iam workload-identity-pools list --project="$project" --location=global --show-deleted --filter="name=projects/$number/locations/global/workloadIdentityPools/$pool" --format='value(state)')"
case "$pool_state" in
  DELETED) gcloud iam workload-identity-pools undelete "$pool" --project="$project" --location=global ;;
  ACTIVE) ;;
  '') gcloud iam workload-identity-pools create "$pool" --project="$project" --location=global --display-name='School GitHub' ;;
  *) echo "Unexpected pool state: $pool_state" >&2; exit 1 ;;
esac
gcloud iam workload-identity-pools update "$pool" --project="$project" --location=global --no-disabled
condition="assertion.repository_id=='1477150604' && assertion.repository_owner_id=='308444448' && assertion.ref=='refs/heads/main' && assertion.workflow_ref=='theoneschoolsystemzwl-arch/the-one-school-system-zafarwal/.github/workflows/hosting.yml@refs/heads/main'"
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
provider_args=(--project="$project" --location=global --workload-identity-pool="$pool" --issuer-uri=https://token.actions.githubusercontent.com --attribute-mapping="$mapping" --attribute-condition="$condition")
provider_state="$(gcloud iam workload-identity-pools providers list --project="$project" --location=global --workload-identity-pool="$pool" --show-deleted --filter="name=projects/$number/locations/global/workloadIdentityPools/$pool/providers/$provider" --format='value(state)')"
case "$provider_state" in
  DELETED) gcloud iam workload-identity-pools providers undelete "$provider" --project="$project" --location=global --workload-identity-pool="$pool"
    gcloud iam workload-identity-pools providers update-oidc "$provider" "${provider_args[@]}" --no-disabled ;;
  ACTIVE) gcloud iam workload-identity-pools providers update-oidc "$provider" "${provider_args[@]}" --no-disabled ;;
  '') gcloud iam workload-identity-pools providers create-oidc "$provider" "${provider_args[@]}" --no-disabled ;;
  *) echo "Unexpected provider state: $provider_state" >&2; exit 1 ;;
esac
gcloud iam workload-identity-pools describe "$pool" --project="$project" --location=global --format='yaml(name,state,disabled)'
gcloud iam workload-identity-pools providers describe "$provider" --project="$project" --location=global --workload-identity-pool="$pool" --format='yaml(name,state,disabled)'
principal="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/1477150604"
gcloud iam service-accounts add-iam-policy-binding "$sa" --project="$project" --role=roles/iam.workloadIdentityUser --member="$principal" >/dev/null
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$sa" --role=roles/firebasehosting.admin --condition=None >/dev/null
echo 'School Hosting authorization is configured. Run the import workflow on main.'
