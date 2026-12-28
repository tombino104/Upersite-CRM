set -e
node server/index.js &
pid=$!
trap 'kill $pid 2>/dev/null || true' EXIT
for i in $(seq 1 60); do
  kill -0 $pid 2>/dev/null || { echo "Il server non parte"; exit 1; }
  if node -e "fetch('http://127.0.0.1:'+process.env.PORT+'/healthz').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"; then
    echo "Il server parte"
    exit 0
  fi
  sleep 1
done
echo "Il server non risponde"
exit 1
