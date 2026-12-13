export const CURATED_TEMPLATES = [
  {
    id: 'binary-search',
    title: 'Binary Search (Overflow-Safe)',
    topics: ['binary-search', 'binary search', 'arrays'],
    snippets: {
      python: `def binary_search(nums, target):\n    l, r = 0, len(nums) - 1\n    while l <= r:\n        mid = l + (r - l) // 2\n        if nums[mid] == target:\n            return mid\n        if nums[mid] < target:\n            l = mid + 1\n        else:\n            r = mid - 1\n    return -1`,
      cpp: `int binarySearch(const vector<int>& nums, int target) {\n    int l = 0, r = (int)nums.size() - 1;\n    while (l <= r) {\n        int mid = l + (r - l) / 2;\n        if (nums[mid] == target) return mid;\n        if (nums[mid] < target) l = mid + 1;\n        else r = mid - 1;\n    }\n    return -1;\n}`,
      java: `int binarySearch(int[] nums, int target) {\n    int l = 0, r = nums.length - 1;\n    while (l <= r) {\n        int mid = l + (r - l) / 2;\n        if (nums[mid] == target) return mid;\n        if (nums[mid] < target) l = mid + 1;\n        else r = mid - 1;\n    }\n    return -1;\n}`,
      javascript: `function binarySearch(nums, target) {\n  let l = 0, r = nums.length - 1;\n  while (l <= r) {\n    const mid = l + ((r - l) >> 1);\n    if (nums[mid] === target) return mid;\n    if (nums[mid] < target) l = mid + 1;\n    else r = mid - 1;\n  }\n  return -1;\n}`,
    },
  },
  {
    id: 'sliding-window',
    title: 'Sliding Window / Two Pointers',
    topics: ['sliding-window', 'two-pointers', 'two pointers', 'strings', 'arrays', 'hash-table'],
    snippets: {
      python: `def sliding_window(arr):\n    l = 0\n    best = 0\n    state = 0\n    for r, val in enumerate(arr):\n        state += val\n        while state < 0 and l <= r:\n            state -= arr[l]\n            l += 1\n        best = max(best, r - l + 1)\n    return best`,
      cpp: `int slidingWindow(const vector<int>& a) {\n    int l = 0, best = 0;\n    long long state = 0;\n    for (int r = 0; r < (int)a.size(); ++r) {\n        state += a[r];\n        while (state < 0 && l <= r) state -= a[l++];\n        best = max(best, r - l + 1);\n    }\n    return best;\n}`,
      java: `int slidingWindow(int[] a) {\n    int l = 0, best = 0;\n    long state = 0;\n    for (int r = 0; r < a.length; r++) {\n        state += a[r];\n        while (state < 0 && l <= r) state -= a[l++];\n        best = Math.max(best, r - l + 1);\n    }\n    return best;\n}`,
      javascript: `function slidingWindow(a) {\n  let l = 0, best = 0, state = 0;\n  for (let r = 0; r < a.length; r++) {\n    state += a[r];\n    while (state < 0 && l <= r) state -= a[l++];\n    best = Math.max(best, r - l + 1);\n  }\n  return best;\n}`,
    },
  },
  {
    id: 'dsu',
    title: 'Disjoint Set Union (Union-Find)',
    topics: ['dsu', 'union-find', 'graphs', 'trees'],
    snippets: {
      python: `class DSU:\n    def __init__(self, n):\n        self.p = list(range(n))\n        self.sz = [1] * n\n    def find(self, x):\n        while self.p[x] != x:\n            self.p[x] = self.p[self.p[x]]\n            x = self.p[x]\n        return x\n    def union(self, a, b):\n        ra, rb = self.find(a), self.find(b)\n        if ra == rb: return False\n        if self.sz[ra] < self.sz[rb]: ra, rb = rb, ra\n        self.p[rb] = ra\n        self.sz[ra] += self.sz[rb]\n        return True`,
      cpp: `struct DSU {\n    vector<int> p, sz;\n    DSU(int n) : p(n), sz(n, 1) { iota(p.begin(), p.end(), 0); }\n    int find(int x) { return p[x] == x ? x : p[x] = find(p[x]); }\n    bool unite(int a, int b) {\n        a = find(a); b = find(b);\n        if (a == b) return false;\n        if (sz[a] < sz[b]) swap(a, b);\n        p[b] = a; sz[a] += sz[b];\n        return true;\n    }\n};`,
      java: `class DSU {\n    int[] p, sz;\n    DSU(int n) { p = new int[n]; sz = new int[n]; for (int i=0;i<n;i++){p[i]=i;sz[i]=1;} }\n    int find(int x) { return p[x] == x ? x : (p[x] = find(p[x])); }\n    boolean unite(int a, int b) {\n        a = find(a); b = find(b);\n        if (a == b) return false;\n        if (sz[a] < sz[b]) { int t=a; a=b; b=t; }\n        p[b] = a; sz[a] += sz[b]; return true;\n    }\n}`,
      javascript: `class DSU {\n  constructor(n) { this.p = Array.from({ length: n }, (_, i) => i); this.sz = Array(n).fill(1); }\n  find(x) { return this.p[x] === x ? x : (this.p[x] = this.find(this.p[x])); }\n  unite(a, b) {\n    a = this.find(a); b = this.find(b);\n    if (a === b) return false;\n    if (this.sz[a] < this.sz[b]) [a, b] = [b, a];\n    this.p[b] = a; this.sz[a] += this.sz[b]; return true;\n  }\n}`,
    },
  },
  {
    id: 'dp-1d',
    title: '1D Dynamic Programming Pattern',
    topics: ['dp', 'dynamic-programming', 'knapsack'],
    snippets: {
      python: `def solve_dp(items, cap):\n    dp = [0] * (cap + 1)\n    for cost, val in items:\n        for c in range(cap, cost - 1, -1):\n            dp[c] = max(dp[c], dp[c - cost] + val)\n    return dp[cap]`,
      cpp: `long long solveDp(const vector<pair<int,int>>& items, int cap) {\n    vector<long long> dp(cap + 1, 0);\n    for (auto [cost, val] : items)\n        for (int c = cap; c >= cost; --c)\n            dp[c] = max(dp[c], dp[c - cost] + val);\n    return dp[cap];\n}`,
      java: `long solveDp(int[] cost, int[] val, int cap) {\n    long[] dp = new long[cap + 1];\n    for (int i = 0; i < cost.length; i++)\n        for (int c = cap; c >= cost[i]; c--)\n            dp[c] = Math.max(dp[c], dp[c - cost[i]] + val[i]);\n    return dp[cap];\n}`,
      javascript: `function solveDp(items, cap) {\n  const dp = Array(cap + 1).fill(0);\n  for (const [cost, val] of items) {\n    for (let c = cap; c >= cost; c--) dp[c] = Math.max(dp[c], dp[c - cost] + val);\n  }\n  return dp[cap];\n}`,
    },
  },
];

export function matchCuratedTemplates({ topics = [], query = '', language = 'python', limit = 2 } = {}) {
  const hay = `${(topics || []).join(' ')} ${query}`.toLowerCase();
  const scored = CURATED_TEMPLATES.map((tpl) => {
    let score = 0;
    for (const t of tpl.topics) {
      if (hay.includes(t)) score += 2;
    }
    return { tpl, score };
  }).sort((a, b) => b.score - a.score);

  const selected = scored.filter((s) => s.score > 0).slice(0, limit);
  const finalList = selected.length > 0 ? selected : scored.slice(0, 1);
  return finalList.map(({ tpl }) => ({
    id: `tpl:${tpl.id}:${language}`,
    title: tpl.title,
    language,
    source: 'curated-template',
    code: tpl.snippets[language] || tpl.snippets.python,
  }));
}
