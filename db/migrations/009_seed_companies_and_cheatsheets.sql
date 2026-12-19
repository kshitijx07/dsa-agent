-- Migration 009: Seed additional canonical DSA problems, 8 company prep tracks,
-- 40+ company-question mappings, and 10 algorithm & company cheat sheets.
-- All content is original educational pattern guidance (no scraped/leaked questions).

-- 1. Additional canonical DSA problems for richer company tracks
INSERT INTO dsa_problems (
  problem_key, title, source_platform, source_url, difficulty, rating, topics, statement, constraints_text, hints, test_cases
) VALUES
(
  'trapping-rain-water',
  'Trapping Rain Water',
  'leetcode',
  'https://leetcode.com/problems/trapping-rain-water/',
  'hard',
  1800,
  '["arrays", "two-pointers", "stack", "dynamic-programming"]'::jsonb,
  'Given n non-negative integers representing an elevation map where the width of each bar is 1, compute how much water it can trap after raining.',
  '1 <= height.length <= 2 * 10^4; 0 <= height[i] <= 10^5.',
  '["Water above bar i equals min(maxLeft[i], maxRight[i]) - height[i], clamped at 0.", "Two pointers from both ends let you achieve O(1) extra space by advancing the shorter boundary.", "Alternatively, a monotonic decreasing stack accumulates horizontal water layers."]'::jsonb,
  '[{"name":"classic","input":{"height":[0,1,0,2,1,0,1,3,2,1,2,1]},"expected":6},{"name":"valley","input":{"height":[4,2,0,3,2,5]},"expected":9}]'::jsonb
),
(
  'lru-cache',
  'LRU Cache Design',
  'curated',
  'https://leetcode.com/problems/lru-cache/',
  'medium',
  1600,
  '["hashing", "linked-list", "design"]'::jsonb,
  'Design a Least Recently Used (LRU) cache supporting O(1) average time get(key) and put(key, value) with a fixed positive capacity.',
  '1 <= capacity <= 3000; 0 <= key <= 10^4; 0 <= value <= 10^5.',
  '["Pair a hash map (key -> node) with a doubly linked list ordered by recency.", "Use dummy head and tail sentinels to avoid null-branch bugs on insert/remove.", "On get or update, move the node to the head; on overflow, evict tail.prev."]'::jsonb,
  '[]'::jsonb
),
(
  'rotting-oranges',
  'Rotting Oranges (Multi-Source BFS)',
  'leetcode',
  'https://leetcode.com/problems/rotting-oranges/',
  'medium',
  1350,
  '["graphs", "bfs", "matrix"]'::jsonb,
  'In an m x n grid where 0 is empty, 1 is fresh, and 2 is rotten, every minute any fresh cell adjacent (4-way) to a rotten cell rots. Return the minimum minutes until none are fresh, or -1 if impossible.',
  '1 <= m, n <= 10; grid[i][j] in {0, 1, 2}.',
  '["Enqueue ALL initially rotten cells at minute 0 (multi-source BFS).", "Track remaining fresh count and increment minutes once per BFS level.", "Return 0 immediately when there are no fresh oranges initially."]'::jsonb,
  '[{"name":"spread","input":{"grid":[[2,1,1],[1,1,0],[0,1,1]]},"expected":4},{"name":"unreachable","input":{"grid":[[2,1,1],[0,1,1],[1,0,1]]},"expected":-1}]'::jsonb
),
(
  'word-break',
  'Word Break Segmentation',
  'leetcode',
  'https://leetcode.com/problems/word-break/',
  'medium',
  1550,
  '["dynamic-programming", "strings", "hashing"]'::jsonb,
  'Given a string s and a dictionary of strings wordDict, return true if s can be segmented into a space-separated sequence of one or more dictionary words.',
  '1 <= s.length <= 300; 1 <= wordDict.length <= 1000.',
  '["Convert wordDict into a hash set for O(1) prefix/substring lookup.", "Let dp[i] be true if s[0..i) can be segmented; dp[0] = true.", "For each i, check j < i with dp[j] and s[j..i) in dict; cap check window by max word length."]'::jsonb,
  '[{"name":"basic","input":{"s":"leetcode","wordDict":["leet","code"]},"expected":true},{"name":"fail","input":{"s":"catsandog","wordDict":["cats","dog","sand","and","cat"]},"expected":false}]'::jsonb
),
(
  'sliding-window-maximum',
  'Sliding Window Maximum',
  'leetcode',
  'https://leetcode.com/problems/sliding-window-maximum/',
  'hard',
  1850,
  '["arrays", "sliding-window", "deque"]'::jsonb,
  'Given an integer array nums and window size k, return an array containing the maximum element in each sliding window of size k.',
  '1 <= nums.length <= 10^5; 1 <= k <= nums.length.',
  '["Maintain a monotonic decreasing deque storing indices (not just values).", "Pop indices from the front once they fall out of [i - k + 1, i].", "Pop smaller elements from the back before pushing i; deque front is always the window max."]'::jsonb,
  '[{"name":"basic","input":{"nums":[1,3,-1,-3,5,3,6,7],"k":3},"expected":[3,3,5,5,6,7]},{"name":"single","input":{"nums":[1],"k":1},"expected":[1]}]'::jsonb
),
(
  'meeting-rooms-ii',
  'Minimum Meeting Rooms (Intervals)',
  'curated',
  'https://leetcode.com/problems/meeting-rooms-ii/',
  'medium',
  1450,
  '["intervals", "greedy", "heap", "sorting"]'::jsonb,
  'Given an array of meeting time intervals [start, end], return the minimum number of conference rooms required so no two meetings overlap in the same room.',
  '1 <= intervals.length <= 10^4; 0 <= start < end <= 10^6.',
  '["Sort meetings by start time ascending.", "Track ongoing meeting end times in a min-heap (or use sweep-line start/end pointers).", "If earliest end <= next start, reuse that room (pop); otherwise allocate a new room."]'::jsonb,
  '[{"name":"two_rooms","input":{"intervals":[[0,30],[5,10],[15,20]]},"expected":2},{"name":"one_room","input":{"intervals":[[7,10],[2,4]]},"expected":1}]'::jsonb
),
(
  'kth-largest-element',
  'Kth Largest Element in an Array',
  'leetcode',
  'https://leetcode.com/problems/kth-largest-element-in-an-array/',
  'medium',
  1300,
  '["arrays", "heap", "sorting"]'::jsonb,
  'Given an integer array nums and an integer k, return the kth largest element in the array in sorted order (not the kth distinct element).',
  '1 <= k <= nums.length <= 10^5; -10^4 <= nums[i] <= 10^4.',
  '["A min-heap of size k keeps the k largest elements seen; top is the answer in O(n log k).", "Quickselect achieves O(n) average time with randomized pivots.", "Watch out for duplicate-heavy inputs when writing Quickselect (3-way partition helps)."]'::jsonb,
  '[{"name":"basic","input":{"nums":[3,2,1,5,6,4],"k":2},"expected":5},{"name":"dups","input":{"nums":[3,2,3,1,2,4,5,5,6],"k":4},"expected":4}]'::jsonb
),
(
  'median-of-two-sorted-arrays',
  'Median of Two Sorted Arrays',
  'leetcode',
  'https://leetcode.com/problems/median-of-two-sorted-arrays/',
  'hard',
  2100,
  '["arrays", "binary-search", "divide-and-conquer"]'::jsonb,
  'Given two sorted arrays nums1 and nums2 of sizes m and n, return the median of the combined sorted array in O(log(min(m, n))) time.',
  '0 <= m, n <= 1000; 1 <= m + n <= 2000.',
  '["Binary search the partition cut i on the smaller array; derive j = (m + n + 1) / 2 - i.", "A valid partition satisfies left1 <= right2 AND left2 <= right1.", "Use -Infinity / +Infinity sentinels for cuts touching index 0 or length."]'::jsonb,
  '[{"name":"odd","input":{"nums1":[1,3],"nums2":[2]},"expected":2},{"name":"even","input":{"nums1":[1,2],"nums2":[3,4]},"expected":2.5}]'::jsonb
)
ON CONFLICT (problem_key) DO UPDATE SET
  title = EXCLUDED.title,
  difficulty = EXCLUDED.difficulty,
  rating = EXCLUDED.rating,
  topics = EXCLUDED.topics,
  statement = EXCLUDED.statement,
  constraints_text = EXCLUDED.constraints_text,
  hints = EXCLUDED.hints,
  test_cases = EXCLUDED.test_cases,
  updated_at = NOW();

