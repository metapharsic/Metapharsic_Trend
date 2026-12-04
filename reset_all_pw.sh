#!/bin/bash
set -e
cd /u01/apps/Metapharsic_MrTracker/web
: "${MR_PW:?set MR_PW}"; export MR_PW
MR_HASH=$(node -e "require('bcrypt').hash(process.env.MR_PW,10).then(h=>console.log(h))")
: "${MALIK_PW:?set MALIK_PW}"; export MALIK_PW
MALIK_HASH=$(node -e "require('bcrypt').hash(process.env.MALIK_PW,10).then(h=>console.log(h))")
: "${ADMIN_PW:?set ADMIN_PW}"; export ADMIN_PW
ADMIN_HASH=$(node -e "require('bcrypt').hash(process.env.ADMIN_PW,10).then(h=>console.log(h))")

echo "MR_HASH=$MR_HASH"
echo "MALIK_HASH=$MALIK_HASH"
echo "ADMIN_HASH=$ADMIN_HASH"

PGPASSWORD="${DB_PASSWORD:?set DB_PASSWORD}" psql -h localhost -U trend_mr_user -d trend_mr -c "UPDATE \"User\" SET \"passwordHash\"='$MR_HASH', \"deviceUuid\"=NULL WHERE email IN ('abdulmannan@mrtracker.com','abdulmubeen@mrtracker.com');"
PGPASSWORD="${DB_PASSWORD:?set DB_PASSWORD}" psql -h localhost -U trend_mr_user -d trend_mr -c "UPDATE \"User\" SET \"passwordHash\"='$MALIK_HASH', \"deviceUuid\"=NULL WHERE email='abdulmalik@metapharsic.com';"
PGPASSWORD="${DB_PASSWORD:?set DB_PASSWORD}" psql -h localhost -U trend_mr_user -d trend_mr -c "UPDATE \"User\" SET \"passwordHash\"='$ADMIN_HASH' WHERE email='admin@mrtracker.com';"

echo "--- VERIFY ---"
curl -s -X POST http://localhost:3000/api/auth/login/manager -H "Content-Type: application/json" -d "{\"email\":\"admin@mrtracker.com\",\"password\":\"${ADMIN_PW:?set ADMIN_PW}\"}"
echo ""
