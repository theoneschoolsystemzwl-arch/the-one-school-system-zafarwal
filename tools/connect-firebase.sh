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
if ! gcloud iam workload-identity-pools describe "$pool" --project="$project" --location=global >/dev/null 2>&1; then
  gcloud iam workload-identity-pools create "$pool" --project="$project" --location=global --display-name='School GitHub'
fi
condition="assertion.repository_id=='1477150604' && assertion.repository_owner_id=='308444448' && assertion.ref=='refs/heads/main' && assertion.workflow_ref=='theoneschoolsystemzwl-arch/the-one-school-system-zafarwal/.github/workflows/hosting.yml@refs/heads/main'"
mapping='google.subject=assertion.sub,attribute.repository_id=assertion.repository_id'
provider_args=(--project="$project" --location=global --workload-identity-pool="$pool" --issuer-uri=https://token.actions.githubusercontent.com --attribute-mapping="$mapping" --attribute-condition="$condition")
if gcloud iam workload-identity-pools providers describe "$provider" --project="$project" --location=global --workload-identity-pool="$pool" >/dev/null 2>&1; then
  gcloud iam workload-identity-pools providers update-oidc "$provider" "${provider_args[@]}"
else
  gcloud iam workload-identity-pools providers create-oidc "$provider" "${provider_args[@]}"
fi
principal="principalSet://iam.googleapis.com/projects/$number/locations/global/workloadIdentityPools/$pool/attribute.repository_id/1477150604"
gcloud iam service-accounts add-iam-policy-binding "$sa" --project="$project" --role=roles/iam.workloadIdentityUser --member="$principal" >/dev/null
gcloud projects add-iam-policy-binding "$project" --member="serviceAccount:$sa" --role=roles/firebasehosting.admin --condition=None >/dev/null
echo 'School Hosting authorization is configured. Run the import workflow on main.'