-- 2. Seed 8 Company Preparation Tracks (Free preview: google/amazon; Pro: +meta/microsoft; Elite: all 8)
INSERT INTO companies (
  slug, name, tagline, accent_color, min_plan, display_order, interview_rounds, topic_weights, focus_summary, tips, time_complexity_bar
) VALUES
(
  'google',
  'Google',
  'Algorithmic depth, clean invariants, and optimal Big-O under ambiguity.',
  '#80C9CB',
  'free',
  1,
  '["Phone Screen (45m DSA)", "Onsite Coding 1 (Graphs / Trees)", "Onsite Coding 2 (DP / Binary Search)", "Onsite Coding 3 (Data Structures / Edge Cases)", "Googliness & Leadership"]'::jsonb,
  '{"graphs": 28, "dynamic-programming": 24, "binary-search": 18, "arrays": 15, "intervals": 15}'::jsonb,
  'Google interviews reward clear problem decomposition, proving correctness before coding, and pushing from brute force to the optimal asymptotic bound with thorough edge-case analysis.',
  '["Always state brute-force complexity first, then identify the bottleneck to optimize.", "Dry-run your code on empty, single-element, duplicate, and skewed-graph cases.", "Ask clarifying questions about constraints, integer ranges, and memory limits upfront."]'::jsonb,
  'Prefer O(n log n) or O(V + E); defend space trade-offs explicitly.'
),
(
  'amazon',
  'Amazon',
  'Leadership Principles paired with practical BFS, trees, heaps & greedy patterns.',
  '#D9B15A',
  'free',
  2,
  '["Online Assessment (2 DSA + Work Style)", "Phone Screen (LP + 1 Coding)", "Loop 1 (LP + Trees/Graphs)", "Loop 2 (LP + Arrays/Design)", "Bar Raiser (LP + Problem Solving)"]'::jsonb,
  '{"bfs": 25, "arrays": 22, "hashing": 18, "design": 18, "greedy": 17}'::jsonb,
  'Amazon pairs structured coding questions (often BFS grids, LRU/design, intervals, and heaps) with strong behavioral stories anchored in Leadership Principles.',
  '["Prepare 6 STAR stories covering Ownership, Dive Deep, and Bias for Action.", "Write readable, modular code—explain naming choices and error handling.", "Check multi-source BFS and hash map + linked list design patterns carefully."]'::jsonb,
  'Clean O(n) / O(n log k) readable code with explicit input validation.'
),
(
  'meta',
  'Meta',
  'Fast, bug-free coding: 2 medium problems per 45-minute round.',
  '#7DC49D',
  'pro',
  3,
  '["Phone Screen (2 Coding Problems, 45m)", "Onsite Coding 1 (2 Problems)", "Onsite Coding 2 (2 Problems)", "System Design / Product Arch", "Behavioral"]'::jsonb,
  '{"arrays": 26, "two-pointers": 22, "bfs": 20, "intervals": 16, "stacks": 16}'::jsonb,
  'Meta emphasizes speed, fluency, and accuracy—solving two medium DSA questions cleanly in 40 minutes leaving 5 minutes for testing and complexity discussion.',
  '["Aim to reach a working optimal approach in under 15 minutes per problem.", "Verbally trace concrete indices line-by-line instead of assuming loops work.", "Master sliding window, intervals, BFS/DFS, and binary search templates."]'::jsonb,
  'Zero syntax slips and optimal O(n) / O(log n) runtime on the first pass.'
),
(
  'microsoft',
  'Microsoft',
  'Balanced fundamentals, clean OOP/design thinking, and collaborative debugging.',
  '#63B3A8',
  'pro',
  4,
  '["Online Assessment (2-3 Coding)", "Technical Round 1 (Strings/Arrays/Stacks)", "Technical Round 2 (DP/Graphs)", "AA / Final Round (Design + Core CS)"]'::jsonb,
  '{"dynamic-programming": 24, "arrays": 22, "strings": 20, "graphs": 18, "hashing": 16}'::jsonb,
  'Microsoft values solid CS fundamentals, maintainable abstractions, clear communication while debugging, and adapting gracefully to follow-up constraints.',
  '["Discuss test cases including null/empty inputs and boundary overflow.", "Show how you would structure helper functions for clarity and reuse.", "Be ready to iterate on a basic DP solution to optimize memory space."]'::jsonb,
  'Correctness + clean code first, then O(1) space or O(n) optimization.'
),
(
  'apple',
  'Apple',
  'Systems-aware DSA: memory efficiency, caches, bit/array performance & polish.',
  '#AABABC',
  'elite',
  5,
  '["Recruiter + Tech Screen", "Coding 1 (Core Data Structures)", "Coding 2 (Design & Memory Constraints)", "Domain Deep-Dive", "Cross-Functional Behavioral"]'::jsonb,
  '{"design": 26, "arrays": 22, "linked-list": 18, "sliding-window": 18, "binary-search": 16}'::jsonb,
  'Apple teams look closely at memory footprint, cache locality, API ergonomics, and edge-case precision alongside solid algorithmic intuition.',
  '["Always explain auxiliary space and mutation semantics (in-place vs copy).", "Practice O(1) cache designs, streaming windows, and overflow-safe indexing.", "Tie algorithm trade-offs back to real latency and memory constraints."]'::jsonb,
  'Tight memory bounds; prefer O(1) extra space when feasible.'
),
(
  'atlassian',
  'Atlassian',
  'Practical engineering coding: rate limiters, intervals, graphs & clean APIs.',
  '#80C9CB',
  'elite',
  6,
  '["Browser/IDE Coding (Data Structures)", "Code Design Round (Extensibility)", "System Design", "Values & Management Interview"]'::jsonb,
  '{"intervals": 26, "design": 24, "hashing": 20, "graphs": 15, "heap": 15}'::jsonb,
  'Atlassian coding rounds focus on real-world extensibility—interval scheduling, cache/state design, dependency graphs, and clean testable interfaces.',
  '["Think about clean method signatures and extensibility for follow-up requirements.", "Write small, cohesive helper functions and explain unit tests you would add.", "Intervals, hash maps, topological sort, and heaps appear frequently."]'::jsonb,
  'Clean modular O(n log n) code that handles follow-up requirements smoothly.'
),
(
  'uber',
  'Uber',
  'Heavy graphs, shortest paths, grids, scheduling & hard optimization problems.',
  '#DF7E84',
  'elite',
  7,
  '["Online Assessment (Hard/Medium Pair)", "Phone Screen (Graphs/DP)", "Onsite Coding 1 (Grids/BFS/DFS)", "Onsite Coding 2 (Intervals/Heaps)", "Architecture & Behavioral"]'::jsonb,
  '{"graphs": 30, "intervals": 20, "heap": 18, "dynamic-programming": 18, "sliding-window": 14}'::jsonb,
  'Uber leans into high-throughput optimization: grid BFS/multi-source propagation, interval/room scheduling, monotonic queues, and graph cycle detection.',
  '["Practice Kahn topological sort, multi-source BFS, and sweep-line heaps.", "Verify worst-case time complexity under max input constraints (10^5+).", "Explain concurrency or streaming extensions if asked about scale."]'::jsonb,
  'Optimal worst-case bounds under 10^5 constraints; watch hidden O(n^2) loops.'
),
(
  'stripe',
  'Stripe',
  'Parsing, exact edge cases, business-logic reliability & clean production code.',
  '#DF6B74',
  'elite',
  8,
  '["Debugging / Existing Code Round", "Practical Programming (Strings/Parsing/Hashing)", "Integration / API Modeling", "Hiring Manager Chat"]'::jsonb,
  '{"strings": 26, "hashing": 24, "intervals": 18, "design": 18, "arrays": 14}'::jsonb,
  'Stripe prioritizes rock-solid correctness, reading existing code quickly, parsing tricky inputs without crashing, and writing thorough self-tests.',
  '["Run your solution against malformed, duplicate, and boundary inputs out loud.", "Prioritize crystal-clear control flow over clever one-liners.", "Practice string segmentation, interval reconciliation, and deterministic state design."]'::jsonb,
  'Defensive O(n) / O(n log n) code with zero edge-case regressions.'
)
ON CONFLICT (slug) DO UPDATE SET
  name = EXCLUDED.name,
  tagline = EXCLUDED.tagline,
  accent_color = EXCLUDED.accent_color,
  min_plan = EXCLUDED.min_plan,
  display_order = EXCLUDED.display_order,
  interview_rounds = EXCLUDED.interview_rounds,
  topic_weights = EXCLUDED.topic_weights,
  focus_summary = EXCLUDED.focus_summary,
  tips = EXCLUDED.tips,
  time_complexity_bar = EXCLUDED.time_complexity_bar,
  updated_at = NOW();

