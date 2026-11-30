#!/usr/bin/env bash
set -euo pipefail
REGION=ap-southeast-2
BUCKET=ekbaarstack-sitebucket397a1860-ijqm32jpcamk
DIST=E2P703Q4MBE81B

export VITE_API_URL="https://jflan3tb52.execute-api.ap-southeast-2.amazonaws.com"
export VITE_USER_POOL_ID="ap-southeast-2_V9KGjovW7"
export VITE_USER_POOL_CLIENT_ID="6rh4od0vf4qisa8jhlksb2g0h7"

cd "$(dirname "$0")/.."
npm run build --workspace frontend
aws s3 sync frontend/dist "s3://$BUCKET" --delete --region "$REGION"
aws cloudfront create-invalidation --distribution-id "$DIST" --paths '/*' > /dev/null
echo "Done: https://d1rw8bksivldix.cloudfront.net"
