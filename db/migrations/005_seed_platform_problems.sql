-- Enrich seeded classic problems with canonical URLs & add additional multi-pattern DSA problems
UPDATE dsa_problems SET source_url = 'https://leetcode.com/problems/two-sum/' WHERE problem_key = 'two-sum' AND source_url IS NULL;
UPDATE dsa_problems SET source_url = 'https://leetcode.com/problems/binary-search/' WHERE problem_key = 'binary-search' AND source_url IS NULL;
UPDATE dsa_problems SET source_url = 'https://leetcode.com/problems/valid-parentheses/' WHERE problem_key = 'valid-parentheses' AND source_url IS NULL;
UPDATE dsa_problems SET source_url = 'https://leetcode.com/problems/merge-intervals/' WHERE problem_key = 'merge-intervals' AND source_url IS NULL;

INSERT INTO dsa_problems (
  problem_key, title, source_platform, source_url, difficulty, rating, topics, statement, constraints_text, hints, test_cases
) VALUES
(
  'maximum-subarray',
  'Maximum Subarray (Kadane)',
  'leetcode',
  'https://leetcode.com/problems/maximum-subarray/',
  'medium',
  1100,
  '["arrays", "dynamic-programming", "divide-and-conquer"]'::jsonb,
  'Given an integer array nums, find the contiguous subarray with the largest sum and return its sum.',
  '1 <= nums.length <= 10^5; -10^4 <= nums[i] <= 10^4.',
  '["Maintain the best subarray sum ending at the current index i.", "If the running prefix sum becomes negative, starting fresh at nums[i] beats extending the negative prefix.", "Track globalMax across all indices in O(N) time and O(1) space."]'::jsonb,
  '[{"name":"mixed","input":{"nums":[-2,1,-3,4,-1,2,1,-5,4]},"expected":6},{"name":"single","input":{"nums":[1]},"expected":1}]'::jsonb
),
(
  'coin-change',
  'Coin Change Minimum Coins',
  'leetcode',
  'https://leetcode.com/problems/coin-change/',
  'medium',
  1400,
  '["dynamic-programming", "bfs"]'::jsonb,
  'Given integer coin denominations coins and a total amount, return the fewest number of coins needed to make up that amount, or -1 if impossible.',
  '1 <= coins.length <= 12; 1 <= coins[i] <= 2^31 - 1; 0 <= amount <= 10^4.',
  '["Model dp[x] as minimum coins needed for amount x, initialized to Infinity (with dp[0] = 0).", "For each sum x from 1..amount, try taking each coin c <= x: dp[x] = min(dp[x], dp[x - c] + 1).", "If dp[amount] remains Infinity, return -1."]'::jsonb,
  '[{"name":"basic","input":{"coins":[1,2,5],"amount":11},"expected":3},{"name":"impossible","input":{"coins":[2],"amount":3},"expected":-1}]'::jsonb
),
(
  'longest-increasing-subsequence',
  'Longest Increasing Subsequence',
  'leetcode',
  'https://leetcode.com/problems/longest-increasing-subsequence/',
  'medium',
  1500,
  '["binary-search", "dynamic-programming"]'::jsonb,
  'Given an integer array nums, return the length of the longest strictly increasing subsequence.',
  '1 <= nums.length <= 2500; -10^4 <= nums[i] <= 10^4; try achieving O(n log n).',
  '["An O(n^2) DP compares every j < i where nums[j] < nums[i].", "To optimize to O(n log n), maintain a tails array where tails[k] is the smallest ending element of an increasing subsequence of length k+1.", "Binary search (lower_bound) each x in tails to replace or append."]'::jsonb,
  '[{"name":"classic","input":{"nums":[10,9,2,5,3,7,101,18]},"expected":4}]'::jsonb
),
(
  'course-schedule',
  'Course Schedule (Cycle Detection)',
  'leetcode',
  'https://leetcode.com/problems/course-schedule/',
  'medium',
  1450,
  '["graphs", "topological-sort", "bfs", "dfs"]'::jsonb,
  'Given numCourses and prerequisite pairs [a, b] meaning b must precede a, return true if it is possible to finish all courses.',
  '1 <= numCourses <= 2000; 0 <= prerequisites.length <= 5000.',
  '["Build a directed adjacency list b -> a and compute in-degree for every course.", "Use Kahn topological BFS starting from all zero in-degree nodes.", "If visited node count equals numCourses, the graph is acyclic (true)."]'::jsonb,
  '[{"name":"acyclic","input":{"numCourses":2,"prerequisites":[[1,0]]},"expected":true},{"name":"cycle","input":{"numCourses":2,"prerequisites":[[1,0],[0,1]]},"expected":false}]'::jsonb
),
(
  'number-of-islands',
  'Number of Islands',
  'leetcode',
  'https://leetcode.com/problems/number-of-islands/',
  'medium',
  1200,
  '["graphs", "bfs", "dfs", "matrix"]'::jsonb,
  'Given an m x n 2D grid of 1s (land) and 0s (water), count the number of connected islands (4-directional).',
  '1 <= m, n <= 300; grid[i][j] is "0" or "1".',
  '["Iterate through every cell; whenever an unvisited land cell is found, increment island count.", "Launch BFS/DFS from that cell to mark all connected land cells visited.", "Complexity is O(m * n) time and O(min(m, n)) BFS queue space."]'::jsonb,
  '[]'::jsonb
)
ON CONFLICT (problem_key) DO UPDATE SET
  source_url = EXCLUDED.source_url,
  title = EXCLUDED.title,
  topics = EXCLUDED.topics,
  hints = EXCLUDED.hints;