-- 3. Map Company-Specific Training Questions to Real dsa_problems Rows
INSERT INTO company_questions (company_slug, problem_key, round_type, priority, frequency_tier, min_plan, company_note, sort_order) VALUES
-- Google (2 free preview, rest pro/elite)
('google', 'two-sum', 'phone_screen', 'must_do', 'core', 'free', 'Warm-up check on hashing trade-offs vs sorted two-pointers.', 1),
('google', 'binary-search', 'phone_screen', 'must_do', 'core', 'free', 'Verify overflow-safe mid calculation and loop invariants.', 2),
('google', 'longest-increasing-subsequence', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'Push from O(n^2) DP to O(n log n) patience tails binary search.', 3),
('google', 'course-schedule', 'onsite_dsa', 'high', 'frequent', 'pro', 'Explain cycle detection via both Kahn BFS and 3-color DFS.', 4),
('google', 'trapping-rain-water', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'Compare prefix/suffix DP vs O(1)-space two-pointer proof.', 5),
('google', 'median-of-two-sorted-arrays', 'onsite_dsa', 'bonus', 'stretch', 'elite', 'Classic hard invariant interview problem: prove partition bounds.', 6),
('google', 'sliding-window-maximum', 'onsite_dsa', 'high', 'frequent', 'elite', 'Explain amortized O(n) cost of monotonic deque operations.', 7),

