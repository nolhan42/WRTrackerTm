const uid = "97xhABsgo_CxnzCJFyRj9ISVKVl"; // Jump#1

async function show(url) {
  const res = await fetch(url, { headers: { "User-Agent": "wrtrackertm-inspect" } });
  console.log("\n" + url, res.status);
  console.log((await res.text()).slice(0, 3000));
}

(async () => {
  await show(`https://trackmania.io/api/leaderboard/map/${uid}`);
  await show(`https://trackmania.io/api/map/${uid}`);
})();