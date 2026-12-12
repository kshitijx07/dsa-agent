INSERT INTO dsa_problems (
  problem_key, title, source_platform, difficulty, rating, topics, statement, constraints_text, hints, test_cases
) VALUES
(
  'two-sum',
  'Two Sum',
  'curated',
  'easy',
  800,
  '["arrays", "hashing"]'::jsonb,
  'Given an array of integers nums and an integer target, return indices of the two numbers such that they add up to target.',
  '2 <= nums.length <= 10^4; -10^9 <= nums[i] <= 10^9; exactly one valid answer exists.',
  '["Think about what complement value you need for each element x: target - x.", "Can a hash map store previously seen values and their indices in O(1) expected lookup time?", "Check the hash map for (target - nums[i]) before inserting nums[i] so you do not reuse the same index."]'::jsonb,
  '[{"name":"basic","input":{"nums":[2,7,11,15],"target":9},"expected":[0,1]},{"name":"negative_and_zero","input":{"nums":[-3,4,3,90],"target":0},"expected":[0,2]},{"name":"duplicate_values","input":{"nums":[3,3],"target":6},"expected":[0,1]}]'::jsonb
),
(
  'binary-search',
  'Binary Search',
  'curated',
  'easy',
  800,
  '["arrays", "searching", "binary-search"]'::jsonb,
  'Given a sorted ascending integer array nums and a target integer, return its 0-based index or -1 if not found in O(log n) time.',
  '1 <= nums.length <= 10^4; all integers in nums are unique and sorted in ascending order.',
  '["Use two pointers left = 0 and right = nums.length - 1.", "Compute mid safely as left + Math.floor((right - left) / 2) to prevent overflow.", "Shrink the search half strictly so the loop terminates."]'::jsonb,
  '[{"name":"found","input":{"nums":[-1,0,3,5,9,12],"target":9},"expected":4},{"name":"not_found","input":{"nums":[-1,0,3,5,9,12],"target":2},"expected":-1},{"name":"single_element","input":{"nums":[5],"target":5},"expected":0}]'::jsonb
),
(
  'valid-parentheses',
  'Valid Parentheses',
  'curated',
  'easy',
  900,
  '["stacks", "strings"]'::jsonb,
  'Given a string s containing just the characters (), {}, and [], determine if the input string has valid balanced brackets.',
  '1 <= s.length <= 10^4; s consists of parentheses characters only.',
  '["The most recently opened bracket must be closed first (LIFO).", "Use a stack to push opening brackets or expected closing brackets.", "At the end, the string is valid only if the stack is completely empty."]'::jsonb,
  '[{"name":"valid_mixed","input":{"s":"()[]{}"},"expected":true},{"name":"nested","input":{"s":"({[]})"},"expected":true},{"name":"mismatch","input":{"s":"(]"},"expected":false},{"name":"unclosed","input":{"s":"(("},"expected":false}]'::jsonb
),
(
  'knapsack-01',
  '0/1 Knapsack Maximum Value',
  'curated',
  'medium',
  1500,
  '["dynamic-programming"]'::jsonb,
  'Given weights and values of n items and a knapsack capacity W, return the maximum total value obtainable without exceeding capacity W (each item used at most once).',
  '1 <= n <= 200; 0 <= W <= 10^4; weights[i] >= 0; values[i] >= 0.',
  '["Define dp[w] as the best value achievable with capacity w.", "When transitioning with 1D space optimization, iterate w backwards from W down to weights[i] so each item is counted at most once.", "Base case: dp[0..W] = 0."]'::jsonb,
  '[{"name":"classic","input":{"weights":[1,3,4,5],"values":[1,4,5,7],"W":7},"expected":9},{"name":"zero_capacity","input":{"weights":[2,3],"values":[10,20],"W":0},"expected":0}]'::jsonb
),
(
  'merge-intervals',
  'Merge Overlapping Intervals',
  'curated',
  'medium',
  1300,
  '["arrays", "sorting", "greedy"]'::jsonb,
  'Given an array of intervals [start, end], merge all overlapping intervals and return the sorted non-overlapping intervals.',
  '1 <= intervals.length <= 10^4; 0 <= start <= end <= 10^4.',
  '["Sort intervals by their start time ascending.", "Maintain a merged list; compare current interval start against the last merged interval end.", "If current.start <= last.end, extend last.end = max(last.end, current.end)."]'::jsonb,
  '[{"name":"overlap","input":{"intervals":[[1,3],[2,6],[8,10],[15,18]]},"expected":[[1,6],[8,10],[15,18]]},{"name":"touching","input":{"intervals":[[1,4],[4,5]]},"expected":[[1,5]]}]'::jsonb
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