-- Amazon (2 free preview, rest pro/elite)
('amazon', 'valid-parentheses', 'online_assessment', 'must_do', 'core', 'free', 'Expect clean stack handling and follow-up bracket variants.', 1),
('amazon', 'merge-intervals', 'online_assessment', 'must_do', 'core', 'free', 'Common OA warm-up; verify touching vs strictly overlapping cases.', 2),
('amazon', 'number-of-islands', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'High-frequency grid traversal; discuss BFS vs DFS stack depth.', 3),
('amazon', 'rotting-oranges', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'Multi-source BFS classic—don’t forget zero fresh oranges case.', 4),
('amazon', 'lru-cache', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'Frequently paired with OOD/LP discussions on latency and eviction.', 5),
('amazon', 'kth-largest-element', 'phone_screen', 'high', 'frequent', 'pro', 'Compare min-heap O(n log k) vs randomized Quickselect O(n).', 6),
('amazon', 'word-break', 'onsite_dsa', 'high', 'stretch', 'elite', 'DP optimization using max dictionary word length.', 7),

-- Meta (Pro+)
('meta', 'two-sum', 'phone_screen', 'high', 'core', 'pro', 'Solve quickly to leave room for the second problem in the pair.', 1),
('meta', 'merge-intervals', 'phone_screen', 'must_do', 'frequent', 'pro', 'Meta loves interval merges and two-list intersection follow-ups.', 2),
('meta', 'number-of-islands', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'Be ready for perimeter/area variants without mutating inputs.', 3),
('meta', 'trapping-rain-water', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'Trace two-pointer updates out loud without index mistakes.', 4),
('meta', 'lru-cache', 'onsite_dsa', 'high', 'frequent', 'pro', 'Watch sentinel node wiring carefully under time pressure.', 5),
('meta', 'kth-largest-element', 'phone_screen', 'must_do', 'frequent', 'pro', 'Explain duplicate-element behavior clearly.', 6),

-- Microsoft (Pro+)
('microsoft', 'valid-parentheses', 'online_assessment', 'must_do', 'core', 'pro', 'Clean string validation and edge-case coverage.', 1),
('microsoft', 'maximum-subarray', 'phone_screen', 'must_do', 'frequent', 'pro', 'Include all-negative arrays and return-indices follow-up.', 2),
('microsoft', 'coin-change', 'onsite_dsa', 'must_do', 'frequent', 'pro', 'Compare memoized DFS vs bottom-up 1D DP cleanly.', 3),
('microsoft', 'knapsack-01', 'onsite_dsa', 'high', 'frequent', 'pro', 'Explain backwards inner loop invariant in 1D DP.', 4),
('microsoft', 'word-break', 'onsite_dsa', 'high', 'frequent', 'pro', 'Good follow-up: reconstructing one valid segmentation.', 5),
('microsoft', 'course-schedule', 'onsite_dsa', 'high', 'frequent', 'pro', 'Discuss dependency graphs and returning a valid build order.', 6),

-- Apple (Elite)
('apple', 'lru-cache', 'system_coding', 'must_do', 'frequent', 'elite', 'Highlight memory ownership, eviction cost, and thread-safety thoughts.', 1),
('apple', 'sliding-window-maximum', 'onsite_dsa', 'must_do', 'frequent', 'elite', 'Streaming telemetry / signal windowing analogy.', 2),
('apple', 'binary-search', 'phone_screen', 'must_do', 'core', 'elite', 'Overflow-safe boundary handling for low-level languages.', 3),
('apple', 'maximum-subarray', 'phone_screen', 'high', 'core', 'elite', 'O(1) extra space streaming scan.', 4),
('apple', 'trapping-rain-water', 'onsite_dsa', 'high', 'stretch', 'elite', 'O(1)-space optimization over prefix arrays.', 5),

-- Atlassian (Elite)
('atlassian', 'meeting-rooms-ii', 'onsite_dsa', 'must_do', 'frequent', 'elite', 'Scheduling & resource allocation with min-heaps.', 1),
('atlassian', 'merge-intervals', 'phone_screen', 'must_do', 'frequent', 'elite', 'Calendar availability consolidation.', 2),
('atlassian', 'lru-cache', 'system_coding', 'must_do', 'frequent', 'elite', 'Design clean interfaces ready for TTL extensions.', 3),
('atlassian', 'course-schedule', 'onsite_dsa', 'high', 'frequent', 'elite', 'Dependency graph ordering & cycle reporting.', 4),
('atlassian', 'kth-largest-element', 'phone_screen', 'high', 'core', 'elite', 'Top-K analytics / leaderboard aggregation pattern.', 5),

-- Uber (Elite)
('uber', 'rotting-oranges', 'onsite_dsa', 'must_do', 'frequent', 'elite', 'Multi-source dispatch/propagation modeling on grids.', 1),
('uber', 'meeting-rooms-ii', 'onsite_dsa', 'must_do', 'frequent', 'elite', 'Driver/ride interval overlap capacity planning.', 2),
('uber', 'course-schedule', 'onsite_dsa', 'high', 'frequent', 'elite', 'Task/route dependency resolution.', 3),
('uber', 'sliding-window-maximum', 'onsite_dsa', 'high', 'stretch', 'elite', 'Real-time rolling metrics window.', 4),
('uber', 'number-of-islands', 'phone_screen', 'must_do', 'frequent', 'elite', 'Connected region clustering on map tiles.', 5),
('uber', 'coin-change', 'onsite_dsa', 'high', 'frequent', 'elite', 'Minimum-step shortest path / DP state modeling.', 6),

-- Stripe (Elite)
('stripe', 'word-break', 'onsite_dsa', 'must_do', 'frequent', 'elite', 'Tokenization/parsing reliability with clear boundaries.', 1),
('stripe', 'merge-intervals', 'phone_screen', 'must_do', 'frequent', 'elite', 'Billing window and settlement range reconciliation.', 2),
('stripe', 'valid-parentheses', 'phone_screen', 'high', 'core', 'elite', 'Defensive parser validation for nested syntax.', 3),
('stripe', 'lru-cache', 'system_coding', 'must_do', 'frequent', 'elite', 'Idempotency/cache key retention design.', 4),
('stripe', 'meeting-rooms-ii', 'onsite_dsa', 'high', 'frequent', 'elite', 'Peak concurrency accounting over timestamp intervals.', 5)
ON CONFLICT (company_slug, problem_key) DO UPDATE SET
  round_type = EXCLUDED.round_type,
  priority = EXCLUDED.priority,
  frequency_tier = EXCLUDED.frequency_tier,
  min_plan = EXCLUDED.min_plan,
  company_note = EXCLUDED.company_note,
  sort_order = EXCLUDED.sort_order;

-- 4. Seed 10 Curated Pattern & Company Cheat Sheets
INSERT INTO cheat_sheets (
  slug, title, category, company_slug, topics, min_plan, summary, content_md, complexity_table, read_minutes
) VALUES
(
  'arrays-two-pointers-window',
  'Arrays, Two Pointers & Sliding Window',
  'pattern',
  NULL,
  '["arrays", "two-pointers", "sliding-window"]'::jsonb,
  'free',
  'Core linear-time patterns that replace nested O(n^2) loops using pointers, hash maps, and shrinking windows.',
  E'# Arrays, Two Pointers & Sliding Window\n\n## When to Use\n- **Hash Map Complement:** Unsorted array, need pair/subarray sum in O(n).\n- **Two Pointers (opposite ends):** Sorted array, palindrome, or boundary water trapping.\n- **Sliding Window:** Contiguous subarray/substring meeting a monotonic constraint (all positive numbers or character counts).\n\n## Canonical Window Template\n```python\nleft = 0\nbest = 0\nfor right, x in enumerate(nums):\n    # 1. expand window with x\n    while not window_is_valid():\n        # 2. shrink from left\n        left += 1\n    best = max(best, right - left + 1)\n```\n\n## Edge-Case Checklist\n- Empty array or `k > len(nums)`\n- Negative numbers (break variable-size sum sliding windows — use prefix sum + hash map instead)\n- Duplicate elements & all-equal arrays\n- Single-element input',
  '[{"pattern":"Hash Complement","time":"O(n)","space":"O(n)"},{"pattern":"Two Pointers","time":"O(n)","space":"O(1)"},{"pattern":"Sliding Window","time":"O(n)","space":"O(k)"},{"pattern":"Monotonic Deque","time":"O(n)","space":"O(k)"}]'::jsonb,
  5
),
(
  'binary-search-invariants',
  'Binary Search & Answer-Space Patterns',
  'pattern',
  NULL,
  '["binary-search", "searching"]'::jsonb,
  'free',
  'Eliminate off-by-one bugs forever using overflow-safe midpoints and monotonic predicate templates.',
  E'# Binary Search & Answer-Space Patterns\n\n## Overflow-Safe Template (Lower Bound)\n```python\ndef first_true(lo, hi, ok):\n    while lo < hi:\n        mid = lo + (hi - lo) // 2\n        if ok(mid):\n            hi = mid\n        else:\n            lo = mid + 1\n    return lo\n```\n\n## Why It Never Loops Forever\n- `mid` rounds down, so `lo <= mid < hi`.\n- On the `True` branch `hi = mid` strictly shrinks the interval.\n- On the `False` branch `lo = mid + 1` strictly shrinks the interval.\n\n## Classic Answer-Space Signals\n- "Minimum capacity/speed/time such that..."\n- "Maximize the minimum distance..."\n- Monotonic check function `ok(x)` changes from `False` to `True` once.',
  '[{"pattern":"Exact Match","time":"O(log n)","space":"O(1)"},{"pattern":"Lower/Upper Bound","time":"O(log n)","space":"O(1)"},{"pattern":"Binary Search on Answer","time":"O(n log R)","space":"O(1)"}]'::jsonb,
  4
),
(
  'graphs-bfs-dfs-topo',
  'Graphs: BFS, Multi-Source BFS & Topological Sort',
  'pattern',
  NULL,
  '["graphs", "bfs", "dfs", "topological-sort"]'::jsonb,
  'pro',
  'Master traversal order, cycle detection, multi-source shortest paths, and Kahn in-degree ordering.',
  E'# Graphs: BFS, Multi-Source BFS & Topological Sort\n\n## Algorithm Picker\n- **Unweighted shortest path:** BFS queue (mark visited **on enqueue**, never only on pop!).\n- **Simultaneous spread from many starts:** Push all sources into queue at distance `0`.\n- **Directed dependencies / cycle check:** Kahn BFS (`inDegree == 0` queue) or 3-color DFS (`0=unseen, 1=visiting, 2=done`).\n- **Weighted non-negative shortest path:** Dijkstra with min-heap.\n\n## Pitfalls to Watch\n- Forgetting `visited` on undirected graphs causes infinite loops.\n- Disconnected components require looping over all vertices `0..n-1`.\n- Duplicate edges inflate `inDegree` unless handled consistently.',
  '[{"pattern":"BFS / DFS","time":"O(V + E)","space":"O(V)"},{"pattern":"Kahn Topological Sort","time":"O(V + E)","space":"O(V)"},{"pattern":"Dijkstra (Heap)","time":"O((V + E) log V)","space":"O(V)"}]'::jsonb,
  6
),
(
  'dynamic-programming-playbook',
  'Dynamic Programming Transition Playbook',
  'pattern',
  NULL,
  '["dynamic-programming"]'::jsonb,
  'pro',
  'Step-by-step recipe for defining state, writing transitions, choosing loop direction, and compressing space.',
  E'# Dynamic Programming Transition Playbook\n\n## 4-Step Framework\n1. **State:** State in plain English what `dp[i]` or `dp[i][w]` represents.\n2. **Base Case:** Handle empty input, `0` capacity, or `amount = 0`.\n3. **Transition:** Enumerate the last decision that lands on state `i`.\n4. **Order & Space:** Only iterate backwards (e.g., 0/1 Knapsack) when each item can be used at most once!\n\n## Quick Distinction\n- **0/1 Knapsack (each item once):** `for w in range(W, wt - 1, -1)`\n- **Unbounded (Coin Change min):** `for w in range(wt, W + 1)`\n- **LIS O(n log n):** Maintain smallest ending value per length in `tails[]` + lower_bound.',
  '[{"pattern":"1D Kadane","time":"O(n)","space":"O(1)"},{"pattern":"0/1 Knapsack (1D)","time":"O(n * W)","space":"O(W)"},{"pattern":"Coin Change","time":"O(n * amount)","space":"O(amount)"},{"pattern":"LIS (Tails + BS)","time":"O(n log n)","space":"O(n)"}]'::jsonb,
  7
),
(
  'stacks-queues-monotonic',
  'Stacks, Deques & Monotonic Structures',
  'pattern',
  NULL,
  '["stacks", "deque", "arrays"]'::jsonb,
  'pro',
  'Solve balanced delimiters, next-greater elements, histograms, and sliding window maxima in linear time.',
  E'# Stacks, Deques & Monotonic Structures\n\n## Core Signals\n- **LIFO matching:** Nested brackets, undo actions, expression parsing.\n- **Next Greater / Smaller Element:** Monotonic stack storing **indices**.\n- **Window Min/Max of size k:** Monotonic deque evicting expired indices from the front and dominated elements from the back.\n\n## Amortized O(n) Proof\nEvery index is pushed **once** and popped **at most once**, so total deque/stack operations across the entire scan cannot exceed `2n`.',
  '[{"pattern":"Valid Parentheses","time":"O(n)","space":"O(n)"},{"pattern":"Next Greater","time":"O(n)","space":"O(n)"},{"pattern":"Sliding Window Max","time":"O(n)","space":"O(k)"}]'::jsonb,
  5
),
(
  'intervals-heaps-greedy',
  'Intervals, Heaps & Greedy Scheduling',
  'pattern',
  NULL,
  '["intervals", "heap", "greedy", "sorting"]'::jsonb,
  'pro',
  'Sort-and-sweep recipes for merging ranges, allocating rooms, and maintaining Top-K streams.',
  E'# Intervals, Heaps & Greedy Scheduling\n\n## Sorting Rule Cheat Sheet\n- **Merge overlapping intervals:** Sort by `start` ascending.\n- **Max non-overlapping intervals:** Sort by `end` ascending (greedy earliest finish).\n- **Minimum rooms / peak overlap:** Sort by `start` ascending + min-heap of active `end` times.\n- **Top-K largest:** Maintain min-heap of size `k` (evict smallest when `size > k`).\n\n## Watch Touching Boundaries\nAlways clarify whether `[1, 4]` and `[4, 5]` count as overlapping (`<=`) or separate (`<`).',
  '[{"pattern":"Merge Intervals","time":"O(n log n)","space":"O(n)"},{"pattern":"Min Meeting Rooms","time":"O(n log n)","space":"O(n)"},{"pattern":"Top-K Min-Heap","time":"O(n log k)","space":"O(k)"}]'::jsonb,
  5
),
(
  'google-coding-bar',
  'Google Coding Round Playbook',
  'company',
  'google',
  '["graphs", "dynamic-programming", "binary-search"]'::jsonb,
  'elite',
  'How to structure 45-minute Google coding interviews: ambiguity, proofs, optimization leaps, and clean tests.',
  E'# Google Coding Round Playbook\n\n## Minute-by-Minute Pacing (45m)\n- **0–5m:** Clarify constraints, input sizes, duplicates, negative values, and edge cases.\n- **5–12m:** State brute-force bound, identify bottleneck, agree on optimal approach + Big-O.\n- **12–34m:** Write clean, well-decomposed code with clear invariants.\n- **34–42m:** Hand-trace tricky cases (empty, single, duplicate, cycle, max boundary).\n- **42–45m:** Discuss follow-ups, memory trade-offs, and questions.\n\n## High-Yield Topics\n- Graphs (BFS/DFS/Topo/Shortest path)\n- DP with state compression & reconstruction\n- Binary search on answer & invariants',
  '[{"pattern":"Optimal Graph","time":"O(V + E)","space":"O(V)"},{"pattern":"Answer-Space BS","time":"O(n log R)","space":"O(1)"}]'::jsonb,
  6
),
(
  'amazon-lp-dsa-checklist',
  'Amazon LP + Practical DSA Guide',
  'company',
  'amazon',
  '["bfs", "design", "arrays", "greedy"]'::jsonb,
  'elite',
  'Pair Leadership Principles STAR stories with clean execution on BFS grids, LRU design, and Top-K heaps.',
  E'# Amazon LP + Practical DSA Guide\n\n## Interview Split\nMost loops dedicate **20 minutes to Leadership Principles** and **25–30 minutes to coding**.\n\n## High-Yield DSA Patterns\n- Multi-source BFS (`rotting-oranges`, `number-of-islands`)\n- Hash Map + Doubly Linked List (`lru-cache`)\n- Heaps & Intervals (`kth-largest-element`, `merge-intervals`)\n\n## LP Reminder\nUse **I** (not "we") for your specific ownership, quantify the measurable outcome, and include one concrete trade-off you rejected.',
  '[{"pattern":"Multi-Source BFS","time":"O(m * n)","space":"O(m * n)"},{"pattern":"LRU Cache","time":"O(1)","space":"O(capacity)"}]'::jsonb,
  6
),
(
  'meta-speed-accuracy-guide',
  'Meta 2-Problem Speed & Accuracy Guide',
  'company',
  'meta',
  '["arrays", "two-pointers", "intervals", "bfs"]'::jsonb,
  'elite',
  'Tactics for finishing two medium problems cleanly in 40 minutes with zero off-by-one slips.',
  E'# Meta 2-Problem Speed & Accuracy Guide\n\n## Time Budget\n- **Problem 1:** Aim for **15 minutes** end-to-end (clarify → code → dry-run).\n- **Problem 2:** Aim for **22 minutes** end-to-end.\n- Keep **3–5 minutes** at the end for interviewer questions.\n\n## Zero-Bug Dry Run Protocol\nWrite a tiny 3-line variable trace table beside your loop for one normal input and one edge case before saying "I am done."',
  '[{"pattern":"Two Pointers","time":"O(n)","space":"O(1)"},{"pattern":"Intervals","time":"O(n log n)","space":"O(n)"}]'::jsonb,
  4
),
(
  'interview-day-checklist',
  'Universal Coding Interview Day Checklist',
  'checklist',
  NULL,
  '["arrays", "graphs", "dynamic-programming"]'::jsonb,
  'pro',
  'One-page pre-interview sanity check covering clarification, Big-O proof, edge cases, and recovery.',
  E'# Universal Coding Interview Day Checklist\n\n- [ ] Repeat the problem back in your own words.\n- [ ] Ask about input bounds (`n`), value ranges (negative / overflow), and duplicates.\n- [ ] Announce brute-force time & space first.\n- [ ] Get explicit agreement before writing optimal code.\n- [ ] Name helper functions clearly; keep nesting shallow.\n- [ ] Test **empty**, **single**, **duplicate**, and **boundary** cases line by line.\n- [ ] State final **time** and **auxiliary space** complexity clearly.\n- [ ] Stay calm if stuck: list 3 patterns (Hash? Binary Search? Heap? BFS? DP?) and test which property holds.',
  '[{"pattern":"Clarify","time":"5 min","space":"—"},{"pattern":"Design & Proof","time":"7 min","space":"—"},{"pattern":"Code & Test","time":"28 min","space":"—"}]'::jsonb,
  3
)
ON CONFLICT (slug) DO UPDATE SET
  title = EXCLUDED.title,
  category = EXCLUDED.category,
  company_slug = EXCLUDED.company_slug,
  topics = EXCLUDED.topics,
  min_plan = EXCLUDED.min_plan,
  summary = EXCLUDED.summary,
  content_md = EXCLUDED.content_md,
  complexity_table = EXCLUDED.complexity_table,
  read_minutes = EXCLUDED.read_minutes,
  updated_at = NOW();
